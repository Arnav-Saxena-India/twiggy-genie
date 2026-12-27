import { randomBytes, randomUUID } from "node:crypto";
import type { City } from "../constants.js";
import { prisma } from "../db.js";
import { AppError } from "../errors.js";
import type { Prisma } from "../generated/prisma/client.js";
import { publishGroupEvent } from "../orderEvents.js";
import type { GuestInput } from "../schemas.js";
import { type AuthUser, signup } from "./authService.js";
import {
  type BillShare,
  clearRestaurantIfEmpty,
  describeCart,
  findActiveGroup,
  findSafeDish,
  getCartItems,
  lockCart,
  putInCart,
} from "./cartService.js";
import { whyUnsafe } from "./guardrails.js";
import { getMenu } from "./restaurantService.js";

const GROUP_HOURS = 2;

type Tx = Prisma.TransactionClient;
type Db = Pick<typeof prisma, "groupSession">; // prisma or a transaction

// Friends' items go in the host's normal cart, so every change here locks that cart first.
function withHostCart<T>(hostUserId: string, work: (tx: Tx) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    await lockCart(tx, hostUserId);
    return work(tx);
  });
}

async function findHostGroup(db: Db, host: AuthUser) {
  const group = await findActiveGroup(db, host.id);
  if (!group) throw new AppError(404, "You don't have a group order right now");
  return group;
}

export function getHostGroup(host: AuthUser) {
  return findActiveGroup(prisma, host.id);
}

export function startGroup(host: AuthUser) {
  return withHostCart(host.id, async (tx) => {
    const existing = await findActiveGroup(tx, host.id);
    if (existing) return existing;

    const cart = await tx.cart.findUnique({ where: { userId: host.id } });
    if (!cart?.restaurantId) {
      throw new AppError(409, "Add a dish first. Everyone in the group orders from that restaurant");
    }
    return tx.groupSession.create({
      data: {
        hostUserId: host.id,
        cartId: cart.id,
        restaurantId: cart.restaurantId,
        shareCode: randomBytes(24).toString("base64url"), // 32 characters, can't be guessed
        expiresAt: new Date(Date.now() + GROUP_HOURS * 60 * 60_000),
      },
      include: { restaurant: true },
    });
  });
}

// While it's locked, only the host can change the cart.
export function setGroupLocked(host: AuthUser, locked: boolean) {
  return withHostCart(host.id, async (tx) => {
    const group = await findHostGroup(tx, host);
    return tx.groupSession.update({
      where: { id: group.id },
      data: { status: locked ? "LOCKED" : "OPEN" },
    });
  });
}

// Stops the link from working and takes the friends' items out of the cart.
export async function endGroup(host: AuthUser) {
  await withHostCart(host.id, async (tx) => {
    const group = await findHostGroup(tx, host);
    await tx.cartItem.deleteMany({ where: { cartId: group.cartId, addedByUserId: { not: host.id } } });
    await clearRestaurantIfEmpty(tx, host.id);
    await tx.groupSession.update({ where: { id: group.id }, data: { expiresAt: new Date() } });
  });
}

// ---- for everyone with the link ----

async function findByCode(db: Db, shareCode: string) {
  const group = await db.groupSession.findFirst({
    where: { shareCode, expiresAt: { gt: new Date() } },
    include: { restaurant: true, host: true },
  });
  if (!group) throw new AppError(404, "This group order doesn't exist or has ended");
  return group;
}

// Has to run after the cart is locked, so the host can't lock the group in between.
async function assertOpen(tx: Tx, shareCode: string) {
  const group = await findByCode(tx, shareCode);
  if (group.status !== "OPEN") throw new AppError(409, "The host has locked this order");
  return group;
}

// A user with only a name and food rules, so friends don't need a full signup.
export async function signupGuest({ shareCode, ...profile }: GuestInput) {
  const { restaurant } = await findByCode(prisma, shareCode);
  const { token } = await signup({
    ...profile,
    email: `guest-${randomUUID()}@example.com`,
    password: randomUUID(),
    address: `City centre, ${restaurant.city}`,
    city: restaurant.city as City,
  });
  return { token };
}

export async function viewGroup(user: AuthUser, shareCode: string) {
  const group = await findByCode(prisma, shareCode);
  const { status, expiresAt, restaurant, host } = group;
  // once it's placed, the cart is empty and may already be used for something else
  const placed = status === "PLACED";
  const [cartItems, menu] = await Promise.all([
    placed ? [] : getCartItems(prisma, group.hostUserId),
    getMenu(group.restaurantId),
  ]);
  const cart = describeCart(cartItems);

  return {
    status,
    expiresAt,
    hostName: host.name,
    restaurant: { id: restaurant.id, name: restaurant.name, isOpen: menu.isOpen },
    items: cart.items.map(({ id, name, vegType, qty, lineTotal, addedBy }) => ({
      id,
      name,
      vegType,
      qty,
      lineTotal,
      addedBy: addedBy.name,
      mine: addedBy.id === user.id,
    })),
    split: placed ? (group.split as BillShare[]) : cart.split,
    menu: menu.dishes.map((dish) => ({
      id: dish.id,
      name: dish.name,
      vegType: dish.vegType,
      price: dish.price,
      problem: whyUnsafe(user, dish),
    })),
  };
}

export async function addGroupItem(user: AuthUser, shareCode: string, dishId: string, qty: number) {
  const { hostUserId, host } = await findByCode(prisma, shareCode);
  const dish = await findSafeDish(user, dishId, host); // the friend's own diet and allergies, but the host's city

  await withHostCart(hostUserId, async (tx) => {
    await assertOpen(tx, shareCode);
    await putInCart(tx, hostUserId, user.id, dish, qty);
  });
  if (user.id !== hostUserId) {
    publishGroupEvent({ hostUserId, message: `${user.name} added ${dish.name} × ${qty}` });
  }
  return viewGroup(user, shareCode);
}

export async function removeGroupItem(user: AuthUser, shareCode: string, itemId: string) {
  const { hostUserId, cartId } = await findByCode(prisma, shareCode);

  const removed = await withHostCart(hostUserId, async (tx) => {
    await assertOpen(tx, shareCode);
    // friends can only take out what they added themselves
    const item = await tx.cartItem.findFirst({
      where: { id: itemId, cartId, addedByUserId: user.id },
      include: { dish: true },
    });
    if (!item) throw new AppError(404, "That's not one of your items");
    await tx.cartItem.delete({ where: { id: item.id } });
    await clearRestaurantIfEmpty(tx, hostUserId);
    return item;
  });
  if (user.id !== hostUserId) {
    publishGroupEvent({ hostUserId, message: `${user.name} removed ${removed.dish.name}` });
  }
  return viewGroup(user, shareCode);
}
