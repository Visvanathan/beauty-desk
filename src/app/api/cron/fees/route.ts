import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { runFeeSchedule } from "@/modules/fees/schedule";

/**
 * The fee schedule: late fees, WhatsApp fee reminders and expired payment links.
 * Call it once a day (10 am suits reminders) with the CRON_SECRET from .env (README → Schedule):
 *   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-site/api/cron/fees
 */
async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const ok = !!secret && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return Response.json({ error: secret ? "Unauthorised" : "Set CRON_SECRET in .env first" }, { status: 401 });
  return Response.json({ ok: true, ...(await runFeeSchedule()) });
}

export const GET = run;
export const POST = run;
