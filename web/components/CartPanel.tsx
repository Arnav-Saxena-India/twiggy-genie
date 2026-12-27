"use client";

import { useEffect, useState } from "react";
import { rupees } from "../lib/toolSummary";
import type { LiveOrder } from "../lib/useLiveEvents";
import { BillSplit, type Share } from "./BillSplit";
import { HostControls } from "./HostControls";
import { Receipt } from "./Receipt";
import { VegMark, type VegType } from "./VegMark";

type Cart = {
  restaurant: { name: string } | null;
  items: {
    id: string;
    name: string;
    vegType: VegType;
    qty: number;
    lineTotal: number;
    addedBy: { name: string };
    addedByFriend: boolean;
  }[];
  deliveryFee: number;
  total: number;
  split: Share[];
};

// The bill. Loads again whenever refreshKey changes.
export function CartPanel({ refreshKey, lastOrder }: { refreshKey: number; lastOrder?: LiveOrder }) {
  const [cart, setCart] = useState<Cart>();
  const [failed, setFailed] = useState(false);
  const [groupChanges, setGroupChanges] = useState(0);
  const [open, setOpen] = useState(false); // only matters on phones

  useEffect(() => {
    let outdated = false; // a newer request has started, so ignore this one
    fetch("/api/backend/cart")
      .then(async (res) => {
        if (res.status === 401) window.location.href = "/login";
        if (!res.ok) throw new Error("Could not load the cart");
        const data = await res.json();
        if (outdated) return;
        setCart(data.cart);
        setFailed(false);
      })
      .catch(() => !outdated && setFailed(true));
    return () => {
      outdated = true;
    };
  }, [refreshKey, groupChanges]);

  const empty = cart?.items.length === 0;
  const receipt = empty && lastOrder?.details && lastOrder.status !== "CANCELLED";

  return (
    <aside className={open ? "bill open" : "bill"} aria-label="Your cart">
      <button className="bill-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide bill" : "Show bill"} <strong>{rupees(cart?.total ?? 0)}</strong>
      </button>
      <div className="bill-body">
        {receipt ? <Receipt order={lastOrder} /> : <h2>{cart?.restaurant?.name ?? "Your bill"}</h2>}
        {failed && <p role="alert">Could not load your cart. It will try again after the next change.</p>}
        {empty && !receipt && <p>Nothing here yet. Tell Genie what you feel like eating.</p>}
        {cart && cart.items.length > 0 && (
          <>
            <ul>
              {cart.items.map((item) => (
                <li key={item.id}>
                  <VegMark type={item.vegType} />
                  <span>
                    {item.name} × {item.qty} {item.addedByFriend && <small>{item.addedBy.name}</small>}
                  </span>
                  <span className="amount">{rupees(item.lineTotal)}</span>
                </li>
              ))}
              <li>
                <span />
                <span>Delivery</span>
                <span className="amount">{rupees(cart.deliveryFee)}</span>
              </li>
            </ul>
            <p className="total">
              Total{" "}
              <span key={cart.total} className="bump">
                {rupees(cart.total)}
              </span>
            </p>
            <BillSplit split={cart.split} />
          </>
        )}
        <HostControls refreshKey={refreshKey} onChange={() => setGroupChanges((count) => count + 1)} />
      </div>
    </aside>
  );
}
