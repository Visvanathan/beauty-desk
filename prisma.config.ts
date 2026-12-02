import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    // `npx prisma db seed` → empty academy; `npx prisma db seed -- --demo` → with demo data
    seed: "tsx prisma/seed/index.ts",
  },
  datasource: {
    // Migrations use the direct (non-pooled) connection; DEMO_DATABASE_URL is the Vercel Prisma Postgres one
    url: process.env["DATABASE_URL"] || process.env["DEMO_DATABASE_URL"],
  },
});
