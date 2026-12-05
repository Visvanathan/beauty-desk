import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRightIcon, BookOpenIcon, CalendarDaysIcon, ChatBubbleLeftRightIcon, ClockIcon, CreditCardIcon, IdentificationIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, formatTime, isoDate, WEEKDAYS_SHORT } from "@/lib/dates";
import { readSession } from "@/lib/auth/session";
import { getSettings } from "@/modules/settings/service";
import { studentLogout } from "@/modules/students/login-actions";
import { currentIdCard } from "@/modules/students/service";
import { isBlockedStatus } from "@/modules/students/rules";
import { feeSummaries } from "@/modules/fees/service";
import { formatINR } from "@/lib/money";
import { DevicesList } from "@/components/account/devices-list";
import { continueLearning, studentAnnouncements } from "@/modules/learning/service";
import { Announcements, ContinueCard } from "./learn/portal-cards";
import { ClientHome } from "./client-home";
import { PORTAL_NAV, PortalShell } from "./portal-shell";

export const metadata: Metadata = { title: "Student portal", robots: { index: false, follow: false } };

function greeting(timeZone: string) {
  const h = Number(new Date().toLocaleString("en-IN", { hour: "numeric", hour12: false, timeZone }));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** The student's home: courses with batch and timetable, fees and their ID card (docs/modules/01-academy-management.md § 6). */
export default async function StudentPortalPage() {
  const session = await readSession("STUDENT");
  if (!session?.studentId) {
    // a parlour client signed in on this device gets the client home
    const client = await readSession("CLIENT");
    if (client?.clientId) return <ClientHome clientId={client.clientId} sessionId={client.id} />;
    redirect("/login");
  }
  const [student, settings, card] = await Promise.all([
    db.student.findUnique({
      where: { id: session.studentId },
      select: {
        name: true,
        admissionNo: true,
        status: true,
        photo: true,
        enrolments: {
          where: { status: { in: ["ACTIVE", "ON_HOLD"] } },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            mode: true,
            startDate: true,
            course: { select: { name: true, slug: true, durationValue: true, durationUnit: true, image: true } },
            batch: { select: { name: true, slots: { orderBy: [{ weekday: "asc" }, { startTime: "asc" }], select: { weekday: true, startTime: true, endTime: true } } } },
          },
        },
      },
    }),
    getSettings(),
    currentIdCard(session.studentId),
  ]);
  if (!student || isBlockedStatus(student.status)) redirect("/login");
  const first = student.name.split(" ")[0];
  const [feeMap, resume, notices] = await Promise.all([
    feeSummaries([session.studentId], settings.timezone),
    settings.feature_online_learning ? continueLearning(session.studentId) : null,
    studentAnnouncements(session.studentId),
  ]);
  const fees = feeMap.get(session.studentId);
  const classesPerWeek = student.enrolments.reduce((n, e) => n + (e.batch?.slots.length ?? 0), 0);
  const tiles = [
    { icon: BookOpenIcon, label: "Active courses", value: String(student.enrolments.length) },
    { icon: ClockIcon, label: "Classes per week", value: String(classesPerWeek) },
    { icon: CreditCardIcon, label: "Fees to pay", value: fees ? formatINR(fees.balance) : formatINR(0), alert: Boolean(fees && fees.overdue > 0) },
  ];

  return (
    <PortalShell settings={settings} caption="Student portal" logout={studentLogout} nav={PORTAL_NAV} active="/portal">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted">{greeting(settings.timezone)},</p>
          <h1 className="mt-1 font-serif text-5xl font-semibold text-secondary">{first}</h1>
        </div>
        <p className="rounded-full border border-line bg-card px-4 py-2 font-mono text-sm text-muted">ID {student.admissionNo}</p>
      </div>

      {fees && fees.overdue > 0 && (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-danger/20 bg-danger-50 px-6 py-4">
          <p className="text-sm text-danger"><b>{formatINR(fees.overdue)}</b> of your fees is overdue. Please pay soon to keep your class access.</p>
          <Link href="/portal/fees" className="rounded-full bg-danger px-5 py-2.5 text-sm font-semibold text-white">Pay now</Link>
        </div>
      )}

      {resume && <div className="mt-8"><ContinueCard c={resume} /></div>}
      {notices.length > 0 && <div className="mt-8"><Announcements rows={notices} tz={settings.timezone} /></div>}

      <dl className="mt-8 grid gap-4 sm:grid-cols-3">
        {tiles.map((t) => (
          <div key={t.label} className="flex items-center gap-4 rounded-3xl border border-line bg-card p-6">
            <span className={`grid size-12 place-items-center rounded-2xl ${t.alert ? "bg-danger-50 text-danger" : "bg-accent text-primary"}`}><t.icon className="size-6" /></span>
            <div>
              <dt className="text-sm text-muted">{t.label}</dt>
              <dd className="text-2xl font-semibold text-secondary">{t.value}</dd>
            </div>
          </div>
        ))}
      </dl>

      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section>
          <h2 className="text-lg font-semibold text-secondary">My courses</h2>
          <div className="mt-4 grid gap-5">
            {student.enrolments.map((e) => (
              <article key={e.id} className="grid overflow-hidden rounded-3xl border border-line bg-card sm:grid-cols-[200px_1fr]">
                <div className="h-40 bg-accent bg-cover bg-center sm:h-auto" style={e.course.image ? { backgroundImage: `url("${e.course.image}")` } : undefined} />
                <div className="p-6">
                  <p className="text-xs font-bold uppercase tracking-[.16em] text-primary">{e.mode === "OFFLINE" ? "Classroom" : e.mode.toLowerCase()} course</p>
                  <h3 className="mt-2 font-serif text-3xl font-semibold leading-tight text-secondary">{e.course.name}</h3>
                  <p className="mt-2 text-sm text-muted">
                    {e.course.durationValue} {e.course.durationUnit.toLowerCase()}
                    {e.startDate ? ` · started ${formatDay(isoDate(e.startDate), { year: true })}` : " · start date to be confirmed"}
                  </p>
                  {e.batch && (
                    <div className="mt-5 rounded-2xl bg-surface p-4 text-sm">
                      <p className="font-semibold text-secondary">{e.batch.name}</p>
                      {e.batch.slots.length > 0 && (
                        <ul className="mt-2 flex flex-wrap gap-2">
                          {e.batch.slots.map((x) => (
                            <li key={`${x.weekday}-${x.startTime}`} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1 text-xs text-muted">
                              <CalendarDaysIcon className="size-3.5 text-primary" />{WEEKDAYS_SHORT[x.weekday]} {formatTime(x.startTime)}–{formatTime(x.endTime)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  <Link href={`/courses/${e.course.slug}`} className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-primary">
                    Course outline <ArrowRightIcon className="size-4" />
                  </Link>
                </div>
              </article>
            ))}
            {student.enrolments.length === 0 && (
              <div className="rounded-3xl border border-dashed border-line-strong bg-card p-10 text-center">
                <span className="mx-auto grid size-14 place-items-center rounded-full bg-accent text-primary"><SparklesIcon className="size-7" /></span>
                <h3 className="mt-5 text-xl font-semibold text-secondary">No active courses yet</h3>
                <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted">Once you enrol, your course, batch and timetable will appear here.</p>
                <Link href="/courses" className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white">Browse courses <ArrowRightIcon className="size-4" /></Link>
              </div>
            )}
          </div>
        </section>

        <aside className="space-y-5">
          <h2 className="text-lg font-semibold text-secondary">My ID card</h2>
          <div className="overflow-hidden rounded-3xl border border-line bg-card">
            <div className="flex items-center gap-2 bg-secondary px-6 py-3 text-xs font-bold uppercase tracking-[.18em] text-on-dark"><IdentificationIcon className="size-4" />{settings.academy_name}</div>
            <div className="flex items-center gap-5 p-6">
              {student.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src="/portal/photo" alt="" className="h-24 w-20 rounded-xl object-cover" />
              ) : (
                <span className="grid h-24 w-20 place-items-center rounded-xl bg-accent font-serif text-3xl font-semibold text-primary">{first[0]}</span>
              )}
              <div className="min-w-0">
                <p className="text-lg font-semibold text-secondary">{student.name}</p>
                <p className="font-mono text-sm text-muted">{student.admissionNo}</p>
                <p className="mt-2 text-xs text-muted">{card ? `Valid${card.row.validUntil ? ` until ${formatDay(isoDate(card.row.validUntil), { year: true })}` : ""}` : "Not issued yet"}</p>
              </div>
            </div>
            <p className="border-t border-line px-6 py-3 text-xs text-muted">{card ? "Need a printed copy? Ask at the front desk." : "Your card appears here once the academy issues it."}</p>
          </div>

          <Link href="/portal/fees" className="group flex items-center gap-4 rounded-3xl border border-line bg-card p-5 transition hover:border-primary">
            <span className="grid size-11 place-items-center rounded-2xl bg-accent text-primary"><CreditCardIcon className="size-5" /></span>
            <span className="flex-1">
              <span className="block font-semibold text-secondary">Fees & receipts</span>
              <span className="block text-sm text-muted">{fees && fees.balance > 0 ? `${formatINR(fees.balance)} remaining` : "All paid up"}</span>
            </span>
            <ArrowRightIcon className="size-4 text-muted transition group-hover:translate-x-1 group-hover:text-primary" />
          </Link>
          <a href={settings.whatsapp ? `https://wa.me/${settings.whatsapp}` : settings.mobile ? `tel:${settings.mobile}` : "/contact"} className="group flex items-center gap-4 rounded-3xl border border-line bg-card p-5 transition hover:border-primary">
            <span className="grid size-11 place-items-center rounded-2xl bg-accent text-primary"><ChatBubbleLeftRightIcon className="size-5" /></span>
            <span className="flex-1">
              <span className="block font-semibold text-secondary">Need help?</span>
              <span className="block text-sm text-muted">Message the front desk</span>
            </span>
            <ArrowRightIcon className="size-4 text-muted transition group-hover:translate-x-1 group-hover:text-primary" />
          </a>
        </aside>
      </div>

      <div className="mt-12 max-w-3xl">
        <DevicesList kind="STUDENT" userId={session.studentId} currentSessionId={session.id} timezone={settings.timezone} />
      </div>
    </PortalShell>
  );
}
