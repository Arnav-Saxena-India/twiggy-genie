// Uses the seeded database in DATABASE_URL and deletes the users it creates.
import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import { prisma } from "./db.js";
import { createEvalToken, getUserFromToken } from "./services/authService.js";
import { addToCart, removeItem, updateQty, viewCart } from "./services/cartService.js";
import { whyUnsafe } from "./services/dietRules.js";

// Pretend it is 12:00 IST, so the tests also pass at night when restaurants are closed.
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

test("diet and allergen rules", () => {
  const dishes = {
    jain: { name: "Idli", vegType: "veg", jainFriendly: true, allergens: [] },
    veg: { name: "Dosa", vegType: "veg", jainFriendly: false, allergens: [] },
    egg: { name: "Egg Biryani", vegType: "egg", jainFriendly: false, allergens: ["egg"] },
    nonveg: { name: "Prawn Curry", vegType: "nonveg", jainFriendly: false, allergens: ["shellfish"] },
  } as const;
  const allowed = (diet: "jain" | "veg" | "eggetarian" | "nonveg", allergens: string[] = []) =>
    Object.entries(dishes)
      .filter(([, dish]) => whyUnsafe({ diet, allergens }, { ...dish, allergens: [...dish.allergens] }) === null)
      .map(([key]) => key);

  assert.deepEqual(allowed("jain"), ["jain"]);
  assert.deepEqual(allowed("veg"), ["jain", "veg"]);
  assert.deepEqual(allowed("eggetarian"), ["jain", "veg", "egg"]);
  assert.deepEqual(allowed("nonveg"), ["jain", "veg", "egg", "nonveg"]);
  assert.deepEqual(allowed("nonveg", ["shellfish", "egg"]), ["jain", "veg"]);
});

// From the dataset: D0001 veg ₹343, D0002 nonveg, D0003 contains tree nuts (all R001). D0026 is from R002.
test("cart totals, quantity and removal", async () => {
  const user = await createUser("veg");
  await addToCart(user, "D0001", 1);
  const cart = await addToCart(user, "D0001", 1);
  assert.equal(cart.items.length, 1);
  assert.equal(cart.subtotal, 686);
  assert.equal(cart.total, 716); // plus ₹30 delivery

  const updated = await updateQty(user, cart.items[0].id, 3);
  assert.equal(updated.subtotal, 1029);

  const empty = await removeItem(user, cart.items[0].id);
  assert.deepEqual(empty, { restaurant: null, items: [], subtotal: 0, deliveryFee: 0, total: 0 });
});

test("unsafe dishes and closed restaurants are rejected", async () => {
  const user = await createUser("veg", ["tree_nut"]);
  await assert.rejects(addToCart(user, "D0002", 1), { status: 409, message: /veg diet/ });
  await assert.rejects(addToCart(user, "D0003", 1), { status: 409, message: /tree_nut/ });
  await assert.rejects(addToCart(user, "D9999", 1), { status: 404 });

  const closed = await prisma.dish.findFirstOrThrow({ where: { restaurant: { isOpen: false } } });
  await assert.rejects(addToCart(user, closed.id, 1), { status: 409, message: /closed/ });
  assert.equal((await viewCart(user)).items.length, 0);
});

test("a cart holds one restaurant, even with two requests at once", async () => {
  const user = await createUser("nonveg");
  const results = await Promise.allSettled([addToCart(user, "D0001", 1), addToCart(user, "D0026", 1)]);
  assert.deepEqual(results.map((r) => r.status).sort(), ["fulfilled", "rejected"]);

  const cart = await viewCart(user);
  assert.equal(cart.items.length, 1);
  const otherDish = cart.items[0].dishId === "D0001" ? "D0026" : "D0001";
  await assert.rejects(addToCart(user, otherDish, 1), { status: 409, message: /Your cart has dishes from/ });

  // Once the cart is empty, the other restaurant is allowed.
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
