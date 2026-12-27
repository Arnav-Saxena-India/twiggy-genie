"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { useApp } from "../../../components/AppProvider";
import { Icon } from "../../../components/Icon";
import { type Profile, ProfileFields, readProfile } from "../../../components/ProfileFields";
import { ThemeToggle } from "../../../components/ThemeToggle";
import { api, errorText } from "../../../lib/client";

export default function ProfilePage() {
  const { profile, setProfile } = useApp();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = readProfile(new FormData(event.currentTarget));
    setBusy(true);
    setMessage("");
    setError("");
    try {
      setProfile((await api<{ user: Profile }>("/me", "PUT", body)).user);
      setMessage("Profile saved");
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  }

  async function logOut() {
    await fetch("/api/logout", { method: "POST" });
    window.location.href = "/login";
  }

  if (!profile) {
    return (
      <main className="narrow">
        <p role="status">Loading your profile</p>
      </main>
    );
  }
  return (
    <main className="profile">
      <aside>
        <span className="initial" aria-hidden="true">
          {profile.name[0].toUpperCase()}
        </span>
        <h1>{profile.name}</h1>
        <p>{profile.email}</p>
        <nav aria-label="Account">
          <Link href="/orders">
            <Icon name="orders" /> Your orders
          </Link>
          <Link href="/cart">
            <Icon name="bag" /> Your cart
          </Link>
        </nav>
        <ThemeToggle />
        <button className="plain" onClick={logOut}>
          Log out
        </button>
      </aside>
      <form className="page-form" onSubmit={save} onChange={() => setMessage("")}>
        <ProfileFields profile={profile} />
        <div className="save">
          <button disabled={busy}>Save profile</button>
          <span role="status">{message}</span>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
    </main>
  );
}
