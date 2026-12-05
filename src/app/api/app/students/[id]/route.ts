import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { formatPhone } from "@/modules/crm/rules";
import { branchScope, can } from "@/modules/team/access";
import { feeSummaries } from "@/modules/fees/service";
import { summaries } from "@/modules/attendance/service";
import { ApiError, appRoute, intParam } from "@/modules/mobile/api";

/** A student's card: contact, courses with attendance %, and the fee balance when the role has Fees. */
export const GET = appRoute<{ id: string }>("students.view", async ({ me }, { id }) => {
  const scope = branchScope(me);
  const s = await db.student.findFirst({
    where: { id: intParam(id), ...(scope && { branchId: { in: scope } }) },
    include: {
      branch: { select: { name: true } },
      enrolments: { orderBy: { id: "desc" }, include: { course: { select: { name: true } }, batch: { select: { id: true, name: true } } } },
    },
  });
  if (!s) throw new ApiError(404, "Student not found.");
  const settings = await getSettings();
  const [attendance, fees] = await Promise.all([
    summaries(s.enrolments.map((e) => e.id), settings),
    can(me, "fees.view") ? feeSummaries([s.id], settings.timezone) : null,
  ]);
  const f = fees?.get(s.id);
  return {
    id: s.id,
    name: s.name,
    admission_no: s.admissionNo,
    phone: s.phone,
    phone_display: formatPhone(s.phone),
    email: s.email,
    photo: s.photo,
    status: s.status,
    type: s.type,
    branch: s.branch.name,
    guardian: s.guardianName ? { name: s.guardianName, relation: s.guardianRelation, phone: s.guardianPhone } : null,
    enrolments: s.enrolments.map((e) => {
      const a = attendance.get(e.id);
      return { id: e.id, course: e.course.name, batch: e.batch, mode: e.mode, status: e.status, start_date: e.startDate?.toISOString().slice(0, 10) ?? null, attendance: a ?? null };
    }),
    fees: fees ? (f ? { total: f.total, paid: f.paid, balance: f.balance, overdue: f.overdue, due_now: f.dueNow, next_due: f.nextDue } : { total: 0, paid: 0, balance: 0, overdue: 0, due_now: 0, next_due: null }) : null,
  };
});
