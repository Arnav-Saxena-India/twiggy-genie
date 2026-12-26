"use client";

import { type FormEvent, useState } from "react";
import { DietFields, NameField, ProfileFields, readProfile } from "./ProfileFields";

type Props = { action: "login" | "signup" | "guest"; groupCode?: string };

const BUTTONS = { login: "Log in", signup: "Create account", guest: "Join the order" };

export function AuthForm({ action, groupCode }: Props) {
  const isSignup = action === "signup";
  const isGuest = action === "guest";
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
        body: JSON.stringify(
          isGuest
            ? {
                shareCode: groupCode,
                name: form.get("name"),
                diet: form.get("diet"),
                allergens: form.getAll("allergens"),
              }
            : { email: form.get("email"), password: form.get("password"), ...(isSignup && readProfile(form)) },
        ),
      });
      if (res.ok) {
        window.location.href = groupCode ? `/group/${encodeURIComponent(groupCode)}` : "/";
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
      {isGuest ? (
        <>
          <NameField />
          <DietFields />
        </>
      ) : (
        <>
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
        </>
      )}
      {isSignup && <ProfileFields />}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button disabled={busy}>{BUTTONS[action]}</button>
    </form>
  );
}
