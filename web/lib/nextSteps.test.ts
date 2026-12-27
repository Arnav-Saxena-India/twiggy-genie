import assert from "node:assert/strict";
import { test } from "node:test";
import type { UIMessage } from "ai";
import { dishPicks, nextSteps } from "./nextSteps";

const dish = (id: string, name: string, rating: number, not_allowed_reason: string | null = null) => ({
  id,
  name,
  rating,
  price: 100,
  veg_type: "veg",
  not_allowed_reason,
});
const menu = (restaurant: string, dishes: object[], is_open = true) =>
  ["get_menu", { restaurant: { name: restaurant }, is_open, dishes }] as const;
const genie = (text: string, ...tools: (readonly [string, object])[]) =>
  ({
    id: text,
    role: "assistant",
    parts: [
      ...tools.map(([toolName, structuredContent], index) => ({
        type: "dynamic-tool",
        toolName,
        toolCallId: `${index}`,
        state: "output-available",
        input: {},
        output: { content: [], structuredContent },
      })),
      { type: "text", text },
    ],
  }) as UIMessage;

const dishes = [
  dish("1", "Masala Dosa", 4),
  dish("2", "Mysore Masala Dosa", 3),
  dish("3", "Idli", 5),
  dish("4", "Lemon Rice", 5, "contains peanut"),
];
const names = (messages: UIMessage[]) => dishPicks(messages).map((pick) => pick.name);

test("dish cards show what Genie talks about, never a blocked dish", () => {
  assert.deepEqual(names([genie("How about the mysore masala dosa?", menu("A", dishes))]), ["Mysore Masala Dosa"]);
  assert.deepEqual(names([genie("Lemon Rice has peanut.", menu("A", dishes))]), ["Idli", "Masala Dosa", "Mysore Masala Dosa"]);
  assert.deepEqual(names([genie("They are closed.", menu("A", dishes, false))]), []);
});

test("no dish cards once something is in the cart", () => {
  const cart = ["add_to_cart", { items: [{}] }] as const;
  assert.deepEqual(names([genie("Added Idli.", menu("A", dishes), cart)]), []);
});

test("next steps follow the order", () => {
  const preview = ["preview_order", { items: [{ qty: 1 }] }] as const;
  const placed = ["place_order", {}] as const;
  assert.deepEqual(nextSteps([]), []);
  assert.equal(nextSteps([genie("Place it?", preview)])[0], "Make it two");
  const ordered = [genie("Place it?", preview), genie("Done", placed)];
  assert.deepEqual(nextSteps(ordered, "PLACED"), ["Where is my order?", "Cancel my order"]);
  assert.deepEqual(nextSteps(ordered, "PREPARING"), ["Where is my order?"]);
  assert.deepEqual(nextSteps([genie("Done", placed), genie("Cancelled", ["cancel_order", {}])]), []);
});
