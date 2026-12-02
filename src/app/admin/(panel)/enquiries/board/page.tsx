import type { Metadata } from "next";
import { db } from "@/lib/db";
import { can, requireStaff } from "@/modules/team/access";
import { leadWhere } from "@/modules/crm/service";
import { enquiryOptions } from "@/modules/crm/options";
import { formatPhone, whenLabel } from "@/modules/crm/rules";
import { pipelineFromParam } from "@/modules/crm/labels";
import { getSettings } from "@/modules/settings/service";
import { formatDay, isoDate } from "@/lib/dates";
import { PageHeader, Select } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import type { Prisma } from "@/generated/prisma/client";
import { enquiriesNav } from "../nav";
import { QuickAddButton } from "../lead-forms";
import { PipelineSwitch } from "../pipeline-switch";
import { Board, type BoardColumn } from "./board";

export const metadata: Metadata = { title: "Pipeline board" };

/** Cards shown per column; the rest are in the list. Admitted and Lost show the last 30 days. */
const PER_COLUMN = 40;

export default async function BoardPage({ searchParams }: PageProps<"/admin/enquiries/board">) {
  const me = await requireStaff("enquiries.view");
  const sp = await searchParams;
  const pipeline = (await getSettings()).feature_parlour ? pipelineFromParam(sp.pipeline) : "ACADEMY";
  const bridal = pipeline === "PARLOUR";
  const o = await enquiryOptions(me, pipeline);
  const owner = typeof sp.owner === "string" ? sp.owner : "";
  const course = Number(sp.course) || null;
  const now = new Date();
  const monthAgo = new Date(now.getTime() - 30 * 86_400_000);
  const base: Prisma.LeadWhereInput = {
    AND: [
      leadWhere(me),
      { type: pipeline },
      owner === "me" ? { ownerId: me.id } : owner === "none" ? { ownerId: null } : Number(owner) ? { ownerId: Number(owner) } : {},
      course ? { courses: { some: { courseId: course } } } : {},
    ],
  };

  const columns: BoardColumn[] = await Promise.all(
    o.stages.stages.map(async (s) => {
      const where: Prisma.LeadWhereInput = { AND: [base, { stageId: s.id }, s.isWon || s.isLost ? { stageChangedAt: { gte: monthAgo } } : {}] };
      const [total, leads] = await Promise.all([
        db.lead.count({ where }),
        db.lead.findMany({
          where,
          orderBy: s.isWon || s.isLost ? [{ stageChangedAt: "desc" }] : [{ nextFollowUpAt: { sort: "asc", nulls: "first" } }],
          take: PER_COLUMN,
          select: {
            id: true,
            name: true,
            phone: true,
            temperature: true,
            nextFollowUpAt: true,
            eventDate: true,
            eventType: true,
            owner: { select: { name: true } },
            courses: { select: { course: { select: { name: true } } } },
          },
        }),
      ]);
      return {
        id: s.id,
        name: s.name,
        color: s.color,
        isWon: s.isWon,
        isLost: s.isLost,
        asksVisit: s.asksVisit,
        total,
        cards: leads.map((l) => ({
          id: l.id,
          name: l.name,
          phone: formatPhone(l.phone),
          courses: bridal ? [l.eventType, l.eventDate && formatDay(isoDate(l.eventDate))].filter(Boolean).join(" · ") : l.courses.map((c) => c.course.name).join(", "),
          owner: l.owner?.name ?? null,
          followUp: l.nextFollowUpAt && !s.isWon ? whenLabel(l.nextFollowUpAt, now, o.tz) : null,
          late: !s.isLost && !s.isWon && !!l.nextFollowUpAt && l.nextFollowUpAt < now,
          temperature: l.temperature,
          hasFollowUp: !!l.nextFollowUpAt,
        })),
      };
    }),
  );

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Enquiries", href: "/admin/enquiries" }, { label: "Board" }]}
        title="Pipeline"
        description={bridal ? "Bridal and event bookings. Drag a card to move it along; Done and Lost show the last 30 days." : "Drag a lead to move it along. Admitted and Lost show the last 30 days."}
        actions={<QuickAddButton sources={o.sources} courses={o.courses} staff={o.staff} canAssign={o.canAssign} bridalOn={o.bridalOn} defaultType={pipeline} />}
      />
      <ClusterLayout items={enquiriesNav(me)}>
        {o.bridalOn && <PipelineSwitch current={pipeline} href={(p) => (p === "PARLOUR" ? "/admin/enquiries/board?pipeline=bridal" : "/admin/enquiries/board")} />}
        <form className="flex flex-wrap items-center gap-2 text-sm">
          {bridal && <input type="hidden" name="pipeline" value="bridal" />}
          {o.canAssign && (
            <Select name="owner" defaultValue={owner} aria-label="Counsellor" className="w-auto">
              <option value="">Everyone</option>
              <option value="me">Mine</option>
              <option value="none">Unassigned</option>
              {o.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          )}
          {!bridal && (
            <Select name="course" defaultValue={course ?? ""} aria-label="Course" className="w-auto max-w-56">
              <option value="">All courses</option>
              {o.courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          )}
          <button type="submit" className="rounded-lg bg-white px-3 py-2 font-semibold shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">Filter</button>
        </form>
        <Board columns={columns} lostReasons={o.lostReasons} canEdit={can(me, "enquiries.edit")} wonByHand={bridal} />
      </ClusterLayout>
    </>
  );
}
