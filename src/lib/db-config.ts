import { PrismaPg } from "@prisma/adapter-pg";

/**
 * The PostgreSQL connection string. DATABASE_URL normally; on Vercel the Neon integration also sets
 * POSTGRES_PRISMA_URL / POSTGRES_URL, and a Prisma Postgres database connected with the "DEMO" prefix
 * provides DEMO_DATABASE_URL_POOLED instead.
 */
export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_PRISMA_URL || process.env.POSTGRES_URL || process.env.DEMO_DATABASE_URL_POOLED || undefined;
}

/** Builds the PostgreSQL driver config from DATABASE_URL (postgresql://user:pass@host:port/db?schema=public). */
export function databaseConfig(url = databaseUrl()) {
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
  const schema = new URL(url).searchParams.get("schema") ?? undefined;
  return {
    pool: { connectionString: url, max: 10 },
    // `?schema=` is a Prisma URL option, not a pg one, so it goes to the adapter separately
    options: schema ? { schema } : undefined,
  };
}

/** The Prisma driver adapter for DATABASE_URL. Shared by the app, the worker and the seed. */
export function databaseAdapter(url = databaseUrl()) {
  const { pool, options } = databaseConfig(url);
  return new PrismaPg(pool, options);
}
