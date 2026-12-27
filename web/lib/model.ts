import { google } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { type LanguageModel, wrapLanguageModel } from "ai";

type Model = Extract<LanguageModel, { specificationVersion: "v4" }>;

// Uses the backup when the main model can't start a reply, e.g. it's overloaded or out of free requests.
// shortcut: a reply that breaks halfway isn't retried, add that if it shows up in the logs
export function withFallback(model: Model, backup: Model) {
  return wrapLanguageModel({
    model,
    middleware: {
      wrapStream: async ({ doStream, params }) => {
        try {
          return await doStream();
        } catch (err) {
          if (params.abortSignal?.aborted) throw err; // the user pressed Stop
          console.warn("Main model failed, using the backup:", err instanceof Error ? err.message : err);
          return backup.doStream(params);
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
  const { OPENROUTER_API_KEY, FALLBACK_MODEL = "z-ai/glm-5.3:free" } = process.env;
  const main = getMainModel();
  if (!OPENROUTER_API_KEY) return main;
  const openRouter = createOpenAICompatible({
    name: "openrouter",
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: OPENROUTER_API_KEY,
  });
  return withFallback(main, openRouter(FALLBACK_MODEL));
}
