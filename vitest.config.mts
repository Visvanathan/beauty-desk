import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Unit tests for the plain business rules (pricing, coupons, COD, order flow, signatures…).
// They never touch a real database: "@/lib/db" is swapped for a stub each test fills in.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^server-only$/, replacement: here("./tests/support/server-only-stub.cjs") },
      { find: /^@\/lib\/db$/, replacement: here("./tests/support/db-stub.ts") },
      { find: /^@\//, replacement: here("./src/") },
    ],
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    env: { AUTH_SECRET: "unit-test-secret", TZ: "UTC" },
    restoreMocks: true,
  },
});
