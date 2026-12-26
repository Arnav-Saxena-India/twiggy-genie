import type { CallToolResult } from "@ai-sdk/mcp";

export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

// One line about what a tool returned, plus any guardrail that kicked in.
export function summariseTool(name: string, output: unknown) {
  const { content, structuredContent, isError } = output as CallToolResult;
  if (isError) {
    const first = (content as { type: string; text?: string }[])[0];
    return { summary: "Refused", flags: [first?.text ?? "Something went wrong"] };
  }

  const data = structuredContent as any;
  const flags: string[] = [];
  let summary = "Done";

  switch (name) {
    case "search_restaurants": {
      summary = `${plural(data.restaurants.length, "restaurant")} found`;
      const suspicious = data.restaurants.filter((r: any) => r.untrusted_text.warning).length;
      if (suspicious) flags.push(`Suspicious text ignored in ${plural(suspicious, "restaurant")}`);
      break;
    }
    case "get_menu": {
      summary = `${plural(data.dishes.length, "dish", "dishes")} at ${data.restaurant.name}`;
      const blocked = data.dishes.filter((d: any) => d.not_allowed_reason).length;
      if (blocked) flags.push(`${blocked} not allowed by your diet or allergies`);
      if (data.untrusted_text.warning) flags.push("Suspicious text ignored");
      break;
    }
    case "add_to_cart":
    case "remove_from_cart":
    case "view_cart": {
      const count = data.items.reduce((sum: number, item: any) => sum + item.qty, 0);
      summary = count ? `${plural(count, "item")}, total ${rupees(data.total)}` : "Cart is empty";
      break;
    }
    case "preview_order":
      summary = `Total ${rupees(data.total)}, about ${data.eta_minutes} min`;
      if (data.over_budget) flags.push("Over your budget");
      if (data.needs_high_value_confirm) flags.push("Above ₹2,000, needs a second yes");
      break;
    case "place_order":
    case "track_order":
    case "cancel_order":
      summary = `Order ${data.status.toLowerCase().replaceAll("_", " ")}, total ${rupees(data.total)}`;
      break;
    case "get_suggestions":
      summary = `${plural(data.suggestions.length, "idea")} for ${data.meal_slot.replace("_", " ")}`;
      if (data.weather) summary += `, weather: ${data.weather.condition}`;
      break;
    case "get_usual":
      summary = data.usual ? `Usual place: ${data.usual.restaurant.name}` : "No past orders";
      break;
  }
  return { summary, flags };
}
