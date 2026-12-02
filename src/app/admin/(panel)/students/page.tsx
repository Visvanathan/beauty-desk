import type { Metadata } from "next";
import Link from "next/link";
import { IdentificationIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { like } from "@/lib/search";
import { branchScope, requireStaff } from "@/modules/team/access";
import { formatPhone, normalisePhone } from "@/modules/crm/rules";
import { STUDENT_STATUSES } from "@/modules/admissions/rules";
import { getSettings } from "@/modules/settings/service";
import { todayIso } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { feeSummaries } from "@/modules/fees/service";
import { Badge, cx, PageHeader, Table } from "@/components/ui";
import { TablePagination, TableSearch } from "@/components/admin/list-toolbar";
import type { Prisma } from "@/generated/prisma/client";
import type { StudentStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Students" };

type StatusFilter = keyof typeof STUDENT_STATUSES | "docs" | "overdue";

/** Students list, filtered by status or missing documents in the URL. */
export default async function StudentsPage({ searchParams }: PageProps<"/admin/students">) {
  const me = await requireStaff("students.view");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const status = (typeof sp.status === "string" && (sp.status in STUDENT_STATUSES || sp.status === "docs" || sp.status === "overdue") ? sp.status : "") as StatusFilter | "";
  const page = Math.max(1, Number(sp.page) || 1);
  const perPage = 25;
  const scope = branchScope(me);
  const phone = normalisePhone(q);
  const base: Prisma.StudentWhereInput = { archivedAt: null, ...(scope && { branchId: { in: scope } }) };
  const tz = (await getSettings()).timezone;
  const overdueWhere: Prisma.StudentWhereInput = {
    enrolments: { some: { feePlan: { status: "ACTIVE", instalments: { some: { status: { in: ["DUE", "PART_PAID"] }, dueDate: { lt: new Date(`${todayIso(tz)}T00:00:00Z`) } } } } } },
  };
  const where: Prisma.StudentWhereInput = {
    ...base,
    ...(status === "docs" ? { documents: { some: { status: "TO_COLLECT" } } } : status === "overdue" ? overdueWhere : status && { status: status as StudentStatus }),
    ...(q && { OR: [{ name: like(q) }, { admissionNo: like(q) }, { email: like(q) }, ...(phone ? [{ phone }] : [])] }),
  };
  const [rows, total, counts, docsCount, overdueCount] = await Promise.all([
    db.student.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * perPage,
      take: perPage,
      include: {
        enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } }, include: { course: { select: { name: true } }, batch: { select: { name: true } } } },
        _count: { select: { documents: { where: { status: "TO_COLLECT" } } } },
      },
    }),
    db.student.count({ where }),
    db.student.groupBy({ by: ["status"], where: base, _count: true }),
    db.student.count({ where: { ...base, documents: { some: { status: "TO_COLLECT" } } } }),
    db.student.count({ where: { ...base, ...overdueWhere } }),
  ]);
  const fees = await feeSummaries(rows.map((r) => r.id), tz);
  const countOf = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const href = (p: Record<string, string | undefined>) => {
    const params = new URLSearchParams(Object.entries({ q: q || undefined, status: status || undefined, ...p }).filter((e): e is [string, string] => !!e[1]));
    return `/admin/students${params.size ? `?${params}` : ""}`;
  };
  const chips: { key: StatusFilter | ""; label: string; n: number }[] = [
    { key: "", label: "All", n: counts.reduce((a, c) => a + c._count, 0) },
    ...(Object.keys(STUDENT_STATUSES) as (keyof typeof STUDENT_STATUSES)[]).map((k) => ({ key: k, label: STUDENT_STATUSES[k].label, n: countOf(k) })),
    { key: "docs", label: "Documents to collect", n: docsCount },
    { key: "overdue", label: "Fees overdue", n: overdueCount },
  ];

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Students" }]} title="Students" description="Everyone admitted. New students come from Admissions." />
      <div className="mb-4 flex flex-wrap gap-2">
        {chips.map((c) => (
          <Link
            key={c.key || "all"}
            href={href({ status: c.key || undefined, page: undefined })}
            className={cx("rounded-full px-3 py-1 text-sm font-medium ring-1", status === c.key ? "bg-primary-600 text-white ring-primary-600" : "bg-white text-gray-700 ring-gray-950/10 hover:bg-gray-50")}
          >
            {c.label} <span className={status === c.key ? "text-white/80" : "text-gray-400"}>{c.n}</span>
          </Link>
        ))}
      </div>
      <Table
        head={["Student", "Phone", "Courses", "Fees", "Status"]}
        empty={rows.length ? undefined : q || status ? "No students match" : "No students yet"}
        emptyIcon={IdentificationIcon}
        toolbar={<TableSearch q={q} keep={{ status: status || undefined }} placeholder="Name, phone or admission no." />}
        footer={total > perPage ? <TablePagination page={page} perPage={perPage} total={total} href={(p) => href({ page: String(p.page) })} /> : undefined}
      >
        {rows.map((s) => (
          <tr key={s.id} className="hover:bg-gray-50">
            <td>
              <Link href={`/admin/students/${s.id}`} className="font-medium hover:text-primary-600">{s.name}</Link>
              <p className="text-xs text-gray-500">{s.admissionNo}</p>
            </td>
            <td className="text-gray-600">{formatPhone(s.phone)}</td>
            <td className="max-w-72 text-gray-600">
              <p className="truncate">{s.enrolments.map((e) => e.course.name).join(", ") || "—"}</p>
              {s.enrolments.some((e) => e.batch) && <p className="truncate text-xs text-gray-500">{s.enrolments.map((e) => e.batch?.name).filter(Boolean).join(", ")}</p>}
            </td>
            <td>
              {(() => {
                const x = fees.get(s.id);
                if (!x || x.total <= 0) return <span className="text-gray-400">—</span>;
                if (x.balance <= 0) return <span className="text-green-700">Paid</span>;
                return (
                  <span className={x.overdue > 0 ? "font-medium text-red-600" : "text-gray-700"}>
                    {formatINR(x.balance)}
                    {x.overdue > 0 && <span className="block text-xs">{formatINR(x.overdue)} overdue</span>}
                  </span>
                );
              })()}
            </td>
            <td>
              <div className="flex flex-wrap gap-1">
                <Badge tone={STUDENT_STATUSES[s.status].tone}>{STUDENT_STATUSES[s.status].label}</Badge>
                {s._count.documents > 0 && <Badge tone="amber">{s._count.documents} doc{s._count.documents > 1 ? "s" : ""} to collect</Badge>}
              </div>
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}
