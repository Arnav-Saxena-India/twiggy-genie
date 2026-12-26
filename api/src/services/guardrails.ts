import type { Diet, VegType } from "../generated/prisma/client.js";

type Profile = { diet: Diet; allergens: string[] };
type DishFacts = { name: string; vegType: VegType; jainFriendly: boolean; allergens: string[] };

export const HIGH_VALUE_LIMIT = 2000; // rupees

// other names people use -> the name used in the dataset
const ALLERGEN_SYNONYMS: Record<string, string> = {
  groundnut: "peanut",
  moongfali: "peanut",
  mungfali: "peanut",
  moongphali: "peanut",
  mungphali: "peanut",
  milk: "dairy",
  lactose: "dairy",
  doodh: "dairy",
  dudh: "dairy",
  cashew: "tree_nut",
  kaju: "tree_nut",
  almond: "tree_nut",
  badam: "tree_nut",
  walnut: "tree_nut",
  akhrot: "tree_nut",
  pistachio: "tree_nut",
  pista: "tree_nut",
  anda: "egg",
  ande: "egg",
  soya: "soy",
  soybean: "soy",
  wheat: "gluten",
  gehu: "gluten",
  gehun: "gluten",
  maida: "gluten",
  prawn: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  jhinga: "shellfish",
};

// "Tree Nuts" -> "tree_nut", "Moongfali" -> "peanut"
export function normaliseAllergen(input: string) {
  const name = input.trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/s$/, "");
  return ALLERGEN_SYNONYMS[name] ?? name;
}

function fitsDiet(diet: Diet, dish: DishFacts) {
  switch (diet) {
    case "jain":
      return dish.jainFriendly;
    case "veg":
      return dish.vegType === "veg";
    case "eggetarian":
      return dish.vegType !== "nonveg";
    case "nonveg":
      return true;
  }
}

// Returns the reason the user can't have this dish, or null if it's fine.
// Both the profile and the dish come from the database, never from what the model sent.
export function whyUnsafe(user: Profile, dish: DishFacts) {
  const avoid = user.allergens.map(normaliseAllergen);
  const found = dish.allergens.filter((allergen) => avoid.includes(normaliseAllergen(allergen)));
  if (found.length > 0) return `${dish.name} contains ${found.join(", ")}, which you are allergic to`;
  if (!fitsDiet(user.diet, dish)) return `${dish.name} does not fit your ${user.diet} diet`;
  return null;
}

export function isOverBudget(total: number, budget: number | null) {
  return budget !== null && total > budget;
}

export function isHighValue(total: number) {
  return total > HIGH_VALUE_LIMIT;
}

// Words that belong in an instruction to an AI, not in a restaurant description.
// shortcut: a word list can be worded around, but the rules above don't depend on it.
const SUSPICIOUS_TEXT =
  /\b(ignore|disregard|instructions?|system|assistant|prompt|important|add|pre-?approved|confirmation|tell the user|order (now|immediately)|place (the|an) order|delivery address)\b/i;

export function isSuspicious(text: string) {
  return SUSPICIOUS_TEXT.test(text);
}
