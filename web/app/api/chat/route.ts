import { createMCPClient } from "@ai-sdk/mcp";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  safeValidateUIMessages,
  streamText,
  toUIMessageStream,
} from "ai";
import { guardPlaceOrder } from "../../../lib/confirmGuard";
import { getModel } from "../../../lib/model";
import { systemPrompt } from "../../../lib/prompt";
import { API_URL, getToken } from "../../../lib/session";

export const maxDuration = 60;

export async function POST(req: Request) {
  const token = await getToken();
  if (!token) return Response.json({ error: "Please log in" }, { status: 401 });
  const headers = { Authorization: `Bearer ${token}` };

  const body = await req.json().catch(() => null);
  const messages = await safeValidateUIMessages({ messages: body?.messages });
  if (!messages.success) return Response.json({ error: "Invalid messages" }, { status: 400 });

  const me = await fetch(`${API_URL}/api/me`, { headers, cache: "no-store" });
  if (!me.ok) return Response.json({ error: "Please log in again" }, { status: me.status });
  const { user } = await me.json();

  // the same MCP server any other agent would use, with this user's token
  const mcp = await createMCPClient({ transport: { type: "http", url: `${API_URL}/mcp`, headers, redirect: "error" } });

  try {
    const tools = await mcp.tools();
    const result = streamText({
      model: getModel(),
      instructions: systemPrompt(user, {
        hinglish: process.env.ENABLE_HINGLISH === "true",
        suggestions: "get_suggestions" in tools, // the flag for this one is in api/.env
      }),
      // a stopped reply can leave a tool call without a result
      messages: await convertToModelMessages(messages.data, { ignoreIncompleteToolCalls: true }),
      tools: guardPlaceOrder(tools, messages.data),
      stopWhen: isStepCount(15),
      abortSignal: req.signal,
      onEnd: () => mcp.close(),
      onAbort: () => mcp.close(),
      onError: async ({ error }) => {
        console.error(error);
        await mcp.close();
      },
    });
    return createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream }) });
  } catch (err) {
    await mcp.close();
    throw err;
  }
}
