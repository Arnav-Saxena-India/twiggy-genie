import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // env() from prisma throws when this is missing, and "prisma generate" doesn't need it
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
