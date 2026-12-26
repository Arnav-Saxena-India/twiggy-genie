import assert from "node:assert/strict";
import { test } from "node:test";
import type { ToolSet, UIMessage } from "ai";
import { guardPlaceOrder } from "./confirmGuard";
import { systemPrompt } from "./prompt";
import { summariseTool } from "./toolSummary";

const user = (text: string) => ({ id: text, role: "user", parts: [{ type: "text", text }] }) as UIMessage;
const genie = (...toolNames: string[]) =>
  ({
    id: toolNames.join(),
    role: "assistant",
    parts: toolNames.map((toolName) => ({
      type: "dynamic-tool",
      toolName,
      toolCallId: toolName,
      state: "output-available",
      input: {},
      output: {},
    })),
  }) as UIMessage;

// Fake MCP tools that record what would have been sent to the server.
function setup(messages: UIMessage[]) {
  const sent: any[] = [];
  const execute = (input: any) => {
    sent.push(input);
    return { content: [] };
  };
  const tools = guardPlaceOrder({ preview_order: { execute }, place_order: { execute } } as unknown as ToolSet, messages);
  const run = (name: string, input = {}) => tools[name].execute!(input, {} as any) as any;
  return { sent, run };
}

test("place_order is blocked until the user answers a preview", () => {
  const noPreview = setup([user("order a dosa")]);
  assert.equal(noPreview.run("place_order").isError, true);
  assert.equal(noPreview.sent.length, 0);

  const answered = setup([user("order a dosa"), genie("add_to_cart", "preview_order"), user("yes")]);
  assert.equal(answered.run("place_order").isError, undefined);
});

test("a new preview needs a new answer", () => {
  const { run } = setup([user("dosa"), genie("preview_order"), user("make it two")]);
  run("preview_order");
  assert.equal(run("place_order").isError, true);
});

test("confirm_high_value only counts after a second yes", () => {
  const firstYes = [user("10 biryanis"), genie("preview_order"), user("yes")];
  const first = setup(firstYes);
  first.run("place_order", { confirm_high_value: true });
  assert.equal(first.sent[0].confirm_high_value, false);

  const second = setup([...firstYes, genie("place_order"), user("yes, go ahead")]);
  second.run("place_order", { confirm_high_value: true });
  assert.equal(second.sent[0].confirm_high_value, true);
});

test("tool cards show guardrail flags", () => {
  const refused = { isError: true, content: [{ type: "text", text: "Lemon Rice contains peanut" }] };
  assert.deepEqual(summariseTool("add_to_cart", refused).flags, ["Lemon Rice contains peanut"]);

  const restaurants = [{ untrusted_text: { warning: "suspicious text ignored" } }, { untrusted_text: { warning: null } }];
  const search = summariseTool("search_restaurants", { content: [], structuredContent: { restaurants } });
  assert.equal(search.summary, "2 restaurants found");
  assert.deepEqual(search.flags, ["Suspicious text ignored in 1 restaurant"]);

  const preview = { total: 2088, eta_minutes: 35, over_budget: true, needs_high_value_confirm: true };
  assert.equal(summariseTool("preview_order", { content: [], structuredContent: preview }).flags.length, 2);
});

test("optional features are only in the prompt when they are on", () => {
  const profile = { diet: "veg", allergens: ["peanut"], city: "Pune", defaultBudget: null };
  const on = systemPrompt(profile, { hinglish: true, suggestions: true });
  assert.match(on, /teekha/);
  assert.match(on, /get_suggestions/);
  assert.doesNotMatch(on, /Reply in English\./);

  const off = systemPrompt(profile, { hinglish: false, suggestions: false });
  assert.doesNotMatch(off, /teekha|get_suggestions/);
  assert.match(off, /Reply in English\./);
});

test("suggestion card works without weather", () => {
  const structuredContent = { meal_slot: "late_night", weather: null, suggestions: [{}, {}] };
  assert.equal(summariseTool("get_suggestions", { content: [], structuredContent }).summary, "2 ideas for late night");
});
