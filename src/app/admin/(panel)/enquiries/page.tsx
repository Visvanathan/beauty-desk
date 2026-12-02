import type { Metadata } from "next";
import Link from "next/link";
import { ExclamationTriangleIcon, FunnelIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { like } from "@/lib/search";
import { requireStaff } from "@/modules/team/access";
import { leadWhere } from "@/modules/crm/service";
import { enquiryOptions } from "@/modules/crm/options";
import { TEMPERATURES, pipelineFromParam, stageTone } from "@/modules/crm/labels";
import { getSettings } from "@/modules/settings/service";
import { formatDay, isoDate } from "@/lib/dates";
import { followUpBucket, formatPhone, isResponseLate, isStale, normalisePhone, whenLabel } from "@/modules/crm/rules";
import { Badge, PageHeader, Select, Table, cx } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { TablePagination, TableSearch } from "@/components/admin/list-toolbar";
import type { Prisma } from "@/generated/prisma/client";
import { enquiriesNav } from "./nav";
import { AssignButton, QuickAddButton } from "./lead-forms";
import { PipelineSwitch } from "./pipeline-switch";

export const metadata: Metadata = { title: "Enquiries" };

const TABS = [
  { id: "open", label: "Open", where: { stage: { isWon: false, isLost: false } } },
  { id: "admitted", label: "Admitted", where: { stage: { isWon: true } } },
  { id: "lost", label: "Lost", where: { stage: { isLost: true } } },
  { id: "all", label: "All", where: {} },
] as const satisfies readonly { id: string; label: string; where: Prisma.LeadWhereInput }[];

export default async function EnquiriesPage({ searchParams }: PageProps<"/admin/enquiries">) {
  const me = await requireStaff("enquiries.view");
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim() : "");
  const num = (k: string) => Number(str(k)) || null;
  const q = str("q");
  const tab = TABS.find((t) => t.id === sp.tab) ?? TABS[0];
  const page = Math.max(1, num("page") ?? 1);
  const perPage = [10, 25, 50].includes(num("perPage") ?? 0) ? num("perPage")! : 25;
  const flag = str("flag");
  const pipeline = (await getSettings()).feature_parlour ? pipelineFromParam(sp.pipeline) : "ACADEMY";
  const bridal = pipeline === "PARLOUR";
  const o = await enquiryOptions(me, pipeline);
  const now = new Date();
  const scope: Prisma.LeadWhereInput = { AND: [leadWhere(me), { type: pipeline }] };

  const phoneQ = normalisePhone(q);
  const owner = str("owner");
  const filters: Prisma.LeadWhereInput[] = [
    ...(q ? [{ OR: [{ name: like(q) }, { email: like(q) }, { city: like(q) }, ...(phoneQ ? [{ phone: phoneQ }, { altPhone: phoneQ }] : [{ phone: { contains: q.replace(/\D/g, "") || q } }])] }] : []),
    ...(num("stage") ? [{ stageId: num("stage")! }] : []),
    ...(num("source") ? [{ sourceId: num("source")! }] : []),
    ...(num("course") ? [{ courses: { some: { courseId: num("course")! } } }] : []),
    ...(num("poster") ? [{ posterId: num("poster")! }] : []),
    ...(owner === "me" ? [{ ownerId: me.id }] : owner === "none" ? [{ ownerId: null }] : Number(owner) ? [{ ownerId: Number(owner) }] : []),
    ...(str("temp") in TEMPERATURES ? [{ temperature: str("temp") as keyof typeof TEMPERATURES }] : []),
    ...(flag === "overdue" ? [{ nextFollowUpAt: { lt: now } }] : []),
    ...(flag === "uncalled" ? [{ firstContactedAt: null }] : []),
    ...(flag === "stale" && o.settings.enquiry_stale_days > 0 ? [{ lastActivityAt: { lt: new Date(now.getTime() - o.settings.enquiry_stale_days * 86_400_000) } }] : []),
  ];
  const where: Prisma.LeadWhereInput = { AND: [scope, tab.where, ...filters] };

  const [leads, total, counts] = await Promise.all([
    db.lead.findMany({
      where,
      orderBy: tab.id === "open" ? [{ nextFollowUpAt: { sort: "asc", nulls: "last" } }, { id: "desc" }] : [{ updatedAt: "desc" }],
      skip: (page - 1) * perPage,
      take: perPage,
      include: {
        stage: true,
        source: { select: { name: true } },
        owner: { select: { name: true } },
        poster: { select: { name: true } },
        courses: { include: { course: { select: { name: true } } } },
      },
    }),
    db.lead.count({ where }),
    Promise.all(TABS.map((t) => db.lead.count({ where: { AND: [scope, t.where] } }))),
  ]);

  const keep = (extra: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...Object.fromEntries(["q", "tab", "stage", "source", "course", "owner", "temp", "flag", "poster", "perPage", "pipeline"].map((k) => [k, str(k)])), ...extra })) {
      if (v !== undefined && v !== "" && v !== null) params.set(k, String(v));
    }
    const s = params.toString();
    return `/admin/enquiries${s ? `?${s}` : ""}`;
  };
  const filtersOn = ["stage", "source", "course", "owner", "temp", "flag", "poster"].some((k) => str(k));

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Enquiries" }]}
        title="Enquiries"
        description={bridal ? "Bridal and event enquiries for the parlour: quote, trial, advance, booked." : me.role.ownRecordsOnly ? "Your leads. New enquiries given to you appear here." : "Every enquiry from the website, posters, calls and walk-ins."}
        actions={
          <>
            {o.canAssign && <AssignButton staff={o.staff} bulkFrom="lead-bulk" />}
            <QuickAddButton sources={o.sources} courses={o.courses} staff={o.staff} canAssign={o.canAssign} bridalOn={o.bridalOn} defaultType={pipeline} />
          </>
        }
      />
      <ClusterLayout items={enquiriesNav(me)}>
        {o.bridalOn && <PipelineSwitch current={pipeline} href={(p) => (p === "PARLOUR" ? "/admin/enquiries?pipeline=bridal" : "/admin/enquiries")} />}
        <nav className="mb-4 flex gap-1 border-b border-gray-200">
          {TABS.map((t, i) => (
            <Link
              key={t.id}
              href={keep({ tab: t.id === "open" ? undefined : t.id, page: undefined, stage: undefined })}
              className={cx("-mb-px border-b-2 px-4 py-2.5 text-sm font-medium", tab.id === t.id ? "border-primary-600 text-primary-600" : "border-transparent text-gray-500 hover:text-gray-700")}
            >
              {t.label} <span className="ml-1 rounded-full bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">{counts[i]}</span>
            </Link>
          ))}
        </nav>

        <form className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          {tab.id !== "open" && <input type="hidden" name="tab" value={tab.id} />}
          {bridal && <input type="hidden" name="pipeline" value="bridal" />}
          {q && <input type="hidden" name="q" value={q} />}
          <Select name="stage" defaultValue={str("stage")} aria-label="Stage" className="w-auto">
            <option value="">All stages</option>
            {o.stages.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <Select name="source" defaultValue={str("source")} aria-label="Source" className="w-auto">
            <option value="">All sources</option>
            {o.sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          {!bridal && (
            <Select name="course" defaultValue={str("course")} aria-label="Course" className="w-auto max-w-48">
              <option value="">All courses</option>
              {o.courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          )}
          {o.canAssign && (
            <Select name="owner" defaultValue={owner} aria-label="Counsellor" className="w-auto">
              <option value="">Everyone</option>
              <option value="me">Mine</option>
              <option value="none">Unassigned</option>
              {o.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          )}
          <Select name="temp" defaultValue={str("temp")} aria-label="Temperature" className="w-auto">
            <option value="">Any temperature</option>
            {Object.entries(TEMPERATURES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
          </Select>
          <Select name="flag" defaultValue={flag} aria-label="Flag" className="w-auto">
            <option value="">No flag filter</option>
            <option value="overdue">Follow-up overdue</option>
            <option value="uncalled">Not called yet</option>
            <option value="stale">Stale</option>
          </Select>
          <button type="submit" className="rounded-lg bg-white px-3 py-2 font-semibold shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">Filter</button>
          {filtersOn && <Link href={keep({ stage: "", source: "", course: "", owner: "", temp: "", flag: "", poster: "", page: undefined })} className="px-2 text-gray-500 hover:text-gray-700">Clear</Link>}
        </form>

        <Table
          head={[<span key="sel" className="sr-only">Select</span>, "Lead", bridal ? "Event" : "Course", "Source", "Stage", "Counsellor", "Next follow-up", "Enquired"]}
          empty={leads.length ? undefined : q || filtersOn ? "No leads match" : "No enquiries here yet"}
          emptyText={leads.length || q || filtersOn ? undefined : "Add one with “Add enquiry”, or share the enquiry form link: /enquiry"}
          emptyIcon={FunnelIcon}
          toolbar={<TableSearch q={q} keep={{ tab: tab.id === "open" ? undefined : tab.id, stage: str("stage"), source: str("source"), owner, flag, pipeline: bridal ? "bridal" : undefined }} placeholder="Name, phone, email or city" />}
          footer={total > perPage ? <TablePagination page={page} perPage={perPage} total={total} href={(p) => keep({ page: p.page, perPage: p.perPage })} /> : undefined}
        >
          {leads.map((l) => {
            const open = !l.stage.isWon && !l.stage.isLost;
            const bucket = l.nextFollowUpAt ? followUpBucket(l.nextFollowUpAt, now, o.tz) : null;
            const late = open && l.nextFollowUpAt && l.nextFollowUpAt < now;
            const uncalled = open && isResponseLate(l, o.settings.enquiry_response_minutes, now);
            const stale = open && isStale(l.lastActivityAt, o.settings.enquiry_stale_days, now);
            return (
              <tr key={l.id} className="transition hover:bg-gray-50">
                <td>
                  <input type="checkbox" form="lead-bulk" name="leadIds" value={l.id} aria-label={`Select ${l.name}`} className="size-4 rounded border-gray-300 accent-primary-600" />
                </td>
                <td>
                  <Link href={`/admin/enquiries/${l.id}`} className="font-medium hover:text-primary-600">{l.name}</Link>
                  {l.temperature && <span className="ml-2"><Badge tone={TEMPERATURES[l.temperature].tone}>{TEMPERATURES[l.temperature].label}</Badge></span>}
                  <p className="text-xs text-gray-500">
                    {formatPhone(l.phone)}
                    {l.city ? ` · ${l.city}` : ""}
                  </p>
                </td>
                <td className="max-w-48 truncate text-gray-600">
                  {bridal
                    ? [l.eventType, l.eventDate && formatDay(isoDate(l.eventDate), { year: true })].filter(Boolean).join(" · ") || <span className="text-gray-400">—</span>
                    : l.courses.map((c) => c.course.name).join(", ") || <span className="text-gray-400">—</span>}
                </td>
                <td className="text-gray-600">
                  {l.source.name}
                  {(l.poster?.name || l.subSource) && <p className="max-w-40 truncate text-xs text-gray-400">{l.poster?.name ?? l.subSource}</p>}
                </td>
                <td>
                  <Badge tone={stageTone(l.stage.color)}>{l.stage.name}</Badge>
                  {l.stage.isLost && l.lostReason && <p className="mt-1 text-xs text-gray-500">{l.lostReason}</p>}
                </td>
                <td className="text-gray-600">{l.owner?.name ?? <span className="text-amber-600">Unassigned</span>}</td>
                <td className="text-xs">
                  {l.nextFollowUpAt && (open || l.stage.isLost) ? (
                    <span className={cx(late ? "font-medium text-red-600" : bucket === "today" ? "font-medium text-gray-950" : "text-gray-600")}>
                      {l.stage.isLost && "Retry "}
                      {whenLabel(l.nextFollowUpAt, now, o.tz)}
                    </span>
                  ) : (
                    <span className="text-gray-400">—</span>
                  )}
                  {(uncalled || stale) && (
                    <p className="mt-1 flex items-center gap-1 text-amber-600">
                      <ExclamationTriangleIcon className="size-4" aria-hidden />
                      {uncalled ? "Not called yet" : "Stale"}
                    </p>
                  )}
                </td>
                <td className="text-xs text-gray-500">{whenLabel(l.createdAt, now, o.tz)}</td>
              </tr>
            );
          })}
        </Table>
        <form id="lead-bulk" className="hidden" />
      </ClusterLayout>
    </>
  );
}
