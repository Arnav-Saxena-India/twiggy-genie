import { z } from "zod";
import { ALLERGENS, CITIES } from "./constants.js";
import { Diet } from "./generated/prisma/client.js";
import { normaliseAllergen } from "./services/guardrails.js";

// "pune" -> "Pune"
const city = z.string().transform((value, ctx) => {
  const match = CITIES.find((name) => name.toLowerCase() === value.trim().toLowerCase());
  if (!match) {
    ctx.addIssue({ code: "custom", message: `City must be one of: ${CITIES.join(", ")}` });
    return z.NEVER;
  }
  return match;
});

// Reject unknown allergens. If we saved a typo it would never match a dish and the user
// would think they are protected.
const allergen = z.string().transform(normaliseAllergen).pipe(z.enum(ALLERGENS));

// allergens someone mentions in chat that may not be in their profile
export const avoidAllergensSchema = z
  .array(allergen)
  .default([])
  .describe(
    `Allergens the user mentioned in this chat. The ones in their profile are always checked. One of: ${ALLERGENS.join(", ")}. Common Hindi names like moongfali or kaju work too`,
  );

const diet = z.enum(Diet);
const budget = z.number().int().positive().max(1_000_000);
const email = z.string().trim().toLowerCase().pipe(z.email());

// bcrypt ignores everything after 72 bytes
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

// query params are always strings, so convert them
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

const shareCode = z.string().regex(/^[\w-]{32}$/, "This group link is not valid");

export const groupParamsSchema = z.object({ shareCode });
export const groupItemParamsSchema = z.object({ shareCode, itemId: z.uuid() });
export const lockGroupSchema = z.object({ locked: z.boolean() });

export const guestSchema = z.object({
  shareCode,
  name: signupSchema.shape.name,
  diet,
  allergens: z.array(allergen).default([]),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type EvalTokenInput = z.infer<typeof evalTokenSchema>;
export type SearchInput = z.infer<typeof searchSchema>;
export type GuestInput = z.infer<typeof guestSchema>;
export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;
