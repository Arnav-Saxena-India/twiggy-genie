import { API_URL } from "../../../../lib/api";
import { saveToken } from "../../../../lib/session";

const PATHS: Record<string, string> = {
  login: "auth/login",
  signup: "auth/signup",
  guest: "groups/guest", // friends joining a group order
};

// Login and signup. Keeps the token in a cookie instead of sending it to the browser code.
export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const path = PATHS[action];
  if (!path) return Response.json({ error: "Not found" }, { status: 404 });

  try {
    const res = await fetch(`${API_URL}/api/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: await req.text(),
    });
    const data = await res.json();
    if (!res.ok) return Response.json({ error: data.error }, { status: res.status });
    await saveToken(data.token);
    return Response.json({ ok: true });
  } catch (err) {
    console.error(err);
    return Response.json({ error: "Can't reach the Twiggy server. Try again in a minute" }, { status: 502 });
  }
}
