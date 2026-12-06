/** Settings shared by the Playwright config, its global setup and the tests. */

export const E2E_PORT = Number(process.env.E2E_PORT) || 3100;

export const OWNER = { email: "owner@e2e.test", password: "e2e-owner-pass" };

/** The test database: E2E_DATABASE_URL, or DATABASE_URL pointed at beautydesk_e2e. Refuses any name without "e2e" or "test". */
export function e2eDatabaseUrl(): string {
  const from = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL;
  if (!from) throw new Error("Set E2E_DATABASE_URL (or DATABASE_URL) for the browser tests.");
  const url = new URL(from);
  if (!process.env.E2E_DATABASE_URL) url.pathname = "/beautydesk_e2e";
  const name = url.pathname.slice(1);
  if (!/e2e|test/i.test(name)) throw new Error(`Refusing to run browser tests on database "${name}": its name must contain "e2e" or "test", because the tests empty it.`);
  return url.toString();
}

/** The app's environment for the test server: test database, no demo mode, no real messages or payments. */
export function e2eEnv(): Record<string, string> {
  return {
    DATABASE_URL: e2eDatabaseUrl(),
    NEXT_DIST_DIR: ".next-e2e",
    // the Vercel / Neon variables would win over DATABASE_URL in some places; blank them
    DATABASE_URL_UNPOOLED: "",
    POSTGRES_URL_NON_POOLING: "",
    POSTGRES_PRISMA_URL: "",
    POSTGRES_URL: "",
    AUTH_SECRET: process.env.AUTH_SECRET || "e2e-only-not-a-real-secret-0123456789",
    APP_URL: `http://localhost:${E2E_PORT}`,
    ADMIN_EMAIL: OWNER.email,
    ADMIN_PASSWORD: OWNER.password,
    DEMO_MODE: "",
    ALLOW_DEMO: "",
    OTP_DRIVER: "",
    MAIL_ENABLED: "false",
    SMS_ENABLED: "false",
    WHATSAPP_ENABLED: "false",
    RAZORPAY_KEY_ID: "",
    RAZORPAY_KEY_SECRET: "",
    RAZORPAY_WEBHOOK_SECRET: "",
    VIDEO_PROVIDER: "local",
    UPSTASH_REDIS_REST_URL: "",
    UPSTASH_REDIS_REST_TOKEN: "",
    TRUSTED_PROXY_HOPS: "0",
  };
}
