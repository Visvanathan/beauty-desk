import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Migrations need a direct (non-pooled) connection. Locally that is DATABASE_URL. On Vercel the Neon
 * integration sets DATABASE_URL_UNPOOLED / POSTGRES_URL_NON_POOLING (and the pooled ones), and a Prisma
 * Postgres database connected with the "DEMO" prefix sets DEMO_DATABASE_URL.
 */
const migrationUrl =
  process.env["DATABASE_URL_UNPOOLED"] ||
  process.env["POSTGRES_URL_NON_POOLING"] ||
  process.env["DATABASE_URL"] ||
  process.env["POSTGRES_PRISMA_URL"] ||
  process.env["POSTGRES_URL"] ||
  process.env["DEMO_DATABASE_URL"];

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    // `npx prisma db seed` → empty academy; `npx prisma db seed -- --demo` → with demo data
    seed: "tsx prisma/seed/index.ts",
  },
  datasource: {
    url: migrationUrl,
  },
});
