import { createHash } from "node:crypto";
import { prisma } from "../db.js";
import { AppError } from "../errors.js";
import type { AuthUser } from "./authService.js";
import { assertItemAllowed, type CartItemWithDish, describeCart, getCartItems } from "./cartService.js";
import { etaMinutes } from "./eta.js";
import { isHighValue, isOverBudget } from "./guardrails.js";

const CONFIRMATION_MINUTES = 5;

// If a dish, qty, price or the person who added it changes, the hash changes.
export function hashCart(items: CartItemWithDish[]) {
  const lines = items.map((item) => `${item.dishId}:${item.qty}:${item.dish.price}:${item.addedByUserId}`).sort();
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
  for (const item of items) assertItemAllowed(user, item);

  const cart = describeCart(items);
  const confirmation = await prisma.confirmation.create({
    data: {
      userId: user.id,
      cartHash: hashCart(items),
      total: cart.total,
      expiresAt: new Date(Date.now() + CONFIRMATION_MINUTES * 60_000),
      needsHighValueConfirm: isHighValue(cart.total),
    },
  });

  return {
    confirmationId: confirmation.id,
    expiresAt: confirmation.expiresAt,
    needsHighValueConfirm: confirmation.needsHighValueConfirm,
    overBudget: isOverBudget(cart.total, user.defaultBudget),
    etaMinutes: cartEtaMinutes(user, items),
    deliveryAddress: user.address,
    cart,
  };
}
