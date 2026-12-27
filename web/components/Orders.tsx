"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorText } from "../lib/client";
import { dishPhoto } from "../lib/food";
import { rupees } from "../lib/toolSummary";
import { type OrderDetails, type OrderStatus, STEPS } from "../lib/useLiveEvents";
import { useApp } from "./AppProvider";
import { OrderTracker } from "./OrderTracker";
import { Photo } from "./Photo";

type Order = OrderDetails & {
  id: string;
  status: OrderStatus;
  placedAt: string;
  restaurant: { id: string; name: string };
};

const day = (date: string) =>
  new Date(date).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function Orders() {
  const router = useRouter();
  const { orders: live, cart, loadCart, setNotice } = useApp();
  const [orders, setOrders] = useState<Order[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ orders: Order[] }>("/orders")
      .then((data) => setOrders(data.orders))
      .catch((err) => setError(errorText(err)));
  }, [live.length]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setNotice(errorText(err));
    }
    setBusy(false);
  }

  const again = (order: Order) =>
    run(async () => {
      try {
        for (const { dishId, qty } of order.items) await api("/cart/items", "POST", { dishId, qty });
      } finally {
        await loadCart();
      }
      router.push("/cart");
    });

  const active = live.filter(({ status }) => status !== "DELIVERED" && status !== "CANCELLED");
  return (
    <main className="narrow">
      <h1>Your orders</h1>
      <OrderTracker orders={active} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!orders && !error && <p role="status">Loading your orders</p>}
      {orders?.length === 0 && (
        <div className="empty">
          <p>No orders yet. Your first one will show up here with live tracking.</p>
          <Link href="/">Find something to eat</Link>
        </div>
      )}
      <ul className="history">
        {orders?.map((order) => {
          const status = live.find(({ id }) => id === order.id)?.status ?? order.status;
          return (
            <li key={order.id}>
              <Photo src={dishPhoto(order.items[0].dish.name)} />
              <div>
                <Link href={`/restaurant/${order.restaurant.id}`}>{order.restaurant.name}</Link>
                <p>{order.items.map((item) => `${item.dish.name} × ${item.qty}`).join(", ")}</p>
                <small>
                  {day(order.placedAt)}, {status === "CANCELLED" ? "cancelled" : STEPS[status].toLowerCase()}
                </small>
              </div>
              <div className="history-side">
                <strong className="amount">{rupees(order.total)}</strong>
                {status === "PLACED" || status === "ACCEPTED" ? (
                  <button
                    className="quiet"
                    disabled={busy}
                    onClick={() => run(async () => void (await api(`/orders/${order.id}/cancel`, "POST")))}
                  >
                    Cancel
                  </button>
                ) : (
                  <button
                    className="quiet"
                    disabled={busy || Boolean(cart?.items.length)}
                    title={cart?.items.length ? "Empty your cart first" : undefined}
                    onClick={() => again(order)}
                  >
                    Order again
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
