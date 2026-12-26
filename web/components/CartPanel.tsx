"use client";

import { useEffect, useState } from "react";
import { rupees } from "../lib/toolSummary";

type Cart = {
  restaurant: { name: string } | null;
  items: { id: string; name: string; vegType: "veg" | "egg" | "nonveg"; qty: number; lineTotal: number }[];
  deliveryFee: number;
  total: number;
};

const MARKS = { veg: "Veg", egg: "Contains egg", nonveg: "Non-veg" };

// The bill. Loads again whenever refreshKey changes.
export function CartPanel({ refreshKey }: { refreshKey: number }) {
  const [cart, setCart] = useState<Cart>();
  const [failed, setFailed] = useState(false);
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
  }, [refreshKey]);

  return (
    <aside className={open ? "bill open" : "bill"} aria-label="Your cart">
      <button className="bill-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide bill" : "Show bill"} <strong>{rupees(cart?.total ?? 0)}</strong>
      </button>
      <div className="bill-body">
        <h2>{cart?.restaurant?.name ?? "Your bill"}</h2>
        {failed && <p role="alert">Could not load your cart. It will try again after the next change.</p>}
        {cart && cart.items.length === 0 && <p>Nothing here yet. Tell Genie what you feel like eating.</p>}
        {cart && cart.items.length > 0 && (
          <>
            <ul>
              {cart.items.map((item) => (
                <li key={item.id}>
                  <span className={`mark ${item.vegType}`} role="img" aria-label={MARKS[item.vegType]} />
                  <span>
                    {item.name} × {item.qty}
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
              Total <span>{rupees(cart.total)}</span>
            </p>
          </>
        )}
      </div>
    </aside>
  );
}
