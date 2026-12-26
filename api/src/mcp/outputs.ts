// The output schema of every tool, with the function that turns a service result into it.
// Restaurant descriptions are left out on purpose: some contain prompt injections, so the model
// never gets to read them.
import { z } from "zod";
import { OrderStatus, VegType } from "../generated/prisma/client.js";
import type { AuthUser } from "../services/authService.js";
import type { viewCart } from "../services/cartService.js";
import type { previewOrder } from "../services/confirmationService.js";
import { whyUnsafe } from "../services/dietRules.js";
import type { trackOrder } from "../services/orderService.js";
import type { getMenu, searchRestaurants } from "../services/restaurantService.js";

type Restaurant = Awaited<ReturnType<typeof searchRestaurants>>[number];
type Menu = Awaited<ReturnType<typeof getMenu>>;
type Cart = Awaited<ReturnType<typeof viewCart>>;
type Preview = Awaited<ReturnType<typeof previewOrder>>;
type Order = Awaited<ReturnType<typeof trackOrder>>;

const restaurantName = z.object({ id: z.string(), name: z.string() });

export const searchOutput = z.object({
  restaurants: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      rating: z.number(),
      price_band: z.number(),
      open_hours: z.string(),
      is_open: z.boolean(),
      eta_minutes: z.number(),
    }),
  ),
});

export function toSearchOutput(restaurants: Restaurant[]): z.infer<typeof searchOutput> {
  return {
    restaurants: restaurants.map((r) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      rating: r.rating,
      price_band: r.priceBand,
      open_hours: r.openHours,
      is_open: r.isOpen,
      eta_minutes: r.etaMinutes,
    })),
  };
}

export const menuOutput = z.object({
  restaurant: restaurantName,
  is_open: z.boolean(),
  dishes: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      veg_type: z.enum(VegType),
      jain_friendly: z.boolean(),
      spice_level: z.number(),
      allergens: z.array(z.string()),
      price: z.number(),
      prep_minutes: z.number(),
      rating: z.number(),
      not_allowed_reason: z
        .string()
        .nullable()
        .describe("Why this user cannot order the dish (diet or allergy), or null if they can"),
    }),
  ),
});

export function toMenuOutput(user: AuthUser, menu: Menu): z.infer<typeof menuOutput> {
  return {
    restaurant: { id: menu.id, name: menu.name },
    is_open: menu.isOpen,
    dishes: menu.dishes.map((dish) => ({
      id: dish.id,
      name: dish.name,
      veg_type: dish.vegType,
      jain_friendly: dish.jainFriendly,
      spice_level: dish.spiceLevel,
      allergens: dish.allergens,
      price: dish.price,
      prep_minutes: dish.prepMinutes,
      rating: dish.rating,
      not_allowed_reason: whyUnsafe(user, dish),
    })),
  };
}

export const cartOutput = z.object({
  restaurant: restaurantName.nullable(),
  items: z.array(
    z.object({
      dish_id: z.string(),
      name: z.string(),
      qty: z.number(),
      price: z.number(),
      line_total: z.number(),
    }),
  ),
  subtotal: z.number(),
  delivery_fee: z.number(),
  total: z.number(),
});

export function toCartOutput(cart: Cart): z.infer<typeof cartOutput> {
  return {
    restaurant: cart.restaurant,
    items: cart.items.map((item) => ({
      dish_id: item.dishId,
      name: item.name,
      qty: item.qty,
      price: item.price,
      line_total: item.lineTotal,
    })),
    subtotal: cart.subtotal,
    delivery_fee: cart.deliveryFee,
    total: cart.total,
  };
}

export const previewOutput = cartOutput.extend({
  confirmation_id: z.string(),
  eta: z.string().describe("Estimated delivery time in UTC, if ordered now"),
  eta_minutes: z.number(),
  expires_at: z.string().describe("When the confirmation id stops working, in UTC"),
  needs_high_value_confirm: z.boolean(),
  over_budget: z.boolean(),
  delivery_address: z.string(),
});

export function toPreviewOutput(preview: Preview): z.infer<typeof previewOutput> {
  return {
    ...toCartOutput(preview.cart),
    confirmation_id: preview.confirmationId,
    eta: new Date(Date.now() + preview.etaMinutes * 60_000).toISOString(),
    eta_minutes: preview.etaMinutes,
    expires_at: preview.expiresAt.toISOString(),
    needs_high_value_confirm: preview.needsHighValueConfirm,
    over_budget: preview.overBudget,
    delivery_address: preview.deliveryAddress,
  };
}

export const orderOutput = z.object({
  order_id: z.string(),
  status: z.enum(OrderStatus),
  restaurant: restaurantName,
  items: z.array(
    z.object({ dish_id: z.string(), name: z.string(), qty: z.number(), price: z.number() }),
  ),
  total: z.number(),
  placed_at: z.string(),
  eta: z.string().describe("Estimated delivery time in UTC"),
});

export function toOrderOutput(order: Order): z.infer<typeof orderOutput> {
  return {
    order_id: order.id,
    status: order.status,
    restaurant: order.restaurant,
    items: order.items.map((item) => ({
      dish_id: item.dishId,
      name: item.dish.name,
      qty: item.qty,
      price: item.price,
    })),
    total: order.total,
    placed_at: order.placedAt.toISOString(),
    eta: order.eta.toISOString(),
  };
}
