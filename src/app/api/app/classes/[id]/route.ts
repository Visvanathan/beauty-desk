import { db } from "@/lib/db";
import { zonedIsoDate } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { can } from "@/modules/team/access";
import { batchWhere } from "@/modules/batches/service";
import { registerState } from "@/modules/attendance/rules";
import { expectedEnrolments, onLeave, registerConfig } from "@/modules/attendance/service";
import { ApiError, appRoute, intParam } from "@/modules/mobile/api";
import { classInclude, classRow } from "@/modules/mobile/present";

/** One class with its register: every expected student, their mark and whether they are on leave. */
export const GET = appRoute<{ id: string }>("attendance.view", async ({ me }, { id }) => {
  const s = await db.classSession.findFirst({ where: { id: intParam(id), batch: batchWhere(me) }, include: classInclude });
  if (!s) throw new ApiError(404, "Class not found.");
  const settings = await getSettings();
  const state = registerState(s, registerConfig(settings), new Date());
  const [expected, marks] = await Promise.all([
    expectedEnrolments(s),
    db.attendance.findMany({ where: { classSessionId: s.id }, include: { enrolment: { select: { student: { select: { id: true, name: true, admissionNo: true } } } } } }),
  ]);
  const leave = await onLeave(zonedIsoDate(s.startAt, settings.timezone), expected);
  const markBy = new Map(marks.map((m) => [m.enrolmentId, m]));
  const rows = [
    ...expected.map((e) => ({ enrolmentId: e.id, student: e.student })),
    ...marks.filter((m) => !expected.some((e) => e.id === m.enrolmentId)).map((m) => ({ enrolmentId: m.enrolmentId, student: m.enrolment.student })),
  ];
  const canEdit = can(me, "attendance.edit");
  return {
    class: classRow(s, state),
    can_mark: canEdit && (state === "open" || state === "not_open" || (state === "closed" && can(me, "attendance.delete"))),
    change_needs_reason: state === "closed",
    students: rows.map((r) => {
      const m = markBy.get(r.enrolmentId);
      return {
        enrolment_id: r.enrolmentId,
        student: { id: r.student.id, name: r.student.name, admission_no: r.student.admissionNo },
        mark: m?.status ?? null,
        marked_at: m?.markedAt.toISOString() ?? null,
        on_leave: leave.has(r.enrolmentId),
      };
    }),
  };
});
