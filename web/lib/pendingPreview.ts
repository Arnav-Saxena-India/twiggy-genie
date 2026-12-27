import type { CallToolResult } from "@ai-sdk/mcp";
import { getToolName, isToolUIPart, type UIMessage } from "ai";
import { rupees } from "./toolSummary";

export type Preview = {
  confirmation_id: string;
  restaurant: { name: string };
  items: { dish_id: string; name: string; qty: number; line_total: number }[];
  delivery_fee: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  needs_high_value_confirm: boolean;
  over_budget: boolean;
};

// The API works these out, the card only has to say them.
export function previewWarnings(preview: Preview, budget?: number | null) {
  const warnings: string[] = [];
  if (preview.needs_high_value_confirm) warnings.push("Over ₹2,000 – I'll ask you to confirm the amount once more");
  if (preview.over_budget) warnings.push(budget ? `Over your ${rupees(budget)} budget` : "Over your budget");
  return warnings;
}

const CHANGES_CART = ["add_to_cart", "remove_from_cart", "place_order"];

// The preview that is waiting for a yes, or null. The chat page shows it above the input,
// and the server only places an order for this one. So you can't say yes to something you can't see.
export function pendingPreview(messages: UIMessage[]) {
  let preview: Preview | null = null;
  for (const part of messages.flatMap((message) => message.parts)) {
    if (!isToolUIPart(part)) continue;
    const name = getToolName(part);
    if (name === "preview_order") preview = null; // the old one doesn't count anymore
    if (part.state !== "output-available") continue;

    const { isError, structuredContent } = part.output as CallToolResult;
    if (isError) continue;
    if (name === "preview_order") preview = structuredContent as Preview;
    if (CHANGES_CART.includes(name)) preview = null;
  }
  return preview;
}
