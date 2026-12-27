"use client";

import { useEffect, useState } from "react";

type Group = { shareCode: string; status: "OPEN" | "LOCKED"; expiresAt: string };

// The host's side of a group order: share the link, lock it, end it.
export function HostControls({ refreshKey, onChange }: { refreshKey?: string; onChange: () => void }) {
  const [group, setGroup] = useState<Group | null>();
  const [message, setMessage] = useState("");

  // group stays undefined if group orders are switched off (the API answers with a 404)
  useEffect(() => {
    fetch("/api/backend/groups/mine")
      .then(async (res) => res.ok && setGroup((await res.json()).group))
      .catch(() => {}); // the bill already says when it can't load
  }, [refreshKey]);

  async function change(method: string, path: string, body?: object) {
    setMessage("");
    try {
      const res = await fetch(`/api/backend/groups${path}`, { method, body: body && JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) return setMessage(data.error);
      setGroup(data.group);
      onChange();
    } catch {
      setMessage("You seem to be offline. Check your connection and try again");
    }
  }

  if (group === undefined) return null;
  if (group === null) {
    return (
      <section className="host">
        <button onClick={() => change("POST", "")}>Order with friends</button>
        <p role="status">{message}</p>
      </section>
    );
  }

  const link = `${window.location.origin}/group/${group.shareCode}`;
  const locked = group.status === "LOCKED";
  const endsAt = new Date(group.expiresAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Link copied");
    } catch {
      setMessage("Couldn't copy, select the link instead");
    }
  }

  return (
    <section className="host">
      <h3>Group order</h3>
      <p>{locked ? "Locked. Friends can't change anything now." : `Friends can add dishes until ${endsAt}.`}</p>
      <input readOnly aria-label="Link for friends" value={link} onFocus={(event) => event.target.select()} />
      <div>
        <button onClick={copy}>Copy link</button>
        <button onClick={() => change("PUT", "/mine", { locked: !locked })}>{locked ? "Unlock" : "Lock"}</button>
        <button
          className="plain"
          onClick={() => window.confirm("End the group order and remove your friends' dishes?") && change("DELETE", "/mine")}
        >
          End
        </button>
      </div>
      <p role="status">{message}</p>
    </section>
  );
}
