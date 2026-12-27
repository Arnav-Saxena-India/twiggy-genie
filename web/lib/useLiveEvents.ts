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
export type OrderDetails = {
  restaurant: { name: string };
  items: { dishId: string; qty: number; price: number; dish: { name: string } }[];
  total: number;
};
export type LiveOrder = { id: string; status: OrderStatus; details?: OrderDetails };

// Order status and group order news, pushed by the API. EventSource reconnects by itself.
export function useLiveEvents() {
  const [statuses, setStatuses] = useState<Record<string, OrderStatus>>({});
  const [details, setDetails] = useState<Record<string, OrderDetails>>({});
  const [groupNews, setGroupNews] = useState<string[]>([]);

  useEffect(() => {
    const asked = new Set<string>();
    // the events only have the status, what was ordered never changes so it's loaded once
    async function loadDetails(orderId: string) {
      if (asked.has(orderId)) return;
      asked.add(orderId);
      try {
        const res = await fetch(`/api/backend/orders/${orderId}`);
        if (!res.ok) throw new Error("Could not load the order");
        const { order } = await res.json();
        setDetails((current) => ({ ...current, [orderId]: order }));
      } catch {
        asked.delete(orderId); // try again on the next status
      }
    }

    const events = new EventSource("/api/backend/orders/events");
    events.onmessage = (event) => {
      const { orderId, status } = JSON.parse(event.data);
      setStatuses((current) => ({ ...current, [orderId]: status }));
      loadDetails(orderId);
    };
    events.addEventListener("group", (event) => {
      const { message } = JSON.parse(event.data);
      setGroupNews((current) => [...current, message]);
    });
    return () => events.close();
  }, []);

  const orders: LiveOrder[] = Object.entries(statuses).map(([id, status]) => ({ id, status, details: details[id] }));
  return { orders, groupNews };
}
