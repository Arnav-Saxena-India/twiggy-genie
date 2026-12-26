// Needs the seeded database. The weather is faked. Test users are deleted at the end.
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, mock, test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { app } from "./app.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { evalTokenSchema } from "./schemas.js";
import { createEvalToken, getUserFromToken } from "./services/authService.js";
import { getMealSlot, getSuggestions } from "./services/suggestionService.js";
import { getCondition } from "./services/weather.js";

// 12:00 IST, so lunch
mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-26T06:30:00Z") });

const realFetch = globalThis.fetch;
let weather: () => Response;
mock.method(globalThis, "fetch", async (...args: Parameters<typeof fetch>) =>
  String(args[0]).includes("open-meteo") ? weather() : realFetch(...args),
);
const setWeather = (apparent_temperature: number, weather_code: number) => {
  weather = () => Response.json({ current: { apparent_temperature, weather_code } });
};

const createdUserIds: string[] = [];
async function createUser(profile: { diet: string; allergens?: string[]; budget?: number }) {
  const { token } = await createEvalToken(evalTokenSchema.parse({ city: "Bengaluru", ...profile }));
  const user = await getUserFromToken(token);
  createdUserIds.push(user.id);
  return { user, token };
}

after(async () => {
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
});

test("meal slots use IST", () => {
  const slotAt = (time: string) => getMealSlot(new Date(`2026-12-26T${time}:00+05:30`));
  assert.equal(slotAt("04:59"), "late_night");
  assert.equal(slotAt("05:00"), "breakfast");
  assert.equal(slotAt("11:00"), "lunch");
  assert.equal(slotAt("16:00"), "snacks");
  assert.equal(slotAt("19:00"), "dinner");
  assert.equal(slotAt("23:00"), "late_night");
  assert.equal(slotAt("00:30"), "late_night");
});

test("weather conditions", () => {
  assert.equal(getCondition(35, 61), "rain"); // rain wins over heat
  assert.equal(getCondition(12, 0), "cold");
  assert.equal(getCondition(36, 1), "hot");
  assert.equal(getCondition(25, 3), "mild");
});

test("rain gives hot food, heat gives light food", async () => {
  const { user } = await createUser({ diet: "veg" });
  setWeather(24, 63);
  const rainy = await getSuggestions(user);
  assert.equal(rainy.weather?.condition, "rain");
  assert.match(rainy.suggestions[0].dish.name, /Dal Makhani|Millet Khichdi/);

  setWeather(37, 0);
  const hot = await getSuggestions(user);
  assert.match(hot.suggestions[0].dish.name, /Quinoa Salad|Lemon Rice/);
});

test("falls back to the time when the weather fails", async (t) => {
  t.mock.method(console, "error", () => {});
  const { user } = await createUser({ diet: "veg" });
  const failures = [
    () => new Response("down", { status: 503 }),
    () => Response.json({ surprise: true }),
    () => {
      throw new TypeError("fetch failed");
    },
  ];
  for (const failure of failures) {
    weather = failure;
    const result = await getSuggestions(user);
    assert.equal(result.weather, null);
    assert.equal(result.mealSlot, "lunch");
    assert.ok(result.suggestions.length > 0);
  }
});

test("suggestions follow diet, allergens, budget and opening hours", async () => {
  setWeather(24, 63);
  const { user } = await createUser({ diet: "jain", allergens: ["kaju", "milk"], budget: 350 });
  const { suggestions } = await getSuggestions(user);
  assert.ok(suggestions.length > 0);
  for (const { dish } of suggestions) {
    assert.ok(dish.jainFriendly);
    assert.ok(!dish.allergens.includes("tree_nut") && !dish.allergens.includes("dairy"));
    assert.ok(dish.price + 30 <= 350);
    assert.ok(dish.restaurant.isOpen);
  }
});

test("get_suggestions is an MCP tool only when the flag is on", async () => {
  setWeather(24, 63);
  const { token } = await createUser({ diet: "nonveg" });
  const server = app.listen(0);
  const client = new Client({ name: "test", version: "1.0.0" });
  try {
    const url = new URL(`http://localhost:${(server.address() as AddressInfo).port}/mcp`);
    const requestInit = { headers: { Authorization: `Bearer ${token}` } };
    await client.connect(new StreamableHTTPClientTransport(url, { requestInit }));
    const hasTool = async () => (await client.listTools()).tools.some((tool) => tool.name === "get_suggestions");

    config.ENABLE_SUGGESTIONS = false;
    assert.equal(await hasTool(), false);
    config.ENABLE_SUGGESTIONS = true;
    assert.equal(await hasTool(), true);

    const result = await client.callTool({ name: "get_suggestions", arguments: { avoid_allergens: ["jhinga"] } });
    const { meal_slot, suggestions } = result.structuredContent as any;
    assert.equal(meal_slot, "lunch");
    assert.ok(suggestions.length > 0);
    for (const { name } of suggestions) assert.doesNotMatch(name, /Prawn/);
  } finally {
    await client.close();
    server.close();
  }
});
