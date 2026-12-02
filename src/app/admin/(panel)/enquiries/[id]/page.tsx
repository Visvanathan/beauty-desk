import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowPathIcon,
  CalendarDaysIcon,
  ChatBubbleLeftEllipsisIcon,
  ChatBubbleLeftRightIcon,
  ClipboardDocumentListIcon,
  ExclamationTriangleIcon,
  FlagIcon,
  InformationCircleIcon,
  PhoneIcon,
  UserPlusIcon,
} from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, isoDate, zonedIsoDate, zonedTime } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { can, requireStaff } from "@/modules/team/access";
import { leadWhere } from "@/modules/crm/service";
import { enquiryOptions } from "@/modules/crm/options";
import { ACTIVITY_LABELS, CALL_OUTCOMES, TEMPERATURES, stageTone } from "@/modules/crm/labels";
import { formatPhone, isResponseLate, isStale, phoneDigits, whenLabel } from "@/modules/crm/rules";
import { Alert, Badge, ButtonLink, Card, PageHeader, cx, type Icon } from "@/components/ui";
import { Dropdown } from "@/components/admin/dropdown";
import { AddTaskButton, AssignButton, ChangeStageButton, DeleteLeadButton, LogCallButton, MergeButton, NoteForm, TaskCheck } from "../lead-forms";
import { LeadDetailsForm } from "./details-form";

export const metadata: Metadata = { title: "Lead" };

const WA_KINDS: Record<string, string> = {
  auto_reply: "Auto-reply with the course menu",
  form_thanks: "Thank-you after the form",
  visit_reminder: "Visit reminder",
  no_answer: "“We tried calling you”",
};
const WA_STATUS: Record<string, string> = { sending: "Sending", sent: "Sent", delivered: "Delivered", read: "Read", failed: "Failed", skipped: "Not sent", received: "Received" };

const ACTIVITY_ICONS: Record<keyof typeof ACTIVITY_LABELS, Icon> = {
  NOTE: ChatBubbleLeftEllipsisIcon,
  CALL: PhoneIcon,
  STAGE: FlagIcon,
  MESSAGE: ChatBubbleLeftRightIcon,
  VISIT: CalendarDaysIcon,
  TASK: ClipboardDocumentListIcon,
  SYSTEM: InformationCircleIcon,
};

export default async function LeadPage({ params, searchParams }: PageProps<"/admin/enquiries/[id]">) {
  const me = await requireStaff("enquiries.view");
  const id = Number((await params).id);
  const sp = await searchParams;
  const lead = Number.isInteger(id)
    ? await db.lead.findFirst({
        where: { id, ...leadWhere(me) },
        include: {
          stage: true,
          source: true,
          owner: { select: { id: true, name: true } },
          branch: { select: { name: true } },
          poster: { select: { id: true, name: true } },
          courses: { include: { course: { select: { id: true, name: true } } } },
          activities: { orderBy: { createdAt: "desc" }, include: { staff: { select: { name: true } } } },
          tasks: { orderBy: [{ doneAt: { sort: "asc", nulls: "first" } }, { dueAt: "asc" }], include: { assignedTo: { select: { name: true } } } },
          whatsappMessages: { orderBy: { createdAt: "desc" }, take: 20 },
          student: { select: { id: true, name: true, admissionNo: true } },
        },
      })
    : null;
  if (!lead) notFound();

  const o = await enquiryOptions(me, lead.type);
  const now = new Date();
  const canEdit = can(me, "enquiries.edit");
  const open = !lead.stage.isWon && !lead.stage.isLost;
  const bridal = lead.type === "PARLOUR";
  // a course enquiry becomes an admission; a student taking a second course is admitted again from here
  const canConvert = !bridal && o.settings.feature_academy && can(me, "admissions.edit") && !!lead.phone && (!lead.stage.isWon || !!lead.student);
  const branches = o.settings.feature_multi_branch ? await db.branch.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }) : [];

  // possible duplicates: the same email, or one's phone is the other's second number
  const dupeOr = [
    ...(lead.email ? [{ email: { equals: lead.email, mode: "insensitive" as const } }] : []),
    ...(lead.phone ? [{ altPhone: lead.phone }] : []),
    ...(lead.altPhone ? [{ phone: lead.altPhone }] : []),
  ];
  const dupes = dupeOr.length && canEdit ? await db.lead.findMany({ where: { id: { not: lead.id }, OR: dupeOr, ...leadWhere(me) }, select: { id: true, name: true, phone: true, stage: { select: { name: true } } }, take: 5 }) : [];

  // on a New lead, logging a call suggests the next stage
  const openStages = o.stages.open;
  const nextStage = lead.stageId === o.stages.first?.id ? openStages[1]?.id : undefined;
  const calls = lead.activities.filter((a) => a.kind === "CALL");
  const tel = lead.phone ? `tel:${lead.phone}` : null;
  const wa = lead.phone ? `https://wa.me/${phoneDigits(lead.phone)}?text=${encodeURIComponent(`Hi ${lead.name.split(" ")[0]}, this is ${me.name.split(" ")[0]} from ${o.settings.academy_name}.`)}` : null;
  const local = (d: Date | null) => (d ? `${zonedIsoDate(d, o.tz)}T${zonedTime(d, o.tz)}` : "");

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Enquiries", href: "/admin/enquiries" }, { label: lead.name }]}
        title={lead.name}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
            <Badge tone={stageTone(lead.stage.color)}>{lead.stage.name}</Badge>
            {lead.temperature && <Badge tone={TEMPERATURES[lead.temperature].tone}>{TEMPERATURES[lead.temperature].label}</Badge>}
            {lead.phone && <a href={tel!} className="font-medium hover:text-primary-600">{formatPhone(lead.phone)}</a>}
            <span className="text-gray-400">·</span>
            <span>{lead.source.name}{lead.poster ? `: ${lead.poster.name}` : lead.subSource ? `: ${lead.subSource}` : ""}</span>
            <span className="text-gray-400">·</span>
            <span>{lead.owner ? lead.owner.name : <span className="text-amber-600">Unassigned</span>}</span>
          </span>
        }
        actions={
          <>
            {tel && <ButtonLink href={tel} variant="secondary" icon={PhoneIcon}>Call</ButtonLink>}
            {wa && <ButtonLink href={wa} target="_blank" variant="secondary" icon={ChatBubbleLeftRightIcon}>WhatsApp</ButtonLink>}
            {canEdit && <LogCallButton lead={{ id: lead.id, name: lead.name, stageId: lead.stageId, temperature: lead.temperature, nextStageId: nextStage }} stages={o.stageOptions} lostReasons={o.lostReasons} allowWon={bridal} />}
            {canEdit && (!lead.stage.isWon || bridal) && <ChangeStageButton leadId={lead.id} stages={o.stageOptions} lostReasons={o.lostReasons} currentStageId={lead.stageId} allowWon={bridal} />}
            {canConvert && !lead.stage.isWon && <ButtonLink href={`/admin/admissions/new?lead=${lead.id}`} icon={UserPlusIcon}>Convert to admission</ButtonLink>}
            {canEdit && (
              <Dropdown label="More">
                {o.canAssign && <AssignButton leadIds={[lead.id]} staff={o.staff} currentOwnerId={lead.ownerId} menuItem />}
                {can(me, "enquiries.delete") && !lead.stage.isWon && <DeleteLeadButton leadId={lead.id} />}
              </Dropdown>
            )}
          </>
        }
      />

      <div className="mb-6 space-y-3">
        {sp.added === "joined" && <Alert tone="amber">This number had already enquired, so the enquiry was added to this lead.</Alert>}
        {sp.added === "reopened" && <Alert tone="amber">This number had enquired before and was marked lost. The lead is open again.</Alert>}
        {sp.added === "admitted" && <Alert tone="amber">This number belongs to an admitted lead. For a second course, use “Admit to another course” on this page.</Alert>}
        {sp.added === "created" && <Alert tone="green">Enquiry added.</Alert>}
        {open && isResponseLate(lead, o.settings.enquiry_response_minutes, now) && (
          <Alert tone="amber">Not called yet: enquired {whenLabel(lead.createdAt, now, o.tz).toLowerCase()}. Call now and log the outcome.</Alert>
        )}
        {open && !isResponseLate(lead, o.settings.enquiry_response_minutes, now) && isStale(lead.lastActivityAt, o.settings.enquiry_stale_days, now) && (
          <Alert tone="amber">No activity since {whenLabel(lead.lastActivityAt, now, o.tz).toLowerCase()}.</Alert>
        )}
        {dupes.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-inset ring-amber-600/20">
            <span className="flex items-center gap-2">
              <ExclamationTriangleIcon className="size-5" aria-hidden />
              Possible duplicate: <Link href={`/admin/enquiries/${d.id}`} className="font-semibold underline">{d.name}</Link> ({formatPhone(d.phone)}, {d.stage.name})
            </span>
            <MergeButton keepId={lead.id} drop={{ id: d.id, name: d.name }} />
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <Card title="Timeline" description={`${lead.activities.length} entries · ${calls.length} call${calls.length === 1 ? "" : "s"}`}>
            {canEdit && <div className="mb-6"><NoteForm leadId={lead.id} /></div>}
            <ol className="space-y-5">
              {lead.activities.map((a) => {
                const IconCmp = ACTIVITY_ICONS[a.kind];
                const meta = (a.meta ?? {}) as { from?: string; to?: string; lostReason?: string; visitAt?: string; retryOn?: string; returned?: boolean };
                return (
                  <li key={a.id} className="flex gap-3">
                    <span className={cx("grid size-8 shrink-0 place-items-center rounded-full", a.kind === "CALL" ? "bg-sky-50 text-sky-600" : a.kind === "STAGE" || a.kind === "VISIT" ? "bg-violet-50 text-violet-600" : meta.returned ? "bg-amber-50 text-amber-600" : "bg-gray-100 text-gray-500")}>
                      <IconCmp className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-gray-950">
                        <span className="font-medium">
                          {a.kind === "CALL" && a.outcome ? `Call: ${CALL_OUTCOMES[a.outcome]}` : a.kind === "STAGE" || a.kind === "VISIT" ? `${meta.from} → ${meta.to}` : ACTIVITY_LABELS[a.kind]}
                        </span>
                        {meta.lostReason && <span className="text-gray-600"> · {meta.lostReason}</span>}
                        {meta.visitAt && <span className="text-gray-600"> · visit {whenLabel(new Date(meta.visitAt), now, o.tz)}</span>}
                        {meta.retryOn && <span className="text-gray-600"> · try again {whenLabel(new Date(meta.retryOn), now, o.tz)}</span>}
                      </p>
                      {a.body && <p className="mt-0.5 whitespace-pre-line text-sm text-gray-600">{a.body}</p>}
                      <p className="mt-0.5 text-xs text-gray-400">
                        {whenLabel(a.createdAt, now, o.tz)}
                        {a.staff && ` · ${a.staff.name}`}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>

          {canEdit && (
            <LeadDetailsForm
              leadId={lead.id}
              open={open}
              sources={o.sources}
              courses={o.courses}
              branches={branches}
              lead={{
                name: lead.name,
                phone: formatPhone(lead.phone),
                altPhone: formatPhone(lead.altPhone),
                email: lead.email ?? "",
                city: lead.city ?? "",
                branchId: lead.branchId,
                sourceId: lead.sourceId,
                subSource: lead.subSource ?? "",
                referrerName: lead.referrerName ?? "",
                preferredMode: lead.preferredMode ?? "",
                preferredTiming: lead.preferredTiming ?? "",
                budget: lead.budget ? String(lead.budget) : "",
                startWhen: lead.startWhen ?? "",
                temperature: lead.temperature ?? "",
                tags: lead.tags.join(", "),
                courseIds: lead.courses.map((c) => c.courseId),
                nextFollowUpAt: local(lead.nextFollowUpAt),
                bridal: bridal
                  ? {
                      eventDate: lead.eventDate ? isoDate(lead.eventDate) : "",
                      eventType: lead.eventType ?? "",
                      eventPlace: lead.eventPlace ?? "",
                      peopleCount: lead.peopleCount ? String(lead.peopleCount) : "",
                      quoteAmount: lead.quoteAmount ? String(lead.quoteAmount) : "",
                      advanceAmount: lead.advanceAmount ? String(lead.advanceAmount) : "",
                    }
                  : undefined,
              }}
            />
          )}
        </div>

        <div className="space-y-6">
          <Card title="Follow-up">
            {lead.stage.isWon ? (
              lead.student ? (
                <p className="text-sm text-gray-600">
                  Admitted as <Link href={`/admin/students/${lead.student.id}`} className="font-medium text-primary-600 hover:underline">{lead.student.name} ({lead.student.admissionNo})</Link>.
                </p>
              ) : (
                <p className="text-sm text-gray-600">{bridal ? "Booking done." : "Admitted."}</p>
              )
            ) : lead.nextFollowUpAt ? (
              <p className={cx("text-lg font-semibold", lead.nextFollowUpAt < now ? "text-red-600" : "text-gray-950")}>
                {lead.stage.isLost && <span className="block text-xs font-medium text-gray-500">Try again</span>}
                {whenLabel(lead.nextFollowUpAt, now, o.tz)}
              </p>
            ) : (
              <p className="text-sm text-gray-500">{lead.stage.isLost ? `Lost: ${lead.lostReason ?? "no reason"}. No retry date.` : "Not set."}</p>
            )}
            {lead.visitAt && <p className="mt-2 text-sm text-gray-600">Visit / demo: {whenLabel(lead.visitAt, now, o.tz)}</p>}
            {lead.stage.isLost && lead.lostNote && <p className="mt-2 text-sm text-gray-600">{lead.lostNote}</p>}
            {canConvert && (
              <div className="mt-4">
                <ButtonLink href={`/admin/admissions/new?lead=${lead.id}`} variant={lead.stage.isWon ? "secondary" : "primary"} icon={UserPlusIcon} className="w-full">
                  {lead.stage.isWon ? "Admit to another course" : "Convert to admission"}
                </ButtonLink>
                {!lead.stage.isWon && <p className="mt-2 text-xs text-gray-500">The form is filled in from this enquiry. Admitted is set only by an admission.</p>}
              </div>
            )}
          </Card>

          <Card title="Tasks" actions={canEdit && <AddTaskButton leadId={lead.id} staff={o.staff} canAssign={o.canAssign} ownerId={lead.ownerId} />} bodyClassName="p-0">
            {lead.tasks.length === 0 ? (
              <p className="px-6 py-5 text-sm text-gray-500">No tasks.</p>
            ) : (
              <ul className="divide-y divide-gray-950/5">
                {lead.tasks.map((t) => (
                  <li key={t.id} className="flex items-start gap-3 px-6 py-3">
                    {canEdit ? <TaskCheck taskId={t.id} done={!!t.doneAt} label={t.title} /> : <span className="size-5" />}
                    <div className="min-w-0">
                      <p className={cx("text-sm", t.doneAt ? "text-gray-400 line-through" : "text-gray-950")}>{t.title}</p>
                      <p className={cx("text-xs", !t.doneAt && t.dueAt < now ? "text-red-600" : "text-gray-500")}>
                        {whenLabel(t.dueAt, now, o.tz)}
                        {t.assignedTo && ` · ${t.assignedTo.name}`}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {lead.whatsappMessages.length > 0 && (
            <Card title="WhatsApp" description="Automatic messages and replies. The full chat comes with the inbox." bodyClassName="p-0">
              <ul className="divide-y divide-gray-950/5">
                {lead.whatsappMessages.map((m) => (
                  <li key={m.id} className="px-6 py-3 text-sm">
                    <p className="flex items-center justify-between gap-2 text-xs text-gray-500">
                      <span>{m.direction === "IN" ? "From them" : WA_KINDS[m.kind] ?? "Sent"}</span>
                      <span className={cx(m.status === "failed" ? "text-red-600" : m.status === "skipped" ? "text-amber-600" : "")}>{WA_STATUS[m.status] ?? m.status}</span>
                    </p>
                    {m.body && <p className="mt-0.5 line-clamp-3 text-gray-950">{m.body}</p>}
                    {m.error && <p className="mt-0.5 text-xs text-red-600">{m.error}</p>}
                    <p className="mt-0.5 text-xs text-gray-400">{whenLabel(m.createdAt, now, o.tz)}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title="Details">
            <dl className="space-y-3 text-sm">
              {[
                ["Event", bridal ? [lead.eventType, lead.eventDate && formatDay(isoDate(lead.eventDate), { year: true, weekday: true })].filter(Boolean).join(", ") : null],
                ["Venue", lead.eventPlace],
                ["People", lead.peopleCount ? String(lead.peopleCount) : null],
                ["Quote", lead.quoteAmount ? formatINR(lead.quoteAmount) : null],
                ["Advance", lead.advanceAmount ? formatINR(lead.advanceAmount) : null],
                ["Courses", lead.courses.map((c) => c.course.name).join(", ")],
                ["Second number", formatPhone(lead.altPhone)],
                ["Email", lead.email],
                ["City", lead.city],
                ["Branch", lead.branch?.name],
                ["Mode", lead.preferredMode ? { OFFLINE: "Classroom", ONLINE: "Online", HYBRID: "Hybrid" }[lead.preferredMode] : null],
                ["Timing", lead.preferredTiming],
                ["Budget", lead.budget ? `₹${Number(lead.budget).toLocaleString("en-IN")}` : null],
                ["Wants to start", lead.startWhen],
                ["Referred by", lead.referrerName],
                ["Tags", lead.tags.join(", ")],
                ["Campaign", lead.utm ? Object.values(lead.utm as Record<string, string>).join(" / ") : null],
                ["First page", lead.landingPage],
                ["Enquired", whenLabel(lead.createdAt, now, o.tz)],
                ["Phone", lead.phoneVerifiedAt ? "Confirmed with a code" : null],
                ["First contact", lead.firstContactedAt ? whenLabel(lead.firstContactedAt, now, o.tz) : "Not yet"],
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k as string} className="flex justify-between gap-4">
                    <dt className="text-gray-500">{k}</dt>
                    <dd className="text-right text-gray-950">{v}</dd>
                  </div>
                ))}
            </dl>
            {lead.message && (
              <p className="mt-4 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">
                <span className="mb-1 block text-xs font-medium text-gray-500">Their message</span>
                {lead.message}
              </p>
            )}
            {lead.stage.isLost && canEdit && (
              <p className="mt-4 flex items-center gap-1 text-xs text-gray-500">
                <ArrowPathIcon className="size-4" aria-hidden /> Use Change stage to reopen.
              </p>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
