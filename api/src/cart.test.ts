// Needs the seeded database. Test users are deleted at the end.
import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import { prisma } from "./db.js";
import { createEvalToken, getUserFromToken } from "./services/authService.js";
import { addToCart, removeItem, updateQty, viewCart } from "./services/cartService.js";

// fake the time as 12:00 IST, otherwise these fail at night when everything is closed
mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-26T06:30:00Z") });

const createdUserIds: string[] = [];

async function createUser(diet: "veg" | "nonveg", allergens: "tree_nut"[] = []) {
  const { token } = await createEvalToken({ diet, allergens, city: "Bengaluru" });
  const user = await getUserFromToken(token);
  createdUserIds.push(user.id);
  return user;
}

after(async () => {
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
});

// D0001 = veg ₹343, D0002 = nonveg, D0003 = has tree nuts (all from R001). D0606 is from R025.
test("cart totals, quantity and removal", async () => {
  const user = await createUser("veg");
  await addToCart(user, "D0001", 1);
  const cart = await addToCart(user, "D0001", 1);
  assert.equal(cart.items.length, 1);
  assert.equal(cart.subtotal, 686);
  assert.equal(cart.total, 716); // + ₹30 delivery

  const updated = await updateQty(user, cart.items[0].id, 3);
  assert.equal(updated.subtotal, 1029);

  const empty = await removeItem(user, cart.items[0].id);
  assert.deepEqual(empty, { restaurant: null, items: [], subtotal: 0, deliveryFee: 0, total: 0, split: [] });
});

test("unsafe dishes and closed restaurants are rejected", async () => {
  const user = await createUser("veg", ["tree_nut"]);
  await assert.rejects(addToCart(user, "D0002", 1), { status: 409, message: /veg diet/ });
  await assert.rejects(addToCart(user, "D0003", 1), { status: 409, message: /tree_nut/ });
  await assert.rejects(addToCart(user, "D9999", 1), { status: 404 });

  const closed = await prisma.dish.findFirstOrThrow({ where: { restaurant: { isOpen: false, city: "Bengaluru" } } });
  await assert.rejects(addToCart(user, closed.id, 1), { status: 409, message: /closed/ });
  assert.equal((await viewCart(user)).items.length, 0);
});

test("a cart holds one restaurant, even with two requests at once", async () => {
  const user = await createUser("nonveg");
  const results = await Promise.allSettled([addToCart(user, "D0001", 1), addToCart(user, "D0606", 1)]);
  assert.deepEqual(results.map((r) => r.status).sort(), ["fulfilled", "rejected"]);

  const cart = await viewCart(user);
  assert.equal(cart.items.length, 1);
  const otherDish = cart.items[0].dishId === "D0001" ? "D0606" : "D0001";
  await assert.rejects(addToCart(user, otherDish, 1), { status: 409, message: /Your cart has dishes from/ });

  // empty the cart and the other restaurant works
  await removeItem(user, cart.items[0].id);
  assert.equal((await addToCart(user, otherDish, 1)).items.length, 1);
});

test("a user cannot see or change another user's cart", async () => {
  const owner = await createUser("veg");
  const stranger = await createUser("veg");
  const cart = await addToCart(owner, "D0001", 1);
  const itemId = cart.items[0].id;

  assert.equal((await viewCart(stranger)).items.length, 0);
  await assert.rejects(updateQty(stranger, itemId, 5), { status: 404 });
  await assert.rejects(removeItem(stranger, itemId), { status: 404 });
  assert.deepEqual(await viewCart(owner), cart);
});
