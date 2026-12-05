import { db } from "@/lib/db";
import { getStages, lostReasons } from "@/modules/crm/service";
import { CALL_OUTCOMES } from "@/modules/crm/labels";
import { QUICK_PICKS } from "@/modules/crm/rules";
import { appRoute } from "@/modules/mobile/api";

/** The lists the app's enquiry forms need: stages, sources, courses, call outcomes, follow-up picks, lost reasons. */
export const GET = appRoute("enquiries.view", async () => {
  const [{ stages }, sources, courses, reasons] = await Promise.all([
    getStages("ACADEMY"),
    db.leadSource.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true } }),
    db.course.findMany({ where: { status: "PUBLISHED" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    lostReasons(),
  ]);
  return {
    stages: stages.map((s) => ({ id: s.id, name: s.name, color: s.color, is_won: s.isWon, is_lost: s.isLost, asks_visit: s.asksVisit })),
    sources,
    courses,
    call_outcomes: Object.entries(CALL_OUTCOMES).map(([value, label]) => ({ value, label })),
    follow_up_picks: Object.entries(QUICK_PICKS).map(([value, label]) => ({ value, label })),
    lost_reasons: reasons,
  };
});
