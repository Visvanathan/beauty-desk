import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon, UserPlusIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can, requireStaff } from "@/modules/team/access";
import { whenLabel } from "@/modules/crm/rules";
import type { FeeSnapshot } from "@/modules/admissions/rules";
import { Badge, ButtonLink, PageHeader, Table } from "@/components/ui";
import { TablePagination } from "@/components/admin/list-toolbar";
import type { Prisma } from "@/generated/prisma/client";

export const metadata: Metadata = { title: "Admissions" };

export default async function AdmissionsPage({ searchParams }: PageProps<"/admin/admissions">) {
  const me = await requireStaff("admissions.view");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const perPage = 25;
  const scope = branchScope(me);
  const where: Prisma.AdmissionWhereInput = {
    ...(scope && { student: { branchId: { in: scope } } }),
    ...(me.role.ownRecordsOnly && { OR: [{ counsellorId: me.id }, { createdById: me.id }] }),
  };
  const [rows, total, settings] = await Promise.all([
    db.admission.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * perPage,
      take: perPage,
      include: {
        student: { select: { id: true, name: true, admissionNo: true } },
        enrolment: { include: { course: { select: { name: true } }, batch: { select: { name: true } } } },
        counsellor: { select: { name: true } },
        lead: { select: { id: true } },
      },
    }),
    db.admission.count({ where }),
    getSettings(),
  ]);
  const now = new Date();

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Admissions" }]}
        title="Admissions"
        description="Students admitted from enquiries and walk-ins. Open an enquiry and use Convert to admission, or add a walk-in."
        actions={can(me, "admissions.edit") && <ButtonLink href="/admin/admissions/new" icon={PlusIcon}>New admission</ButtonLink>}
      />
      <Table
        head={["Student", "Course", "Fee", "Counsellor", "From", "Admitted"]}
        empty={rows.length ? undefined : "No admissions yet"}
        emptyText={rows.length ? undefined : "Convert an enquiry, or add a walk-in with New admission."}
        emptyIcon={UserPlusIcon}
        footer={total > perPage ? <TablePagination page={page} perPage={perPage} total={total} href={(p) => `/admin/admissions?page=${p.page}`} /> : undefined}
      >
        {rows.map((a) => (
          <tr key={a.id} className="hover:bg-gray-50">
            <td>
              <Link href={`/admin/students/${a.student.id}`} className="font-medium hover:text-primary-600">{a.student.name}</Link>
              <p className="text-xs text-gray-500">{a.student.admissionNo}</p>
            </td>
            <td className="text-gray-600">
              {a.enrolment.course.name}
              {a.enrolment.batch && <p className="text-xs text-gray-400">{a.enrolment.batch.name}</p>}
            </td>
            <td>
              {formatINR((a.enrolment.feeSnapshot as unknown as FeeSnapshot).total)}
              {a.status === "DRAFT" && <p><Badge tone="amber">Waiting for discount approval</Badge></p>}
              {a.status === "CANCELLED" && <p><Badge tone="red">Cancelled</Badge></p>}
            </td>
            <td className="text-gray-600">{a.counsellor?.name ?? "—"}</td>
            <td className="text-gray-600">{a.lead ? <Link href={`/admin/enquiries/${a.lead.id}`} className="hover:text-primary-600">Enquiry</Link> : "Walk-in"}</td>
            <td className="text-xs text-gray-500">{whenLabel(a.createdAt, now, settings.timezone)}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
