import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRightIcon, ArrowRightStartOnRectangleIcon, BookOpenIcon, CalendarDaysIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, formatTime, isoDate, WEEKDAYS_SHORT } from "@/lib/dates";
import { readSession } from "@/lib/auth/session";
import { getSettings } from "@/modules/settings/service";
import { qrSvg } from "@/modules/crm/poster-qr";
import { studentLogout } from "@/modules/students/login-actions";
import { currentIdCard } from "@/modules/students/service";
import { isBlockedStatus } from "@/modules/students/rules";
import { feeSummaries } from "@/modules/fees/service";
import { formatINR } from "@/lib/money";
import { BrandStyle } from "@/components/brand-style";
import { Wordmark } from "@/components/wordmark";
import { DevicesList } from "@/components/qr/devices-list";
import { ClientHome } from "./client-home";

export const metadata: Metadata = { title: "Student portal", robots: { index: false, follow: false } };

/** The student's home: courses with batch and timetable, and the ID card on screen (docs/QR-LOGIN.md § 10). */
export default async function StudentPortalPage({ searchParams }: PageProps<"/portal">) {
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
  const welcome = (await searchParams).welcome === "1";
  const svg = card ? await qrSvg(card.url) : null;
  const first = student.name.split(" ")[0];
  const fees = (await feeSummaries([session.studentId], settings.timezone)).get(session.studentId);

  return (
    <main className="min-h-screen bg-surface text-ink">
      <BrandStyle settings={settings} />
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5">
          <Link href="/">
            <Wordmark name={settings.academy_name} logo={settings.logo} caption="Student portal" />
          </Link>
          <form action={studentLogout}>
            <button className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-primary">
              <ArrowRightStartOnRectangleIcon className="h-5 w-5" /> Sign out
            </button>
          </form>
        </div>
      </header>
      <section className="mx-auto max-w-6xl px-5 py-10">
        {welcome && (
          <p className="mb-8 border border-line bg-accent px-5 py-4 text-sm text-secondary">
            Your account is open. Tip: use your browser&apos;s <strong>Add to home screen</strong> so the portal opens like an app.
          </p>
        )}
        <p className="text-[10px] font-bold tracking-[.2em] text-primary">YOUR STUDENT HOME</p>
        <h1 className="mt-3 font-[family-name:var(--font-cormorant)] text-5xl text-secondary">Hello, {first}.</h1>

        <div className="mt-9 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="grid content-start gap-5 md:grid-cols-2">
            {student.enrolments.map((e) => (
              <article key={e.id} className="overflow-hidden border border-line bg-card">
                <div className="h-36 bg-[#ead4c5] bg-cover bg-center" style={e.course.image ? { backgroundImage: `url("${e.course.image}")` } : undefined} />
                <div className="p-6">
                  <p className="text-[10px] font-bold tracking-[.16em] text-primary">{e.mode === "OFFLINE" ? "CLASSROOM" : e.mode} COURSE</p>
                  <h2 className="mt-2 font-[family-name:var(--font-cormorant)] text-3xl text-secondary">{e.course.name}</h2>
                  <p className="mt-2 text-sm text-muted">
                    {e.course.durationValue} {e.course.durationUnit.toLowerCase()}
                    {e.startDate ? ` · Starts ${formatDay(isoDate(e.startDate), { year: true })}` : " · Your start date will be confirmed"}
                  </p>
                  {e.batch && (
                    <div className="mt-4 border-t border-line pt-4 text-sm">
                      <p className="font-semibold text-secondary">{e.batch.name}</p>
                      {e.batch.slots.length > 0 && (
                        <p className="mt-1 flex items-start gap-2 text-muted">
                          <CalendarDaysIcon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                          {e.batch.slots.map((x) => `${WEEKDAYS_SHORT[x.weekday]} ${formatTime(x.startTime)}–${formatTime(x.endTime)}`).join(" · ")}
                        </p>
                      )}
                    </div>
                  )}
                  <Link href={`/courses/${e.course.slug}`} className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary">
                    Course details <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                </div>
              </article>
            ))}
            {student.enrolments.length === 0 && (
              <div className="border border-line bg-card p-8 md:col-span-2">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-accent text-primary"><SparklesIcon className="h-6 w-6" /></span>
                <h2 className="mt-5 text-xl font-semibold text-secondary">Your learning starts here</h2>
                <p className="mt-2 max-w-lg text-sm leading-6 text-muted">There are no active courses on your account yet. Browse the catalogue or contact admissions for help.</p>
                <Link href="/courses" className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white">
                  Explore courses <BookOpenIcon className="h-4 w-4" />
                </Link>
              </div>
            )}
          </div>

          <aside>
            <div className="border border-line bg-card p-6 text-center">
              <p className="text-[10px] font-bold tracking-[.2em] text-primary">STUDENT ID CARD</p>
              {student.photo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src="/portal/photo" alt="" className="mx-auto mt-4 h-24 w-20 rounded object-cover" />
              )}
              <p className="mt-3 text-lg font-semibold text-secondary">{student.name}</p>
              <p className="font-mono text-sm text-muted">{student.admissionNo}</p>
              {svg ? (
                <>
                  <div className="mx-auto mt-4 size-44 bg-white p-2 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
                  <p className="mt-2 text-xs text-muted">
                    Show this at the desk or in class.{card?.row.validUntil ? ` Valid until ${formatDay(isoDate(card.row.validUntil), { year: true })}.` : ""}
                  </p>
                </>
              ) : (
                <p className="mt-4 text-xs text-muted">Your ID card will appear here once the academy issues it.</p>
              )}
            </div>
            <Link href="/portal/fees" className="mt-4 flex items-center justify-between border border-line bg-card p-5 text-sm font-semibold text-secondary hover:border-primary">
              <span>
                My fees
                {fees && fees.balance > 0 && <span className={fees.overdue > 0 ? "mt-1 block text-xs font-normal text-red-700" : "mt-1 block text-xs font-normal text-muted"}>{formatINR(fees.balance)} to pay{fees.overdue > 0 ? ", some overdue" : ""}</span>}
              </span>
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
            <a href={settings.mobile ? `tel:${settings.mobile}` : "/enquiry"} className="mt-4 flex items-center justify-between border border-line bg-card p-5 text-sm font-semibold text-secondary hover:border-primary">
              Contact your academy <ArrowRightIcon className="h-4 w-4" />
            </a>
          </aside>
        </div>
        <div className="mt-10 max-w-3xl">
          <DevicesList kind="STUDENT" userId={session.studentId} currentSessionId={session.id} timezone={settings.timezone} />
        </div>
      </section>
    </main>
  );
}
