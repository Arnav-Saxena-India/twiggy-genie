import { prisma } from "../db.js";
import { AppError } from "../errors.js";
import type { Dish, Prisma, Restaurant } from "../generated/prisma/client.js";
import type { AuthUser } from "./authService.js";
import { whyUnsafe } from "./guardrails.js";
import { isOpenAt } from "./openingHours.js";

export const DELIVERY_FEE = 30; // rupees, flat

// deliverTo is whoever gets the food. In a group order that's the host, not the friend adding the dish.
export function assertCanOrder(user: AuthUser, dish: Dish & { restaurant: Restaurant }, deliverTo: { city: string } = user) {
  if (dish.restaurant.city !== deliverTo.city) {
    throw new AppError(409, `${dish.restaurant.name} delivers only in ${dish.restaurant.city}, and you're in ${deliverTo.city}`);
  }
  if (!isOpenAt(dish.restaurant, new Date())) {
    throw new AppError(409, `${dish.restaurant.name} is closed right now`);
  }
  const problem = whyUnsafe(user, dish);
  if (problem) throw new AppError(409, problem);
}

// In a group order each item has to be fine for the person who added it, not for the host.
export function assertItemAllowed(cartOwner: AuthUser, item: CartItemWithDish) {
  if (item.addedByUserId === cartOwner.id) return assertCanOrder(cartOwner, item.dish);
  if (whyUnsafe(item.addedBy, item.dish)) {
    throw new AppError(409, `${item.dish.name} no longer fits the food rules of the friend who added it. Remove it first`);
  }
  assertCanOrder(item.addedBy, item.dish, cartOwner); // still checks the city and if the restaurant is open
}

// Locks the cart row until the transaction ends. Without this, two requests at the same
// time could mix two restaurants in one cart.
export async function lockCart(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT id FROM "Cart" WHERE "userId" = ${userId} FOR UPDATE`;
}

const cartItemDetails = {
  dish: { include: { restaurant: true } },
  addedBy: true,
  cart: { select: { userId: true } },
} as const;

// db can be prisma or a transaction
export function getCartItems(db: Pick<typeof prisma, "cartItem">, userId: string) {
  return db.cartItem.findMany({
    where: { cart: { userId } },
    include: cartItemDetails,
    orderBy: { id: "asc" },
  });
}

export type CartItemWithDish = Awaited<ReturnType<typeof getCartItems>>[number];

export type BillShare = { name: string; subtotal: number; delivery: number; total: number };

// What each person pays. Delivery is shared equally, leftover rupees go to the first person.
export function splitBill(cartItems: CartItemWithDish[], deliveryFee: number): BillShare[] {
  const people = [...new Set(cartItems.map((item) => item.addedByUserId))];
  const share = Math.floor(deliveryFee / people.length);

  return people.map((userId, index) => {
    const items = cartItems.filter((item) => item.addedByUserId === userId);
    const subtotal = items.reduce((sum, item) => sum + item.dish.price * item.qty, 0);
    const delivery = index === 0 ? deliveryFee - share * (people.length - 1) : share;
    return { name: items[0].addedBy.name, subtotal, delivery, total: subtotal + delivery };
  });
}

export function describeCart(cartItems: CartItemWithDish[]) {
  const items = cartItems.map((item) => ({
    id: item.id,
    dishId: item.dishId,
    name: item.dish.name,
    vegType: item.dish.vegType,
    price: item.dish.price,
    qty: item.qty,
    lineTotal: item.dish.price * item.qty,
    addedBy: { id: item.addedByUserId, name: item.addedBy.name },
    addedByFriend: item.addedByUserId !== item.cart.userId,
  }));
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const deliveryFee = items.length > 0 ? DELIVERY_FEE : 0;
  // all items are from one restaurant, so just look at the first
  const restaurant = cartItems[0]?.dish.restaurant;

  return {
    restaurant: restaurant ? { id: restaurant.id, name: restaurant.name } : null,
    items,
    subtotal,
    deliveryFee,
    total: subtotal + deliveryFee,
    split: splitBill(cartItems, deliveryFee),
  };
}

export async function viewCart(user: AuthUser) {
  return describeCart(await getCartItems(prisma, user.id));
}

// Filter for a host's group order that is still going.
export function activeGroup(hostUserId: string) {
  return { hostUserId, status: { in: ["OPEN", "LOCKED"] }, expiresAt: { gt: new Date() } } satisfies Prisma.GroupSessionWhereInput;
}

export function findActiveGroup(db: Pick<typeof prisma, "groupSession">, hostUserId: string) {
  return db.groupSession.findFirst({ where: activeGroup(hostUserId), include: { restaurant: true } });
}

export async function findSafeDish(user: AuthUser, dishId: string, deliverTo?: { city: string }) {
  const dish = await prisma.dish.findUnique({ where: { id: dishId }, include: { restaurant: true } });
  if (!dish) throw new AppError(404, "Dish not found");
  assertCanOrder(user, dish, deliverTo);
  return dish;
}

// Lock the cart before calling this. In a group order addedByUserId can be a friend.
export async function putInCart(
  tx: Prisma.TransactionClient,
  cartOwnerId: string,
  addedByUserId: string,
  dish: Dish & { restaurant: Restaurant },
  qty: number,
) {
  const cart = await tx.cart.findUniqueOrThrow({
    where: { userId: cartOwnerId },
    include: { restaurant: true },
  });
  const group = await findActiveGroup(tx, cartOwnerId);
  if (group && group.restaurantId !== dish.restaurantId) {
    throw new AppError(409, `This group order is from ${group.restaurant.name}, so it can't have dishes from ${dish.restaurant.name}`);
  }
  if (cart.restaurant && cart.restaurant.id !== dish.restaurantId) {
    throw new AppError(
      409,
      `Your cart has dishes from ${cart.restaurant.name}. Ask the user if they want to clear it and switch to ${dish.restaurant.name}`,
    );
  }

  await tx.cart.update({ where: { id: cart.id }, data: { restaurantId: dish.restaurantId } });
  await tx.cartItem.upsert({
    where: { cartId_dishId_addedByUserId: { cartId: cart.id, dishId: dish.id, addedByUserId } },
    create: { cartId: cart.id, dishId: dish.id, addedByUserId, qty },
    update: { qty: { increment: qty } },
  });
}

export async function addToCart(user: AuthUser, dishId: string, qty: number) {
  const dish = await findSafeDish(user, dishId);

  // first add creates the cart
  await prisma.cart.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });

  await prisma.$transaction(async (tx) => {
    await lockCart(tx, user.id);
    await putInCart(tx, user.id, user.id, dish, qty);
  });

  return viewCart(user);
}

// The demo logins are shared, so each login starts with an empty cart and no group order.
export async function resetCart(userId: string) {
  await prisma.$transaction(async (tx) => {
    await lockCart(tx, userId);
    await tx.groupSession.updateMany({ where: activeGroup(userId), data: { expiresAt: new Date() } });
    await tx.cartItem.deleteMany({ where: { cart: { userId } } });
    await clearRestaurantIfEmpty(tx, userId);
  });
}

export async function updateQty(user: AuthUser, itemId: string, qty: number) {
  // checking the owner here, so someone else's item is just a 404
  const item = await prisma.cartItem.findFirst({
    where: { id: itemId, cart: { userId: user.id } },
    include: cartItemDetails,
  });
  if (!item) throw new AppError(404, "Cart item not found");
  assertItemAllowed(user, item);

  // updateMany, because update would throw if the item just got removed
  await prisma.cartItem.updateMany({ where: { id: itemId }, data: { qty } });
  return viewCart(user);
}

// an empty cart can switch restaurant
export async function clearRestaurantIfEmpty(tx: Prisma.TransactionClient, userId: string) {
  await tx.cart.updateMany({
    where: { userId, items: { none: {} } },
    data: { restaurantId: null },
  });
}

export async function removeItem(user: AuthUser, itemId: string) {
  await prisma.$transaction(async (tx) => {
    await lockCart(tx, user.id);
    const removed = await tx.cartItem.deleteMany({
      where: { id: itemId, cart: { userId: user.id } },
    });
    if (removed.count === 0) throw new AppError(404, "Cart item not found");

    await clearRestaurantIfEmpty(tx, user.id);
  });

  return viewCart(user);
}

// Same as removeItem, but by dish id. The MCP tools only know dish ids.
export async function removeDish(user: AuthUser, dishId: string) {
  const { items } = await viewCart(user);
  const matching = items.filter((i) => i.dishId === dishId);
  // in a group order a friend can have the same dish, so take the user's own one first
  const item = matching.find((i) => !i.addedByFriend) ?? matching[0];
  if (!item) throw new AppError(404, "That dish is not in your cart");
  return removeItem(user, item.id);
}
