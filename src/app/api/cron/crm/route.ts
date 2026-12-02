import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { runCrmSchedule } from "@/modules/crm/automations";

/**
 * The enquiry schedule: visit reminders, the counsellors' morning list and old-code clean-up.
 * Call it every 15 minutes with the CRON_SECRET from .env (README → Schedule):
 *   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-site/api/cron/crm
 * The background worker (BullMQ) replaces this in a later phase; until then any cron works.
 */
async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const ok = !!secret && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return Response.json({ error: secret ? "Unauthorised" : "Set CRON_SECRET in .env first" }, { status: 401 });
  return Response.json({ ok: true, ...(await runCrmSchedule()) });
}

export const GET = run;
export const POST = run;
