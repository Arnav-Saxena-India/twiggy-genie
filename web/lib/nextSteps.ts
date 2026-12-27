import type { CallToolResult } from "@ai-sdk/mcp";
import { getToolName, isToolUIPart, type UIMessage } from "ai";
import type { VegType } from "../components/VegMark";
import { pendingPreview } from "./pendingPreview";
import type { OrderStatus } from "./useLiveEvents";

export type DishPick = { id: string; name: string; restaurant: string; price: number; rating?: number; vegType?: VegType };

const CART_TOOLS = ["add_to_cart", "remove_from_cart", "view_cart", "preview_order"];
const MAX_PICKS = 4;

// The tools that worked in these messages, with what they returned.
function results(messages: UIMessage[]) {
  return messages
    .flatMap((message) => message.parts)
    .filter(isToolUIPart)
    .filter((part) => part.state === "output-available" && !(part.output as CallToolResult).isError)
    .map((part) => ({ name: getToolName(part), data: (part.output as CallToolResult).structuredContent as any }));
}

const replyText = (message: UIMessage) =>
  message.parts.map((part) => (part.type === "text" ? part.text : "")).join("\n").toLowerCase();

// Dishes to show as cards under Genie's last reply: the ones it talks about, or else the best rated on the menu.
// Empty if the reply already changed the cart, because then the user has picked.
export function dishPicks(messages: UIMessage[]): DishPick[] {
  const last = messages.at(-1);
  if (last?.role !== "assistant") return [];
  const tools = results([last]);
  if (tools.some(({ name }) => CART_TOOLS.includes(name) || name === "place_order")) return [];

  const menus = tools.filter(({ name, data }) => name === "get_menu" && data.is_open);
  const dishes: DishPick[] = [
    ...menus.flatMap(({ data }) =>
      data.dishes
        .filter((dish: any) => !dish.not_allowed_reason)
        .map((dish: any) => ({ ...dish, restaurant: data.restaurant.name, vegType: dish.veg_type })),
    ),
    ...tools
      .filter(({ name }) => name === "get_suggestions")
      .flatMap(({ data }) => data.suggestions.map((s: any) => ({ ...s, id: s.dish_id, restaurant: s.restaurant.name }))),
  ].map(({ id, name, restaurant, price, rating, vegType }) => ({ id, name, restaurant, price, rating, vegType }));
  const unique = [...new Map(dishes.map((dish) => [dish.id, dish])).values()];

  // longest names first and cut out once found, so "Mysore Masala Dosa" doesn't also count as "Masala Dosa"
  let text = replyText(last);
  const mentioned = new Set<string>();
  for (const name of [...new Set(unique.map((dish) => dish.name))].sort((a, b) => b.length - a.length)) {
    if (!text.includes(name.toLowerCase())) continue;
    mentioned.add(name);
    text = text.replaceAll(name.toLowerCase(), " ");
  }

  const picks = unique.filter((dish) => mentioned.has(dish.name));
  if (picks.length > 0) return picks.slice(0, MAX_PICKS);
  if (menus.length !== 1) return [];
  return unique.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, MAX_PICKS);
}

// Things to tap after a reply. They are sent as normal messages.
export function nextSteps(messages: UIMessage[], orderStatus?: OrderStatus): string[] {
  const preview = pendingPreview(messages);
  if (preview) {
    const single = preview.items.length === 1 && preview.items[0].qty === 1;
    return [...(single ? ["Make it two"] : []), "What else is good there?"];
  }
  const last = results(messages).findLast(({ name }) => [...CART_TOOLS, "place_order", "cancel_order"].includes(name));
  if (last?.name === "place_order") {
    // the API refuses to cancel once the food is being made
    const canCancel = orderStatus === "PLACED" || orderStatus === "ACCEPTED";
    return ["Where is my order?", ...(canCancel ? ["Cancel my order"] : [])];
  }
  if (last && CART_TOOLS.includes(last.name) && last.data.items.length > 0) {
    return ["Show me the total", "What else is good there?"];
  }
  return [];
}
