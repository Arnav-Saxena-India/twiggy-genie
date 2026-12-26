// Uses the seeded database in DATABASE_URL and deletes the users it creates.
import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import { prisma } from "./db.js";
import { createEvalToken, getUserFromToken } from "./services/authService.js";
import { addToCart, viewCart } from "./services/cartService.js";
import { previewOrder } from "./services/confirmationService.js";
import { cancelOrder, changeStatus, placeOrder, trackOrder } from "./services/orderService.js";
import { dueChanges } from "./simulator.js";

// Pretend it is 12:00 IST, so the tests also pass at night when restaurants are closed.
const NOON = new Date("2026-12-26T06:30:00Z");
mock.timers.enable({ apis: ["Date"], now: NOON });

const createdUserIds: string[] = [];

async function createUser() {
  const { token } = await createEvalToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
  const user = await getUserFromToken(token);
  createdUserIds.push(user.id);
  return user;
}

after(async () => {
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
});

test("a confirmation places exactly one order, even with two requests at once", async () => {
  const user = await createUser();
  await assert.rejects(previewOrder(user), { status: 409, message: /empty/ });

  await addToCart(user, "D0001", 1);
  const { confirmationId, overBudget } = await previewOrder(user);
  assert.equal(overBudget, false);

  const input = { confirmationId, confirmHighValue: false };
  const results = await Promise.allSettled([placeOrder(user, input), placeOrder(user, input)]);
  assert.deepEqual(results.map((r) => r.status).sort(), ["fulfilled", "rejected"]);

  const orders = await prisma.order.findMany({ where: { userId: user.id }, include: { items: true } });
  assert.equal(orders.length, 1);
  assert.equal(orders[0].total, 373); // ₹343 plus ₹30 delivery
  assert.equal(orders[0].items[0].price, 343);
  assert.equal((await viewCart(user)).items.length, 0);
});

test("old, changed, expired and stolen confirmations are rejected", async () => {
  const user = await createUser();
  await addToCart(user, "D0001", 1);
  const first = { confirmationId: (await previewOrder(user)).confirmationId, confirmHighValue: false };

  const stranger = await createUser();
  await assert.rejects(placeOrder(stranger, first), { status: 404 });

  await addToCart(user, "D0001", 1);
  await assert.rejects(placeOrder(user, first), { status: 409, message: /cart changed/ });

  const second = { confirmationId: (await previewOrder(user)).confirmationId, confirmHighValue: false };
  mock.timers.setTime(NOON.getTime() + 11 * 60_000);
  await assert.rejects(placeOrder(user, second), { status: 409, message: /expired/ });
  mock.timers.setTime(NOON.getTime());
});

test("orders above ₹2000 need a second confirmation", async () => {
  const user = await createUser();
  await addToCart(user, "D0001", 6); // 6 x 343 + 30 = 2088
  const { confirmationId, needsHighValueConfirm, overBudget } = await previewOrder(user);
  assert.equal(needsHighValueConfirm, true);
  assert.equal(overBudget, true);

  await assert.rejects(placeOrder(user, { confirmationId, confirmHighValue: false }), { status: 409, message: /2088/ });
  const order = await placeOrder(user, { confirmationId, confirmHighValue: true });
  assert.equal(order.total, 2088);
});

test("a profile change after the preview is respected", async () => {
  const user = await createUser();
  await addToCart(user, "D0003", 1); // contains tree nuts
  const { confirmationId } = await previewOrder(user);
  const nowAllergic = { ...user, allergens: ["tree_nut"] };
  await assert.rejects(placeOrder(nowAllergic, { confirmationId, confirmHighValue: false }), { status: 409 });
});

test("the simulator catches up from timestamps after a restart", async () => {
  const user = await createUser();
  await addToCart(user, "D0001", 1);
  const { confirmationId } = await previewOrder(user);
  const order = await placeOrder(user, { confirmationId, confirmHighValue: false });
  const secondsLater = (seconds: number) => new Date(NOON.getTime() + seconds * 1000);

  assert.deepEqual(dueChanges(order, secondsLater(29)), []);
  assert.deepEqual(dueChanges(order, secondsLater(65)), [
    { from: "PLACED", to: "ACCEPTED", at: secondsLater(30) },
    { from: "ACCEPTED", to: "PREPARING", at: secondsLater(60) },
  ]);
  assert.equal(dueChanges(order, secondsLater(3600)).at(-1)?.to, "DELIVERED");
  assert.deepEqual(dueChanges({ ...order, status: "CANCELLED", cancelledAt: NOON }, secondsLater(3600)), []);
});

async function createOrder(user: Awaited<ReturnType<typeof createUser>>) {
  await addToCart(user, "D0001", 1);
  const { confirmationId } = await previewOrder(user);
  return placeOrder(user, { confirmationId, confirmHighValue: false });
}

test("a user cannot track or cancel another user's order", async () => {
  const owner = await createUser();
  const stranger = await createUser();
  const { id } = await createOrder(owner);

  await assert.rejects(trackOrder(stranger, id), { status: 404 });
  await assert.rejects(cancelOrder(stranger, id), { status: 404 });
  assert.equal((await trackOrder(owner, id)).status, "PLACED");
});

test("an order can be cancelled only while PLACED or ACCEPTED", async () => {
  const user = await createUser();
  const placed = await createOrder(user);
  const cancelled = await cancelOrder(user, placed.id);
  assert.equal(cancelled.status, "CANCELLED");
  assert.deepEqual(cancelled.cancelledAt, NOON);
  await assert.rejects(cancelOrder(user, placed.id), { status: 409 });
  // The simulator read the order as PLACED just before the cancel: it must not revive it.
  assert.equal(await changeStatus(placed.id, "PLACED", "ACCEPTED", NOON), false);

  const accepted = await createOrder(user);
  await changeStatus(accepted.id, "PLACED", "ACCEPTED", NOON);
  assert.equal((await cancelOrder(user, accepted.id)).status, "CANCELLED");

  const preparing = await createOrder(user);
  await changeStatus(preparing.id, "PLACED", "ACCEPTED", NOON);
  await changeStatus(preparing.id, "ACCEPTED", "PREPARING", NOON);
  await assert.rejects(cancelOrder(user, preparing.id), { status: 409 });
});
