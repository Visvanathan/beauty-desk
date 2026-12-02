import type { Metadata } from "next";
import Link from "next/link";
import { CheckIcon, DocumentTextIcon, InboxIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, isoDate, todayIso, zonedIsoDate } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can, requireStaff } from "@/modules/team/access";
import { decideLeaveRequest } from "@/modules/attendance/actions";
import { Badge, Card, PageHeader, Table, Textarea } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { ActionModal } from "@/components/admin/action-modal";
import { attendanceNav } from "../nav";

export const metadata: Metadata = { title: "Leave requests" };

const STATUS = {
  PENDING: { label: "Waiting", tone: "amber" },
  APPROVED: { label: "Approved", tone: "green" },
  DECLINED: { label: "Declined", tone: "red" },
} as const;

/**
 * Leave requests (docs/modules/01-academy-management.md § 7). The desk or a trainer approves or
 * declines; approving also turns absent marks on the covered days into leave.
 */
export default async function LeavePage() {
  const me = await requireStaff("attendance.view");
  const scope = branchScope(me);
  const canDecide = can(me, "attendance.edit");
  const settings = await getSettings();
  const today = todayIso(settings.timezone);
  const decidedSince = new Date(new Date().getTime() - 30 * 86_400_000);
  const inScope = scope ? { student: { branchId: { in: scope } } } : {};

  const [pending, decided] = await Promise.all([
    db.leaveRequest.findMany({
      where: { status: "PENDING", ...inScope },
      orderBy: [{ fromDate: "asc" }, { id: "asc" }],
      include: { student: { select: { id: true, name: true, admissionNo: true, branch: { select: { name: true } } } } },
    }),
    db.leaveRequest.findMany({
      where: { status: { in: ["APPROVED", "DECLINED"] }, decidedAt: { gte: decidedSince }, ...inScope },
      orderBy: { decidedAt: "desc" },
      take: 50,
      include: { student: { select: { id: true, name: true, admissionNo: true, branch: { select: { name: true } } } } },
    }),
  ]);

  // course names live on the enrolment; a leave with no enrolment covers every course
  const enrolmentIds = [...new Set([...pending, ...decided].map((l) => l.enrolmentId).filter((id): id is number => !!id))];
  const courses = new Map(
    (enrolmentIds.length ? await db.enrolment.findMany({ where: { id: { in: enrolmentIds } }, select: { id: true, course: { select: { name: true } } } }) : []).map((e) => [
      e.id,
      e.course.name,
    ]),
  );
  const courseOf = (l: { enrolmentId: number | null }) => (l.enrolmentId ? (courses.get(l.enrolmentId) ?? "Course") : "All courses");

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Attendance", href: "/admin/attendance" }, { label: "Leave requests" }]}
        title="Leave requests"
        description={pending.length ? `${pending.length} waiting for a decision.` : "No requests waiting."}
      />
      <ClusterLayout items={await attendanceNav(me)}>
        <Card title="Waiting" description="Students can ask from the portal; the desk can also record leave on a student's page.">
          <Table
            head={["Student", "Course", "Dates", "Reason", "Asked", "Note", ""]}
            empty={pending.length ? undefined : "Nothing waiting"}
            emptyText={pending.length ? undefined : "New requests from the student portal appear here."}
            emptyIcon={InboxIcon}
          >
            {pending.map((l) => {
              const from = isoDate(l.fromDate);
              const to = isoDate(l.toDate);
              return (
                <tr key={l.id} className="hover:bg-gray-50">
                  <td>
                    <Link href={`/admin/students/${l.student.id}?tab=attendance`} className="font-medium hover:text-primary-600">{l.student.name}</Link>
                    <p className="text-xs text-gray-500">{l.student.admissionNo} · {l.student.branch.name}</p>
                  </td>
                  <td className="text-gray-600">{courseOf(l)}</td>
                  <td className="tabular-nums text-gray-600">
                    {from === to ? formatDay(from) : `${formatDay(from)} → ${formatDay(to)}`}
                    {to < today && <p className="text-xs font-medium text-amber-700">Started</p>}
                  </td>
                  <td className="max-w-64 whitespace-normal text-gray-600">
                    {l.reason}
                    {l.file && (
                      <a href={`/admin/students/${l.student.id}/file?leave=${l.id}`} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-1 text-xs font-semibold text-primary-600 hover:underline">
                        <DocumentTextIcon className="size-4" aria-hidden /> Attachment
                      </a>
                    )}
                  </td>
                  <td className="tabular-nums text-gray-600">{formatDay(zonedIsoDate(l.createdAt, settings.timezone), { weekday: false })}</td>
                  <td className="text-right">
                    {canDecide ? (
                      <div className="flex flex-wrap items-start justify-end gap-2">
                        <ActionModal
                          label="Approve"
                          icon={<CheckIcon />}
                          variant="primary"
                          title={`Approve leave for ${l.student.name}?`}
                          description="Absent marks on these days become leave. Present marks stay as they are."
                          submitLabel="Approve"
                          action={decideLeaveRequest.bind(null, l.id, true)}
                        >
                          <Textarea name="note" rows={2} maxLength={300} placeholder="Note for the record (optional)" aria-label="Note" />
                        </ActionModal>
                        <ActionModal
                          label="Decline"
                          icon={<XMarkIcon />}
                          title={`Decline leave for ${l.student.name}?`}
                          submitLabel="Decline"
                          submitVariant="danger"
                          action={decideLeaveRequest.bind(null, l.id, false)}
                        >
                          <Textarea name="note" rows={2} maxLength={300} placeholder="Reason (optional)" aria-label="Reason" />
                        </ActionModal>
                      </div>
                    ) : (
                      <span className="text-sm text-gray-400">View only</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </Table>
        </Card>

        <Card title="Recently decided" description="The last 30 days.">
          <Table
            head={["Student", "Course", "Dates", "Status", "Note"]}
            empty={decided.length ? undefined : "Nothing decided yet"}
            emptyText={decided.length ? undefined : "Approved and declined requests show here for a month."}
            emptyIcon={InboxIcon}
          >
            {decided.map((l) => (
              <tr key={l.id} className="hover:bg-gray-50">
                <td>
                  <Link href={`/admin/students/${l.student.id}?tab=attendance`} className="font-medium hover:text-primary-600">{l.student.name}</Link>
                  <p className="text-xs text-gray-500">{l.student.admissionNo}</p>
                </td>
                <td className="text-gray-600">{courseOf(l)}</td>
                <td className="tabular-nums text-gray-600">{isoDate(l.fromDate) === isoDate(l.toDate) ? formatDay(l.fromDate) : `${formatDay(l.fromDate)} → ${formatDay(l.toDate)}`}</td>
                <td><Badge tone={STATUS[l.status as keyof typeof STATUS].tone}>{STATUS[l.status as keyof typeof STATUS].label}</Badge></td>
                <td className="max-w-64 whitespace-normal text-gray-600">{l.decisionNote || "—"}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </ClusterLayout>
    </>
  );
}
