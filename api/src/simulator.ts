import { prisma } from "./db.js";
import type { Order, OrderStatus } from "./generated/prisma/client.js";
import { changeStatus } from "./services/orderService.js";
import { TIMESTAMP_COLUMN } from "./services/orderStatus.js";

const TICK_MS = 5_000;

// Time spent in each status. Way faster than real life so it can be shown in a demo.
const NEXT_STEP: Partial<Record<OrderStatus, { status: OrderStatus; afterSeconds: number }>> = {
  PLACED: { status: "ACCEPTED", afterSeconds: 30 },
  ACCEPTED: { status: "PREPARING", afterSeconds: 30 },
  PREPARING: { status: "OUT_FOR_DELIVERY", afterSeconds: 60 },
  OUT_FOR_DELIVERY: { status: "DELIVERED", afterSeconds: 60 },
};

// Every status change that should have happened by now, based on the saved timestamps.
// If the server was down for a while this also returns the ones it missed.
export function dueChanges(order: Order, now: Date) {
  const changes: { from: OrderStatus; to: OrderStatus; at: Date }[] = [];
  let status = order.status;
  let since = order[TIMESTAMP_COLUMN[status]]!;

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
      if (!changed) break; // probably just got cancelled
    }
  }
}

export function startSimulator() {
  setInterval(() => {
    // just log it, the next tick will catch up
    advanceOrders(new Date()).catch((err) => console.error("Simulator failed:", err));
  }, TICK_MS);
}
