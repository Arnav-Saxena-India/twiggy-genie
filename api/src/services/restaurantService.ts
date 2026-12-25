import { prisma } from "../db.js";
import { AppError } from "../errors.js";
import type { SearchInput } from "../schemas.js";
import type { AuthUser } from "./authService.js";
import { etaMinutes } from "./eta.js";
import { isOpenAt } from "./openingHours.js";

// Finds restaurants that have at least one dish matching the dish filters (vegOnly, maxPrice).
export async function searchRestaurants(user: AuthUser, filters: SearchInput) {
  const matchingDish = {
    vegType: filters.vegOnly ? ("veg" as const) : undefined,
    price: { lte: filters.maxPrice },
  };

  // Prisma skips any filter whose value is undefined.
  const restaurants = await prisma.restaurant.findMany({
    where: {
      city: filters.city ?? user.city,
      cuisine: { equals: filters.cuisine, mode: "insensitive" },
      rating: { gte: filters.minRating },
      dishes: { some: matchingDish },
    },
    include: {
      // Only the quickest matching dish: its prep time gives the restaurant's best ETA.
      dishes: { where: matchingDish, orderBy: { prepMinutes: "asc" }, take: 1 },
    },
    orderBy: [{ rating: "desc" }, { id: "asc" }],
  });

  const now = new Date();
  const results = restaurants.map(({ dishes, ...restaurant }) => ({
    ...restaurant,
    isOpen: isOpenAt(restaurant, now),
    etaMinutes: etaMinutes(dishes[0].prepMinutes, user, restaurant),
  }));

  const { maxEta } = filters;
  return maxEta === undefined ? results : results.filter((r) => r.etaMinutes <= maxEta);
}

export async function getMenu(restaurantId: string) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: { dishes: { orderBy: { id: "asc" } } },
  });
  if (!restaurant) throw new AppError(404, "Restaurant not found");
  return { ...restaurant, isOpen: isOpenAt(restaurant, new Date()) };
}
