import type { CallToolResult } from "@ai-sdk/mcp";
import type { ToolSet, UIMessage } from "ai";

const ASKED_TO_REMOVE = /\b(remove|delete|clear|empty|cancel|swap|replace|change|switch|instead|reduce|make it|hata\w*|nikal\w*|badal\w*)\b/i;
// Genie's own question, like "Your cart has Idli from A, clear it and switch?"
const GENIE_ASKED = /\b(remove|clear|empty|swap|replace|switch|hata\w*|khali|badal\w*)\b[^.?!\n]*\?/i;
const SAID_NO = /^\s*(no|nope|don'?t|keep|wait|nahi|nahin|nai|mat|ruko)\b/i;

const textOf = (message?: UIMessage) => message?.parts.map((part) => (part.type === "text" ? part.text : "")).join("\n") ?? "";
const isCartConflict = ({ isError, content }: CallToolResult) =>
  isError && /Your cart has dishes from/.test(JSON.stringify(content));

// Genie can't take something out of the cart on its own. The user has to ask for it, or answer Genie's question about it.
// If this blocks a real request, Genie asks once and the answer lets it through.
export function guardRemove(tools: ToolSet, messages: UIMessage[]): ToolSet {
  const userAt = messages.findLastIndex((message) => message.role === "user");
  const userText = textOf(messages[userAt]);
  const answered = GENIE_ASKED.test(textOf(messages[userAt - 1])) && !SAID_NO.test(userText);
  const asked = ASKED_TO_REMOVE.test(userText) && !SAID_NO.test(userText);
  const addedNow = new Set<string>(); // dishes Genie put in during this reply, it can take those out again
  let conflict = false; // a dish from another restaurant was refused, so the user has to choose
  const { add_to_cart, remove_from_cart } = tools;

  return {
    ...tools,
    add_to_cart: {
      ...add_to_cart,
      execute: async (input, options) => {
        const result = (await add_to_cart.execute!(input, options)) as CallToolResult;
        if (isCartConflict(result)) conflict = true;
        const { items = [] } = (result.structuredContent ?? {}) as { items?: { dish_id: string; qty: number }[] };
        // the same quantity means it wasn't in the cart before
        if (items.some((item) => item.dish_id === input.dish_id && item.qty === (input.qty ?? 1))) addedNow.add(input.dish_id);
        return result;
      },
    } as typeof add_to_cart,
    remove_from_cart: {
      ...remove_from_cart,
      execute: (input, options) => {
        if (answered || (asked && !conflict) || addedNow.has(input.dish_id)) return remove_from_cart.execute!(input, options);
        const text =
          "The user didn't ask to remove this, so the cart is unchanged. Ask first, like \"Your cart has X from Y, clear it and switch?\", and wait for their answer";
        return { content: [{ type: "text", text }], isError: true };
      },
    } as typeof remove_from_cart,
  };
}
