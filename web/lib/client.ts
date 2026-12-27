// Calls our API from the browser, through /api/backend. Throws an Error with a message for the user.
export async function api<T>(path: string, method = "GET", body?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/backend${path}`, { method, body: body && JSON.stringify(body) });
  } catch {
    throw new Error("You seem to be offline. Check your connection and try again");
  }
  if (res.status === 401) window.location.href = "/login";
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? "Something went wrong. Try again");
  return data;
}

export const errorText = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong. Try again");
