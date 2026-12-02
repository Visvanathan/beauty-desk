import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, PlayCircleIcon } from "@heroicons/react/24/outline";
import { formatDay, isoDate } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { studentLogout } from "@/modules/students/login-actions";
import { learnerEnrolments, requireLearner } from "@/modules/learning/service";
import { ACCESS_LABELS } from "@/modules/learning/rules";
import { PORTAL_NAV, PortalShell } from "../portal-shell";

export const metadata: Metadata = { title: "My courses", robots: { index: false, follow: false } };

/** My courses (docs/modules/02-online-learning.md § 5): progress, access end date and Continue. */
export default async function MyCoursesPage() {
  const { student } = await requireLearner("/portal/learn");
  const [rows, settings] = await Promise.all([learnerEnrolments(student.id), getSettings()]);

  return (
    <PortalShell settings={settings} caption="Student portal" logout={studentLogout} nav={PORTAL_NAV} active="/portal/learn">
      <h1 className="font-serif text-5xl font-semibold text-secondary">My courses</h1>
      <p className="mt-2 text-muted">Recorded lessons, quizzes and assignments. Pick up where you left off.</p>

      <div className="mt-10 grid gap-5 md:grid-cols-2">
        {rows.map((e) => {
          const open = e.access === "active";
          return (
            <article key={e.id} className="overflow-hidden rounded-3xl border border-line bg-card">
              <div className="h-40 bg-accent bg-cover bg-center" style={e.course.image ? { backgroundImage: `url("${e.course.image}")` } : undefined} />
              <div className="p-6">
                <p className="text-xs font-bold uppercase tracking-[.16em] text-primary">{e.mode === "OFFLINE" ? "Revision lessons" : "Online course"}</p>
                <h2 className="mt-2 font-serif text-2xl font-semibold leading-tight text-secondary">{e.course.name}</h2>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface" role="progressbar" aria-valuenow={e.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Progress">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${e.percent}%` }} />
                </div>
                <p className="mt-2 flex justify-between text-xs text-muted">
                  <span>{e.percent}% complete</span>
                  <span>{open ? (e.accessEndsAt ? `Access until ${formatDay(isoDate(e.accessEndsAt), { year: true })}` : "Lifetime access") : ACCESS_LABELS[e.access]}</span>
                </p>
                {open ? (
                  <Link href={`/portal/learn/${e.id}`} className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white">
                    {e.percent > 0 ? "Continue" : "Start"} <ArrowRightIcon className="size-4" />
                  </Link>
                ) : (
                  <p className="mt-5 text-sm text-muted">{e.access === "expired" ? "Your access has ended. Contact the academy to extend it." : "Contact the academy for help."}</p>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {rows.length === 0 && (
        <div className="mt-10 rounded-3xl border border-dashed border-line-strong bg-card p-10 text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-accent text-primary"><PlayCircleIcon className="size-7" /></span>
          <h2 className="mt-5 text-xl font-semibold text-secondary">No online courses yet</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted">Courses you buy online appear here with their lessons.</p>
          <Link href="/courses" className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white">Browse courses <ArrowRightIcon className="size-4" /></Link>
        </div>
      )}
    </PortalShell>
  );
}
