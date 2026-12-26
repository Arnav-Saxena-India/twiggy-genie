import { cookies } from "next/headers";

export const API_URL = process.env.API_URL ?? "http://localhost:4000";

const COOKIE = "token";

export async function getToken() {
  return (await cookies()).get(COOKIE)?.value;
}

// httpOnly, so scripts in the browser can't read the token
export async function saveToken(token: string) {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 7 * 24 * 60 * 60, // same as the token itself
  });
}

export async function deleteToken() {
  (await cookies()).delete(COOKIE);
}
