"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { rupees } from "../lib/toolSummary";
import { BillSplit, type Share } from "./BillSplit";
import { VegMark, type VegType } from "./VegMark";

type Group = {
  status: "OPEN" | "LOCKED" | "PLACED";
  hostName: string;
  restaurant: { name: string; isOpen: boolean };
  items: { id: string; name: string; vegType: VegType; qty: number; lineTotal: number; addedBy: string; mine: boolean }[];
  split: Share[];
  menu: { id: string; name: string; vegType: VegType; price: number; problem: string | null }[];
};

const STATUS_TEXT = {
  OPEN: "Add what you want. The host places the order for everyone.",
  LOCKED: "The host has locked the order, so it can't be changed now.",
  PLACED: "The order is placed!",
};

// What friends see when they open the link.
export function GroupOrder({ code }: { code: string }) {
  const [group, setGroup] = useState<Group>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function request(path = "", options?: RequestInit) {
    try {
      const res = await fetch(`/api/backend/groups/${code}${path}`, options);
      if (res.status === 401) {
        window.location.href = `/login?group=${code}`;
        return;
      }
      const data = await res.json();
      if (res.ok) setGroup(data.group);
      setError(res.ok ? "" : data.error);
    } catch {
      setError("You seem to be offline. Check your connection and try again");
    }
  }

  async function change(path: string, options: RequestInit) {
    setBusy(true);
    await request(path, options);
    setBusy(false);
  }

  // what the others add shows up within 10 seconds
  useEffect(() => {
    request();
    const timer = setInterval(() => document.visibilityState === "visible" && request(), 10_000);
    return () => clearInterval(timer);
  }, []);

  const canChange = group?.status === "OPEN" && !busy;
  return (
    <main className="page group">
      <h1>{group ? `${group.hostName}'s group order` : "Group order"}</h1>
      {!group && !error && <p>Loading the order</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {group && (
        <>
          <p role="status">{STATUS_TEXT[group.status]}</p>
          {(group.items.length > 0 || group.split.length > 0) && (
            <div className="bill-body">
              <h2>{group.restaurant.name}</h2>
              <ul>
                {group.items.map((item) => (
                  <li key={item.id}>
                    <VegMark type={item.vegType} />
                    <span>
                      {item.name} × {item.qty} <small>{item.mine ? "You" : item.addedBy}</small>
                      {item.mine && group.status === "OPEN" && (
                        <button
                          className="plain"
                          disabled={!canChange}
                          aria-label={`Remove ${item.name}`}
                          onClick={() => change(`/items/${item.id}`, { method: "DELETE" })}
                        >
                          Remove
                        </button>
                      )}
                    </span>
                    <span className="amount">{rupees(item.lineTotal)}</span>
                  </li>
                ))}
              </ul>
              <BillSplit split={group.split} />
            </div>
          )}
          {group.status === "OPEN" && (
            <>
              <h2>Menu at {group.restaurant.name}</h2>
              <p>
                Dishes are checked against your own diet and allergies. <Link href="/profile">Change them</Link>
              </p>
              <ul className="menu">
                {group.menu.map((dish) => (
                  <li key={dish.id}>
                    <VegMark type={dish.vegType} />
                    <span>
                      {dish.name} <small>{dish.problem ?? rupees(dish.price)}</small>
                    </span>
                    <button
                      disabled={!canChange || dish.problem !== null}
                      aria-label={`Add ${dish.name}, ${rupees(dish.price)}`}
                      onClick={() =>
                        change("/items", { method: "POST", body: JSON.stringify({ dishId: dish.id, qty: 1 }) })
                      }
                    >
                      Add
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </main>
  );
}
