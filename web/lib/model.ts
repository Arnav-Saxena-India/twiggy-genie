import { google } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

// Gemini by default. Any provider with an OpenAI-style API works too, see .env.example.
export function getModel() {
  const { LLM_PROVIDER = "google", LLM_MODEL = "gemini-3.8-flash", LLM_BASE_URL, LLM_API_KEY } = process.env;
  if (LLM_PROVIDER === "google") return google(LLM_MODEL);
  if (LLM_PROVIDER === "openai-compatible" && LLM_BASE_URL) {
    return createOpenAICompatible({ name: "custom", baseURL: LLM_BASE_URL, apiKey: LLM_API_KEY })(LLM_MODEL);
  }
  throw new Error("Check LLM_PROVIDER and LLM_BASE_URL in web/.env.local");
}
