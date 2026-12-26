"use client";

import { useEffect, useState } from "react";

export const STEPS = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
};
export type OrderStatus = keyof typeof STEPS | "CANCELLED";

// Order status and group order news, pushed by the API. EventSource reconnects by itself.
export function useLiveEvents() {
  const [orders, setOrders] = useState<Record<string, OrderStatus>>({});
  const [groupNews, setGroupNews] = useState<string[]>([]);

  useEffect(() => {
    const events = new EventSource("/api/backend/orders/events");
    events.onmessage = (event) => {
      const { orderId, status } = JSON.parse(event.data);
      setOrders((current) => ({ ...current, [orderId]: status }));
    };
    events.addEventListener("group", (event) => {
      const { message } = JSON.parse(event.data);
      setGroupNews((current) => [...current, message]);
    });
    return () => events.close();
  }, []);

  return { orders, groupNews };
}
