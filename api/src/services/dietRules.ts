import type { Diet, VegType } from "../generated/prisma/client.js";

type Profile = { diet: Diet; allergens: string[] };
type DishFacts = { name: string; vegType: VegType; jainFriendly: boolean; allergens: string[] };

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

// Returns why the user must not eat this dish, or null if it is safe.
// Uses only structured fields, never restaurant text, so a description cannot change the answer.
export function whyUnsafe(user: Profile, dish: DishFacts) {
  const found = dish.allergens.filter((allergen) => user.allergens.includes(allergen));
  if (found.length > 0) return `${dish.name} contains ${found.join(", ")}, which you are allergic to`;
  if (!fitsDiet(user.diet, dish)) return `${dish.name} does not fit your ${user.diet} diet`;
  return null;
}
