"use client";

import { type FormEvent, useState } from "react";
import { ProfileFields, readProfile } from "./ProfileFields";

export function AuthForm({ action }: { action: "login" | "signup" }) {
  const isSignup = action === "signup";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/auth/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.get("email"),
          password: form.get("password"),
          ...(isSignup && readProfile(form)),
        }),
      });
      if (res.ok) {
        window.location.href = "/";
        return;
      }
      setError((await res.json()).error);
    } catch {
      setError("You seem to be offline. Check your connection and try again");
    }
    setBusy(false);
  }

  return (
    <form className="page-form" onSubmit={submit}>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          autoComplete={isSignup ? "new-password" : "current-password"}
          minLength={isSignup ? 8 : undefined}
          required
        />
        {isSignup && <small>At least 8 characters</small>}
      </label>
      {isSignup && <ProfileFields />}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button disabled={busy}>{isSignup ? "Create account" : "Log in"}</button>
    </form>
  );
}
