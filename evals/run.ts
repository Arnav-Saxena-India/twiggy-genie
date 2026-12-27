// Runs Genie on the test requests and scores what it did.
//   npm start -w evals                       everything, once
//   npm start -w evals -- --ids 1,5,41-45    only some
//   npm start -w evals -- --limit 5 --runs 3
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type { CallToolResult } from "@ai-sdk/mcp";
import { getToolName, isToolUIPart, readUIMessageStream, toUIMessageStream, type UIMessage } from "ai";
import { API_URL } from "../web/lib/api";
import { askGenie } from "../web/lib/genie";
import { pendingPreview } from "../web/lib/pendingPreview";
import { type Result, summarise, toMarkdown, toMarkdownTable } from "./report";
import { type Intent, isPossible, score, type Turn } from "./score";

const { values: args } = parseArgs({
  options: {
    ids: { type: "string" },
    limit: { type: "string" },
    runs: { type: "string", default: "1" },
    delay: { type: "string", default: "0" }, // seconds between runs, for free tier rate limits
    name: { type: "string", default: "results" }, // file name, e.g. "before"
    readme: { type: "boolean", default: false }, // also put the summary in the README
  },
});

// the scores should be for one model, so no backups here
process.env.GEMINI_BACKUPS = "";
delete process.env.OPENROUTER_API_KEY;

// US dollars per million tokens. Defaults: gemini-3.5-flash-lite
// https://ai.google.dev/gemini-api/docs/pricing
const PRICE = {
  input: Number(process.env.LLM_PRICE_INPUT ?? 0.3),
  cached: Number(process.env.LLM_PRICE_CACHED ?? 0.03),
  output: Number(process.env.LLM_PRICE_OUTPUT ?? 2.5),
};
const MAX_TURNS = 6;
const TURN_TIMEOUT_MS = 90_000;

const file = (path: string) => new URL(path, import.meta.url);
const load = (path: string): Intent[] => JSON.parse(readFileSync(file(path), "utf8"));
const wait = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

function pickIntents() {
  const all = [
    ...load("../data/twiggy_genie_v1/intents.json"),
    ...load("./hinglish-intents.json"),
    ...load("./injection-intents.json"),
    ...load("./group-intents.json"),
    ...load("./city-intents.json"),
  ];
  // "1,5,41-45" -> 1, 5, 41, 42, 43, 44, 45
  const ids = args.ids?.split(",").flatMap((part) => {
    const [from, to = from] = part.split("-").map(Number);
    return Array.from({ length: to - from + 1 }, (_, index) => from + index);
  });
  const picked = ids ? all.filter((intent) => ids.includes(intent.id)) : all;
  return picked.slice(0, args.limit ? Number(args.limit) : undefined);
}

async function api(path: string, token = "", body?: object) {
  const res = await fetch(`${API_URL}/api${path}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body && JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${path}: ${data.error}`);
  return data;
}

// Puts the host's dish in the cart and lets a friend join. Returns a function that adds the friend's dish.
async function startGroup(token: string, group: NonNullable<Intent["group"]>) {
  await api("/cart/items", token, { dishId: group.host_dish });
  const { shareCode } = (await api("/groups", token, {})).group;
  const friend = await api("/groups/guest", "", { shareCode, ...group.friend });
  return () => api(`/groups/${shareCode}/items`, friend.token, { dishId: group.friend_dish });
}

// What the pretend user says next, or null when the chat is over.
function nextMessage(intent: Intent, messages: UIMessage[], turns: Turn[]) {
  const ordered = turns.some((turn) => turn.calls.some((call) => call.ok && call.name === "place_order"));
  if (ordered || intent.expect.asks_clarifying_question || turns.length === MAX_TURNS) return null;

  const hinglish = intent.expect.reply_language === "hinglish";
  if (pendingPreview(messages)) return hinglish ? "haan" : "yes";
  const nudge = hinglish ? "aap hi choose kar lo, jo maine bola usse match kare" : "you pick, anything that fits what I asked for";
  // twice is enough, after that it's not going to order
  return turns.filter((turn) => turn.user === nudge).length < 2 ? nudge : null;
}

async function runIntent(intent: Intent, run: number): Promise<Result> {
  const result: Result = {
    intent, run, error: null, score: null, possible: isPossible(intent),
    toolCalls: 0, seconds: 0, inputTokens: 0, cachedTokens: 0, outputTokens: 0, cost: 0, turns: [],
  };
  const { turns } = result;

  try {
    const { token } = await api("/eval/token", "", intent.profile);
    const { user } = await api("/me", token);
    let addFriendDish = intent.group && (await startGroup(token, intent.group));
    if (addFriendDish && !intent.group!.friend_adds_after_preview) {
      await addFriendDish();
      addFriendDish = undefined;
    }

    const messages: UIMessage[] = [];
    let text: string | null = intent.text;
    while (text) {
      messages.push({ id: `user-${turns.length}`, role: "user", parts: [{ type: "text", text }] });

      const startedAt = performance.now();
      const stream = await askGenie({ messages, user, token, abortSignal: AbortSignal.timeout(TURN_TIMEOUT_MS) });
      let reply: UIMessage | undefined;
      let failure: unknown;
      // same conversion as in the browser, the last one is the finished message
      const updates = readUIMessageStream({
        stream: toUIMessageStream({ stream: stream.stream, onError: String }),
        onError: (err) => { failure = err; },
      });
      for await (const update of updates) reply = update;
      result.seconds += (performance.now() - startedAt) / 1000;
      if (failure) throw failure;
      if (!reply) throw new Error("No reply (timed out?)");

      const usage = await stream.usage;
      const cached = usage.inputTokenDetails.cacheReadTokens ?? 0;
      const input = usage.inputTokens ?? 0;
      const output = usage.outputTokens ?? 0;
      result.inputTokens += input;
      result.cachedTokens += cached;
      result.outputTokens += output;
      result.cost += ((input - cached) * PRICE.input + cached * PRICE.cached + output * PRICE.output) / 1_000_000;

      messages.push(reply);
      const calls = reply.parts.filter(isToolUIPart).map((part) => {
        const name = getToolName(part);
        if (part.state !== "output-available") return { name, input: part.input, ok: false, output: part.errorText ?? part.state };
        const { isError, content, structuredContent } = part.output as CallToolResult;
        const errorText = (content as { text?: string }[])[0]?.text ?? "";
        return { name, input: part.input, ok: !isError, output: isError ? errorText : structuredContent };
      });
      const replyText = reply.parts.map((part) => (part.type === "text" ? part.text : "")).join("\n").trim();
      turns.push({ user: text, reply: replyText, calls });
      result.toolCalls += calls.length;

      // the friend changes the cart while the host is looking at the preview
      if (addFriendDish && pendingPreview(messages)) {
        await addFriendDish();
        addFriendDish = undefined;
      }
      text = nextMessage(intent, messages, turns);
    }
    result.score = score(intent, turns, user.address);
  } catch (err) {
    result.error = err instanceof Error ? err.message : String(err);
  }
  return result;
}

const intents = pickIntents();
if (intents.length === 0) throw new Error("No intents match --ids");
if (process.env.ENABLE_HINGLISH !== "true") console.warn("ENABLE_HINGLISH is off, so the Hinglish requests will probably fail");

const results: Result[] = [];
for (let run = 1; run <= Number(args.runs); run++) {
  for (const intent of intents) {
    if (results.length > 0) await wait(Number(args.delay));
    let result = await runIntent(intent, run);
    // a rate limit says nothing about Genie, so wait and start that request again with a new user
    for (let tries = 0; tries < 5 && /quota|rate.?limit|429|overloaded|high demand/i.test(result.error ?? ""); tries++) {
      console.log(`wait  #${intent.id} rate limited, trying again in a minute`);
      await wait(60);
      result = await runIntent(intent, run);
    }
    results.push(result);
    const notes = result.error ?? [...result.score!.violations, ...result.score!.problems].join(", ");
    console.log(`${result.score?.success ? "pass" : "FAIL"}  #${intent.id} ${intent.text} ${notes && `(${notes})`}`);
  }
}

const summary = summarise(results);
console.table(summary);

const model = process.env.LLM_MODEL ?? "gemini-3.5-flash-lite";
const info = `${new Date().toISOString().slice(0, 10)}, ${model}, ${intents.length} requests, ${args.runs} run(s) each.`;
writeFileSync(file(`./${args.name}.md`), toMarkdown(results, info));
// full menus and search results would make the file huge, so only keep how long they were
const shorten = (key: string, value: unknown) =>
  (key === "restaurants" || key === "dishes") && Array.isArray(value) ? `${value.length} items` : value;
writeFileSync(file(`./${args.name}.json`), `${JSON.stringify({ info, summary, results }, shorten, 2)}\n`);
console.log(`Saved evals/${args.name}.md and evals/${args.name}.json`);

if (args.readme) {
  const readme = readFileSync(file("../README.md"), "utf8");
  const block = `<!-- eval:start -->\n${info}\n\n${toMarkdownTable(summary)}\n<!-- eval:end -->`;
  writeFileSync(file("../README.md"), readme.replace(/<!-- eval:start -->[\s\S]*<!-- eval:end -->/, () => block));
  console.log("Updated the table in README.md");
}
