import { prisma } from "./db.js";
import type { Order, OrderStatus } from "./generated/prisma/client.js";
import { changeStatus } from "./services/orderService.js";
import { TIMESTAMP_COLUMN } from "./services/orderStatus.js";

const TICK_MS = 5_000;

// How long an order stays in each status. Much faster than real life, so a demo can show delivery.
const NEXT_STEP: Partial<Record<OrderStatus, { status: OrderStatus; afterSeconds: number }>> = {
  PLACED: { status: "ACCEPTED", afterSeconds: 30 },
  ACCEPTED: { status: "PREPARING", afterSeconds: 30 },
  PREPARING: { status: "OUT_FOR_DELIVERY", afterSeconds: 60 },
  OUT_FOR_DELIVERY: { status: "DELIVERED", afterSeconds: 60 },
};

// Works out every status change that should have happened by now, from the saved timestamp.
// After a restart this returns the missed changes too, each with the time it was due.
export function dueChanges(order: Order, now: Date) {
  const changes: { from: OrderStatus; to: OrderStatus; at: Date }[] = [];
  let status = order.status;
  let since = order[TIMESTAMP_COLUMN[status]]!; // always set for the current status

  let next = NEXT_STEP[status];
  while (next) {
    const at = new Date(since.getTime() + next.afterSeconds * 1000);
    if (at > now) break;
    changes.push({ from: status, to: next.status, at });
    status = next.status;
    since = at;
    next = NEXT_STEP[status];
  }
  return changes;
}

export async function advanceOrders(now: Date) {
  const activeOrders = await prisma.order.findMany({
    where: { status: { notIn: ["DELIVERED", "CANCELLED"] } },
  });
  for (const order of activeOrders) {
    for (const { from, to, at } of dueChanges(order, now)) {
      const changed = await changeStatus(order.id, from, to, at);
      if (!changed) break; // for example, the user cancelled it a moment ago
    }
  }
}

export function startSimulator() {
  setInterval(() => {
    // A failed tick is only logged: the next one catches up from the timestamps.
    advanceOrders(new Date()).catch((err) => console.error("Simulator failed:", err));
  }, TICK_MS);
}
