import Link from "next/link";
import { ArrowRightIcon, MegaphoneIcon, PlayCircleIcon } from "@heroicons/react/24/outline";
import { formatDay, zonedIsoDate } from "@/lib/dates";
import type { continueLearning, studentAnnouncements } from "@/modules/learning/service";

type Announcement = Awaited<ReturnType<typeof studentAnnouncements>>[number];
type Continue = NonNullable<Awaited<ReturnType<typeof continueLearning>>>;

/** Continue learning: the last online course used, with its progress and last lesson. */
export function ContinueCard({ c }: { c: Continue }) {
  return (
    <Link href={`/portal/learn/${c.enrolmentId}`} className="group grid overflow-hidden rounded-3xl border border-line bg-card transition hover:border-primary sm:grid-cols-[180px_1fr]">
      <div className="relative h-32 bg-accent bg-cover bg-center sm:h-auto" style={c.image ? { backgroundImage: `url("${c.image}")` } : undefined}>
        <PlayCircleIcon className="absolute inset-0 m-auto size-12 text-white drop-shadow-lg" />
      </div>
      <div className="p-6">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-primary">Continue learning</p>
        <h2 className="mt-2 font-serif text-2xl font-semibold leading-tight text-secondary">{c.course}</h2>
        {c.lastLesson && <p className="mt-1 text-sm text-muted">Last: {c.lastLesson}</p>}
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface"><div className="h-full rounded-full bg-primary" style={{ width: `${c.percent}%` }} /></div>
        <p className="mt-2 flex items-center justify-between text-xs text-muted">
          <span>{c.percent}% complete{c.others > 0 ? ` · ${c.others} more online course${c.others === 1 ? "" : "s"}` : ""}</span>
          <span className="inline-flex items-center gap-1 font-semibold text-primary">Resume <ArrowRightIcon className="size-3.5 transition group-hover:translate-x-1" /></span>
        </p>
      </div>
    </Link>
  );
}

/** Announcements from the academy (newest first). */
export function Announcements({ rows, tz }: { rows: Announcement[]; tz: string }) {
  if (!rows.length) return null;
  return (
    <section className="rounded-3xl border border-line bg-card p-6">
      <h2 className="inline-flex items-center gap-2 text-lg font-semibold text-secondary"><MegaphoneIcon className="size-5 text-primary" /> Announcements</h2>
      <ul className="mt-4 divide-y divide-line">
        {rows.map((a) => (
          <li key={a.id} className="py-4 first:pt-0 last:pb-0">
            <p className="font-semibold text-secondary">{a.title}</p>
            <p className="mt-0.5 text-xs text-muted">{a.publishedAt ? formatDay(zonedIsoDate(a.publishedAt, tz), { year: true }) : ""}{a.course ? ` · ${a.course.name}` : ""}</p>
            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-ink">{a.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
