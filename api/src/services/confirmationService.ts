import { createHash } from "node:crypto";
import { prisma } from "../db.js";
import { AppError } from "../errors.js";
import type { AuthUser } from "./authService.js";
import { assertCanOrder, type CartItemWithDish, describeCart, getCartItems } from "./cartService.js";
import { etaMinutes } from "./eta.js";

const HIGH_VALUE_LIMIT = 2000; // rupees
const CONFIRMATION_MINUTES = 5;

// If a dish, qty or price changes, the hash changes.
export function hashCart(items: CartItemWithDish[]) {
  const lines = items.map((item) => `${item.dishId}:${item.qty}:${item.dish.price}`).sort();
  return createHash("sha256").update(lines.join("|")).digest("hex");
}

// everything is cooked together, so the slowest dish decides the ETA
export function cartEtaMinutes(user: AuthUser, items: CartItemWithDish[]) {
  const slowestPrep = Math.max(...items.map((item) => item.dish.prepMinutes));
  return etaMinutes(slowestPrep, user, items[0].dish.restaurant);
}

// Gives the final total and the confirmation id that placeOrder needs.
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
