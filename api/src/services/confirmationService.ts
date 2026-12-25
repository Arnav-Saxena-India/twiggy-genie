import { createHash } from "node:crypto";
import { prisma } from "../db.js";
import { AppError } from "../errors.js";
import type { AuthUser } from "./authService.js";
import { assertCanOrder, type CartItemWithDish, describeCart, getCartItems } from "./cartService.js";
import { etaMinutes } from "./eta.js";

const HIGH_VALUE_LIMIT = 2000; // rupees
const CONFIRMATION_MINUTES = 10;

// A fingerprint of the cart: any change to a dish, quantity or price gives a different hash.
export function hashCart(items: CartItemWithDish[]) {
  const lines = items.map((item) => `${item.id}:${item.dishId}:${item.qty}:${item.dish.price}`);
  return createHash("sha256").update(lines.join("|")).digest("hex");
}

// Dishes are cooked together, so the slowest one decides the ETA.
export function cartEtaMinutes(user: AuthUser, items: CartItemWithDish[]) {
  const slowestPrep = Math.max(...items.map((item) => item.dish.prepMinutes));
  return etaMinutes(slowestPrep, user, items[0].dish.restaurant);
}

// Shows the user what they are about to order and returns the id needed to place it.
export async function previewOrder(user: AuthUser) {
  const items = await getCartItems(prisma, user.id);
  if (items.length === 0) throw new AppError(409, "Your cart is empty");
  for (const item of items) assertCanOrder(user, item.dish);

  const cart = describeCart(items);
  const confirmation = await prisma.confirmation.create({
    data: {
      userId: user.id,
      cartHash: hashCart(items),
      total: cart.total,
      expiresAt: new Date(Date.now() + CONFIRMATION_MINUTES * 60_000),
      needsHighValueConfirm: cart.total > HIGH_VALUE_LIMIT,
    },
  });

  return {
    confirmationId: confirmation.id,
    expiresAt: confirmation.expiresAt,
    needsHighValueConfirm: confirmation.needsHighValueConfirm,
    overBudget: user.defaultBudget !== null && cart.total > user.defaultBudget,
    etaMinutes: cartEtaMinutes(user, items),
    deliveryAddress: user.address,
    cart,
  };
}
