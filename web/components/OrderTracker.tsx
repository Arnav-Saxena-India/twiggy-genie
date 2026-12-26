"use client";

import { useEffect, useState } from "react";

const STEPS = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
};
type Status = keyof typeof STEPS | "CANCELLED";

// Live status of recent orders, pushed by the API. EventSource reconnects by itself.
export function OrderTracker() {
  const [orders, setOrders] = useState<Record<string, Status>>({});

  useEffect(() => {
    const events = new EventSource("/api/backend/orders/events");
    events.onmessage = (event) => {
      const { orderId, status } = JSON.parse(event.data);
      setOrders((current) => ({ ...current, [orderId]: status }));
    };
    return () => events.close();
  }, []);

  const statuses = Object.keys(STEPS);
  return (
    <div role="status">
      {Object.entries(orders).map(([id, status]) => (
        <div key={id} className="tracker">
          <strong>Order {id.slice(0, 4)}</strong>
          {status === "CANCELLED" ? (
            <p>Cancelled</p>
          ) : (
            <ol>
              {Object.entries(STEPS).map(([step, label], index) => (
                <li
                  key={step}
                  className={index <= statuses.indexOf(status) ? "done" : undefined}
                  aria-current={step === status ? "step" : undefined}
                >
                  {label}
                </li>
              ))}
            </ol>
          )}
        </div>
      ))}
    </div>
  );
}
