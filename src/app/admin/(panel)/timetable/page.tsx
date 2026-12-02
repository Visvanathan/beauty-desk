import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { WEEKDAYS, addDays, dateOnly, formatDay, formatTime, isIsoDate, todayIso, weekdayOf, zonedIsoDate } from "@/lib/dates";
import { getSetting } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { batchWhere } from "@/modules/batches/service";
import { Button, PageHeader, Select, cx } from "@/components/ui";

export const metadata: Metadata = { title: "Timetable" };

/** A colour per batch, so a batch's classes are easy to follow across the week. */
const COLORS = ["bg-rose-50 ring-rose-200 text-rose-900", "bg-sky-50 ring-sky-200 text-sky-900", "bg-amber-50 ring-amber-200 text-amber-900", "bg-emerald-50 ring-emerald-200 text-emerald-900", "bg-violet-50 ring-violet-200 text-violet-900", "bg-teal-50 ring-teal-200 text-teal-900", "bg-orange-50 ring-orange-200 text-orange-900", "bg-indigo-50 ring-indigo-200 text-indigo-900"];

export default async function TimetablePage({ searchParams }: PageProps<"/admin/timetable">) {
  const me = await requireStaff("batches.view");
  const sp = await searchParams;
  const tz = await getSetting("timezone");
  const today = todayIso(tz);
  const picked = typeof sp.week === "string" && isIsoDate(sp.week) ? sp.week : today;
  const monday = addDays(picked, -((weekdayOf(picked) + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const trainerId = typeof sp.trainer === "string" ? Number(sp.trainer) || undefined : undefined;
  const classroomId = typeof sp.room === "string" ? Number(sp.room) || undefined : undefined;

  const [sessions, trainers, rooms] = await Promise.all([
    db.classSession.findMany({
      where: {
        date: { gte: dateOnly(addDays(monday, -1)), lte: dateOnly(addDays(monday, 7)) },
        batch: batchWhere(me),
        ...(trainerId && { trainerId }),
        ...(classroomId && { classroomId }),
      },
      orderBy: { startAt: "asc" },
      include: {
        batch: { select: { id: true, name: true, course: { select: { name: true } } } },
        trainer: { include: { staff: { select: { name: true } } } },
        classroom: { select: { name: true } },
        topic: { select: { title: true } },
      },
    }),
    me.role.ownRecordsOnly ? [] : db.trainer.findMany({ where: { isActive: true }, select: { id: true, staff: { select: { name: true } } }, orderBy: { staff: { name: "asc" } } }),
    db.classroom.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const byDay = new Map(days.map((d) => [d, sessions.filter((s) => zonedIsoDate(s.startAt, tz) === d)]));
  const batchIds = [...new Set(sessions.map((s) => s.batch.id))];
  const color = (batchId: number) => COLORS[batchIds.indexOf(batchId) % COLORS.length];
  const href = (week: string) => {
    const p = new URLSearchParams({ week });
    if (trainerId) p.set("trainer", String(trainerId));
    if (classroomId) p.set("room", String(classroomId));
    return `/admin/timetable?${p}`;
  };
  const total = days.reduce((n, d) => n + (byDay.get(d)?.filter((s) => s.status !== "CANCELLED").length ?? 0), 0);

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Timetable" }]}
        title="Timetable"
        description={`${formatDay(monday, { weekday: false })} to ${formatDay(days[6], { weekday: false })} · ${total} class${total === 1 ? "" : "es"}`}
      />
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link href={href(addDays(monday, -7))} className="rounded-lg bg-white p-2 shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50" aria-label="Previous week"><ChevronLeftIcon className="size-5" /></Link>
            <Link href={href(today)} className="rounded-lg bg-white px-3 py-2 text-sm font-semibold shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">This week</Link>
            <Link href={href(addDays(monday, 7))} className="rounded-lg bg-white p-2 shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50" aria-label="Next week"><ChevronRightIcon className="size-5" /></Link>
          </div>
          <form className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="week" value={monday} />
            {trainers.length > 0 && (
              <div className="w-48">
                <Select name="trainer" defaultValue={trainerId ?? ""} aria-label="Trainer">
                  <option value="">All trainers</option>
                  {trainers.map((t) => (
                    <option key={t.id} value={t.id}>{t.staff.name}</option>
                  ))}
                </Select>
              </div>
            )}
            <div className="w-40">
              <Select name="room" defaultValue={classroomId ?? ""} aria-label="Room">
                <option value="">All rooms</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </Select>
            </div>
            <Button type="submit" variant="secondary">Show</Button>
          </form>
        </div>

        <div className="grid gap-3 md:grid-cols-7">
          {days.map((d, i) => {
            const list = byDay.get(d) ?? [];
            return (
              <section key={d} className={cx("min-h-40 rounded-xl bg-white p-2 shadow-sm ring-1", d === today ? "ring-2 ring-primary-500" : "ring-gray-950/5")}>
                <h2 className="mb-2 px-1 text-xs font-semibold text-gray-500">
                  <span className={cx(d === today && "text-primary-600")}>{WEEKDAYS[(i + 1) % 7]}</span>
                  <span className="ml-1 font-normal">{formatDay(d, { weekday: false, year: false })}</span>
                </h2>
                {list.length === 0 ? (
                  <p className="px-1 text-xs text-gray-300">No classes</p>
                ) : (
                  <ul className="space-y-2">
                    {list.map((s) => (
                      <li key={s.id}>
                        <Link
                          href={`/admin/batches/${s.batch.id}`}
                          className={cx("block rounded-lg px-2 py-1.5 text-xs ring-1 transition hover:brightness-95", s.status === "CANCELLED" ? "bg-gray-50 text-gray-400 line-through ring-gray-200" : color(s.batch.id))}
                        >
                          <span className="block font-semibold tabular-nums">{formatTime(s.startAt, tz)}–{formatTime(s.endAt, tz)}</span>
                          <span className="block truncate font-medium">{s.batch.course.name}</span>
                          <span className="block truncate opacity-75">{s.topic?.title ?? s.batch.name}</span>
                          <span className="block truncate opacity-75">
                            {s.trainer?.staff.name ?? "No trainer"}
                            {s.classroom ? ` · ${s.classroom.name}` : ""}
                          </span>
                          {s.rescheduled && s.status !== "CANCELLED" && <span className="block text-violet-700">Moved</span>}
                          {s.isExtra && <span className="block text-violet-700">Extra class</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}
