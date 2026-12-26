import { prisma } from "../db.js";
import type { AuthUser } from "./authService.js";
import { isOpenAt } from "./openingHours.js";

// The restaurant this user orders from the most, with their latest order there.
export async function getUsual(user: AuthUser) {
  const orders = await prisma.order.findMany({
    where: { userId: user.id, status: { not: "CANCELLED" } },
    orderBy: { placedAt: "desc" },
    take: 20,
    include: { restaurant: true, items: { include: { dish: true } } },
  });
  if (orders.length === 0) return null;

  const timesOrdered = (restaurantId: string) =>
    orders.filter((order) => order.restaurantId === restaurantId).length;

  // newest first, so on a tie the more recent restaurant wins
  let usual = orders[0];
  for (const order of orders) {
    if (timesOrdered(order.restaurantId) > timesOrdered(usual.restaurantId)) usual = order;
  }

  return {
    restaurant: { id: usual.restaurant.id, name: usual.restaurant.name },
    isOpen: isOpenAt(usual.restaurant, new Date()),
    timesOrdered: timesOrdered(usual.restaurantId),
    items: usual.items,
  };
}
