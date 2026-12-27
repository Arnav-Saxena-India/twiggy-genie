import { readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { ALLERGENS, CITIES, CITY_CENTRES, DEMO_EMAILS } from "./constants.js";
import { prisma } from "./db.js";
import { VegType } from "./generated/prisma/client.js";

const restaurantSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.enum(CITIES),
  cuisine: z.string(),
  description: z.string(), // keep as is, even the prompt injections
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number().int(),
});

const dishSchema = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: z.enum(VegType),
  jain_friendly: z.boolean(),
  spice_level: z.number().int(),
  allergens: z.array(z.enum(ALLERGENS)),
  price: z.number().int(),
  prep_minutes: z.number().int(),
  rating: z.number(),
});

function readJson(fileName: string) {
  const url = new URL(`../../data/twiggy_genie_v1/${fileName}`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8"));
}

const restaurants = z.array(restaurantSchema).parse(readJson("restaurants.json"));
const dishes = z.array(dishSchema).parse(readJson("dishes.json"));

// All or nothing. Safe to run twice, but it won't update rows that are already there.
const [savedRestaurants, savedDishes] = await prisma.$transaction([
  prisma.restaurant.createMany({
    data: restaurants.map((r) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: r.is_open,
      priceBand: r.price_band,
    })),
    skipDuplicates: true,
  }),
  prisma.dish.createMany({
    data: dishes.map((d) => ({
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly,
      spiceLevel: d.spice_level,
      allergens: d.allergens,
      price: d.price,
      prepMinutes: d.prep_minutes,
      rating: d.rating,
    })),
    skipDuplicates: true,
  }),
]);

console.log(`Added ${savedRestaurants.count} restaurants and ${savedDishes.count} dishes`);
// Public logins for trying the app, they are in the README. Seeding again resets their profile.
const demoUsers = [
  { email: DEMO_EMAILS[0], name: "Demo Veg", diet: "veg", allergens: ["peanut"], defaultBudget: 500 },
  { email: DEMO_EMAILS[1], name: "Demo Nonveg", diet: "nonveg", allergens: ["shellfish"], defaultBudget: null },
] as const;

const passwordHash = await bcrypt.hash("genie-demo", 10);
for (const { allergens, ...demoUser } of demoUsers) {
  const data = {
    ...demoUser,
    allergens: [...allergens],
    passwordHash,
    city: "Bengaluru",
    address: "12 MG Road, Bengaluru",
    ...CITY_CENTRES.Bengaluru,
  };
  await prisma.user.upsert({ where: { email: data.email }, create: data, update: data });
}
console.log("Demo logins are ready");
await prisma.$disconnect();
