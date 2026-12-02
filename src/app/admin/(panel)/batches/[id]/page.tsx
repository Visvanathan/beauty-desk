import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDaysIcon, CheckCircleIcon, ClockIcon, ExclamationTriangleIcon, XCircleIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { WEEKDAYS_SHORT, formatDay, formatTime, isoDate, zonedIsoDate, zonedTime } from "@/lib/dates";
import { getSetting } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { batchWhere, findClashes } from "@/modules/batches/service";
import { batchFormOptions } from "@/modules/batches/options";
import { BATCH_STATUS } from "@/modules/batches/labels";
import { Alert, Badge, PageHeader, Table, cx } from "@/components/ui";
import { StatRow } from "@/components/admin/stat-tile";
import { BatchForm } from "../batch-form";
import { AddExtraClass, SessionActions } from "./session-actions";

export const metadata: Metadata = { title: "Batch" };

export default async function BatchPage({ params, searchParams }: PageProps<"/admin/batches/[id]">) {
  const me = await requireStaff("batches.view");
  const id = Number((await params).id);
  const sp = await searchParams;
  const tab = sp.tab === "edit" ? "edit" : "classes";
  const show = sp.show === "all" ? "all" : "upcoming";

  const batch = Number.isInteger(id)
    ? await db.batch.findFirst({
        where: { id, ...batchWhere(me) },
        include: {
          course: { select: { id: true, name: true, totalHours: true } },
          branch: { select: { name: true } },
          classroom: { select: { name: true } },
          slots: { orderBy: [{ weekday: "asc" }, { startTime: "asc" }] },
          trainers: { include: { trainer: { include: { staff: { select: { name: true } } } } } },
          sessions: {
            orderBy: { startAt: "asc" },
            include: { trainer: { include: { staff: { select: { name: true } } } }, classroom: { select: { name: true } }, topic: { select: { title: true } } },
          },
        },
      })
    : null;
  if (!batch) notFound();

  const tz = await getSetting("timezone");
  const canEdit = can(me, "batches.edit");
  const now = new Date();
  const live = batch.sessions.filter((s) => s.status !== "CANCELLED");
  const upcoming = batch.sessions.filter((s) => s.status === "SCHEDULED" && s.endAt >= now);
  const done = live.filter((s) => s.endAt < now).length;
  const cancelled = batch.sessions.length - live.length;
  const minutes = live.reduce((sum, s) => sum + (s.endAt.getTime() - s.startAt.getTime()) / 60000, 0);
  const lastClass = live.at(-1);
  const clashes = await findClashes(batch.id);
  const clashBySession = new Map(clashes.map((c) => [c.sessionId, c]));
  const holidays = new Set(
    (await db.holiday.findMany({ where: { OR: [{ branchId: null }, { branchId: batch.branchId }] }, select: { date: true } })).map((h) => isoDate(h.date)),
  );
  const options = tab === "edit" || canEdit ? await batchFormOptions(me) : null;
  const trainerOptions = options?.trainers.map((t) => ({ id: t.id, name: t.name })) ?? [];
  const roomOptions = options?.classrooms.filter((r) => r.branchId === batch.branchId).map((r) => ({ id: r.id, name: r.name })) ?? [];
  const list = show === "all" ? batch.sessions : batch.sessions.filter((s) => s.endAt >= now || s.status === "CANCELLED");
  const lead = batch.trainers.find((t) => t.role === "LEAD");

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Batches", href: "/admin/batches" }, { label: batch.name }]}
        title={batch.name}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
            <Badge tone={BATCH_STATUS[batch.status].tone}>{BATCH_STATUS[batch.status].label}</Badge>
            <Link href={`/admin/courses/${batch.course.id}`} className="hover:text-primary-600">{batch.course.name}</Link>
            <span className="text-gray-400">·</span>
            <span>{batch.branch.name}{batch.classroom ? `, ${batch.classroom.name}` : ""}</span>
            <span className="text-gray-400">·</span>
            <span>{batch.slots.map((s) => `${WEEKDAYS_SHORT[s.weekday]} ${formatTime(s.startTime)}–${formatTime(s.endTime)}`).join(", ")}</span>
          </span>
        }
        actions={canEdit && tab === "classes" && <AddExtraClass batchId={batch.id} trainers={trainerOptions} classrooms={roomOptions} />}
      />

      {sp.created === "1" && <div className="mb-6"><Alert tone="green">Batch created with {live.length} classes from its timetable.</Alert></div>}

      <StatRow
        tiles={[
          { label: "Classes", icon: CalendarDaysIcon, color: "teal", value: live.length, sub: `${Math.round(minutes / 60)} h${batch.course.totalHours ? ` of ${batch.course.totalHours} h` : ""}` },
          { label: "Done", icon: CheckCircleIcon, color: "indigo", value: done, sub: live.length ? `${Math.round((done / live.length) * 100)}% of the course` : "—" },
          { label: "Next class", icon: ClockIcon, color: "amber", value: upcoming[0] ? formatDay(zonedIsoDate(upcoming[0].startAt, tz), { year: false }) : "—", sub: upcoming[0] ? formatTime(upcoming[0].startAt, tz) : lastClass ? `Last class ${formatDay(zonedIsoDate(lastClass.startAt, tz))}` : "No classes" },
          { label: "Cancelled", icon: XCircleIcon, color: "rose", value: cancelled, sub: lead ? `Lead: ${lead.trainer.staff.name}` : "No lead trainer" },
        ]}
      />

      {clashes.length > 0 && (
        <div className="mt-6">
          <Alert tone="amber">
            <span className="flex items-start gap-2">
              <ExclamationTriangleIcon className="size-5 shrink-0" />
              <span>
                <b>{clashes.length} upcoming class{clashes.length === 1 ? "" : "es"} clash</b> with another batch (same {[...new Set(clashes.map((c) => c.reason))].join(" or ")} at the same time). They&apos;re marked below. Move them, or change the trainer or room.
              </span>
            </span>
          </Alert>
        </div>
      )}

      <nav className="mb-4 mt-8 flex gap-1 border-b border-gray-200">
        <Link href={`/admin/batches/${batch.id}`} className={cx("-mb-px border-b-2 px-4 py-2.5 text-sm font-medium", tab === "classes" ? "border-primary-600 text-primary-600" : "border-transparent text-gray-500 hover:text-gray-700")}>Classes</Link>
        {can(me, "certificates.view") && (
          <>
            <Link href={`/admin/batches/${batch.id}/assessments`} className="-mb-px border-b-2 border-transparent px-4 py-2.5 text-sm font-medium text-gray-500 hover:text-gray-700">Assessments</Link>
            <Link href={`/admin/certificates?batch=${batch.id}`} className="-mb-px border-b-2 border-transparent px-4 py-2.5 text-sm font-medium text-gray-500 hover:text-gray-700">Certificates</Link>
          </>
        )}
        {canEdit && <Link href={`/admin/batches/${batch.id}?tab=edit`} className={cx("-mb-px border-b-2 px-4 py-2.5 text-sm font-medium", tab === "edit" ? "border-primary-600 text-primary-600" : "border-transparent text-gray-500 hover:text-gray-700")}>Edit batch & timetable</Link>}
      </nav>

      {tab === "classes" && (
        <Table
          head={["#", "Date", "Time", "Topic", "Trainer", "Room", "Status", ""]}
          empty={list.length ? undefined : show === "all" ? "No classes yet" : "No upcoming classes"}
          emptyText={list.length ? undefined : "Check the weekly class times and dates in Edit batch."}
          toolbar={
            <div className="flex gap-2 text-sm">
              <Link href={`/admin/batches/${batch.id}`} className={cx("rounded-lg px-3 py-1.5", show === "upcoming" ? "bg-gray-100 font-semibold" : "text-gray-500 hover:text-gray-700")}>Upcoming</Link>
              <Link href={`/admin/batches/${batch.id}?show=all`} className={cx("rounded-lg px-3 py-1.5", show === "all" ? "bg-gray-100 font-semibold" : "text-gray-500 hover:text-gray-700")}>All {batch.sessions.length}</Link>
            </div>
          }
        >
          {list.map((s) => {
            const n = live.indexOf(s) + 1;
            const day = zonedIsoDate(s.startAt, tz);
            const clash = clashBySession.get(s.id);
            const past = s.endAt < now;
            return (
              <tr key={s.id} className={cx("transition hover:bg-gray-50", (s.status === "CANCELLED" || past) && "text-gray-400")}>
                <td className="text-xs text-gray-400">{n || "—"}</td>
                <td>
                  <span className={cx(s.status === "CANCELLED" && "line-through")}>{formatDay(day)}</span>
                  {holidays.has(day) && s.status !== "CANCELLED" && <span className="ml-2"><Badge tone="amber">Holiday</Badge></span>}
                </td>
                <td className="tabular-nums">
                  {formatTime(s.startAt, tz)}–{formatTime(s.endAt, tz)}
                  {s.rescheduled && s.originalStartAt && <p className="text-xs text-violet-600">Moved from {formatDay(zonedIsoDate(s.originalStartAt, tz), { year: false })} {formatTime(zonedTime(s.originalStartAt, tz))}</p>}
                </td>
                <td className="max-w-56 truncate text-gray-600" title={s.topic?.title ?? s.topicCovered ?? undefined}>
                  {s.isExtra && <span className="mr-1"><Badge tone="violet">Extra</Badge></span>}
                  {s.topic?.title ?? s.topicCovered ?? "—"}
                </td>
                <td className={cx(clash?.reason === "trainer" && "font-medium text-amber-700")}>{s.trainer?.staff.name ?? "—"}</td>
                <td className={cx(clash?.reason === "classroom" && "font-medium text-amber-700")}>{s.classroom?.name ?? "—"}</td>
                <td>
                  {s.status === "CANCELLED" ? (
                    <span title={s.cancelReason ?? undefined}><Badge tone="red">Cancelled</Badge></span>
                  ) : past ? (
                    <Badge tone="gray">Done</Badge>
                  ) : clash ? (
                    <span title={`Clashes with ${clash.withBatch}`}><Badge tone="amber" icon={ExclamationTriangleIcon}>Clash</Badge></span>
                  ) : (
                    <Badge tone="green">Scheduled</Badge>
                  )}
                  {s.status === "CANCELLED" && s.cancelReason && <p className="mt-1 max-w-48 truncate text-xs">{s.cancelReason}</p>}
                </td>
                <td className="text-right">
                  {canEdit && !past && (
                    <SessionActions
                      trainers={trainerOptions}
                      classrooms={roomOptions}
                      session={{ id: s.id, date: day, startTime: zonedTime(s.startAt, tz), endTime: zonedTime(s.endAt, tz), trainerId: s.trainerId, classroomId: s.classroomId, status: s.status }}
                    />
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      )}

      {tab === "edit" && options && (
        <BatchForm
          {...options}
          readOnly={!canEdit}
          batch={{
            id: batch.id,
            courseId: batch.courseId,
            branchId: batch.branchId,
            classroomId: batch.classroomId,
            name: batch.name,
            startDate: isoDate(batch.startDate),
            endDate: batch.endDate ? isoDate(batch.endDate) : null,
            capacity: batch.capacity,
            status: batch.status,
            liveLink: batch.liveLink,
            notes: batch.notes,
            leadTrainerId: lead?.trainerId ?? null,
            assistantIds: batch.trainers.filter((t) => t.role === "ASSISTANT").map((t) => t.trainerId),
            slots: batch.slots.map((s) => ({ weekday: s.weekday, startTime: s.startTime, endTime: s.endTime })),
          }}
        />
      )}
    </>
  );
}
