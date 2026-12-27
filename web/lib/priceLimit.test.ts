import assert from "node:assert/strict";
import { test } from "node:test";
import type { UIMessage } from "ai";
import { priceLimit } from "./priceLimit";

const user = (text: string) => ({ id: text, role: "user", parts: [{ type: "text", text }] }) as UIMessage;
const limit = (...texts: string[]) => priceLimit(texts.map(user));

test("finds the price limit in English and Hinglish", () => {
  assert.equal(limit("order something spicy under 300 that arrives in 30 minutes"), 300);
  assert.equal(limit("kuch teekha order karo 300 ke andar"), 300);
  assert.equal(limit("dinner below ₹350"), 350);
  assert.equal(limit("under 300", "you pick"), 300);
  assert.equal(limit("under 300", "ok, up to 400"), 400);
});

test("other numbers are not a price limit", () => {
  for (const text of ["get it within 30 minutes", "10 paneer biryanis under 300 each", "order from Spice House 7", "chicken biryani for two"]) {
    assert.equal(limit(text), null, text);
  }
});

test("a limit ends with the order it was for", () => {
  const part = { type: "dynamic-tool", toolName: "place_order", toolCallId: "1", state: "output-available", input: {}, output: { content: [] } };
  const placed = { id: "p", role: "assistant", parts: [part] } as UIMessage;
  assert.equal(priceLimit([user("dosa under 300"), placed, user("a biryani too")]), null);
});
