import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, PlayCircleIcon } from "@heroicons/react/24/outline";
import { formatDay, isoDate } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { studentLogout } from "@/modules/students/login-actions";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { learnerEnrolments, requireLearner, studentAnnouncements } from "@/modules/learning/service";
import { Announcements } from "./portal-cards";
import { ACCESS_LABELS } from "@/modules/learning/rules";
import { PORTAL_NAV, PortalShell } from "../portal-shell";

export const metadata: Metadata = { title: "My courses", robots: { index: false, follow: false } };

/** My courses (docs/modules/02-online-learning.md § 5): progress, access end date and Continue. */
export default async function MyCoursesPage() {
  const { student } = await requireLearner("/portal/learn");
  const [rows, settings, notices, purchases] = await Promise.all([
    learnerEnrolments(student.id),
    getSettings(),
    studentAnnouncements(student.id, 3),
    db.onlineOrder.findMany({ where: { studentId: student.id, status: { in: ["PAID", "REFUNDED"] } }, orderBy: { paidAt: "desc" }, take: 20, select: { reference: true, status: true, total: true, paidAt: true, course: { select: { name: true } }, bundle: { select: { name: true } }, invoice: { select: { number: true } } } }),
  ]);

  return (
    <PortalShell settings={settings} caption="Student portal" logout={studentLogout} nav={PORTAL_NAV} active="/portal/learn">
      <h1 className="font-serif text-5xl font-semibold text-secondary">My courses</h1>
      <p className="mt-2 text-muted">Recorded lessons, quizzes and assignments. Pick up where you left off.</p>

      {notices.length > 0 && <div className="mt-8"><Announcements rows={notices} tz={settings.timezone} /></div>}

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
                ) : e.access === "paused" ? (
                  <Link href="/portal/fees" className="mt-5 inline-flex items-center gap-2 rounded-full border border-primary px-5 py-2.5 text-sm font-semibold text-primary">
                    Pay the overdue fee to continue <ArrowRightIcon className="size-4" />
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
      {purchases.length > 0 && (
        <section className="mt-12">
          <h2 className="text-lg font-semibold text-secondary">Purchases</h2>
          <ul className="mt-4 divide-y divide-line rounded-3xl border border-line bg-card">
            {purchases.map((o) => (
              <li key={o.reference} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-sm">
                <span>
                  <span className="block font-semibold text-secondary">{o.bundle?.name ?? o.course.name}</span>
                  <span className="text-muted">{o.paidAt ? formatDay(isoDate(o.paidAt), { year: true }) : ""} · {Number(o.total) > 0 ? formatINR(o.total) : "Free"}{o.status === "REFUNDED" ? " · refunded" : ""}</span>
                </span>
                {o.invoice && <Link href={`/portal/learn/invoice/${o.reference}`} className="font-semibold text-primary">Invoice {o.invoice.number}</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </PortalShell>
  );
}
