import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { UIMessage } from "ai";
import { isHinglish, replyLanguage } from "./language";

const load = (path: string) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));
const chat = (...texts: string[]) =>
  replyLanguage(texts.map((text, index) => ({ id: `${index}`, role: "user", parts: [{ type: "text", text }] }) as UIMessage));

test("an English message gets English, even with Indian dish names or after Hinglish", () => {
  assert.equal(chat("one masala dosa and aloo paratha please"), "English");
  assert.equal(chat("kuch teekha bhejo", "actually, show me desserts"), "English");
  assert.equal(chat(), "English");
  for (const { text } of load("data/twiggy_genie_v1/intents.json")) assert.equal(isHinglish(text), false, text);
});

test("a Hinglish message gets Hinglish, even when the dish names are English", () => {
  assert.equal(chat("kuch spicy bhejo 300 ke andar"), "Hinglish");
  assert.equal(chat("egg fried rice chahiye"), "Hinglish");
  assert.equal(chat("show me desserts", "do butter chicken bhejo"), "Hinglish");
  for (const { text } of load("evals/hinglish-intents.json")) assert.equal(isHinglish(text), true, text);
});

test("buttons and short answers keep the language", () => {
  assert.equal(chat("kuch teekha bhejo", "Add one Rava Upma (₹286) from Chaat Hub 1", "Yes, place the order"), "Hinglish");
  assert.equal(chat("a light lunch", "ok"), "English");
});

test("no dish or restaurant name counts as Hinglish", () => {
  const names = [...load("data/twiggy_genie_v1/dishes.json"), ...load("data/twiggy_genie_v1/restaurants.json")];
  for (const { name } of names) assert.equal(isHinglish(name), false, name);
});
