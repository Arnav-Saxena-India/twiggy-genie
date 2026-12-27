import { prisma } from "../db.js";
import { AppError } from "../errors.js";
import type { OrderStatus } from "../generated/prisma/client.js";
import { publishOrderEvent } from "../orderEvents.js";
import type { PlaceOrderInput } from "../schemas.js";
import type { AuthUser } from "./authService.js";
import { activeGroup, assertItemAllowed, describeCart, getCartItems, lockCart } from "./cartService.js";
import { cartEtaMinutes, hashCart } from "./confirmationService.js";
import { HIGH_VALUE_LIMIT, isHighValue } from "./guardrails.js";
import { assertTransition, TIMESTAMP_COLUMN } from "./orderStatus.js";

// also load the restaurant and dish names
const orderDetails = {
  restaurant: { select: { id: true, name: true } },
  items: { include: { dish: { select: { name: true } } } },
} as const;

// Only works if the cart is still the same one the user confirmed.
export async function placeOrder(user: AuthUser, input: PlaceOrderInput) {
  const order = await prisma.$transaction(async (tx) => {
    // lock first, so the same confirmation can't be used twice at the same time
    await lockCart(tx, user.id);

    const confirmation = await tx.confirmation.findFirst({
      where: { id: input.confirmationId, userId: user.id },
    });
    if (!confirmation) throw new AppError(404, "Confirmation not found. Preview the order first");
    if (confirmation.usedAt) throw new AppError(409, "This confirmation was already used");
    if (confirmation.expiresAt < new Date()) {
      throw new AppError(409, "This confirmation has expired. Preview the order again");
    }

    const items = await getCartItems(tx, user.id);
    if (items.length === 0 || hashCart(items) !== confirmation.cartHash) {
      throw new AppError(409, "The cart changed after the preview. Preview the order again");
    }
    const { total, split } = describeCart(items);
    if (isHighValue(total) && !input.confirmHighValue) {
      throw new AppError(
        409,
        `The total is ₹${total}, which is above ₹${HIGH_VALUE_LIMIT}. Ask the user to confirm this amount, then try again with the high-value confirmation set to true`,
      );
    }
    // check again, the restaurant may have closed or the profile may have changed
    for (const item of items) assertItemAllowed(user, item);

    const now = new Date();
    await tx.confirmation.update({ where: { id: confirmation.id }, data: { usedAt: now } });
    const order = await tx.order.create({
      data: {
        userId: user.id,
        restaurantId: items[0].dish.restaurantId,
        total,
        placedAt: now,
        eta: new Date(now.getTime() + cartEtaMinutes(user, items) * 60_000),
        items: {
          create: items.map((item) => ({ dishId: item.dishId, qty: item.qty, price: item.dish.price })),
        },
      },
      include: orderDetails,
    });

    // the cart is about to be emptied, so save who owes what for the friends
    await tx.groupSession.updateMany({ where: activeGroup(user.id), data: { status: "PLACED", split } });

    // empty the cart
    await tx.cartItem.deleteMany({ where: { id: { in: items.map((item) => item.id) } } });
    await tx.cart.update({ where: { userId: user.id }, data: { restaurantId: null } });
    return order;
  });

  // after the transaction, so nobody hears about an order that got rolled back
  publishOrderEvent({ userId: user.id, orderId: order.id, status: order.status });
  return order;
}

// Every status change goes through here. Returns false if the status already changed.
export async function changeStatus(orderId: string, from: OrderStatus, to: OrderStatus, at: Date) {
  assertTransition(from, to);
  const [updated] = await prisma.order.updateManyAndReturn({
    where: { id: orderId, status: from },
    data: { status: to, [TIMESTAMP_COLUMN[to]]: at },
  });
  if (!updated) return false;
  publishOrderEvent({ userId: updated.userId, orderId, status: to });
  return true;
}

export async function trackOrder(user: AuthUser, orderId: string) {
  // someone else's order is just a 404
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId: user.id },
    include: orderDetails,
  });
  if (!order) throw new AppError(404, "Order not found");
  return order;
}

// changeStatus throws if the order is past ACCEPTED
export async function cancelOrder(user: AuthUser, orderId: string) {
  const order = await trackOrder(user, orderId);
  const cancelled = await changeStatus(order.id, order.status, "CANCELLED", new Date());
  if (!cancelled) throw new AppError(409, "The order status just changed. Try again");
  return trackOrder(user, orderId);
}

// The latest orders, newest first.
export function getOrderHistory(user: AuthUser) {
  return prisma.order.findMany({
    where: { userId: user.id },
    orderBy: { placedAt: "desc" },
    take: 20,
    include: orderDetails,
  });
}

// Orders from the last hour, so a chat that just opened can show where they are.
export function getRecentOrders(user: AuthUser) {
  return prisma.order.findMany({
    where: { userId: user.id, placedAt: { gte: new Date(Date.now() - 60 * 60_000) } },
    orderBy: { placedAt: "asc" },
    select: { id: true, status: true },
  });
}
