import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { runLearningSchedule } from "@/modules/learning/schedule";

/**
 * The online learning schedule: cancel unpaid checkouts, poll videos still encoding, flag shared
 * accounts, send nudges and any due online certificates. Call it every 10–15 minutes with the
 * CRON_SECRET from .env (README → Schedule):
 *   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-site/api/cron/learning
 */
async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const ok = !!secret && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return Response.json({ error: secret ? "Unauthorised" : "Set CRON_SECRET in .env first" }, { status: 401 });
  return Response.json({ ok: true, ...(await runLearningSchedule()) });
}

export const GET = run;
export const POST = run;
