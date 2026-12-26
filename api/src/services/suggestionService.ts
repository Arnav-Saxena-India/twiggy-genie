import type { City } from "../constants.js";
import { prisma } from "../db.js";
import type { AuthUser } from "./authService.js";
import { DELIVERY_FEE } from "./cartService.js";
import { etaMinutes } from "./eta.js";
import { isOverBudget, whyUnsafe } from "./guardrails.js";
import { isOpenAt } from "./openingHours.js";
import { getWeather } from "./weather.js";

const MAX_SUGGESTIONS = 4;

// dish names from the dataset that suit each meal
const DISHES_FOR = {
  breakfast: ["Idli Sambar", "Medu Vada", "Masala Dosa", "Mysore Masala Dosa", "Rava Upma", "Aloo Paratha", "Sprouts Chaat", "Fruit Custard"],
  lunch: ["Veg Thali", "Jeera Rice", "Dal Makhani", "Lemon Rice", "Veg Dum Biryani", "Hyderabadi Chicken Biryani", "Prawn Curry", "Millet Khichdi", "Quinoa Salad", "Grilled Chicken Bowl"],
  snacks: ["Vada Pav", "Pav Bhaji", "Pani Puri", "Bhel Puri", "Dabeli", "Chicken Kathi Roll", "Medu Vada", "Veg Manchurian", "Sprouts Chaat", "Fruit Custard"],
  dinner: ["Veg Thali", "Dal Makhani", "Paneer Butter Masala", "Kadai Paneer", "Butter Chicken", "Rogan Josh", "Mutton Biryani", "Veg Dum Biryani", "Millet Khichdi", "Paneer Tikka Salad", "Quinoa Salad", "Grilled Chicken Bowl"],
  late_night: ["Veg Hakka Noodles", "Schezwan Fried Rice", "Egg Fried Rice", "Chilli Paneer", "Chicken Kathi Roll", "Egg Biryani", "Pav Bhaji", "Millet Khichdi", "Quinoa Salad", "Gulab Jamun", "Fruit Custard"],
};

// The dataset has no soups, so these are the closest: hot, with gravy or fresh off the pan.
const WARM = ["Idli Sambar", "Medu Vada", "Rava Upma", "Aloo Paratha", "Dal Makhani", "Prawn Curry", "Millet Khichdi", "Vada Pav", "Pav Bhaji", "Veg Manchurian", "Paneer Butter Masala", "Butter Chicken", "Rogan Josh", "Veg Hakka Noodles", "Gulab Jamun"];
const LIGHT = ["Sprouts Chaat", "Fruit Custard", "Lemon Rice", "Quinoa Salad", "Paneer Tikka Salad", "Grilled Chicken Bowl", "Pani Puri", "Bhel Puri"];
const SUITS_WEATHER = { rain: WARM, cold: WARM, hot: LIGHT, mild: [] };

export function getMealSlot(now: Date): keyof typeof DISHES_FOR {
  const time = now.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
  if (time >= "05:00" && time < "11:00") return "breakfast";
  if (time >= "11:00" && time < "16:00") return "lunch";
  if (time >= "16:00" && time < "19:00") return "snacks";
  if (time >= "19:00" && time < "23:00") return "dinner";
  return "late_night";
}

// "Masala Dosa (Large)" -> "Masala Dosa"
const baseName = (name: string) => name.split(" (")[0];

export async function getSuggestions(user: AuthUser) {
  const now = new Date();
  const mealSlot = getMealSlot(now);

  const [weather, dishes] = await Promise.all([
    getWeather(user.city as City),
    prisma.dish.findMany({
      where: {
        restaurant: { city: user.city },
        OR: DISHES_FOR[mealSlot].map((name) => ({ name: { startsWith: name } })),
      },
      include: { restaurant: true },
      orderBy: [{ rating: "desc" }, { id: "asc" }],
    }),
  ]);

  const allowed = dishes.filter(
    (dish) =>
      isOpenAt(dish.restaurant, now) &&
      whyUnsafe(user, dish) === null &&
      !isOverBudget(dish.price + DELIVERY_FEE, user.defaultBudget),
  );

  // dishes that suit the weather go first, both halves are still sorted by rating
  const suited: string[] = weather ? SUITS_WEATHER[weather.condition] : [];
  const suitsWeather = (dish: { name: string }) => suited.includes(baseName(dish.name));
  const sorted = [...allowed.filter(suitsWeather), ...allowed.filter((dish) => !suitsWeather(dish))];

  // no two of the same dish or from the same restaurant
  const picked: typeof sorted = [];
  for (const dish of sorted) {
    const repeated = picked.some(
      (other) => baseName(other.name) === baseName(dish.name) || other.restaurantId === dish.restaurantId,
    );
    if (!repeated) picked.push(dish);
    if (picked.length === MAX_SUGGESTIONS) break;
  }

  return {
    mealSlot,
    weather,
    suggestions: picked.map((dish) => ({
      dish,
      suitsWeather: suitsWeather(dish),
      etaMinutes: etaMinutes(dish.prepMinutes, user, dish.restaurant),
    })),
  };
}
