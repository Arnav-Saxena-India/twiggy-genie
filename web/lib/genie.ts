import { createMCPClient } from "@ai-sdk/mcp";
import { convertToModelMessages, isStepCount, streamText, type UIMessage } from "ai";
import { API_URL } from "./api";
import { guardRemove } from "./cartGuard";
import { guardPlaceOrder } from "./confirmGuard";
import { replyLanguage } from "./language";
import { getModel } from "./model";
import { priceLimit } from "./priceLimit";
import { type Profile, systemPrompt } from "./prompt";

type Options = { messages: UIMessage[]; user: Profile; token: string; abortSignal?: AbortSignal };

// One reply from Genie, with all its tool calls. Used by the chat route and by the evals,
// so the evals test the same thing users get.
export async function askGenie({ messages, user, token, abortSignal }: Options) {
  // the same MCP server any other agent would use, with this user's token
  const headers = { Authorization: `Bearer ${token}` };
  const mcp = await createMCPClient({ transport: { type: "http", url: `${API_URL}/mcp`, headers, redirect: "error" } });

  try {
    const tools = await mcp.tools();
    return streamText({
      model: getModel(),
      instructions: systemPrompt(user, {
        hinglish: process.env.ENABLE_HINGLISH === "true",
        suggestions: "get_suggestions" in tools, // the flag for this one is in api/.env
        language: replyLanguage(messages),
        priceLimit: priceLimit(messages),
      }),
      // a stopped reply can leave a tool call without a result
      messages: await convertToModelMessages(messages, { ignoreIncompleteToolCalls: true }),
      tools: guardRemove(guardPlaceOrder(tools, messages), messages),
      stopWhen: isStepCount(15),
      abortSignal,
      onEnd: () => mcp.close(),
      onAbort: () => mcp.close(),
      onError: async ({ error }) => {
        console.error(error);
        await mcp.close();
      },
    });
  } catch (err) {
    await mcp.close();
    throw err;
  }
}
