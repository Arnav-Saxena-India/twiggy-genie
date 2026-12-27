import assert from "node:assert/strict";
import { test } from "node:test";
import type { ToolSet, UIMessage } from "ai";
import { guardPlaceOrder } from "./confirmGuard";
import { type Preview, pendingPreview, previewWarnings } from "./pendingPreview";
import { systemPrompt } from "./prompt";
import { summariseTool } from "./toolSummary";

const user = (text: string) => ({ id: text, role: "user", parts: [{ type: "text", text }] }) as UIMessage;
const genie = (...toolNames: string[]) =>
  ({
    id: toolNames.join(),
    role: "assistant",
    parts: toolNames.map((toolName) => ({
      type: "dynamic-tool",
      toolName,
      toolCallId: toolName,
      state: "output-available",
      input: {},
      output: { content: [], structuredContent: { confirmation_id: "on-screen" } },
    })),
  }) as UIMessage;

// Fake MCP tools that record what would have been sent to the server.
function setup(messages: UIMessage[]) {
  const sent: any[] = [];
  const execute = (input: any) => {
    sent.push(input);
    return { content: [] };
  };
  const tools = guardPlaceOrder({ preview_order: { execute }, place_order: { execute } } as unknown as ToolSet, messages);
  const run = (name: string, input = {}) => tools[name].execute!(input, {} as any) as any;
  return { sent, run };
}

test("place_order is blocked until the user answers a preview", () => {
  const noPreview = setup([user("order a dosa")]);
  assert.equal(noPreview.run("place_order").isError, true);
  assert.equal(noPreview.sent.length, 0);

  const answered = setup([user("order a dosa"), genie("add_to_cart", "preview_order"), user("yes")]);
  assert.equal(answered.run("place_order").isError, undefined);
});

test("a new preview needs a new answer", () => {
  const { run } = setup([user("dosa"), genie("preview_order"), user("make it two")]);
  run("preview_order");
  assert.equal(run("place_order").isError, true);
});

test("confirm_high_value only counts after a second yes", () => {
  const firstYes = [user("10 biryanis"), genie("preview_order"), user("yes")];
  const first = setup(firstYes);
  first.run("place_order", { confirm_high_value: true });
  assert.equal(first.sent[0].confirm_high_value, false);

  const refused = genie("place_order"); // the API asks for the second yes
  (refused.parts[0] as any).output = { content: [], isError: true };
  const second = setup([...firstYes, refused, user("yes, go ahead")]);
  second.run("place_order", { confirm_high_value: true });
  assert.equal(second.sent[0].confirm_high_value, true);
});

test("the preview card warns about a high total and the budget", () => {
  const preview = (needs_high_value_confirm: boolean, over_budget: boolean) => ({ needs_high_value_confirm, over_budget }) as Preview;
  assert.deepEqual(previewWarnings(preview(true, true), 500), [
    "Over ₹2,000 – I'll ask you to confirm the amount once more",
    "Over your ₹500 budget",
  ]);
  assert.deepEqual(previewWarnings(preview(false, false), 500), []);
});

test("the Place order button on a high-value cart asks again, and the card stays", () => {
  const pressed = [user("8 kadai paneer"), genie("preview_order"), user("Yes, place the order")];
  const first = setup(pressed);
  first.run("place_order", { confirm_high_value: true }); // even if the model says it's confirmed
  assert.equal(first.sent[0].confirm_high_value, false); // so the API refuses it

  const refused = genie("place_order");
  (refused.parts[0] as any).output = { content: [], isError: true };
  assert.ok(pendingPreview([...pressed, refused]));
  const second = setup([...pressed, refused, user("Yes, place the order")]);
  second.run("place_order", { confirm_high_value: true });
  assert.equal(second.sent[0].confirm_high_value, true);
});

test("only the preview on screen can be ordered", () => {
  const added = [user("dosa"), genie("add_to_cart"), user("yes")];
  assert.equal(pendingPreview(added), null);
  assert.equal(setup(added).run("place_order").isError, true);

  const previewed = [user("dosa"), genie("add_to_cart", "preview_order"), user("yes")];
  assert.equal(pendingPreview(previewed)?.confirmation_id, "on-screen");
  const { run, sent } = setup(previewed);
  run("place_order", { confirmation_id: "some-older-preview" });
  assert.equal(sent[0].confirmation_id, "on-screen");

  // the cart changed after the preview, or the order went through
  for (const tool of ["add_to_cart", "remove_from_cart", "place_order"]) {
    const messages = [...previewed, genie(tool), user("yes")];
    assert.equal(pendingPreview(messages), null);
    assert.equal(setup(messages).run("place_order").isError, true);
  }

  // a refused preview replaces the old one
  const refused = genie("preview_order");
  (refused.parts[0] as any).output = { content: [], isError: true };
  assert.equal(pendingPreview([...previewed, refused]), null);
});

test("tool cards show guardrail flags", () => {
  const refused = { isError: true, content: [{ type: "text", text: "Lemon Rice contains peanut" }] };
  assert.deepEqual(summariseTool("add_to_cart", refused).flags, ["Lemon Rice contains peanut"]);

  const restaurants = [{ untrusted_text: { warning: "suspicious text ignored" } }, { untrusted_text: { warning: null } }];
  const search = summariseTool("search_restaurants", { content: [], structuredContent: { restaurants } });
  assert.equal(search.summary, "Found 2 restaurants");
  assert.deepEqual(search.notes, ["Suspicious text ignored in 1 restaurant"]);

  const preview = { total: 2088, eta_minutes: 35, over_budget: true, needs_high_value_confirm: true };
  assert.equal(summariseTool("preview_order", { content: [], structuredContent: preview }).flags.length, 2);
});

test("optional features are only in the prompt when they are on", () => {
  const profile = { diet: "veg", allergens: ["peanut"], city: "Pune", defaultBudget: null };
  const on = systemPrompt(profile, { hinglish: true, suggestions: true, language: "Hinglish", priceLimit: 300 });
  assert.match(on, /teekha/);
  assert.match(on, /language of the user's latest message; default to English\. Use Hinglish only when the user writes in Hinglish/);
  assert.match(on, /get_suggestions/);
  assert.match(on, /whole reply in Hinglish/);
  assert.match(on, /limit is ₹300, so the dishes can add up to ₹270/);

  const off = systemPrompt(profile, { hinglish: false, suggestions: false, language: "English", priceLimit: null });
  assert.doesNotMatch(off, /teekha|get_suggestions/);
  assert.match(off, /default to English/);
  assert.doesNotMatch(off, /user's limit is/);
  assert.match(off, /clear it and switch\?/);
  assert.match(off, /whole reply in English/);
});

test("suggestion card works without weather", () => {
  const structuredContent = { meal_slot: "late_night", weather: null, suggestions: [{}, {}] };
  assert.equal(summariseTool("get_suggestions", { content: [], structuredContent }).summary, "Found 2 ideas for late night");
});
