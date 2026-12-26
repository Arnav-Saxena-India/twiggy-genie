import { z } from "zod";
import { ALLERGENS, CITIES } from "./constants.js";
import { Diet } from "./generated/prisma/client.js";

// Accepts any letter case and returns the dataset spelling, e.g. "pune" becomes "Pune".
const city = z.string().transform((value, ctx) => {
  const match = CITIES.find((name) => name.toLowerCase() === value.trim().toLowerCase());
  if (!match) {
    ctx.addIssue({ code: "custom", message: `City must be one of: ${CITIES.join(", ")}` });
    return z.NEVER;
  }
  return match;
});

// Unknown allergens are rejected: saving one that matches no dish would protect nobody.
const allergen = z.string().trim().toLowerCase().pipe(z.enum(ALLERGENS));

const diet = z.enum(Diet);
const budget = z.number().int().positive().max(1_000_000);
const email = z.string().trim().toLowerCase().pipe(z.email());

// bcrypt ignores everything after 72 bytes, so longer passwords are rejected.
const password = z
  .string()
  .min(8)
  .refine((value) => Buffer.byteLength(value) <= 72, "Password must be at most 72 bytes");

const location = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const signupSchema = z.object({
  email,
  password,
  name: z.string().trim().min(1).max(100),
  address: z.string().trim().min(1).max(300),
  city,
  location: location.optional(),
  diet,
  allergens: z.array(allergen).default([]),
  defaultBudget: budget.nullish(),
});

export const loginSchema = z.object({ email, password: z.string() });

export const updateProfileSchema = z
  .object({
    name: signupSchema.shape.name,
    address: signupSchema.shape.address,
    city,
    location,
    diet,
    allergens: z.array(allergen),
    defaultBudget: budget.nullable(),
  })
  .partial();

export const evalTokenSchema = z.object({
  diet,
  allergens: z.array(allergen).default([]),
  city,
  budget: budget.nullish(),
});

// Query strings arrive as text, so numbers and booleans are converted here.
export const searchSchema = z.object({
  city: city.optional(),
  cuisine: z.string().trim().min(1).max(50).optional(),
  vegOnly: z.stringbool().optional(),
  maxPrice: z.coerce.number().positive().optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxEta: z.coerce.number().positive().optional(),
});

export const menuParamsSchema = z.object({
  restaurantId: z.string().regex(/^R\d+$/, "Must look like R001"),
});

const qty = z.number().int().min(1).max(50);

export const addToCartSchema = z.object({
  dishId: z.string().regex(/^D\d+$/, "Must look like D0001"),
  qty: qty.default(1),
});

export const updateQtySchema = z.object({ qty });

export const cartItemParamsSchema = z.object({ itemId: z.uuid() });

export const placeOrderSchema = z.object({
  confirmationId: z.uuid(),
  confirmHighValue: z.boolean().default(false),
});

export const orderParamsSchema = z.object({ orderId: z.uuid() });

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type EvalTokenInput = z.infer<typeof evalTokenSchema>;
export type SearchInput = z.infer<typeof searchSchema>;
export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;
