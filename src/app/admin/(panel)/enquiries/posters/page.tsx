import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { PrinterIcon, QrCodeIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { can, requireStaff } from "@/modules/team/access";
import { canAssign, sourceForKind } from "@/modules/crm/service";
import { enquiryOptions } from "@/modules/crm/options";
import { conversionRate } from "@/modules/crm/rules";
import { siteUrl } from "@/modules/crm/poster-qr";
import { Badge, PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { enquiriesNav } from "../nav";
import { NewPosterButton, PosterRowActions } from "./poster-forms";

export const metadata: Metadata = { title: "QR posters" };

export default async function PostersPage() {
  const me = await requireStaff("enquiries.view");
  if (!canAssign(me)) forbidden();
  const o = await enquiryOptions(me);
  const [posters, branches, posterSource, base] = await Promise.all([
    db.enquiryPoster.findMany({
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
      include: { source: { select: { name: true } }, course: { select: { name: true } }, _count: { select: { leads: true } } },
    }),
    o.settings.feature_multi_branch ? db.branch.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }) : Promise.resolve([]),
    sourceForKind("POSTER"),
    siteUrl(),
  ]);
  const admitted = await db.lead.groupBy({ by: ["posterId"], where: { posterId: { in: posters.map((p) => p.id) }, stage: { isWon: true } }, _count: true });
  const admittedBy = new Map(admitted.map((a) => [a.posterId, a._count]));
  const canEdit = can(me, "enquiries.edit");
  const pickers = { sources: o.sources, courses: o.courses, branches };

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Enquiries", href: "/admin/enquiries" }, { label: "QR posters" }]}
        title="QR posters"
        description="Print a QR for a poster, standee or event. Every lead it brings is tagged with it, so you see which poster works."
        actions={canEdit && <NewPosterButton {...pickers} defaultSourceId={posterSource.id} />}
      />
      <ClusterLayout items={enquiriesNav(me)}>
        <Table
          head={["Poster", "Link", "Source", "Scans", "Leads", "Admitted", ""]}
          empty={posters.length ? undefined : "No posters yet"}
          emptyText="Create one, print it, and put it up at the front desk, a college fest or a bridal expo."
          emptyIcon={QrCodeIcon}
        >
          {posters.map((p) => {
            const won = admittedBy.get(p.id) ?? 0;
            return (
              <tr key={p.id} className="transition hover:bg-gray-50">
                <td>
                  <span className="font-medium">{p.name}</span> {!p.isActive && <Badge>Off</Badge>}
                  <p className="text-xs text-gray-500">{p.course?.name ?? "Any course"}</p>
                </td>
                <td className="font-mono text-xs text-gray-600">/e/{p.slug}</td>
                <td className="text-gray-600">
                  {p.source.name}
                  {p.subSource && p.subSource !== p.name && <p className="text-xs text-gray-400">{p.subSource}</p>}
                </td>
                <td className="text-gray-600">{p.scans}</td>
                <td>
                  <Link href={`/admin/enquiries?tab=all&poster=${p.id}`} className="font-medium text-primary-600 hover:underline">{p._count.leads}</Link>
                  {p.scans > 0 && <span className="ml-1 text-xs text-gray-400">({conversionRate(p._count.leads, p.scans)}% of scans)</span>}
                </td>
                <td className="text-gray-600">
                  {won}
                  {p._count.leads > 0 && <span className="ml-1 text-xs text-gray-400">({conversionRate(won, p._count.leads)}%)</span>}
                </td>
                <td>
                  <div className="flex items-center justify-end gap-1">
                    <Link href={`/admin/print/poster/${p.id}`} target="_blank" title="Print" aria-label={`Print ${p.name}`} className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600">
                      <PrinterIcon className="size-5" />
                    </Link>
                    {canEdit && <PosterRowActions poster={p} url={`${base}/e/${p.slug}`} canDelete={can(me, "enquiries.delete")} {...pickers} />}
                  </div>
                </td>
              </tr>
            );
          })}
        </Table>
      </ClusterLayout>
    </>
  );
}
