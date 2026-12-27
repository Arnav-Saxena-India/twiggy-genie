"use client";

import { rupees } from "../lib/toolSummary";
import { useApp } from "./AppProvider";
import { BillSplit } from "./BillSplit";
import { Checkout } from "./Checkout";
import { HostControls } from "./HostControls";
import { Receipt } from "./Receipt";
import { Stepper } from "./Stepper";
import { VegMark } from "./VegMark";

// The bill. In the chat it is read-only, because there Genie changes the cart and asks before ordering.
export function CartPanel({ checkout }: { checkout?: boolean }) {
  const { cart, cartFailed, busy, setQty, loadCart, orders } = useApp();
  const lastOrder = orders.at(-1);
  const empty = cart?.items.length === 0;
  const receipt = empty && lastOrder?.details && lastOrder.status !== "CANCELLED";
  const signature = cart?.items.map((item) => `${item.id}:${item.qty}`).join();

  return (
    <aside className="bill" aria-label="Your cart">
      <div className="bill-body">
        {receipt ? <Receipt order={lastOrder} /> : <h2>{cart?.restaurant?.name ?? "Your bill"}</h2>}
        {cartFailed && (
          <p role="alert">
            Could not load your cart.{" "}
            <button className="plain" onClick={loadCart}>
              Try again
            </button>
          </p>
        )}
        {empty && !receipt && <p>Nothing here yet. Add a dish or tell Genie what you feel like eating.</p>}
        {cart && !empty && (
          <>
            <ul>
              {cart.items.map((item) => (
                <li key={item.id}>
                  <VegMark type={item.vegType} />
                  <span>
                    {item.name}
                    {!checkout && ` × ${item.qty}`} {item.addedByFriend && <small>{item.addedBy.name}</small>}
                    {checkout && (
                      <Stepper name={item.name} qty={item.qty} disabled={busy} onChange={(qty) => setQty(item.id, qty)} />
                    )}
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
            {checkout && <Checkout key={signature} />}
          </>
        )}
        <HostControls refreshKey={signature} onChange={loadCart} />
      </div>
    </aside>
  );
}
