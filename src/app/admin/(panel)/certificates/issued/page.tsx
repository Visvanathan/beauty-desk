import type { Metadata } from "next";
import Link from "next/link";
import { DocumentCheckIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, zonedIsoDate } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can, requireStaff } from "@/modules/team/access";
import type { CertificateSnapshot } from "@/modules/certificates/service";
import { Badge, PageHeader, Table, cx } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { TablePagination, TableSearch } from "@/components/admin/list-toolbar";
import { CertificateActions } from "@/components/certificates/certificate-actions";
import { CERTIFICATES_NAV } from "../nav";

export const metadata: Metadata = { title: "Issued certificates" };

const FILTERS = { all: "All", live: "Valid", revoked: "Revoked", unprinted: "Not printed", waiting: "Not handed over" } as const;
type Filter = keyof typeof FILTERS;

/** Certificates → Issued: every certificate with its number, status and printed / handed-over tracking. */
export default async function IssuedPage({ searchParams }: PageProps<"/admin/certificates/issued">) {
  const me = await requireStaff("certificates.view");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const filter: Filter = typeof sp.f === "string" && sp.f in FILTERS ? (sp.f as Filter) : "all";
  const page = Math.max(1, Number(sp.page) || 1);
  const perPage = 25;
  const scope = branchScope(me);
  const where = {
    ...(scope && { branchId: { in: scope } }),
    ...(q && { OR: [{ number: { contains: q, mode: "insensitive" as const } }, { student: { name: { contains: q, mode: "insensitive" as const } } }, { student: { admissionNo: { contains: q, mode: "insensitive" as const } } }] }),
    ...(filter === "live" && { revokedAt: null }),
    ...(filter === "revoked" && { revokedAt: { not: null } }),
    ...(filter === "unprinted" && { revokedAt: null, printedAt: null }),
    ...(filter === "waiting" && { revokedAt: null, handedOverAt: null }),
  };
  const [rows, total] = await Promise.all([
    db.certificate.findMany({ where, orderBy: { issuedAt: "desc" }, skip: (page - 1) * perPage, take: perPage, include: { student: { select: { id: true, name: true, admissionNo: true } }, replaces: { select: { number: true } } } }),
    db.certificate.count({ where }),
  ]);
  const tz = (await getSettings()).timezone;
  const href = (p: { page?: number }) => `/admin/certificates/issued?${new URLSearchParams({ ...(q && { q }), ...(filter !== "all" && { f: filter }), ...(p.page && p.page > 1 && { page: String(p.page) }) })}`;

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Certificates", href: "/admin/certificates" }, { label: "Issued" }]} title="Issued certificates" />
      <ClusterLayout items={CERTIFICATES_NAV}>
        <Table
          head={["Number", "Student", "Course", "Grade", "Issued", "Status", ""]}
          empty={rows.length ? undefined : q || filter !== "all" ? "No certificates match" : "No certificates yet"}
          emptyText={rows.length ? undefined : "Issue them from Certificates → Eligible."}
          emptyIcon={DocumentCheckIcon}
          toolbar={
            <div className="flex w-full flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1">
                {(Object.keys(FILTERS) as Filter[]).map((f) => (
                  <Link key={f} href={`/admin/certificates/issued?${new URLSearchParams({ ...(q && { q }), ...(f !== "all" && { f }) })}`} className={cx("rounded-lg px-3 py-1.5 text-sm font-medium", filter === f ? "bg-gray-100 text-gray-900" : "text-gray-500 hover:text-gray-800")}>{FILTERS[f]}</Link>
                ))}
              </div>
              <TableSearch q={q} keep={{ f: filter !== "all" ? filter : undefined }} placeholder="Number, name or admission no." />
            </div>
          }
          footer={total > perPage && <TablePagination page={page} perPage={perPage} total={total} href={href} />}
        >
          {rows.map((c) => {
            const snap = c.snapshot as CertificateSnapshot;
            return (
              <tr key={c.id} className="hover:bg-gray-50">
                <td>
                  <span className="font-medium tabular-nums">{c.number}</span>
                  {c.replaces && <p className="text-xs text-gray-500">Replaces {c.replaces.number}</p>}
                  {c.overrideReason && <p className="max-w-56 truncate text-xs text-violet-700" title={c.overrideReason}>Override: {c.overrideReason}</p>}
                </td>
                <td>
                  <Link href={`/admin/students/${c.student.id}?tab=certificates`} className="font-medium hover:text-primary-600">{c.student.name}</Link>
                  <p className="text-xs text-gray-500">{c.student.admissionNo}</p>
                </td>
                <td className="text-gray-600">{snap.course}</td>
                <td>{c.grade ?? "—"}</td>
                <td className="text-gray-600">{formatDay(zonedIsoDate(c.issuedAt, tz), { year: true })}</td>
                <td>
                  {c.revokedAt ? (
                    <span title={c.revokeReason ?? undefined}><Badge tone="red">Revoked</Badge></span>
                  ) : (
                    <span className="flex flex-wrap gap-1">
                      <Badge tone="green">Valid</Badge>
                      {c.handedOverAt ? <Badge tone="gray">Handed over</Badge> : c.printedAt ? <Badge tone="blue">Printed</Badge> : null}
                    </span>
                  )}
                </td>
                <td className="text-right"><CertificateActions c={c} canEdit={can(me, "certificates.edit")} canRevoke={can(me, "certificates.delete")} /></td>
              </tr>
            );
          })}
        </Table>
      </ClusterLayout>
    </>
  );
}
