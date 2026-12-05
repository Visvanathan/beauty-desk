import type { Metadata } from "next";
import Link from "next/link";
import { ExclamationTriangleIcon, UserGroupIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, isoDate } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { whenLabel } from "@/modules/crm/rules";
import { extendEnrolment, resetDevices, setAccess } from "@/modules/learning/admin-actions";
import { lessonPercents } from "@/modules/learning/progress";
import { pausedForFees } from "@/modules/learning/service";
import { ACCESS_LABELS, accessState, formatDuration } from "@/modules/learning/rules";
import { Badge, Checkbox, Field, Input, PageHeader, Table } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { TableSearch, TablePagination } from "@/components/admin/list-toolbar";
import { learningNav } from "../nav";

export const metadata: Metadata = { title: "Online learners" };

const TONE = { active: "green", expired: "amber", revoked: "red", not_online: "gray", inactive: "gray", paused: "amber" } as const;

/** Online learners (docs/modules/02-online-learning.md § 6, § 11): progress, last active, watch time; extend, remove access, reset devices. */
export default async function LearnersPage({ searchParams }: PageProps<"/admin/learning/students">) {
  const me = await requireStaff("learning.view");
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim();
  const page = Math.max(1, Number(sp.page) || 1);
  const perPage = 50;
  const where = {
    status: { notIn: ["PENDING" as const, "TRANSFERRED" as const] },
    OR: [{ mode: { in: ["ONLINE" as const, "HYBRID" as const] } }, { course: { onlineForOffline: true } }],
    ...(q && { student: { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { phone: { contains: q.replace(/\D/g, "") || q } }, { admissionNo: { contains: q, mode: "insensitive" as const } }] } }),
  };
  const [rows, total, tz] = await Promise.all([
    db.enrolment.findMany({
      where,
      orderBy: [{ lastActiveAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      skip: (page - 1) * perPage,
      take: perPage,
      select: {
        id: true, mode: true, status: true, accessEndsAt: true, accessRevokedAt: true, lastActiveAt: true, courseId: true,
        course: { select: { name: true, onlineForOffline: true } },
        student: { select: { id: true, name: true, admissionNo: true, unusualUseAt: true } },
      },
    }),
    db.enrolment.count({ where }),
    getSettings().then((s) => s.timezone),
  ]);
  const [percents, paused] = await Promise.all([lessonPercents(rows.map((r) => ({ id: r.id, courseId: r.courseId }))), pausedForFees(rows)]);
  const watch = new Map((await db.lessonProgress.groupBy({ by: ["enrolmentId"], where: { enrolmentId: { in: rows.map((r) => r.id) } }, _sum: { watchedSec: true } })).map((g) => [g.enrolmentId, g._sum.watchedSec ?? 0]));
  const quiz = new Map((await db.quizAttempt.groupBy({ by: ["enrolmentId"], where: { enrolmentId: { in: rows.map((r) => r.id) }, submittedAt: { not: null } }, _avg: { score: true } })).map((g) => [g.enrolmentId, g._avg.score]));
  const now = new Date();
  const edit = can(me, "learning.edit");

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Online learning", href: "/admin/learning" }, { label: "Students" }]} title="Online learners" description="Each online course a student has, with progress and access." />
      <ClusterLayout items={await learningNav()}>
        <Table
          toolbar={<TableSearch q={q} placeholder="Name, phone or admission no." />}
          head={["Student", "Course", "Progress", "Watched", "Quiz avg", "Last active", "Access", ""]}
          empty={rows.length ? undefined : "No online learners"}
          emptyIcon={UserGroupIcon}
          footer={total > perPage ? <TablePagination page={page} perPage={perPage} total={total} href={(p) => `/admin/learning/students?page=${p.page}${q ? `&q=${encodeURIComponent(q)}` : ""}`} /> : undefined}
        >
          {rows.map((e) => {
            const state = accessState({ ...e, onlineForOffline: e.course.onlineForOffline, feesOverdue: paused.has(e.id) }, now);
            const pct = percents.get(e.id) ?? 0;
            const avg = quiz.get(e.id);
            return (
              <tr key={e.id}>
                <td>
                  <Link href={`/admin/students/${e.student.id}`} className="font-medium hover:text-primary-600">{e.student.name}</Link>
                  <p className="flex items-center gap-1 text-xs text-gray-500">{e.student.admissionNo}{e.student.unusualUseAt && <span title="Many different IP addresses in a day" className="inline-flex items-center gap-0.5 text-amber-700"><ExclamationTriangleIcon className="size-3.5" /> shared?</span>}</p>
                </td>
                <td className="text-gray-600">{e.course.name}{e.mode === "OFFLINE" && <p className="text-xs text-gray-400">revision</p>}</td>
                <td>
                  <div className="h-1.5 w-24 overflow-hidden rounded-full bg-gray-100"><div className="h-full bg-primary-600" style={{ width: `${pct}%` }} /></div>
                  <p className="mt-1 text-xs text-gray-500">{pct}%</p>
                </td>
                <td className="text-gray-600">{formatDuration(watch.get(e.id) ?? 0) || "—"}</td>
                <td className="text-gray-600">{avg !== null && avg !== undefined ? `${Math.round(Number(avg))}%` : "—"}</td>
                <td className="text-gray-600">{e.lastActiveAt ? whenLabel(e.lastActiveAt, now, tz) : "Never"}</td>
                <td>
                  <Badge tone={TONE[state]}>{ACCESS_LABELS[state]}</Badge>
                  <p className="mt-1 text-xs text-gray-500">{e.accessEndsAt ? `until ${formatDay(isoDate(e.accessEndsAt), { year: true })}` : "lifetime"}</p>
                </td>
                <td className="text-right">
                  {edit && (
                    <div className="flex items-center justify-end gap-2">
                      <ActionModal label="Extend" variant="link" title={`Extend ${e.student.name}'s access`} submitLabel="Extend" action={extendEnrolment.bind(null, e.id)}>
                        <Field label="Add days" help="Counted from today, or from the current end if it's later."><Input name="days" type="number" min={1} defaultValue={30} /></Field>
                        <Checkbox name="lifetime" label="Make it lifetime access" />
                      </ActionModal>
                      {e.accessRevokedAt ? (
                        <ActionModal label="Restore" variant="link" title="Restore access?" submitLabel="Restore" action={setAccess.bind(null, e.id, false)} />
                      ) : (
                        <ActionModal label="Remove access" variant="link" title="Remove access to this course?" description="The student keeps their progress; you can restore access later." submitLabel="Remove" submitVariant="danger" action={setAccess.bind(null, e.id, true)} />
                      )}
                      <ActionModal label="Reset devices" variant="link" title="Sign the student out everywhere?" description="They sign in again with their phone on the devices they use. Clears the shared-account flag." submitLabel="Sign out everywhere" action={resetDevices.bind(null, e.student.id)} />
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      </ClusterLayout>
    </>
  );
}
