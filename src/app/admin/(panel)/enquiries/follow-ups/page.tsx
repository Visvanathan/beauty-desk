import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircleIcon, ChatBubbleLeftRightIcon, PhoneIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { addDays, formatDay, formatTime, zonedIsoDate, zonedToUtc } from "@/lib/dates";
import { can, requireStaff } from "@/modules/team/access";
import { leadWhere } from "@/modules/crm/service";
import { enquiryOptions } from "@/modules/crm/options";
import { CALL_OUTCOMES, stageTone } from "@/modules/crm/labels";
import { followUpBucket, formatPhone, phoneDigits, whenLabel } from "@/modules/crm/rules";
import { Badge, Card, EmptyState, PageHeader, Select, cx } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import type { Prisma } from "@/generated/prisma/client";
import { enquiriesNav } from "../nav";
import { LogCallButton, TaskCheck } from "../lead-forms";

export const metadata: Metadata = { title: "Follow-ups" };

const TABS = [
  { id: "today", label: "Today" },
  { id: "upcoming", label: "Next 7 days" },
  { id: "tasks", label: "Tasks" },
] as const;

/** The counsellor's home screen (docs § 6): overdue first, then today by time, one tap to call, then the outcome. */
export default async function FollowUpsPage({ searchParams }: PageProps<"/admin/enquiries/follow-ups">) {
  const me = await requireStaff("enquiries.view");
  const sp = await searchParams;
  const tab = TABS.find((t) => t.id === sp.tab) ?? TABS[0];
  const o = await enquiryOptions(me);
  const now = new Date();
  const today = zonedIsoDate(now, o.tz);
  const endOfToday = zonedToUtc(addDays(today, 1), "00:00", o.tz);
  const in7 = zonedToUtc(addDays(today, 8), "00:00", o.tz);
  const ownerParam = typeof sp.owner === "string" ? sp.owner : "me";
  const owner = o.canAssign ? ownerParam : "me";
  const ownerWhere: Prisma.LeadWhereInput = owner === "me" ? { ownerId: me.id } : Number(owner) ? { ownerId: Number(owner) } : {};
  const canEdit = can(me, "enquiries.edit");

  const leadSelect = {
    id: true,
    name: true,
    phone: true,
    stageId: true,
    type: true,
    temperature: true,
    nextFollowUpAt: true,
    stage: { select: { name: true, color: true, isLost: true } },
    owner: { select: { name: true } },
    courses: { select: { course: { select: { name: true } } } },
    activities: { where: { kind: { in: ["CALL", "NOTE"] } }, orderBy: { createdAt: "desc" }, take: 1, select: { kind: true, outcome: true, body: true, createdAt: true } },
  } satisfies Prisma.LeadSelect;

  // open leads due, plus lost leads whose "try again on" day has come
  const dueWhere = (lt: Date, gte?: Date): Prisma.LeadWhereInput => ({
    AND: [leadWhere(me), ownerWhere, { stage: { isWon: false } }, { nextFollowUpAt: { lt, ...(gte && { gte }) } }],
  });

  const [leads, tasks, counts] = await Promise.all([
    tab.id === "tasks"
      ? Promise.resolve([])
      : db.lead.findMany({ where: tab.id === "today" ? dueWhere(endOfToday) : dueWhere(in7, endOfToday), orderBy: { nextFollowUpAt: "asc" }, take: 200, select: leadSelect }),
    tab.id === "tasks"
      ? db.leadTask.findMany({
          where: { doneAt: null, lead: leadWhere(me), ...(owner === "me" ? { assignedToId: me.id } : Number(owner) ? { assignedToId: Number(owner) } : {}) },
          orderBy: { dueAt: "asc" },
          take: 200,
          include: { lead: { select: { id: true, name: true, phone: true } }, assignedTo: { select: { name: true } } },
        })
      : Promise.resolve([]),
    Promise.all([
      db.lead.count({ where: dueWhere(endOfToday) }),
      db.lead.count({ where: dueWhere(in7, endOfToday) }),
      db.leadTask.count({ where: { doneAt: null, lead: leadWhere(me), ...(owner === "me" ? { assignedToId: me.id } : Number(owner) ? { assignedToId: Number(owner) } : {}) } }),
    ]),
  ]);

  const overdue = leads.filter((l) => followUpBucket(l.nextFollowUpAt!, now, o.tz) === "overdue");
  const dueToday = leads.filter((l) => followUpBucket(l.nextFollowUpAt!, now, o.tz) === "today");
  const upcoming = tab.id === "upcoming" ? leads : [];
  const href = (t: string) => `/admin/enquiries/follow-ups?${new URLSearchParams({ ...(t !== "today" && { tab: t }), ...(owner !== "me" && { owner }) })}`;

  const row = (l: (typeof leads)[number]) => {
    const late = l.nextFollowUpAt! < now;
    const last = l.activities[0];
    return (
      <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-4">
        <div className="w-24 shrink-0 text-sm">
          <p className={cx("font-semibold", late ? "text-red-600" : "text-gray-950")}>{formatTime(l.nextFollowUpAt!, o.tz)}</p>
          {zonedIsoDate(l.nextFollowUpAt!, o.tz) !== today && <p className="text-xs text-gray-500">{formatDay(zonedIsoDate(l.nextFollowUpAt!, o.tz), { year: false })}</p>}
        </div>
        <div className="min-w-48 flex-1">
          <p className="text-sm">
            <Link href={`/admin/enquiries/${l.id}`} className="font-medium text-gray-950 hover:text-primary-600">{l.name}</Link>
            <span className="ml-2"><Badge tone={stageTone(l.stage.color)}>{l.stage.isLost ? "Lost: try again" : l.stage.name}</Badge></span>
          </p>
          <p className="truncate text-xs text-gray-500">
            {formatPhone(l.phone)}
            {l.courses.length > 0 && ` · ${l.courses.map((c) => c.course.name).join(", ")}`}
            {owner !== "me" && ` · ${l.owner?.name ?? "Unassigned"}`}
          </p>
          {last && (
            <p className="mt-1 truncate text-xs text-gray-400">
              {last.kind === "CALL" && last.outcome ? `${CALL_OUTCOMES[last.outcome]}: ` : "Note: "}
              {last.body ?? ""} ({whenLabel(last.createdAt, now, o.tz)})
            </p>
          )}
        </div>
        <div className="flex items-center gap-1">
          {l.phone && (
            <>
              <a href={`tel:${l.phone}`} title="Call" aria-label={`Call ${l.name}`} className="rounded-lg p-2 text-gray-500 ring-1 ring-gray-950/10 hover:bg-gray-50 hover:text-primary-600">
                <PhoneIcon className="size-5" />
              </a>
              <a href={`https://wa.me/${phoneDigits(l.phone)}`} target="_blank" rel="noopener" title="WhatsApp" aria-label={`WhatsApp ${l.name}`} className="rounded-lg p-2 text-gray-500 ring-1 ring-gray-950/10 hover:bg-gray-50 hover:text-green-600">
                <ChatBubbleLeftRightIcon className="size-5" />
              </a>
            </>
          )}
          {canEdit && <LogCallButton lead={{ id: l.id, name: l.name, stageId: l.stageId, temperature: l.temperature }} stages={o.stageOptionsFor(l.type)} lostReasons={o.lostReasons} allowWon={l.type === "PARLOUR"} />}
        </div>
      </li>
    );
  };

  const group = (title: string, list: typeof leads, tone?: "red") =>
    list.length > 0 && (
      <Card title={title} description={`${list.length} lead${list.length === 1 ? "" : "s"}`} bodyClassName="p-0" className={tone === "red" ? "ring-red-200" : undefined}>
        <ul className="divide-y divide-gray-950/5">{list.map(row)}</ul>
      </Card>
    );

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Enquiries", href: "/admin/enquiries" }, { label: "Follow-ups" }]}
        title="Follow-ups"
        description={owner === "me" ? "Your calls for today. Overdue first." : "Follow-ups for the team."}
      />
      <ClusterLayout items={enquiriesNav(me)}>
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-gray-200">
          <nav className="-mb-px flex gap-1">
            {TABS.map((t, i) => (
              <Link key={t.id} href={href(t.id)} className={cx("border-b-2 px-4 py-2.5 text-sm font-medium", tab.id === t.id ? "border-primary-600 text-primary-600" : "border-transparent text-gray-500 hover:text-gray-700")}>
                {t.label} <span className={cx("ml-1 rounded-full px-1.5 py-0.5 text-xs", i === 0 && counts[0] ? "bg-red-50 text-red-700" : "bg-gray-100 text-gray-600")}>{counts[i]}</span>
              </Link>
            ))}
          </nav>
          {o.canAssign && (
            <form className="mb-2 flex gap-2 text-sm">
              {tab.id !== "today" && <input type="hidden" name="tab" value={tab.id} />}
              <Select name="owner" defaultValue={owner} aria-label="Whose follow-ups" className="w-auto">
                <option value="me">Mine</option>
                <option value="all">Everyone</option>
                {o.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
              <button type="submit" className="rounded-lg bg-white px-3 py-2 font-semibold shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">Show</button>
            </form>
          )}
        </div>

        {tab.id === "today" && (
          <>
            {group("Overdue", overdue, "red")}
            {group("Today", dueToday)}
            {!overdue.length && !dueToday.length && (
              <Card><EmptyState icon={CheckCircleIcon} title="All caught up" text="No follow-ups due today." /></Card>
            )}
          </>
        )}
        {tab.id === "upcoming" && (upcoming.length ? group("Next 7 days", upcoming) : <Card><EmptyState icon={CheckCircleIcon} title="Nothing planned for the next 7 days" /></Card>)}
        {tab.id === "tasks" && (
          <Card bodyClassName="p-0">
            {tasks.length === 0 ? (
              <EmptyState icon={CheckCircleIcon} title="No open tasks" />
            ) : (
              <ul className="divide-y divide-gray-950/5">
                {tasks.map((t) => (
                  <li key={t.id} className="flex items-start gap-3 px-6 py-4">
                    {canEdit && <TaskCheck taskId={t.id} done={false} label={t.title} />}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-gray-950">{t.title}</p>
                      <p className="text-xs text-gray-500">
                        <Link href={`/admin/enquiries/${t.lead.id}`} className="font-medium hover:text-primary-600">{t.lead.name}</Link> · {formatPhone(t.lead.phone)}
                        {owner !== "me" && t.assignedTo && ` · ${t.assignedTo.name}`}
                      </p>
                    </div>
                    <span className={cx("shrink-0 text-xs", t.dueAt < now ? "font-medium text-red-600" : "text-gray-500")}>{whenLabel(t.dueAt, now, o.tz)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </ClusterLayout>
    </>
  );
}
