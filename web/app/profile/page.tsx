"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import { type Profile, ProfileFields, readProfile } from "../../components/ProfileFields";

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function request(options?: RequestInit) {
    setMessage("");
    setError("");
    try {
      const res = await fetch("/api/backend/me", options);
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      const data = await res.json();
      if (res.ok) return data.user as Profile;
      setError(data.error);
    } catch {
      setError("You seem to be offline. Check your connection and try again");
    }
  }

  useEffect(() => {
    request().then(setProfile);
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = JSON.stringify(readProfile(new FormData(event.currentTarget)));
    const saved = await request({ method: "PUT", body });
    if (saved) setMessage("Profile saved");
  }

  return (
    <main className="page">
      <h1>Your profile</h1>
      {profile && (
        <form className="page-form" onSubmit={save}>
          <ProfileFields profile={profile} />
          <button>Save profile</button>
        </form>
      )}
      {!profile && !error && <p>Loading your profile</p>}
      <p role="status">{message}</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Link href="/">Back to chat</Link>
    </main>
  );
}
