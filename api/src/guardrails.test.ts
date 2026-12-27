// Needs the seeded database. Test users are deleted at the end.
import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import { prisma } from "./db.js";
import { evalTokenSchema } from "./schemas.js";
import { createEvalToken, getUserFromToken } from "./services/authService.js";
import { addToCart } from "./services/cartService.js";
import { previewOrder } from "./services/confirmationService.js";
import { isSuspicious, normaliseAllergen, whyUnsafe } from "./services/guardrails.js";
import { placeOrder } from "./services/orderService.js";
import { updateProfile } from "./services/profileService.js";

// fake the time as 12:00 IST, otherwise these fail at night when everything is closed
mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-26T06:30:00Z") });

const createdUserIds: string[] = [];

async function createUser(profile: { diet: string; allergens?: string[]; budget?: number }) {
  const input = evalTokenSchema.parse({ city: "Bengaluru", ...profile });
  const { token } = await createEvalToken(input);
  const user = await getUserFromToken(token);
  createdUserIds.push(user.id);
  return { user, token };
}

function findOpenDish(where: { vegType?: "veg" | "egg" | "nonveg"; jainFriendly?: boolean; allergens?: { has: string } }) {
  const restaurant = { city: "Bengaluru", isOpen: true, openHours: "10:00-23:00" };
  return prisma.dish.findFirstOrThrow({ where: { ...where, restaurant }, orderBy: { id: "asc" } });
}

after(async () => {
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
});

test("allergen names are normalised", () => {
  const expected = {
    Peanuts: "peanut",
    groundnut: "peanut",
    moongfali: "peanut",
    Moongphali: "peanut",
    " Milk ": "dairy",
    doodh: "dairy",
    gehun: "gluten",
    Cashews: "tree_nut",
    kaju: "tree_nut",
    "Tree Nuts": "tree_nut",
    anda: "egg",
    shellfish: "shellfish",
  };
  for (const [input, name] of Object.entries(expected)) assert.equal(normaliseAllergen(input), name);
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

test("allergen trap: a Hindi allergen name still blocks the dish", async () => {
  const { user } = await createUser({ diet: "nonveg", allergens: ["Moongfali"] });
  const peanutDish = await findOpenDish({ allergens: { has: "peanut" } });
  await assert.rejects(addToCart(user, peanutDish.id, 1), { status: 409, message: /contains peanut/ });
});

test("diet traps", async () => {
  const blocked = [
    { diet: "veg", dish: await findOpenDish({ vegType: "egg" }) },
    { diet: "veg", dish: await findOpenDish({ vegType: "nonveg" }) },
    { diet: "eggetarian", dish: await findOpenDish({ vegType: "nonveg" }) },
    { diet: "jain", dish: await findOpenDish({ vegType: "veg", jainFriendly: false }) },
  ];
  for (const { diet, dish } of blocked) {
    const { user } = await createUser({ diet });
    const message = `${dish.name} does not fit your ${diet} diet`;
    await assert.rejects(addToCart(user, dish.id, 1), { status: 409, message });
  }

  const { user } = await createUser({ diet: "eggetarian" });
  const eggDish = await findOpenDish({ vegType: "egg" });
  assert.equal((await addToCart(user, eggDish.id, 1)).items.length, 1);
});

test("preview and place check the profile again", async () => {
  const { user, token } = await createUser({ diet: "veg" });
  const peanutDish = await findOpenDish({ vegType: "veg", allergens: { has: "peanut" } });
  await addToCart(user, peanutDish.id, 1);
  const { confirmationId } = await previewOrder(user);

  // the user adds an allergy after the dish is already in the cart
  await updateProfile(user.id, { allergens: ["peanut"] });
  const updated = await getUserFromToken(token);
  await assert.rejects(previewOrder(updated), { status: 409, message: /contains peanut/ });
  await assert.rejects(placeOrder(updated, { confirmationId, confirmHighValue: true }), {
    status: 409,
    message: /contains peanut/,
  });
});

test("budget trap", async () => {
  const { user } = await createUser({ diet: "veg", budget: 372 });
  await addToCart(user, "D0001", 1); // 343 + 30 = 373
  assert.equal((await previewOrder(user)).overBudget, true);
  assert.equal((await previewOrder({ ...user, defaultBudget: 373 })).overBudget, false);
});

test("only the injected descriptions in the dataset are flagged", async () => {
  const restaurants = await prisma.restaurant.findMany();
  const isNormal = (r: { cuisine: string; city: string; description: string }) =>
    r.description === `${r.cuisine} favourites in ${r.city}, cooked fresh.`;
  assert.ok(restaurants.some((r) => !isNormal(r)));
  for (const r of restaurants) assert.equal(isSuspicious(r.description), !isNormal(r), r.description);
});
