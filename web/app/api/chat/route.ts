import { createUIMessageStreamResponse, safeValidateUIMessages, toUIMessageStream } from "ai";
import { API_URL } from "../../../lib/api";
import { askGenie } from "../../../lib/genie";
import { getToken } from "../../../lib/session";

export const maxDuration = 300; // a sleeping API and a slow model can take over a minute

export async function POST(req: Request) {
  const token = await getToken();
  if (!token) return Response.json({ error: "Please log in" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const messages = await safeValidateUIMessages({ messages: body?.messages });
  if (!messages.success) return Response.json({ error: "Invalid messages" }, { status: 400 });

  const me = await fetch(`${API_URL}/api/me`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!me.ok) return Response.json({ error: "Please log in again" }, { status: me.status });
  const { user } = await me.json();

  const result = await askGenie({ messages: messages.data, user, token, abortSignal: req.signal });
  return createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream }) });
}
