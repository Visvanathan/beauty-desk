/**
 * A fresh demo academy for the browser tests: empty the test database (never the one in .env, see
 * env.ts), run the migrations and seed the demo data. Run by the Playwright web server command
 * before `next build`, because the build prerenders pages from the database.
 */
import "dotenv/config";
import { execSync } from "node:child_process";
import { Client } from "pg";
import { e2eDatabaseUrl, e2eEnv } from "./env";

async function main() {
  const url = e2eDatabaseUrl();
  const schema = new URL(url).searchParams.get("schema") ?? "public";
  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    await db.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await db.query(`CREATE SCHEMA "${schema}"`);
  } finally {
    await db.end();
  }
  const env = { ...process.env, ...e2eEnv() };
  execSync("npx prisma migrate deploy", { env, stdio: "inherit" });
  execSync("npx prisma db seed -- --demo", { env, stdio: "inherit" });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
