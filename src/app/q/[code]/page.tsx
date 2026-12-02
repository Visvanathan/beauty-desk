import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { currentStaff } from "@/lib/auth/session";
import { hashToken } from "@/lib/auth/tokens";
import { formatDay, isoDate, todayIso } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can } from "@/modules/team/access";
import { STUDENT_STATUSES } from "@/modules/admissions/rules";
import { isBlockedStatus, phoneEnding, qrKindOf, WELCOME_MESSAGES, welcomeCheck } from "@/modules/students/rules";
import { otpDriver } from "@/modules/otp/service";
import { BrandStyle } from "@/components/brand-style";
import { Wordmark } from "@/components/wordmark";
import { WelcomeForm } from "./welcome-form";
import { ApproveLogin } from "./approve-login";
import { scanLoginCode } from "@/modules/qr/login";
import { AUDIENCE, isLoginCode } from "@/modules/qr/login-rules";
import { isSignedCode } from "@/modules/attendance/codes";
import { AttendanceScan } from "./attendance-scan";

export const metadata: Metadata = { title: "Scan", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * One landing route for every QR a phone camera scans (docs/QR-LOGIN.md § 3). The first letter
 * says what it is: L = sign in on a computer, W = welcome QR for a new student, I = student ID
 * card, C = class attendance, S = staff check-in (signed codes, docs/QR-LOGIN.md § 8–9).
 */
export default async function ScanPage({ params }: PageProps<"/q/[code]">) {
  const code = (await params).code;
  const settings = await getSettings();
  const kind = qrKindOf(code);

  let body: React.ReactNode;
  if (isLoginCode(code)) body = await LoginApprove(code, settings.academy_name, settings.timezone);
  else if (isSignedCode(code)) body = <AttendanceScan code={code} kind={code[0] as "C" | "S"} askLocation={code[0] === "C" ? !!settings.attendance_location_check : code.split(".")[2] === "P"} />;
  else if (kind === "W") body = await Welcome(code);
  else if (kind === "I") body = await IdCard(code, settings.academy_name, settings.timezone);
  else body = <Message title="This code isn't valid" text="It may have expired. Refresh the page on the other screen and scan again, or ask the academy." />;

  return (
    <main className="min-h-screen bg-surface px-5 py-8 text-ink">
      <BrandStyle settings={settings} />
      <div className="mx-auto max-w-md">
        <Link href="/">
          <Wordmark name={settings.academy_name} logo={settings.logo} caption="" />
        </Link>
        <section className="mt-8 rounded-3xl border border-line bg-card p-7 shadow-soft">{body}</section>
      </div>
    </main>
  );
}

function Message({ title, text, link }: { title: string; text: string; link?: { href: string; label: string } }) {
  return (
    <>
      <h1 className="text-2xl font-semibold text-secondary">{title}</h1>
      <p className="mt-3 text-sm leading-6 text-muted">{text}</p>
      {link && <Link href={link.href} className="mt-6 inline-flex rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white">{link.label}</Link>}
    </>
  );
}

/** QR sign-in on the phone (docs/QR-LOGIN.md § 4.3). */
async function LoginApprove(code: string, academy: string, tz: string) {
  const view = await scanLoginCode(code);
  if (view.state === "refused") return <Message title="Can't use this code" text={view.message} />;
  const place = view.audience === "STAFF" ? `${academy} admin` : view.audience === "STUDENT" ? `the ${academy} student portal` : `your ${academy} account`;
  if (view.state === "sign_in") {
    return <Message title={`Sign in to ${place}?`} text="First sign in on this phone, then this page opens again so you can approve the computer." link={{ href: view.loginUrl, label: "Sign in on this phone" }} />;
  }
  const at = new Date(view.madeAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: tz });
  return (
    <>
      <p className="text-xs font-bold tracking-[.18em] text-primary">{AUDIENCE[view.audience].place.toUpperCase()} SIGN-IN</p>
      <h1 className="mt-3 text-2xl font-semibold text-secondary">Sign in to {place}?</h1>
      <p className="mt-2 text-sm text-muted">Signed in on this phone as {view.name}.</p>
      <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-2xl bg-accent/40 p-4 text-sm">
        <dt className="text-muted">Device</dt>
        <dd className="font-medium text-secondary">{view.device}</dd>
        {view.ip && (
          <>
            <dt className="text-muted">IP address</dt>
            <dd className="font-mono text-secondary">{view.ip}</dd>
          </>
        )}
        <dt className="text-muted">Time</dt>
        <dd className="text-secondary">{at}</dd>
      </dl>
      {view.ipWarning && <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">The computer is on a different network from this phone. That&apos;s fine if your phone uses mobile data. If you don&apos;t recognise this computer, tap “This wasn&apos;t me”.</p>}
      <ApproveLogin code={code} audience={view.audience} choices={view.choices} />
    </>
  );
}

async function Welcome(code: string) {
  const row = await db.welcomeCode.findUnique({ where: { codeHash: hashToken(code) }, include: { student: { select: { name: true, phone: true, status: true } } } });
  const check = welcomeCheck(row, new Date());
  if (check === "used") return <Message title="Your account is open" text={WELCOME_MESSAGES.used} link={{ href: "/login", label: "Sign in" }} />;
  if (check !== "ok" || !row) return <Message title="This welcome QR can't be used" text={WELCOME_MESSAGES[check === "ok" ? "missing" : check]} />;
  const first = row.student.name.split(" ")[0];
  if (isBlockedStatus(row.student.status)) return <Message title="Account paused" text="Your student account is paused. Please contact the academy." />;
  if (!otpDriver()) return <Message title={`Welcome, ${first}!`} text="Phone codes aren't set up at the academy yet, so this QR can't open your account. Ask the desk to set your portal password." />;
  return (
    <>
      <p className="text-xs font-bold tracking-[.18em] text-primary">STUDENT ACCOUNT</p>
      <h1 className="mt-3 text-2xl font-semibold text-secondary">Welcome, {first}!</h1>
      <WelcomeForm code={code} ending={phoneEnding(row.student.phone)} />
    </>
  );
}

/** What an ID card scan shows depends on who scans (docs/QR-LOGIN.md § 10). */
async function IdCard(code: string, academy: string, tz: string) {
  const card = await db.idCard.findUnique({
    where: { codeHash: hashToken(code) },
    include: {
      student: { include: { enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } }, include: { course: { select: { name: true } }, batch: { select: { name: true } } } } } },
    },
  });
  if (!card || card.revokedAt) return <Message title="Card not valid" text="This ID card has been replaced or isn't ours. Please ask the academy." />;
  const s = card.student;
  const until = card.validUntil ? isoDate(card.validUntil) : null;
  const expired = !!until && until < todayIso(tz);
  const valid = until ? `Valid until ${formatDay(until, { year: true })}` : "Valid";

  const staff = await currentStaff();
  const scope = staff ? branchScope(staff) : null;
  if (staff && can(staff, "students.view") && (!scope || scope.includes(s.branchId))) {
    const st = STUDENT_STATUSES[s.status];
    return (
      <>
        <p className="text-xs font-bold tracking-[.18em] text-primary">STUDENT CARD · STAFF VIEW</p>
        <div className="mt-4 flex items-center gap-4">
          {s.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/admin/students/${s.id}/file?photo`} alt="" className="size-20 rounded-xl object-cover" />
          ) : null}
          <div>
            <h1 className="text-2xl font-semibold text-secondary">{s.name}</h1>
            <p className="font-mono text-sm text-muted">{s.admissionNo}</p>
            <p className={`mt-1 text-sm font-semibold ${s.status === "ACTIVE" && !expired ? "text-green-700" : "text-amber-700"}`}>
              {st.label}
              {expired ? " · card expired" : ""}
            </p>
          </div>
        </div>
        <ul className="mt-5 space-y-1 text-sm text-muted">
          {s.enrolments.map((e) => (
            <li key={e.id}>
              {e.course.name}
              {e.batch ? ` · ${e.batch.name}` : ""}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted">{valid}</p>
        <Link href={`/admin/students/${s.id}`} className="mt-6 inline-flex rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white">Open profile</Link>
      </>
    );
  }
  return (
    <>
      <p className="text-xs font-bold tracking-[.18em] text-primary">{academy.toUpperCase()} STUDENT CARD</p>
      <h1 className="mt-3 text-2xl font-semibold text-secondary">{s.name.split(" ")[0]}</h1>
      <p className="mt-2 text-sm text-muted">{expired ? "This card has expired." : valid}</p>
    </>
  );
}
