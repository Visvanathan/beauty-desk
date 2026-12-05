import { BRIDAL_PIPELINE_ON } from "@/modules/crm/labels";
import type { Metadata } from "next";
import { FunnelIcon, MegaphoneIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { getSettings } from "@/modules/settings/service";
import { db } from "@/lib/db";
import { can, requireStaff } from "@/modules/team/access";
import { Card, PageHeader } from "@/components/ui";
import { ClusterLayout, SETTINGS_NAV } from "@/components/admin/cluster-nav";
import { AddSource, AddStage, SourceRow, StageRow } from "./pipeline-forms";

export const metadata: Metadata = { title: "Pipeline & sources" };

export default async function PipelineSettingsPage() {
  const me = await requireStaff("settings.view");
  const readOnly = !can(me, "settings.edit");
  const [stages, sources, settings] = await Promise.all([
    db.leadStage.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { _count: { select: { leads: true } } } }),
    db.leadSource.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { leads: true } } } }),
    getSettings(),
  ]);
  const row = (s: (typeof stages)[number]) => (
    <StageRow key={s.id} readOnly={readOnly} stage={{ id: s.id, name: s.name, color: s.color, sortOrder: s.sortOrder, isWon: s.isWon, isLost: s.isLost, asksVisit: s.asksVisit, leads: s._count.leads }} />
  );

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Pipeline & sources" }]} title="Pipeline & sources" />
      <ClusterLayout items={SETTINGS_NAV}>
        <Card icon={FunnelIcon} title="Pipeline stages" description="Course enquiries: the columns of the enquiry board, in order. Admitted is set only by an admission; Lost always asks for a reason." bodyClassName="p-0">
          <ul className="divide-y divide-gray-950/5">
            {stages.filter((s) => s.pipeline === "ACADEMY").map(row)}
          </ul>
          {!readOnly && <div className="border-t border-gray-200"><AddStage /></div>}
        </Card>
        {BRIDAL_PIPELINE_ON && settings.feature_parlour && (
          <Card icon={SparklesIcon} title="Bridal & events stages" description="The pipeline for bridal and event bookings. Done is the won stage and is set by hand; stages that ask for a time ask for the trial date." bodyClassName="p-0">
            <ul className="divide-y divide-gray-950/5">{stages.filter((s) => s.pipeline === "PARLOUR").map(row)}</ul>
            {!readOnly && <div className="border-t border-gray-200"><AddStage pipeline="PARLOUR" /></div>}
          </Card>
        )}
        <Card icon={MegaphoneIcon} title="Sources" description="Where enquiries come from. The kind tells the system which source to use for website form enquiries." bodyClassName="p-0">
          <ul className="divide-y divide-gray-950/5">
            {sources.map((s) => (
              <SourceRow key={s.id} readOnly={readOnly} source={{ id: s.id, name: s.name, kind: s.kind, isActive: s.isActive, sortOrder: s.sortOrder, leads: s._count.leads }} />
            ))}
          </ul>
          {!readOnly && <div className="border-t border-gray-200"><AddSource /></div>}
        </Card>
      </ClusterLayout>
    </>
  );
}
