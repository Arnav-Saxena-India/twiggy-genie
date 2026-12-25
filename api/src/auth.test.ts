// Runs the real app against the database in DATABASE_URL and deletes the users it creates.
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { app } from "./app.js";
import { prisma } from "./db.js";

const server = app.listen(0);
const baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
const createdUserIds: string[] = [];

after(async () => {
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
  server.close();
});

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

test("signup, login and profile", async () => {
  const email = `test-${Date.now()}@example.com`;
  const account = { email, password: "password123", name: "Asha", address: "1 MG Road", city: "pune", diet: "veg" };

  const signup = await call("POST", "/api/auth/signup", account);
  assert.equal(signup.status, 201);
  createdUserIds.push(signup.body.user.id);
  assert.equal(signup.body.user.city, "Pune");
  assert.equal(signup.body.user.passwordHash, undefined);

  assert.equal((await call("POST", "/api/auth/signup", account)).status, 409);
  assert.equal((await call("POST", "/api/auth/login", { email, password: "wrong" })).status, 401);

  const login = await call("POST", "/api/auth/login", { email: email.toUpperCase(), password: "password123" });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.passwordHash, undefined);

  const changes = { city: "Delhi", allergens: ["Peanut"] };
  const updated = await call("PUT", "/api/me", changes, login.body.token);
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.body.user.allergens, ["peanut"]);
  assert.equal(updated.body.user.lat, 28.6139); // moved to the centre of Delhi
  assert.equal(updated.body.user.name, "Asha"); // not sent, so unchanged
});

test("eval token creates a new user with the given profile", async () => {
  const profile = { diet: "jain", allergens: ["tree_nut"], city: "Mumbai", budget: 500 };
  const first = await call("POST", "/api/eval/token", profile);
  const second = await call("POST", "/api/eval/token", profile);
  assert.deepEqual(Object.keys(first.body), ["token"]);

  const me = (await call("GET", "/api/me", undefined, first.body.token)).body.user;
  const other = (await call("GET", "/api/me", undefined, second.body.token)).body.user;
  createdUserIds.push(me.id, other.id);
  assert.notEqual(me.id, other.id);
  assert.equal(me.diet, "jain");
  assert.deepEqual(me.allergens, ["tree_nut"]);
  assert.equal(me.city, "Mumbai");
  assert.equal(me.defaultBudget, 500);

  // Most profiles in intents.json have no budget.
  const noBudget = await call("POST", "/api/eval/token", { diet: "veg", allergens: [], city: "Pune" });
  assert.equal(noBudget.status, 200);
  createdUserIds.push((await call("GET", "/api/me", undefined, noBudget.body.token)).body.user.id);
});

test("bad input and bad tokens are rejected", async () => {
  const badAllergen = { diet: "veg", allergens: ["moon dust"], city: "Pune" };
  assert.equal((await call("POST", "/api/eval/token", badAllergen)).status, 400);
  assert.equal((await call("POST", "/api/eval/token", { diet: "vegan", allergens: [], city: "Pune" })).status, 400);
  assert.equal((await call("POST", "/api/eval/token")).status, 400);
  assert.equal((await call("GET", "/api/me")).status, 401);
  assert.equal((await call("GET", "/api/me", undefined, "not-a-token")).status, 401);
});
