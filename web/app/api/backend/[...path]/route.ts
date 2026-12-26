import { API_URL } from "../../../../lib/api";
import { getToken } from "../../../../lib/session";

export const maxDuration = 300; // the order events stream stays open

// Forwards /api/backend/cart to the API's /api/cart, with the user's token added.
async function forward(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const token = await getToken();
  if (!token) return Response.json({ error: "Please log in" }, { status: 401 });

  const path = (await params).path.map(encodeURIComponent).join("/");
  try {
    const res = await fetch(`${API_URL}/api/${path}`, {
      method: req.method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: req.method === "GET" ? undefined : await req.text(),
      signal: req.signal,
      cache: "no-store",
    });
    // passing res.body on (not waiting for it) is what lets the event stream through
    return new Response(res.body, {
      status: res.status,
      headers: {
        "Content-Type": res.headers.get("Content-Type") ?? "application/json",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (err) {
    if (!req.signal.aborted) console.error(err);
    return Response.json({ error: "Can't reach the Twiggy server. Try again in a minute" }, { status: 502 });
  }
}

export { forward as GET, forward as POST, forward as PUT, forward as DELETE };
