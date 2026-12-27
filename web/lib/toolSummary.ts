import type { CallToolResult } from "@ai-sdk/mcp";

export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

// What Genie is doing while a tool runs.
export const WORKING: Record<string, string> = {
  search_restaurants: "Looking for restaurants",
  get_menu: "Checking the menu",
  get_suggestions: "Looking for ideas",
  get_usual: "Looking up your usual",
  add_to_cart: "Adding to your bill",
  remove_from_cart: "Changing your bill",
  view_cart: "Reading your bill",
  preview_order: "Working out the total",
  place_order: "Placing your order",
  track_order: "Checking on your order",
  cancel_order: "Cancelling your order",
};

// One line about what a tool returned. Notes are checks that worked for the user,
// flags are things the user should look at.
export function summariseTool(name: string, output: unknown) {
  const { content, structuredContent, isError } = output as CallToolResult;
  const notes: string[] = [];
  const flags: string[] = [];
  if (isError) {
    const first = (content as { type: string; text?: string }[])[0];
    return { summary: "Refused", notes, flags: [first?.text ?? "Something went wrong"] };
  }

  const data = structuredContent as any;
  let summary = "Done";

  switch (name) {
    case "search_restaurants": {
      summary = `Found ${plural(data.restaurants.length, "restaurant")}`;
      const suspicious = data.restaurants.filter((r: any) => r.untrusted_text.warning).length;
      if (suspicious) notes.push(`Suspicious text ignored in ${plural(suspicious, "restaurant")}`);
      break;
    }
    case "get_menu": {
      summary = `Checked ${plural(data.dishes.length, "dish", "dishes")} at ${data.restaurant.name}`;
      const blocked = data.dishes.filter((d: any) => d.not_allowed_reason).length;
      if (blocked) notes.push(`${plural(blocked, "dish", "dishes")} ruled out for your diet and allergies`);
      if (data.untrusted_text.warning) notes.push("Suspicious text ignored");
      break;
    }
    case "add_to_cart":
    case "remove_from_cart":
    case "view_cart": {
      const count = data.items.reduce((sum: number, item: any) => sum + item.qty, 0);
      const verb = name === "view_cart" ? "Checked" : "Updated";
      summary = count ? `${verb} your bill: ${plural(count, "item")}, ${rupees(data.total)}` : "Your bill is empty";
      break;
    }
    case "preview_order":
      summary = `Worked out the total: ${rupees(data.total)}, about ${data.eta_minutes} min`;
      if (data.over_budget) flags.push("Over your budget");
      if (data.needs_high_value_confirm) flags.push("Above ₹2,000, needs a second yes");
      break;
    case "place_order":
    case "track_order":
    case "cancel_order":
      summary = `Order ${data.status.toLowerCase().replaceAll("_", " ")}, total ${rupees(data.total)}`;
      break;
    case "get_suggestions":
      summary = `Found ${plural(data.suggestions.length, "idea")} for ${data.meal_slot.replace("_", " ")}`;
      if (data.weather) summary += `, weather: ${data.weather.condition}`;
      break;
    case "get_usual":
      summary = data.usual ? `Your usual place: ${data.usual.restaurant.name}` : "No past orders yet";
      break;
  }
  return { summary, notes, flags };
}
