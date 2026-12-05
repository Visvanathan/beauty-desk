import * as z from "zod";
import { db } from "@/lib/db";
import { leadWhere } from "@/modules/crm/service";
import { addNote, changeStage, logCall } from "@/modules/crm/actions";
import { act, ApiError, appRoute, body, formOf, intParam } from "@/modules/mobile/api";
import { leadInclude, leadRow } from "@/modules/mobile/present";

/** One enquiry: details, open tasks and the last 30 activities (calls, notes, stage moves). */
export const GET = appRoute<{ id: string }>("enquiries.view", async ({ me }, { id }) => {
  const lead = await db.lead.findFirst({
    where: { id: intParam(id), ...leadWhere(me) },
    include: {
      ...leadInclude,
      activities: { orderBy: { createdAt: "desc" }, take: 30, include: { staff: { select: { name: true } } } },
      tasks: { where: { doneAt: null }, orderBy: { dueAt: "asc" }, include: { assignedTo: { select: { name: true } } } },
    },
  });
  if (!lead) throw new ApiError(404, "Lead not found.");
  return {
    ...leadRow(lead),
    alt_phone: lead.altPhone,
    email: lead.email,
    city: lead.city,
    preferred_mode: lead.preferredMode,
    preferred_timing: lead.preferredTiming,
    message: lead.message,
    lost_reason: lead.lostReason,
    visit_at: lead.visitAt?.toISOString() ?? null,
    tasks: lead.tasks.map((t) => ({ id: t.id, title: t.title, due_at: t.dueAt.toISOString(), assigned_to: t.assignedTo?.name ?? null })),
    activities: lead.activities.map((a) => ({ id: a.id, kind: a.kind, outcome: a.outcome, body: a.body, meta: a.meta, by: a.staff?.name ?? null, at: a.createdAt.toISOString() })),
  };
});

/** Times are "YYYY-MM-DDTHH:mm" in the academy's time zone; `follow_up_pick` is one of the options' picks. */
const followUp = { follow_up_pick: z.string().max(20).optional(), next_follow_up_at: z.string().max(20).optional() };
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("stage"), stage_id: z.number().int().positive(), lost_reason: z.string().max(120).optional(), retry_on: z.string().max(10).optional(), visit_at: z.string().max(20).optional(), note: z.string().max(2000).optional(), ...followUp }),
  z.object({ action: z.literal("call"), outcome: z.string().max(20), note: z.string().max(2000).optional(), temperature: z.enum(["HOT", "WARM", "COLD"]).optional(), stage_id: z.number().int().positive().optional(), lost_reason: z.string().max(120).optional(), ...followUp }),
  z.object({ action: z.literal("note"), body: z.string().max(5000) }),
]);

/** Move the stage, log a call (with the next follow-up) or add a note, through the dashboard's actions. */
export const PATCH = appRoute<{ id: string }>("enquiries.edit", async ({ request }, { id }) => {
  const leadId = intParam(id);
  const b = await body(request, Body);
  const common = (x: { follow_up_pick?: string; next_follow_up_at?: string }) => ({ followUpPick: x.follow_up_pick, nextFollowUpAt: x.next_follow_up_at });
  if (b.action === "note") return act(() => addNote(leadId, undefined, formOf({ body: b.body })));
  if (b.action === "stage") return act(() => changeStage(leadId, undefined, formOf({ stageId: b.stage_id, lostReason: b.lost_reason, retryOn: b.retry_on, visitAt: b.visit_at, note: b.note, ...common(b) })));
  return act(() => logCall(leadId, undefined, formOf({ outcome: b.outcome, note: b.note, temperature: b.temperature, stageId: b.stage_id, lostReason: b.lost_reason, ...common(b) })));
});
