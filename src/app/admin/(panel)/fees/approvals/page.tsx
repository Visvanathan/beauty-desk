import type { Metadata } from "next";
import Link from "next/link";
import { CheckBadgeIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can, requireStaff } from "@/modules/team/access";
import { whenLabel } from "@/modules/crm/rules";
import { canApproveDiscount } from "@/modules/fees/rules";
import { Badge, Card, PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { CancelDraftAction, DecideDiscountAction } from "@/components/fees/fee-actions";
import { feesNav } from "../nav";

export const metadata: Metadata = { title: "Discount approvals" };

/**
 * Discounts above a counsellor's limit (docs § 8 Discounts). The admission waits as a draft (no seat,
 * no payment) until someone whose own limit covers the discount decides it.
 */
export default async function ApprovalsPage() {
  const me = await requireStaff("fees.view");
  const scope = branchScope(me);
  const tz = (await getSettings()).timezone;
  const inScope = scope ? { admission: { student: { branchId: { in: scope } } } } : {};
  const include = {
    admission: { include: { student: { select: { id: true, name: true, admissionNo: true } }, enrolment: { select: { course: { select: { name: true } }, batch: { select: { name: true } } } } } },
    feePlan: { select: { total: true, courseFee: true, kitFee: true, registrationFee: true, planDiscount: true } },
  } as const;
  const [pending, decided] = await Promise.all([
    db.discountApproval.findMany({ where: { status: "PENDING", ...inScope }, orderBy: { createdAt: "asc" }, include }),
    db.discountApproval.findMany({ where: { status: { not: "PENDING" }, ...inScope }, orderBy: { decidedAt: "desc" }, take: 30, include }),
  ]);
  const ids = [...new Set([...pending, ...decided].flatMap((a) => [a.requestedById, a.decidedById]).filter((x): x is number => !!x))];
  const names = new Map((ids.length ? await db.staff.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : []).map((s) => [s.id, s.name]));
  const now = new Date();
  const canCancel = can(me, "admissions.edit");

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Fees", href: "/admin/fees/collect" }, { label: "Discount approvals" }]} title="Discount approvals" description="Discounts above a counsellor's limit wait here. You can approve what your own role's limit allows." />
      <ClusterLayout items={await feesNav(me)}>
        <Card title="Waiting" bodyClassName="p-0">
          {pending.length ? (
            <ul className="divide-y divide-gray-950/5">
              {pending.map((a) => {
                const percent = toNumber(a.percent);
                const mayDecide = canApproveDiscount(me.role, percent);
                return (
                  <li key={a.id} className="flex flex-wrap items-center gap-4 px-6 py-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-gray-950">
                        <Link href={`/admin/students/${a.admission.student.id}?tab=fees`} className="hover:text-primary-600">{a.admission.student.name}</Link>
                        <span className="font-normal text-gray-500"> · {a.admission.enrolment.course.name}{a.admission.enrolment.batch ? ` · ${a.admission.enrolment.batch.name}` : ""}</span>
                      </p>
                      <p className="mt-0.5 text-sm text-gray-700">
                        <span className="font-semibold">{formatINR(a.amount)}</span> ({percent}%) · {a.reason}
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500">Asked by {a.requestedById ? names.get(a.requestedById) : "—"} {whenLabel(a.createdAt, now, tz)} · fee with this discount {formatINR(a.feePlan.total)}</p>
                    </div>
                    <div className="flex gap-2">
                      {mayDecide ? <DecideDiscountAction approvalId={a.id} asked={toNumber(a.amount)} student={a.admission.student.name} /> : <Badge tone="amber">Needs a higher limit</Badge>}
                      {canCancel && <CancelDraftAction admissionId={a.admissionId} />}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-6 py-6 text-sm text-gray-500">Nothing waiting.</p>
          )}
        </Card>
        <Table head={["Student", "Asked", "Given", "Decided by", "When"]} empty={decided.length ? undefined : "No decisions yet"} emptyIcon={CheckBadgeIcon}>
          {decided.map((a) => (
            <tr key={a.id}>
              <td>
                <Link href={`/admin/students/${a.admission.student.id}?tab=fees`} className="font-medium hover:text-primary-600">{a.admission.student.name}</Link>
                <p className="text-xs text-gray-500">{a.admission.enrolment.course.name}</p>
              </td>
              <td>{formatINR(a.amount)} <span className="text-xs text-gray-500">· {a.reason}</span></td>
              <td>{a.approvedAmount !== null ? formatINR(a.approvedAmount) : "—"} {a.status === "DECLINED" && <Badge tone="red">{a.note === "Admission cancelled" ? "Cancelled" : "Refused"}</Badge>}</td>
              <td className="text-gray-600">{a.decidedById ? names.get(a.decidedById) : "—"}{a.note && a.note !== "Admission cancelled" && <p className="max-w-56 truncate text-xs text-gray-400">{a.note}</p>}</td>
              <td className="text-xs text-gray-500">{a.decidedAt ? whenLabel(a.decidedAt, now, tz) : "—"}</td>
            </tr>
          ))}
        </Table>
      </ClusterLayout>
    </>
  );
}
