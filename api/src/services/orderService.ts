import { prisma } from "../db.js";
import { AppError } from "../errors.js";
import type { OrderStatus } from "../generated/prisma/client.js";
import type { PlaceOrderInput } from "../schemas.js";
import type { AuthUser } from "./authService.js";
import { assertCanOrder, describeCart, getCartItems, lockCart } from "./cartService.js";
import { cartEtaMinutes, hashCart } from "./confirmationService.js";
import { assertTransition, TIMESTAMP_COLUMN } from "./orderStatus.js";

// What callers see with an order: the restaurant's name and each dish's name.
const orderDetails = {
  restaurant: { select: { id: true, name: true } },
  items: { include: { dish: { select: { name: true } } } },
} as const;

// Turns the cart into an order, but only if it is still the cart the user confirmed.
export async function placeOrder(user: AuthUser, input: PlaceOrderInput) {
  return prisma.$transaction(async (tx) => {
    // Two requests with the same confirmation id run one after the other, so only one can use it.
    await lockCart(tx, user.id);

    const confirmation = await tx.confirmation.findFirst({
      where: { id: input.confirmationId, userId: user.id },
    });
    if (!confirmation) throw new AppError(404, "Confirmation not found");
    if (confirmation.usedAt) throw new AppError(409, "This confirmation was already used");
    if (confirmation.expiresAt < new Date()) {
      throw new AppError(409, "This confirmation has expired. Preview the order again");
    }

    const items = await getCartItems(tx, user.id);
    if (items.length === 0 || hashCart(items) !== confirmation.cartHash) {
      throw new AppError(409, "The cart changed after the preview. Preview the order again");
    }
    if (confirmation.needsHighValueConfirm && !input.confirmHighValue) {
      throw new AppError(
        409,
        `The total is ₹${confirmation.total}, which is above ₹2000. Ask the user to confirm this amount, then try again with the high-value confirmation set to true`,
      );
    }
    // Checked again because the restaurant may have closed or the profile may have changed.
    for (const item of items) assertCanOrder(user, item.dish);

    const now = new Date();
    await tx.confirmation.update({ where: { id: confirmation.id }, data: { usedAt: now } });
    const order = await tx.order.create({
      data: {
        userId: user.id,
        restaurantId: items[0].dish.restaurantId,
        total: describeCart(items).total,
        placedAt: now,
        eta: new Date(now.getTime() + cartEtaMinutes(user, items) * 60_000),
        items: {
          create: items.map((item) => ({ dishId: item.dishId, qty: item.qty, price: item.dish.price })),
        },
      },
      include: orderDetails,
    });

    // Delete exactly the items that were ordered, then free the cart for any restaurant.
    await tx.cartItem.deleteMany({ where: { id: { in: items.map((item) => item.id) } } });
    await tx.cart.update({ where: { userId: user.id }, data: { restaurantId: null } });
    return order;
  });
}

// The only way an order changes status. Returns false if someone else changed it first.
export async function changeStatus(orderId: string, from: OrderStatus, to: OrderStatus, at: Date) {
  assertTransition(from, to);
  const updated = await prisma.order.updateMany({
    where: { id: orderId, status: from },
    data: { status: to, [TIMESTAMP_COLUMN[to]]: at },
  });
  return updated.count === 1;
}

export async function trackOrder(user: AuthUser, orderId: string) {
  // Matching on userId means another user's order is simply not found.
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId: user.id },
    include: orderDetails,
  });
  if (!order) throw new AppError(404, "Order not found");
  return order;
}

// The state machine only allows this from PLACED or ACCEPTED.
export async function cancelOrder(user: AuthUser, orderId: string) {
  const order = await trackOrder(user, orderId);
  const cancelled = await changeStatus(order.id, order.status, "CANCELLED", new Date());
  if (!cancelled) throw new AppError(409, "The order status just changed. Try again");
  return trackOrder(user, orderId);
}
