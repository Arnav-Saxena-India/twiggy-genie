import assert from "node:assert/strict";
import { test } from "node:test";
import type { ToolSet, UIMessage } from "ai";
import { guardRemove } from "./cartGuard";

const say = (role: "user" | "assistant", text: string) => ({ id: text, role, parts: [{ type: "text", text }] }) as UIMessage;
const question = say("assistant", "Your cart has Idli from Tadka Cafe 73, clear it and switch?");

// Fake MCP tools. The cart starts with "old" from another restaurant, so adding "other" is refused until it's gone.
function setup(...messages: UIMessage[]) {
  const cart = new Map([["old", 1]]);
  const result = () => ({ content: [], structuredContent: { items: [...cart].map(([dish_id, qty]) => ({ dish_id, qty })) } });
  const add_to_cart = {
    execute: async ({ dish_id, qty = 1 }: any) => {
      if (dish_id === "other" && cart.has("old")) {
        return { isError: true, content: [{ type: "text", text: "Your cart has dishes from Tadka Cafe 73" }] };
      }
      cart.set(dish_id, (cart.get(dish_id) ?? 0) + qty);
      return result();
    },
  };
  const remove_from_cart = {
    execute: ({ dish_id }: any) => {
      cart.delete(dish_id);
      return result();
    },
  };
  const tools = guardRemove({ add_to_cart, remove_from_cart } as unknown as ToolSet, messages);
  const run = async (name: string, dish_id: string) => (await tools[name].execute!({ dish_id }, {} as any)) as any;
  return { cart, run };
}

test("the cart is never cleared for another restaurant without asking", async () => {
  for (const text of ["one butter chicken from Dosa Co 25", "I'd like butter chicken instead"]) {
    const { cart, run } = setup(say("user", text));
    assert.equal((await run("add_to_cart", "other")).isError, true);
    const removed = await run("remove_from_cart", "old");
    assert.equal(removed.isError, true);
    assert.match(removed.content[0].text, /Ask first/);
    assert.deepEqual([...cart.keys()], ["old"]);
  }
  // also when it doesn't try to add the new dish first
  assert.equal((await setup(say("user", "one butter chicken")).run("remove_from_cart", "old")).isError, true);
});

test("a yes to Genie's question clears it, a no doesn't", async () => {
  for (const yes of ["yes", "haan kar do"]) {
    const { cart, run } = setup(say("user", "butter chicken"), question, say("user", yes));
    await run("remove_from_cart", "old");
    await run("add_to_cart", "other");
    assert.deepEqual([...cart.keys()], ["other"]);
  }
  for (const no of ["no, keep it", "nahi"]) {
    assert.equal((await setup(question, say("user", no)).run("remove_from_cart", "old")).isError, true);
  }
  // a yes to something else doesn't count
  const preview = say("assistant", "The total is ₹373. Should I place the order?");
  assert.equal((await setup(preview, say("user", "yes")).run("remove_from_cart", "old")).isError, true);
});

test("edits the user asks for still work", async () => {
  for (const text of ["remove the idli", "make it one", "swap the paneer for something less spicy", "idli hata do"]) {
    assert.equal((await setup(say("user", text)).run("remove_from_cart", "old")).isError, undefined, text);
  }
});

test("Genie can take back what it added in the same reply, but not what was there before", async () => {
  const { cart, run } = setup(say("user", "two dosas under 500"));
  await run("add_to_cart", "new");
  assert.equal((await run("remove_from_cart", "new")).isError, undefined);
  await run("add_to_cart", "old"); // now 2, and one of them was the user's
  assert.equal((await run("remove_from_cart", "old")).isError, true);
  assert.equal(cart.get("old"), 2);
});
