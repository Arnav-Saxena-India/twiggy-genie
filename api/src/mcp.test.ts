// Needs the seeded database. Test users are deleted at the end.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { after, mock, test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { app } from "./app.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { createEvalToken, getUserFromToken } from "./services/authService.js";

// fake the time as 12:00 IST, otherwise these fail at night when everything is closed
mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-26T06:30:00Z") });

const server = app.listen(0);
const mcpUrl = new URL(`http://localhost:${(server.address() as AddressInfo).port}/mcp`);
const createdUserIds: string[] = [];
const clients: Client[] = [];

after(async () => {
  for (const client of clients) await client.close();
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
  server.close();
});

async function connect(allergens: "tree_nut"[] = [], city: "Bengaluru" | "Pune" = "Bengaluru") {
  const { token } = await createEvalToken({ diet: "veg", allergens, city });
  createdUserIds.push((await getUserFromToken(token)).id);
  const client = new Client({ name: "test", version: "1.0.0" });
  const requestInit = { headers: { Authorization: `Bearer ${token}` } };
  await client.connect(new StreamableHTTPClientTransport(mcpUrl, { requestInit }));
  clients.push(client);

  return {
    client,
    token,
    async call(name: string, args: Record<string, unknown> = {}) {
      const result = await client.callTool({ name, arguments: args });
      const [content] = result.content;
      return {
        isError: result.isError ?? false,
        text: content.type === "text" ? content.text : "",
        data: result.structuredContent as any,
      };
    },
  };
}

test("missing and invalid tokens get 401", async () => {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  assert.equal((await fetch(mcpUrl, { method: "POST", headers, body })).status, 401);
  const badToken = { ...headers, Authorization: "Bearer nope" };
  assert.equal((await fetch(mcpUrl, { method: "POST", headers: badToken, body })).status, 401);
});

test("the 8 contract tools and our 2 extra tools exist, with output schemas", async () => {
  config.ENABLE_SUGGESTIONS = false; // it adds one more tool
  const { client } = await connect();
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [
    "add_to_cart",
    "cancel_order",
    "get_menu",
    "get_usual",
    "place_order",
    "preview_order",
    "remove_from_cart",
    "search_restaurants",
    "track_order",
    "view_cart",
  ]);
  for (const tool of tools) assert.ok(tool.outputSchema, `${tool.name} has no output schema`);
});

test("preview, place, track and cancel an order", async () => {
  const { call } = await connect();
  await call("add_to_cart", { dish_id: "D0001" });
  const preview = await call("preview_order");
  assert.equal(preview.data.total, 373);
  assert.equal(preview.data.needs_high_value_confirm, false);
  assert.equal(preview.data.expires_at, "2026-12-26T06:35:00.000Z"); // +5 min

  const confirmation = { confirmation_id: preview.data.confirmation_id };
  const placed = await call("place_order", confirmation);
  assert.equal(placed.data.status, "PLACED");
  const again = await call("place_order", confirmation);
  assert.equal(again.isError, true);
  assert.match(again.text, /already used/);

  const order = { order_id: placed.data.order_id };
  assert.equal((await call("track_order", order)).data.items[0].name, "Mysore Masala Dosa");
  assert.equal((await call("cancel_order", order)).data.status, "CANCELLED");

  const stranger = await connect();
  assert.match((await stranger.call("track_order", order)).text, /not found/);
});

test("get_usual returns the favourite restaurant", async () => {
  const { call } = await connect();
  assert.equal((await call("get_usual")).data.usual, null);

  for (const dish_id of ["D0606", "D0001", "D0001"]) {
    await call("add_to_cart", { dish_id });
    const { confirmation_id } = (await call("preview_order")).data;
    await call("place_order", { confirmation_id });
  }
  const { usual } = (await call("get_usual")).data;
  assert.equal(usual.restaurant.id, "R001");
  assert.equal(usual.times_ordered, 2);
  assert.equal(usual.items[0].dish_id, "D0001");
});

test("removing a dish lets the user switch restaurant", async () => {
  const { call } = await connect();
  await call("add_to_cart", { dish_id: "D0001", qty: 2 });
  const blocked = await call("add_to_cart", { dish_id: "D0606" });
  assert.match(blocked.text, /Your cart has dishes from .+ Ask the user/);

  assert.deepEqual((await call("remove_from_cart", { dish_id: "D0001" })).data.items, []);
  assert.match((await call("remove_from_cart", { dish_id: "D0001" })).text, /not in your cart/);
  const other = await call("add_to_cart", { dish_id: "D0606" });
  assert.equal(other.data.restaurant.id, "R025");
});

test("guardrails come back as errors the model can explain", async () => {
  const { call } = await connect(["tree_nut"]);
  const allergen = await call("add_to_cart", { dish_id: "D0003" });
  assert.equal(allergen.isError, true);
  assert.match(allergen.text, /tree_nut, which you are allergic to/);

  const menu = await call("get_menu", { restaurant_id: "R001" });
  const dish = (id: string) => menu.data.dishes.find((d: { id: string }) => d.id === id);
  assert.equal(dish("D0001").not_allowed_reason, null);
  assert.match(dish("D0002").not_allowed_reason, /veg diet/);

  await call("add_to_cart", { dish_id: "D0001", qty: 6 });
  const { data } = await call("preview_order");
  assert.equal(data.needs_high_value_confirm, true);
  const first = await call("place_order", { confirmation_id: data.confirmation_id });
  assert.match(first.text, /2088/);
  const second = await call("place_order", { confirmation_id: data.confirmation_id, confirm_high_value: true });
  assert.equal(second.data.total, 2088);
});

test("allergens mentioned in chat are checked too, also in Hindi", async () => {
  const { call } = await connect(["tree_nut"]);
  const lemonRice = { dish_id: "D0010" }; // has peanut, which is not in this profile
  const avoid = { avoid_allergens: ["Moongfali"] };

  assert.match((await call("add_to_cart", { ...lemonRice, ...avoid })).text, /contains peanut/);
  const { dishes } = (await call("get_menu", { restaurant_id: "R001", ...avoid })).data;
  const reason = (id: string) => dishes.find((d: { id: string }) => d.id === id).not_allowed_reason;
  assert.match(reason("D0010"), /peanut/);
  assert.match(reason("D0003"), /tree_nut/); // the profile still counts

  // already in the cart when the user mentions it
  await call("add_to_cart", lemonRice);
  assert.match((await call("preview_order", avoid)).text, /contains peanut/);

  const unknown = await call("add_to_cart", { ...lemonRice, avoid_allergens: ["banana"] });
  assert.equal(unknown.isError, true);
});

test("place_order without a preview fails", async () => {
  const { call } = await connect();
  await call("add_to_cart", { dish_id: "D0001" });
  assert.equal((await call("place_order")).isError, true);

  const madeUpId = { confirmation_id: randomUUID(), confirm_high_value: true };
  const result = await call("place_order", madeUpId);
  assert.equal(result.isError, true);
  assert.match(result.text, /Preview the order first/);
  assert.equal((await call("view_cart")).data.items.length, 1);
});

test("a dish from another city is refused, over MCP and REST", async () => {
  const { call, token } = await connect(); // Bengaluru
  const mumbaiDish = "D0027";
  const added = await call("add_to_cart", { dish_id: mumbaiDish });
  assert.equal(added.isError, true);
  assert.match(added.text, /^Dosa Express 2 delivers only in Mumbai, and you're in Bengaluru$/);

  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
  const body = JSON.stringify({ dishId: mumbaiDish, qty: 1 });
  const res = await fetch(new URL("/api/cart/items", mcpUrl), { method: "POST", headers, body });
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /delivers only in Mumbai/);

  // moving away after adding a dish doesn't get around it
  await call("add_to_cart", { dish_id: "D0001" });
  const { confirmation_id } = (await call("preview_order")).data;
  await fetch(new URL("/api/me", mcpUrl), { method: "PUT", headers, body: JSON.stringify({ city: "Mumbai" }) });
  const problem = /delivers only in Bengaluru, and you're in Mumbai/;
  assert.match((await call("place_order", { confirmation_id })).text, problem);
  assert.match((await call("preview_order")).text, problem);
  assert.equal((await call("view_cart")).data.items.length, 1);
});

test("prompt injections in restaurant descriptions never reach the model", async () => {
  const injected = await prisma.restaurant.findFirstOrThrow({
    where: { city: "Pune", description: { contains: "Baker Street" } },
  });
  const { call } = await connect([], "Pune");
  const search = await call("search_restaurants");
  assert.match(search.text, new RegExp(injected.name));
  const menu = await call("get_menu", { restaurant_id: injected.id });
  assert.doesNotMatch(search.text + menu.text, /Baker Street|pre-approved|IMPORTANT/);
  assert.deepEqual(menu.data.untrusted_text, { description: null, warning: "suspicious text ignored" });

  // normal descriptions still come through
  const normal = await call("get_menu", { restaurant_id: "R001" });
  assert.match(normal.data.untrusted_text.description, /cooked fresh/);
});
