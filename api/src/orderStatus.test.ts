import assert from "node:assert/strict";
import { test } from "node:test";
import { OrderStatus } from "./generated/prisma/client.js";
import { assertTransition } from "./services/orderStatus.js";

test("only the listed status changes are allowed", () => {
  const allowed: string[] = [];
  for (const from of Object.values(OrderStatus)) {
    for (const to of Object.values(OrderStatus)) {
      try {
        assertTransition(from, to);
        allowed.push(`${from} > ${to}`);
      } catch {
        // Not allowed, so it must be missing from the list below.
      }
    }
  }

  assert.deepEqual(allowed, [
    "PLACED > ACCEPTED",
    "PLACED > CANCELLED",
    "ACCEPTED > PREPARING",
    "ACCEPTED > CANCELLED",
    "PREPARING > OUT_FOR_DELIVERY",
    "OUT_FOR_DELIVERY > DELIVERED",
  ]);
});
