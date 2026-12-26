import { EventEmitter } from "node:events";
import type { OrderStatus } from "./generated/prisma/client.js";

export type OrderEvent = { userId: string; orderId: string; status: OrderStatus };

// "Riya added Masala Dosa × 1", for the host of a group order
export type GroupEvent = { hostUserId: string; message: string };

// shortcut: only works inside one process. Use Postgres LISTEN/NOTIFY if the API runs on many servers.
const emitter = new EventEmitter();
emitter.setMaxListeners(0); // one listener per open chat, so no fixed limit

export function publishOrderEvent(event: OrderEvent) {
  emitter.emit("change", event);
}

// Returns a function that stops listening.
export function onOrderEvent(listener: (event: OrderEvent) => void) {
  emitter.on("change", listener);
  return () => emitter.off("change", listener);
}

export function publishGroupEvent(event: GroupEvent) {
  emitter.emit("group", event);
}

export function onGroupEvent(listener: (event: GroupEvent) => void) {
  emitter.on("group", listener);
  return () => emitter.off("group", listener);
}
