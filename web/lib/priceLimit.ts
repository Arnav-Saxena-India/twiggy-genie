import type { CallToolResult } from "@ai-sdk/mcp";
import { getToolName, isToolUIPart, type UIMessage } from "ai";

// "under 300", "300 ke andar". Not "within 30 minutes" and not "under 300 each".
const NOT_A_TOTAL = "(?!\\s*(?:min|km|each|per))";
const LIMITS = [
  new RegExp(`\\b(?:under|below|within|less than|at most|max|maximum|up ?to)\\s*(?:₹|rs\\.?)?\\s*(\\d{2,6})\\b${NOT_A_TOTAL}`, "i"),
  /(?:₹|rs\.?)?\s*\b(\d{2,6})\s*(?:rs|rupees|rupaye)?\s*(?:ke andar|se kam|tak)\b/i,
];

const orderPlaced = (message: UIMessage) =>
  message.parts.some(
    (part) =>
      isToolUIPart(part) &&
      getToolName(part) === "place_order" &&
      part.state === "output-available" &&
      !(part.output as CallToolResult).isError,
  );

// The latest price limit the user gave for the order they're on now, or null.
export function priceLimit(messages: UIMessage[]) {
  const current = messages.slice(messages.findLastIndex(orderPlaced) + 1).filter((message) => message.role === "user");
  for (const message of current.reverse()) {
    const text = message.parts.map((part) => (part.type === "text" ? part.text : "")).join(" ");
    const match = LIMITS.map((limit) => text.match(limit)).find(Boolean);
    if (match) return Number(match[1]);
  }
  return null;
}
