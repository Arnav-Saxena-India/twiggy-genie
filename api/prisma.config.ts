import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Not Prisma's env() helper: that throws during "prisma generate", which needs no database.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
