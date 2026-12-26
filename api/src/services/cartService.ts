import { prisma } from "../db.js";
import { AppError } from "../errors.js";
import type { Dish, Prisma, Restaurant } from "../generated/prisma/client.js";
import type { AuthUser } from "./authService.js";
import { whyUnsafe } from "./guardrails.js";
import { isOpenAt } from "./openingHours.js";

export const DELIVERY_FEE = 30; // rupees, flat

export function assertCanOrder(user: AuthUser, dish: Dish & { restaurant: Restaurant }) {
  if (!isOpenAt(dish.restaurant, new Date())) {
    throw new AppError(409, `${dish.restaurant.name} is closed right now`);
  }
  const problem = whyUnsafe(user, dish);
  if (problem) throw new AppError(409, problem);
}

// Locks the cart row until the transaction ends. Without this, two requests at the same
// time could mix two restaurants in one cart.
export async function lockCart(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT id FROM "Cart" WHERE "userId" = ${userId} FOR UPDATE`;
}

// db can be prisma or a transaction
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
    vegType: item.dish.vegType,
    price: item.dish.price,
    qty: item.qty,
    lineTotal: item.dish.price * item.qty,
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
  };
}

export async function viewCart(user: AuthUser) {
  return describeCart(await getCartItems(prisma, user.id));
}

export async function addToCart(user: AuthUser, dishId: string, qty: number) {
  const dish = await prisma.dish.findUnique({ where: { id: dishId }, include: { restaurant: true } });
  if (!dish) throw new AppError(404, "Dish not found");
  assertCanOrder(user, dish);

  // first add creates the cart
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
  // checking the owner here, so someone else's item is just a 404
  const item = await prisma.cartItem.findFirst({
    where: { id: itemId, cart: { userId: user.id } },
    include: { dish: { include: { restaurant: true } } },
  });
  if (!item) throw new AppError(404, "Cart item not found");
  assertCanOrder(user, item.dish);

  // updateMany, because update would throw if the item just got removed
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

    // cart is empty now, so it can switch restaurant
    await tx.cart.updateMany({
      where: { userId: user.id, items: { none: {} } },
      data: { restaurantId: null },
    });
  });

  return viewCart(user);
}

// Same as removeItem, but by dish id. The MCP tools only know dish ids.
export async function removeDish(user: AuthUser, dishId: string) {
  const { items } = await viewCart(user);
  const item = items.find((i) => i.dishId === dishId);
  if (!item) throw new AppError(404, "That dish is not in your cart");
  return removeItem(user, item.id);
}
