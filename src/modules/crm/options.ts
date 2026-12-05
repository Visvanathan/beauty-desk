import "server-only";
import { BRIDAL_PIPELINE_ON } from "@/modules/crm/labels";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import type { StaffWithRole } from "@/modules/team/access";
import type { LeadType } from "@/generated/prisma/client";
import { assignableStaff, canAssign, getStages, lostReasons } from "./service";

type Stages = Awaited<ReturnType<typeof getStages>>;
const toOptions = (s: Stages) => s.stages.map((x) => ({ id: x.id, name: x.name, isWon: x.isWon, isLost: x.isLost, asksVisit: x.asksVisit }));

/**
 * Everything the enquiry screens need for their pickers and modals. `pipeline` picks which stages
 * `stages` / `stageOptions` hold; `stageOptionsFor` gives either pipeline's (the follow-up list mixes both).
 */
export async function enquiryOptions(me: StaffWithRole, pipeline: LeadType = "ACADEMY") {
  const [settings, sources, courses, staff, academy, bridal, reasons] = await Promise.all([
    getSettings(),
    db.leadSource.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.course.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    assignableStaff(),
    getStages("ACADEMY"),
    getStages("PARLOUR"),
    lostReasons(),
  ]);
  const stages = pipeline === "PARLOUR" ? bridal : academy;
  const byType = { ACADEMY: toOptions(academy), PARLOUR: toOptions(bridal) };
  return {
    settings,
    tz: settings.timezone,
    sources,
    courses,
    staff: staff.map((s) => ({ id: s.id, name: s.name })),
    pipeline,
    /** the bridal pipeline is offered only when the parlour is switched on */
    bridalOn: BRIDAL_PIPELINE_ON && settings.feature_parlour,
    stages,
    stageOptions: byType[pipeline],
    stageOptionsFor: (type: LeadType) => byType[type],
    lostReasons: reasons,
    canAssign: canAssign(me),
  };
}
