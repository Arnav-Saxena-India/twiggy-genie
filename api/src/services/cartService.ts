import { prisma } from "../db.js";
import { AppError } from "../errors.js";
import type { Dish, Prisma, Restaurant } from "../generated/prisma/client.js";
import type { AuthUser } from "./authService.js";
import { whyUnsafe } from "./dietRules.js";
import { isOpenAt } from "./openingHours.js";

const DELIVERY_FEE = 30; // rupees, the same for every order

export function assertCanOrder(user: AuthUser, dish: Dish & { restaurant: Restaurant }) {
  if (!isOpenAt(dish.restaurant, new Date())) {
    throw new AppError(409, `${dish.restaurant.name} is closed right now`);
  }
  const problem = whyUnsafe(user, dish);
  if (problem) throw new AppError(409, problem);
}

// Makes other changes to this cart wait until the transaction ends. Without it, two requests
// at the same moment could put dishes from two restaurants in one cart.
export async function lockCart(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT id FROM "Cart" WHERE "userId" = ${userId} FOR UPDATE`;
}

// Pass a transaction as db to read the cart as part of that transaction.
export function getCartItems(db: Pick<typeof prisma, "cartItem">, userId: string) {
  return db.cartItem.findMany({
    where: { cart: { userId } },
    include: { dish: { include: { restaurant: true } } },
    orderBy: { id: "asc" },
  });
}

export type CartItemWithDish = Awaited<ReturnType<typeof getCartItems>>[number];

export function describeCart(cartItems: CartItemWithDish[]) {
  const items = cartItems.map((item) => ({
    id: item.id,
    dishId: item.dishId,
    name: item.dish.name,
    price: item.dish.price,
    qty: item.qty,
    lineTotal: item.dish.price * item.qty,
  }));
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const deliveryFee = items.length > 0 ? DELIVERY_FEE : 0;
  // Every item is from the same restaurant, so the first one tells us which.
  const restaurant = cartItems[0]?.dish.restaurant;

  return {
    restaurant: restaurant ? { id: restaurant.id, name: restaurant.name } : null,
    items,
    subtotal,
    deliveryFee,
    total: subtotal + deliveryFee,
  };
}

export async function viewCart(user: AuthUser) {
  return describeCart(await getCartItems(prisma, user.id));
}

export async function addToCart(user: AuthUser, dishId: string, qty: number) {
  const dish = await prisma.dish.findUnique({ where: { id: dishId }, include: { restaurant: true } });
  if (!dish) throw new AppError(404, "Dish not found");
  assertCanOrder(user, dish);

  // The cart is created the first time a user adds something.
  await prisma.cart.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });

  await prisma.$transaction(async (tx) => {
    await lockCart(tx, user.id);
    const cart = await tx.cart.findUniqueOrThrow({
      where: { userId: user.id },
      include: { restaurant: true },
    });
    if (cart.restaurant && cart.restaurant.id !== dish.restaurantId) {
      throw new AppError(
        409,
        `Your cart has dishes from ${cart.restaurant.name}. Remove them before ordering from ${dish.restaurant.name}`,
      );
    }

    await tx.cart.update({ where: { id: cart.id }, data: { restaurantId: dish.restaurantId } });
    await tx.cartItem.upsert({
      where: { cartId_dishId_addedByUserId: { cartId: cart.id, dishId, addedByUserId: user.id } },
      create: { cartId: cart.id, dishId, addedByUserId: user.id, qty },
      update: { qty: { increment: qty } },
    });
  });

  return viewCart(user);
}

export async function updateQty(user: AuthUser, itemId: string, qty: number) {
  // Matching on the cart's owner means another user's item is simply not found.
  const item = await prisma.cartItem.findFirst({
    where: { id: itemId, cart: { userId: user.id } },
    include: { dish: { include: { restaurant: true } } },
  });
  if (!item) throw new AppError(404, "Cart item not found");
  assertCanOrder(user, item.dish);

  // updateMany does not throw if the item was removed a moment ago.
  await prisma.cartItem.updateMany({ where: { id: itemId }, data: { qty } });
  return viewCart(user);
}

export async function removeItem(user: AuthUser, itemId: string) {
  await prisma.$transaction(async (tx) => {
    await lockCart(tx, user.id);
    const removed = await tx.cartItem.deleteMany({
      where: { id: itemId, cart: { userId: user.id } },
    });
    if (removed.count === 0) throw new AppError(404, "Cart item not found");

    // An empty cart is free to switch to another restaurant.
    await tx.cart.updateMany({
      where: { userId: user.id, items: { none: {} } },
      data: { restaurantId: null },
    });
  });

  return viewCart(user);
}
