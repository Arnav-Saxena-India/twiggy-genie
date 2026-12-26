import { deleteToken } from "../../../lib/session";

export async function POST() {
  await deleteToken();
  return Response.json({ ok: true });
}
