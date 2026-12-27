import { google } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { type LanguageModel, wrapLanguageModel } from "ai";

type Model = Extract<LanguageModel, { specificationVersion: "v4" }>;

const START_TIMEOUT_MS = 20_000; // some free models accept the request and then hang

// Starts the reply, or gives up if the model takes too long. Once it has started it can take as long as it needs.
async function start(model: Model, params: Parameters<Model["doStream"]>[0], timeoutMs: number) {
  const tooSlow = new AbortController();
  const timer = setTimeout(() => tooSlow.abort(new Error("took too long to start")), timeoutMs);
  const signals = [tooSlow.signal, ...(params.abortSignal ? [params.abortSignal] : [])];
  try {
    return await model.doStream({ ...params, abortSignal: AbortSignal.any(signals) });
  } finally {
    clearTimeout(timer);
  }
}

// Goes to the next model when one can't start a reply, e.g. it's overloaded or out of free requests.
// One reply makes several calls, so it stays with the model that worked instead of trying the broken one every time.
// shortcut: a reply that breaks halfway isn't retried, add that if it shows up in the logs
export function withFallback(models: Model[], timeoutMs = START_TIMEOUT_MS) {
  let current = 0;
  return wrapLanguageModel({
    model: models[0],
    middleware: {
      wrapStream: async ({ params }) => {
        while (true) {
          const model = models[current];
          try {
            return await start(model, params, timeoutMs);
          } catch (err) {
            if (params.abortSignal?.aborted) throw err; // the user pressed Stop
            if (current === models.length - 1) {
              current = 0; // the AI SDK waits and retries, so start the list again
              throw err;
            }
            console.warn(`${model.modelId} failed, trying the next one:`, err instanceof Error ? err.message : err);
            current++;
          }
        }
      },
    },
  });
}

function getMainModel() {
  const { LLM_PROVIDER = "google", LLM_MODEL = "gemini-3.5-flash-lite", LLM_BASE_URL, LLM_API_KEY } = process.env;
  if (LLM_PROVIDER === "google") return google(LLM_MODEL);
  if (LLM_PROVIDER === "openai-compatible" && LLM_BASE_URL) {
    return createOpenAICompatible({ name: "custom", baseURL: LLM_BASE_URL, apiKey: LLM_API_KEY })(LLM_MODEL);
  }
  throw new Error("Check LLM_PROVIDER and LLM_BASE_URL in web/.env.local");
}

// Gemini by default. Any provider with an OpenAI-style API works too, see .env.example.
export function getModel() {
  const {
    LLM_PROVIDER = "google",
    GEMINI_BACKUPS = "gemini-3.1-flash-lite,gemini-3-flash-preview", // the free limit is per model, so these have their own
    OPENROUTER_API_KEY,
    FALLBACK_MODEL = "nvidia/nemotron-3.5-lightning:free",
  } = process.env;
  const models: Model[] = [getMainModel()];
  if (LLM_PROVIDER === "google") models.push(...GEMINI_BACKUPS.split(",").filter(Boolean).map((name) => google(name)));
  if (OPENROUTER_API_KEY) {
    const openRouter = createOpenAICompatible({
      name: "openrouter",
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: OPENROUTER_API_KEY,
    });
    models.push(openRouter(FALLBACK_MODEL));
  }
  return withFallback(models);
}
