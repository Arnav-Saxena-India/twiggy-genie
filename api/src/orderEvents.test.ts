// Needs the seeded database. Test users are deleted at the end.
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, mock, test } from "node:test";
import { app } from "./app.js";
import { prisma } from "./db.js";
import { createEvalToken, getUserFromToken } from "./services/authService.js";
import { addToCart } from "./services/cartService.js";
import { previewOrder } from "./services/confirmationService.js";
import { cancelOrder, placeOrder } from "./services/orderService.js";

// fake the time as 12:00 IST, otherwise these fail at night when everything is closed
mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-26T06:30:00Z") });

const server = app.listen(0);
const apiUrl = `http://localhost:${(server.address() as AddressInfo).port}/api`;
const eventsUrl = `${apiUrl}/orders/events`;
const createdUserIds: string[] = [];

async function createUser() {
  const { token } = await createEvalToken({ diet: "veg", allergens: [], city: "Bengaluru" });
  const user = await getUserFromToken(token);
  createdUserIds.push(user.id);
  return { user, token };
}

async function order(user: Awaited<ReturnType<typeof createUser>>["user"]) {
  await addToCart(user, "D0001", 1);
  const { confirmationId } = await previewOrder(user);
  return placeOrder(user, { confirmationId, confirmHighValue: false });
}

// Opens the stream and returns a function that reads the next event.
async function openStream(token: string) {
  const res = await fetch(eventsUrl, { headers: { Authorization: `Bearer ${token}` } });
  assert.match(res.headers.get("content-type")!, /text\/event-stream/);
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  return {
    async next() {
      while (!buffer.includes("\n\n")) buffer += (await reader.read()).value ?? "";
      const [event, ...rest] = buffer.split("\n\n");
      buffer = rest.join("\n\n");
      return JSON.parse(event.replace("data: ", ""));
    },
    close: () => reader.cancel(),
  };
}

after(async () => {
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
  server.close();
});

test("the stream sends the current status, then changes, only for your own orders", async () => {
  const { user, token } = await createUser();
  const { user: stranger } = await createUser();
  const first = await order(user);

  const stream = await openStream(token);
  assert.deepEqual(await stream.next(), { orderId: first.id, status: "PLACED" });

  await order(stranger); // must not show up
  await cancelOrder(user, first.id);
  assert.deepEqual(await stream.next(), { orderId: first.id, status: "CANCELLED" });
  await stream.close();
});

test("the stream needs a token", async () => {
  assert.equal((await fetch(eventsUrl)).status, 401);
});

test("order history has your own orders, newest first", async () => {
  const { user, token } = await createUser();
  const { user: stranger } = await createUser();
  await order(stranger);
  const first = await order(user);
  mock.timers.tick(1000);
  const second = await order(user);

  const res = await fetch(`${apiUrl}/orders`, { headers: { Authorization: `Bearer ${token}` } });
  const { orders } = await res.json();
  assert.deepEqual(orders.map((o: { id: string }) => o.id), [second.id, first.id]);
  assert.equal(orders[0].items[0].dish.name, "Mysore Masala Dosa");
  assert.equal((await fetch(`${apiUrl}/orders`)).status, 401);
});

test("the menu says why a dish isn't allowed", async () => {
  const { token } = await createUser(); // vegetarian
  const res = await fetch(`${apiUrl}/restaurants/R001/menu`, { headers: { Authorization: `Bearer ${token}` } });
  const { dishes } = (await res.json()).restaurant;
  const problem = (id: string) => dishes.find((dish: { id: string }) => dish.id === id).problem;
  assert.equal(problem("D0001"), null);
  assert.match(problem("D0002"), /does not fit your veg diet/);
});
