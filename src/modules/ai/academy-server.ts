import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { db } from "@/lib/db";
import { like } from "@/lib/search";
import { addDays, dateOnly, isIsoDate, todayIso, zonedToUtc } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import type { Prisma } from "@/generated/prisma/client";
import type { Settings } from "@/modules/settings/defaults";
import { branchScope, can, type StaffWithRole } from "@/modules/team/access";
import type { Permission } from "@/modules/team/permissions";
import { leadWhere } from "@/modules/crm/service";
import { formatPhone } from "@/modules/crm/rules";
import { batchWhere } from "@/modules/batches/service";
import { registerState } from "@/modules/attendance/rules";
import { registerConfig, summaries } from "@/modules/attendance/service";
import { feeSummaries } from "@/modules/fees/service";
import { insightScope, topOverdue, unpaidInstalments, upcomingBatches } from "@/modules/insights/service";
import { businessSummary } from "@/modules/insights/summary";

/**
 * The read-only "Academy Assistant" MCP server behind /mcp/academy, adapted from the E-Commerce
 * project's shop assistant. A fresh server is built per request for the signed-in staff member;
 * each tool is listed only when their role has that section (Owners see every tool), and the
 * same branch and "own records only" rules as the dashboard apply.
 */

const result = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });
const failure = (text: string) => ({ content: [{ type: "text" as const, text }], isError: true });
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const inr = (v: number) => formatINR(v);

type Ctx = { me: StaffWithRole; settings: Settings; tz: string; when: (d: Date | null | undefined) => string | null; time: (d: Date) => string };
type Tool = { permission: Permission; academy?: boolean; bookings?: boolean; register: (server: McpServer, ctx: Ctx) => void };

/** "today" / "tomorrow" / "yesterday" / YYYY-MM-DD → an ISO day in the academy's zone. */
const dayArg = z.string().max(10).optional().describe('"today" (default), "tomorrow", "yesterday" or a date as YYYY-MM-DD.');
function resolveDay(v: string | undefined, tz: string): string | null {
  const today = todayIso(tz);
  if (!v || v === "today") return today;
  if (v === "tomorrow") return addDays(today, 1);
  if (v === "yesterday") return addDays(today, -1);
  return isIsoDate(v) ? v : null;
}

const tools: Tool[] = [
  {
    permission: "dashboard.view",
    register: (server, { me }) =>
      server.registerTool(
        "business-summary",
        {
          title: "Business summary",
          description:
            "How the academy is doing for a period: enquiries, admissions, conversion, money collected (course fees, online sales, bookings), expenses, profit, fees overdue and the students who owe most. Amounts are Indian rupees.",
          inputSchema: { period: z.enum(["today", "week", "month", "last_month", "fy"]).optional().describe("Default: this month. fy = this financial year (April to March).") },
          annotations: readOnly,
        },
        async ({ period }) => {
          const s = await businessSummary(me, period ?? "month");
          return result({
            ...s,
            collected: inr(s.collected),
            collected_by_stream: Object.fromEntries(Object.entries(s.collected_by_stream).map(([k, v]) => [k, inr(v)])),
            expenses: inr(s.expenses),
            profit: inr(s.profit),
            fees_overdue: inr(s.fees_overdue),
            fees_due_today: inr(s.fees_due_today),
            most_overdue: s.most_overdue.map((o) => ({ ...o, phone: formatPhone(o.phone), balance: inr(o.balance) })),
          });
        },
      ),
  },
  {
    permission: "enquiries.view",
    register: (server, { me, tz, when }) =>
      server.registerTool(
        "find-enquiries",
        {
          title: "Find enquiries",
          description:
            "Course enquiries (leads), newest first, up to 25. Search by name or phone, filter by stage name, only follow-ups due (overdue or today), only the signed-in person's own leads, or leads added in a period.",
          inputSchema: {
            search: z.string().max(60).optional().describe("Name or phone."),
            stage: z.string().max(60).optional().describe('Stage name, e.g. "New", "Contacted", "Visit booked", "Lost".'),
            follow_ups_due: z.boolean().optional().describe("Only open leads whose next follow-up is today or overdue."),
            mine: z.boolean().optional().describe("Only leads owned by the signed-in staff member."),
            added: z.enum(["today", "week", "month"]).optional().describe("Added today, in the last 7 days, or this calendar month."),
          },
          annotations: readOnly,
        },
        async ({ search, stage, follow_ups_due, mine, added }) => {
          const today = todayIso(tz);
          const and: Prisma.LeadWhereInput[] = [leadWhere(me), { type: "ACADEMY" }];
          const q = search?.trim();
          if (q) {
            const digits = q.replace(/\D/g, "");
            and.push({ OR: [{ name: like(q) }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : [])] });
          }
          if (stage) and.push({ stage: { name: like(stage.trim()) } });
          if (follow_ups_due) and.push({ stage: { isWon: false, isLost: false }, nextFollowUpAt: { lt: zonedToUtc(addDays(today, 1), "00:00", tz) } });
          if (mine) and.push({ ownerId: me.id });
          if (added) and.push({ createdAt: { gte: zonedToUtc(added === "today" ? today : added === "week" ? addDays(today, -6) : `${today.slice(0, 7)}-01`, "00:00", tz) } });
          const [leads, total] = await Promise.all([
            db.lead.findMany({
              where: { AND: and },
              include: { stage: true, source: true, owner: { select: { name: true } }, courses: { select: { course: { select: { name: true } } } } },
              orderBy: follow_ups_due ? { nextFollowUpAt: "asc" } : { createdAt: "desc" },
              take: 25,
            }),
            db.lead.count({ where: { AND: and } }),
          ]);
          return result({
            total_matching: total,
            showing: leads.length,
            enquiries: leads.map((l) => ({
              id: l.id,
              name: l.name,
              phone: formatPhone(l.phone),
              stage: l.stage.name,
              temperature: l.temperature,
              source: l.source.name,
              courses: l.courses.map((c) => c.course.name),
              owner: l.owner?.name ?? null,
              next_follow_up: when(l.nextFollowUpAt),
              lost_reason: l.lostReason,
              added: when(l.createdAt),
            })),
          });
        },
      ),
  },
  {
    permission: "students.view",
    register: (server, { me, tz }) =>
      server.registerTool(
        "find-students",
        {
          title: "Find students",
          description: "Students by name, phone or admission number (up to 25), with their current courses and, when allowed, fee balance and overdue amount.",
          inputSchema: {
            search: z.string().max(60).optional().describe("Name, phone or admission number. Leave out for the newest students."),
            status: z.enum(["ACTIVE", "ON_HOLD", "COMPLETED", "DROPPED", "ALUMNI"]).optional(),
          },
          annotations: readOnly,
        },
        async ({ search, status }) => {
          const scope = branchScope(me);
          const q = search?.trim();
          const digits = q?.replace(/\D/g, "") ?? "";
          const where: Prisma.StudentWhereInput = {
            archivedAt: null,
            ...(scope && { branchId: { in: scope } }),
            ...(status && { status }),
            ...(q && { OR: [{ name: like(q) }, { admissionNo: like(q) }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : [])] }),
          };
          const rows = await db.student.findMany({
            where,
            orderBy: { createdAt: "desc" },
            take: 25,
            select: { id: true, name: true, phone: true, admissionNo: true, status: true, branch: { select: { name: true } }, enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } }, select: { course: { select: { name: true } }, batch: { select: { name: true } } } } },
          });
          const fees = can(me, "fees.view") ? await feeSummaries(rows.map((r) => r.id), tz) : null;
          return result({
            count: rows.length,
            students: rows.map((s) => {
              const f = fees?.get(s.id);
              return {
                admission_no: s.admissionNo,
                name: s.name,
                phone: formatPhone(s.phone),
                status: s.status,
                branch: s.branch.name,
                courses: s.enrolments.map((e) => (e.batch ? `${e.course.name} (${e.batch.name})` : e.course.name)),
                ...(fees && { fee_balance: inr(f?.balance ?? 0), fee_overdue: inr(f?.overdue ?? 0) }),
              };
            }),
          });
        },
      ),
  },
  {
    permission: "students.view",
    register: (server, { me, settings, tz }) =>
      server.registerTool(
        "student-details",
        {
          title: "Student details",
          description: "One student by admission number or phone: contact, guardian, each course with batch, status and attendance %, and (when allowed) fees paid, balance, overdue and the next due date.",
          inputSchema: { student: z.string().min(3).max(40).describe("Admission number (e.g. MAIN-260042) or phone number.") },
          annotations: readOnly,
        },
        async ({ student }) => {
          const scope = branchScope(me);
          const digits = student.replace(/\D/g, "");
          const s = await db.student.findFirst({
            where: { ...(scope && { branchId: { in: scope } }), OR: [{ admissionNo: { equals: student.trim(), mode: "insensitive" } }, ...(digits.length >= 10 ? [{ phone: { endsWith: digits.slice(-10) } }] : [])] },
            include: { branch: { select: { name: true } }, enrolments: { orderBy: { id: "desc" }, include: { course: { select: { name: true } }, batch: { select: { name: true } } } } },
          });
          if (!s) return failure("No student found with that admission number or phone in your branches.");
          const [attendance, fees] = await Promise.all([summaries(s.enrolments.map((e) => e.id), settings), can(me, "fees.view") ? feeSummaries([s.id], tz) : null]);
          const f = fees?.get(s.id);
          return result({
            admission_no: s.admissionNo,
            name: s.name,
            phone: formatPhone(s.phone),
            email: s.email,
            status: s.status,
            type: s.type,
            branch: s.branch.name,
            guardian: s.guardianName ? `${s.guardianName}${s.guardianRelation ? ` (${s.guardianRelation})` : ""} ${formatPhone(s.guardianPhone)}`.trim() : null,
            courses: s.enrolments.map((e) => ({ course: e.course.name, batch: e.batch?.name ?? null, mode: e.mode, status: e.status, attendance: attendance.get(e.id) ?? null })),
            ...(fees && { fees: f ? { total: inr(f.total), paid: inr(f.paid), balance: inr(f.balance), overdue: inr(f.overdue), next_due: f.nextDue } : "No fee plan" }),
          });
        },
      ),
  },
  {
    permission: "fees.view",
    academy: true,
    register: (server, { me, tz }) =>
      server.registerTool(
        "overdue-fees",
        {
          title: "Overdue fees",
          description: "Students with fee instalments past their due date, biggest balance first (up to 25), with the total overdue and what falls due in the next 7 days.",
          inputSchema: {},
          annotations: readOnly,
        },
        async () => {
          const today = todayIso(tz);
          const { scope } = await insightScope(me, null);
          const rows = await unpaidInstalments(scope, today, addDays(today, 7));
          const overdue = rows.filter((r) => r.due < today);
          const soon = rows.filter((r) => r.due >= today);
          return result({
            total_overdue: inr(overdue.reduce((n, r) => n + r.balance, 0)),
            students_overdue: new Set(overdue.map((r) => r.studentId)).size,
            due_next_7_days: inr(soon.reduce((n, r) => n + r.balance, 0)),
            students: topOverdue(rows, today, 25).map((o) => ({ name: o.name, phone: formatPhone(o.phone), course: o.course, balance: inr(o.balance), days_overdue: o.days })),
          });
        },
      ),
  },
  {
    permission: "batches.view",
    academy: true,
    register: (server, { me, settings, tz, time }) =>
      server.registerTool(
        "classes-on-day",
        {
          title: "Classes on a day",
          description: "Every class on a day in the staff member's branches (trainers: their own batches): time, batch, course, trainer, room, topic, register state and how many were present.",
          inputSchema: { date: dayArg },
          annotations: readOnly,
        },
        async ({ date }) => {
          const day = resolveDay(date, tz);
          if (!day) return failure("Give the date as YYYY-MM-DD.");
          const sessions = await db.classSession.findMany({
            where: { date: dateOnly(day), batch: batchWhere(me) },
            orderBy: [{ startAt: "asc" }, { id: "asc" }],
            include: { batch: { select: { name: true, course: { select: { name: true } }, branch: { select: { name: true } } } }, trainer: { select: { staff: { select: { name: true } } } }, classroom: { select: { name: true } }, topic: { select: { title: true } } },
          });
          const marks = await db.attendance.groupBy({ by: ["classSessionId"], where: { classSessionId: { in: sessions.map((s) => s.id) }, status: { in: ["PRESENT", "LATE"] } }, _count: { _all: true } });
          const present = new Map(marks.map((m) => [m.classSessionId, m._count._all]));
          const cfg = registerConfig(settings);
          const now = new Date();
          return result({
            date: day,
            count: sessions.length,
            classes: sessions.map((s) => ({
              time: `${time(s.startAt)}–${time(s.endAt)}`,
              batch: s.batch.name,
              course: s.batch.course.name,
              branch: s.batch.branch.name,
              trainer: s.trainer?.staff?.name ?? null,
              room: s.classroom?.name ?? null,
              topic: s.topic?.title ?? s.topicCovered ?? null,
              status: s.status,
              register: registerState(s, cfg, now),
              present: present.get(s.id) ?? 0,
            })),
          });
        },
      ),
  },
  {
    permission: "batches.view",
    academy: true,
    register: (server, { me, tz }) =>
      server.registerTool(
        "upcoming-batches",
        {
          title: "Batches starting soon",
          description: "Batches starting in the next 30 days with seats filled and capacity.",
          inputSchema: {},
          annotations: readOnly,
        },
        async () => {
          const { scope } = await insightScope(me, null);
          const rows = await upcomingBatches(scope, todayIso(tz));
          return result({ batches: rows.map((b) => ({ batch: b.name, course: b.course, starts: b.start, seats_filled: `${b.filled} of ${b.capacity}` })) });
        },
      ),
  },
  {
    permission: "parlour.view",
    bookings: true,
    register: (server, { me, tz, time }) =>
      server.registerTool(
        "appointments-on-day",
        {
          title: "Appointments on a day",
          description: "Salon bookings on a day: time, client, service, staff, status and bill. Also lists website booking requests still waiting to be confirmed (not for stylists, who see only their own appointments).",
          inputSchema: { date: dayArg },
          annotations: readOnly,
        },
        async ({ date }) => {
          const day = resolveDay(date, tz);
          if (!day) return failure("Give the date as YYYY-MM-DD.");
          const include = { client: true, service: true, stylist: { select: { name: true } }, bill: { select: { id: true, total: true } } } satisfies Prisma.ParlourAppointmentInclude;
          const [rows, requests] = await Promise.all([
            db.parlourAppointment.findMany({
              where: { startsAt: { gte: zonedToUtc(day, "00:00", tz), lt: zonedToUtc(addDays(day, 1), "00:00", tz) }, status: { not: "REQUESTED" }, ...(me.role.ownRecordsOnly && { stylistId: me.id }) },
              include,
              orderBy: { startsAt: "asc" },
            }),
            me.role.ownRecordsOnly ? [] : db.parlourAppointment.findMany({ where: { status: "REQUESTED" }, include, orderBy: { startsAt: "asc" }, take: 25 }),
          ]);
          const row = (a: (typeof rows)[number]) => ({
            time: time(a.startsAt),
            client: a.client.name,
            phone: formatPhone(a.client.phone),
            service: a.service.name,
            staff: a.stylist?.name ?? null,
            status: a.status,
            notes: a.notes,
            bill: a.bill ? `P-${a.bill.id} · ${inr(Number(a.bill.total))}` : null,
          });
          return result({ date: day, count: rows.length, appointments: rows.map(row), requests_waiting: requests.map((a) => ({ ...row(a), day: a.startsAt.toISOString().slice(0, 10) })) });
        },
      ),
  },
];

export function academyServer(me: StaffWithRole, settings: Settings): McpServer {
  const tz = settings.timezone;
  const ctx: Ctx = {
    me,
    settings,
    tz,
    when: (d) => (d ? d.toLocaleString("en-IN", { timeZone: tz, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null),
    time: (d) => d.toLocaleTimeString("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit" }),
  };
  const name = settings.academy_name;
  const server = new McpServer(
    { name: "academy-assistant", title: `${name} · Academy Assistant`, version: "1.0.0" },
    {
      instructions: `Answers questions about ${name}, a beauty academy in India that also takes salon bookings: enquiries and follow-ups, students and their fees and attendance, classes and batches, and appointments. Everything is read-only. Amounts are Indian rupees; dates and times are in the academy's time zone (${tz}). Start with business-summary for an overview when it is available.`,
    },
  );
  for (const tool of tools) {
    if (tool.academy && !settings.feature_academy) continue;
    if (tool.bookings && !settings.feature_parlour) continue;
    if (can(me, tool.permission)) tool.register(server, ctx);
  }
  return server;
}
