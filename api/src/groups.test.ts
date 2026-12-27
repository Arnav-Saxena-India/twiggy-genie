// Needs the seeded database. Test users are deleted at the end.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { after, mock, test } from "node:test";
import { app } from "./app.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { toCartOutput } from "./mcp/outputs.js";
import { evalTokenSchema } from "./schemas.js";
import { createEvalToken, getUserFromToken, login, signup } from "./services/authService.js";
import { addToCart, removeDish, updateQty, viewCart } from "./services/cartService.js";
import { previewOrder } from "./services/confirmationService.js";
import {
  addGroupItem,
  endGroup,
  getHostGroup,
  removeGroupItem,
  setGroupLocked,
  signupGuest,
  startGroup,
  viewGroup,
} from "./services/groupService.js";
import { placeOrder } from "./services/orderService.js";

// fake the time as 12:00 IST, otherwise these fail at night when everything is closed
const NOON = new Date("2026-12-26T06:30:00Z");
mock.timers.enable({ apis: ["Date"], now: NOON });
config.ENABLE_GROUP = true;

const server = app.listen(0);
const baseUrl = `http://localhost:${(server.address() as AddressInfo).port}/api`;
const createdUserIds: string[] = [];

async function createUser(name: string, profile: { diet?: string; allergens?: string[]; city?: string } = {}) {
  const { token } = await createEvalToken(evalTokenSchema.parse({ diet: "veg", city: "Bengaluru", ...profile }));
  const { id } = await getUserFromToken(token);
  createdUserIds.push(id);
  await prisma.user.update({ where: { id }, data: { name } });
  return { user: await getUserFromToken(token), token };
}

// D0001 = veg ₹343, D0002 = nonveg, D0003 = has tree nuts (all from R001). D0606 is from R025.
async function createGroup() {
  const { user: host, token } = await createUser("Host");
  await addToCart(host, "D0001", 1);
  const { shareCode } = await startGroup(host);
  return { host, token, shareCode };
}

after(async () => {
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
  server.close();
});

test("friends add to the host's cart, and the bill is split", async () => {
  const { host, shareCode } = await createGroup();
  assert.equal(shareCode.length, 32);
  assert.equal((await startGroup(host)).shareCode, shareCode); // starting twice gives the same group

  const { user: riya } = await createUser("Riya");
  const { user: sam } = await createUser("Sam", { diet: "nonveg" });
  await addGroupItem(riya, shareCode, "D0001", 1); // same dish as the host, but a separate item
  await addGroupItem(sam, shareCode, "D0002", 2);

  const cart = await viewCart(host);
  assert.deepEqual(cart.items.map((item) => item.addedBy.name).sort(), ["Host", "Riya", "Sam"]);
  assert.equal(cart.split.length, 3);
  assert.equal(cart.split.reduce((sum, person) => sum + person.total, 0), cart.total);
  assert.deepEqual(cart.split.find((p) => p.name === "Riya"), { name: "Riya", subtotal: 343, delivery: 10, total: 353 });

  // the model only hears that it was a friend, not the name they typed
  const forModel = toCartOutput(cart);
  assert.doesNotMatch(JSON.stringify(forModel), /Riya|Sam/);
  assert.equal(forModel.items.filter((item) => item.added_by_friend).length, 2);

  // their own carts are not touched
  assert.equal((await viewCart(riya)).items.length, 0);
});

test("the host's city counts in a group order, not the friend's", async () => {
  const { host, shareCode } = await createGroup(); // Bengaluru
  const { user: meera } = await createUser("Meera", { city: "Mumbai" });
  await addGroupItem(meera, shareCode, "D0001", 1);
  assert.equal((await previewOrder(host)).cart.items.length, 2);

  // D0027 is from Mumbai, where Meera lives, but the food goes to the host
  const wrongCity = { status: 409, message: /delivers only in Mumbai, and you're in Bengaluru/ };
  await assert.rejects(addGroupItem(meera, shareCode, "D0027", 1), wrongCity);

  // the host moves, so nothing in the cart can be delivered anymore
  const moved = await prisma.user.update({ where: { id: host.id }, data: { city: "Mumbai" } });
  await assert.rejects(previewOrder(moved), { status: 409, message: /delivers only in Bengaluru/ });
});

test("each item follows the rules of whoever added it", async () => {
  const { host, shareCode } = await createGroup(); // the host is veg
  const { user: sam } = await createUser("Sam", { diet: "nonveg", allergens: ["kaju"] });
  await assert.rejects(addGroupItem(sam, shareCode, "D0003", 1), { status: 409, message: /tree_nut/ });
  await addGroupItem(sam, shareCode, "D0002", 1);
  await assert.rejects(addToCart(host, "D0002", 1), { status: 409, message: /veg diet/ });
  assert.equal((await previewOrder(host)).cart.items.length, 2); // Sam's chicken is fine

  // Sam turns vegetarian before the order is placed
  const { confirmationId } = await previewOrder(host);
  await prisma.user.update({ where: { id: sam.id }, data: { diet: "veg" } });
  const problem = { status: 409, message: /friend who added it/ };
  await assert.rejects(placeOrder(host, { confirmationId, confirmHighValue: false }), problem);
  await assert.rejects(previewOrder(host), problem);
});

test("a group stays with one restaurant, even when the cart is empty", async () => {
  const { host, shareCode } = await createGroup();
  const { user: riya } = await createUser("Riya");
  await removeDish(host, "D0001");
  const wrongPlace = { status: 409, message: /This group order is from/ };
  await assert.rejects(addGroupItem(riya, shareCode, "D0606", 1), wrongPlace);
  await assert.rejects(addToCart(host, "D0606", 1), wrongPlace);
  await addGroupItem(riya, shareCode, "D0001", 1);

  await endGroup(host);
  assert.equal((await viewCart(host)).items.length, 0); // Riya's item left with the group
  await addToCart(host, "D0606", 1);
  await assert.rejects(viewGroup(riya, shareCode), { status: 404 });
});

test("logging in clears the cart and group of the demo users, and of nobody else", async () => {
  const withGroup = async (email: string) => {
    const { token } = await login({ email, password: "genie-demo" });
    const user = await getUserFromToken(token);
    await addToCart(user, "D0001", 1);
    await startGroup(user);
    await login({ email, password: "genie-demo" });
    return { items: (await viewCart(user)).items.length, group: await getHostGroup(user) };
  };
  assert.deepEqual(await withGroup("veg@example.com"), { items: 0, group: null });

  const email = `test-${randomUUID()}@example.com`;
  const profile = { name: "Asha", address: "1 MG Road", city: "Bengaluru", diet: "veg" } as const;
  const { user } = await signup({ ...profile, allergens: [], email, password: "genie-demo" });
  createdUserIds.push(user.id);
  const own = await withGroup(email);
  assert.equal(own.items, 1);
  assert.ok(own.group);
});

test("friends can only remove their own items", async () => {
  const { host, shareCode } = await createGroup();
  const { user: riya } = await createUser("Riya");
  const hostItem = (await viewCart(host)).items[0].id;
  await assert.rejects(removeGroupItem(riya, shareCode, hostItem), { status: 404 });
  await assert.rejects(updateQty(riya, hostItem, 5), { status: 404 });

  const { items } = await addGroupItem(riya, shareCode, "D0001", 1);
  const mine = items.find((item) => item.mine)!;
  await removeDish(host, "D0001"); // takes the host's own one, not Riya's
  assert.deepEqual((await viewCart(host)).items.map((item) => item.id), [mine.id]);
  assert.deepEqual((await removeGroupItem(riya, shareCode, mine.id)).items, []);
});

test("a change after the preview breaks the confirmation, and a lock stops friends", async () => {
  const { host, shareCode } = await createGroup();
  const { user: riya } = await createUser("Riya");
  const old = await previewOrder(host);
  await addGroupItem(riya, shareCode, "D0001", 1);
  const changed = { status: 409, message: /cart changed/ };
  await assert.rejects(placeOrder(host, { confirmationId: old.confirmationId, confirmHighValue: false }), changed);

  await setGroupLocked(host, true);
  const { items } = await viewGroup(riya, shareCode);
  await assert.rejects(addGroupItem(riya, shareCode, "D0001", 1), { status: 409, message: /locked/ });
  await assert.rejects(removeGroupItem(riya, shareCode, items.find((i) => i.mine)!.id), { status: 409 });
  await assert.rejects(setGroupLocked(riya, false), { status: 404 }); // only the host

  // friends have nothing to preview or place
  await assert.rejects(previewOrder(riya), { status: 409, message: /empty/ });
  const { confirmationId, cart } = await previewOrder(host);
  await assert.rejects(placeOrder(riya, { confirmationId, confirmHighValue: false }), { status: 404 });

  const order = await placeOrder(host, { confirmationId, confirmHighValue: false });
  assert.equal(order.userId, host.id);
  const placed = await viewGroup(riya, shareCode);
  assert.equal(placed.status, "PLACED");
  assert.deepEqual(placed.split, cart.split); // friends can still see what they owe
  await assert.rejects(addGroupItem(riya, shareCode, "D0001", 1), { status: 409 });
});

test("adding and locking at the same time never adds to a locked group", async () => {
  const { host, shareCode } = await createGroup();
  const { user: riya } = await createUser("Riya");
  const [added] = await Promise.allSettled([
    addGroupItem(riya, shareCode, "D0001", 1),
    setGroupLocked(host, true).then(() => previewOrder(host)).then(({ confirmationId }) =>
      placeOrder(host, { confirmationId, confirmHighValue: false }),
    ),
  ]);
  const left = (await viewCart(host)).items.length;
  const { split } = await viewGroup(riya, shareCode);
  assert.equal(left, 0);
  assert.equal(split.length, added.status === "fulfilled" ? 2 : 1);
});

test("links expire", async (t) => {
  const { host, shareCode } = await createGroup();
  const { user: riya } = await createUser("Riya");
  mock.timers.setTime(NOON.getTime() + 2 * 60 * 60_000 + 1);
  t.after(() => mock.timers.setTime(NOON.getTime()));
  await assert.rejects(viewGroup(riya, shareCode), { status: 404 });
  await assert.rejects(addGroupItem(riya, shareCode, "D0001", 1), { status: 404 });
  await assert.rejects(signupGuest({ shareCode, name: "Late", diet: "veg", allergens: [] }), { status: 404 });
  assert.notEqual((await startGroup(host)).shareCode, shareCode);
});

test("a guest joins over HTTP and the host hears about it", async () => {
  const { token, shareCode } = await createGroup();
  const call = async (path: string, auth = "", body?: object) => {
    const headers = { "Content-Type": "application/json", Authorization: `Bearer ${auth}` };
    const res = await fetch(baseUrl + path, { method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  };
  const guest = await call("/groups/guest", "", { shareCode, name: "Riya", diet: "veg", allergens: ["kaju"] });
  assert.equal(guest.status, 201);
  createdUserIds.push((await getUserFromToken(guest.data.token)).id);

  const events = await fetch(`${baseUrl}/orders/events`, { headers: { Authorization: `Bearer ${token}` } });
  const reader = events.body!.pipeThrough(new TextDecoderStream()).getReader();
  assert.equal((await call(`/groups/${shareCode}/items`, guest.data.token, { dishId: "D0003" })).status, 409);
  const { data } = await call(`/groups/${shareCode}/items`, guest.data.token, { dishId: "D0001" });
  assert.equal(data.group.split.length, 2);
  assert.doesNotMatch(JSON.stringify(data), /passwordHash|email|allergens/);
  const name = data.group.menu.find((dish: { id: string }) => dish.id === "D0001").name;
  assert.equal((await reader.read()).value, `event: group\ndata: {"message":"Riya added ${name} × 1"}\n\n`);
  await reader.cancel();

  assert.equal((await call(`/groups/${shareCode}`)).status, 401);
  assert.equal((await call(`/groups/${"x".repeat(32)}`, token)).status, 404);
  config.ENABLE_GROUP = false;
  assert.equal((await call(`/groups/${shareCode}`, token)).status, 404);
  config.ENABLE_GROUP = true;
});
