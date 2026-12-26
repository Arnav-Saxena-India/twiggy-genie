import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, "must be at least 32 characters"),
  ENFORCE_OPENING_HOURS: z.stringbool().default(true),
  ENABLE_SUGGESTIONS: z.stringbool().default(false),
  ENABLE_GROUP: z.stringbool().default(false),
  PORT: z.coerce.number().int().default(4000),
});

// crash on startup if something is missing
export const config = envSchema.parse(process.env);
