import { prisma } from "../db.js";
import { AppError } from "../errors.js";
import type { SearchInput } from "../schemas.js";
import type { AuthUser } from "./authService.js";
import { etaMinutes } from "./eta.js";
import { isOpenAt, opensAt } from "./openingHours.js";

// vegOnly and maxPrice are about dishes: the restaurant needs at least one that matches both.
export async function searchRestaurants(user: AuthUser, filters: SearchInput) {
  const matchingDish = {
    vegType: filters.vegOnly ? ("veg" as const) : undefined,
    price: { lte: filters.maxPrice },
  };

  // undefined filters are ignored by Prisma
  const restaurants = await prisma.restaurant.findMany({
    where: {
      city: filters.city ?? user.city,
      cuisine: { equals: filters.cuisine, mode: "insensitive" },
      rating: { gte: filters.minRating },
      dishes: { some: matchingDish },
    },
    include: {
      // quickest matching dish, for the ETA
      dishes: { where: matchingDish, orderBy: { prepMinutes: "asc" }, take: 1 },
    },
    orderBy: [{ rating: "desc" }, { id: "asc" }],
  });

  const now = new Date();
  const results = restaurants.map(({ dishes, ...restaurant }) => ({
    ...restaurant,
    isOpen: isOpenAt(restaurant, now),
    opensAt: opensAt(restaurant, now),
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
  const now = new Date();
  return { ...restaurant, isOpen: isOpenAt(restaurant, now), opensAt: opensAt(restaurant, now) };
}
