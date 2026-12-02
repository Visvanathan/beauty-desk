import "server-only";
import { PrismaClient } from "@/generated/prisma/client";
import { databaseAdapter, databaseUrl } from "./db-config";

function createClient() {
  return new PrismaClient({ adapter: databaseAdapter() });
}

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createClient>; prismaUrl?: string; prismaClass?: unknown };

// One Prisma client per process, re-used across hot reloads in development.
// A new client is made when DATABASE_URL changes (e.g. after editing .env), or when the
// generated client changes (after `prisma migrate dev`), so new tables work without a restart.
if (!globalForPrisma.prisma || globalForPrisma.prismaUrl !== databaseUrl() || globalForPrisma.prismaClass !== PrismaClient) {
  void globalForPrisma.prisma?.$disconnect();
  globalForPrisma.prisma = createClient();
  globalForPrisma.prismaUrl = databaseUrl();
  globalForPrisma.prismaClass = PrismaClient;
}

export const db = globalForPrisma.prisma;
