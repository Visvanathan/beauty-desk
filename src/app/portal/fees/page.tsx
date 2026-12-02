import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircleIcon, DocumentTextIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, isoDate, zonedIsoDate } from "@/lib/dates";
import { readSession } from "@/lib/auth/session";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { isBlockedStatus } from "@/modules/students/rules";
import { studentLogout } from "@/modules/students/login-actions";
import { studentFees } from "@/modules/fees/service";
import { receiptCode } from "@/modules/fees/codes";
import { instalmentBalance, PAYMENT_MODES, type PaymentModeKey } from "@/modules/fees/rules";
import { razorpayConfigured } from "@/modules/payments/razorpay";
import { PORTAL_NAV, PortalShell } from "../portal-shell";
import { PayButton } from "./pay-button";

export const metadata: Metadata = { title: "My fees", robots: { index: false, follow: false } };

/** The student's fees (docs/API.md /portal/fees): instalments with due dates, Pay now, and receipts. */
export default async function PortalFeesPage({ searchParams }: PageProps<"/portal/fees">) {
  const session = await readSession("STUDENT");
  if (!session?.studentId) redirect("/login");
  const student = await db.student.findUnique({ where: { id: session.studentId }, select: { id: true, name: true, status: true } });
  if (!student || isBlockedStatus(student.status)) redirect("/login");
  const settings = await getSettings();
  const tz = settings.timezone;
  const { plans, payments, summary, credit, today } = await studentFees(student.id, tz);
  const online = razorpayConfigured();
  const notice = (await searchParams).payment;
  const receipts = payments.filter((x) => x.receipt && !x.voidedAt);
  const paidPct = summary.total > 0 ? Math.round((summary.paid / summary.total) * 100) : 0;

  return (
    <PortalShell settings={settings} caption="Student portal" logout={studentLogout} nav={PORTAL_NAV} active="/portal/fees">
      <h1 className="font-serif text-5xl font-semibold text-secondary">Fees & receipts</h1>
      <p className="mt-2 text-[15px] text-muted">Your instalments, what&apos;s due and every payment you&apos;ve made.</p>

      {notice === "failed" && <p className="mt-6 rounded-2xl border border-danger/20 bg-danger-50 px-5 py-4 text-sm text-danger">The payment didn&apos;t go through and nothing was charged. Please try again.</p>}
      {notice === "processing" && <p className="mt-6 rounded-2xl border border-line bg-accent px-5 py-4 text-sm text-secondary">Payment received. Your receipt will appear here within a minute.</p>}

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_.8fr]">
        <div className="rounded-3xl border border-line bg-card p-7">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm text-muted">Remaining balance</p>
              <p className="mt-1 font-serif text-5xl font-semibold text-secondary">{formatINR(summary.balance)}</p>
            </div>
            <p className="text-sm text-muted">{formatINR(summary.paid)} paid of {formatINR(summary.total)}</p>
          </div>
          <div className="mt-6 h-2.5 overflow-hidden rounded-full bg-accent">
            <div className="h-full rounded-full bg-primary" style={{ width: `${paidPct}%` }} />
          </div>
          <p className="mt-2 text-xs text-muted">{paidPct}% paid</p>
          {credit > 0 && <p className="mt-4 text-sm text-muted">You have {formatINR(credit)} in credit. It will be used for your next instalment.</p>}
        </div>

        {summary.dueNow > 0 ? (
          <div className={`flex flex-col justify-between gap-5 rounded-3xl p-7 ${summary.overdue > 0 ? "bg-danger-50 ring-1 ring-danger/20" : "bg-secondary text-on-dark"}`}>
            <div>
              <p className={`text-sm ${summary.overdue > 0 ? "text-danger" : "text-on-dark-muted"}`}>{summary.overdue > 0 ? "Overdue now" : "Due now"}</p>
              <p className={`mt-1 font-serif text-4xl font-semibold ${summary.overdue > 0 ? "text-danger" : "text-white"}`}>{formatINR(summary.dueNow)}</p>
            </div>
            {online ? <PayButton instalment="due" label={`Pay ${formatINR(summary.dueNow)}`} primary /> : <p className="text-sm opacity-80">Please pay at the academy front desk.</p>}
          </div>
        ) : (
          <div className="flex items-center gap-4 rounded-3xl border border-line bg-card p-7">
            <CheckCircleIcon className="size-10 shrink-0 text-success" />
            <div>
              <p className="font-semibold text-secondary">Nothing due right now</p>
              <p className="text-sm text-muted">{summary.balance > 0 ? "Your next instalment is listed below." : "Your fees are fully paid."}</p>
            </div>
          </div>
        )}
      </div>

      {plans.filter((p) => p.status !== "CLOSED").map((p) => (
        <section key={p.id} className="mt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-secondary">{p.enrolment.course.name}</h2>
            <p className="text-sm text-muted">{p.templateName} · {formatINR(p.total)}</p>
          </div>
          <div className="mt-4 overflow-hidden rounded-3xl border border-line bg-card">
            {p.status === "PENDING_APPROVAL" ? (
              <p className="px-6 py-5 text-sm text-muted">Your fee plan is being confirmed by the academy.</p>
            ) : (
              <ul className="divide-y divide-line">
                {p.instalments.filter((i) => i.status !== "CANCELLED").map((i) => {
                  const balance = instalmentBalance({ amount: toNumber(i.amount), paidAmount: toNumber(i.paidAmount), lateFee: toNumber(i.lateFee), lateFeeWaived: i.lateFeeWaived });
                  const due = isoDate(i.dueDate);
                  const overdue = balance > 0 && due < today;
                  const tag = balance <= 0 ? ["Paid", "bg-success-50 text-success"] : overdue ? ["Overdue", "bg-danger-50 text-danger"] : ["Upcoming", "bg-accent text-primary"];
                  return (
                    <li key={i.id} className="flex flex-wrap items-center gap-4 px-6 py-4">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-secondary">{i.label}</p>
                        <p className="text-sm text-muted">
                          {balance > 0 ? `${overdue ? "Was due" : "Due"} ${formatDay(due, { year: true })}` : `Due ${formatDay(due, { year: true })}`}
                          {toNumber(i.lateFee) > 0 && !i.lateFeeWaived && ` · includes ${formatINR(i.lateFee)} late fee`}
                        </p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${tag[1]}`}>{tag[0]}</span>
                      <p className="w-24 text-right font-semibold text-secondary">{formatINR(balance > 0 ? balance : i.amount)}</p>
                      {balance > 0 && online && <PayButton instalment={String(i.id)} label="Pay" />}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      ))}

      <section className="mt-10">
        <h2 className="text-lg font-semibold text-secondary">Receipts</h2>
        <ul className="mt-4 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-card">
          {receipts.map((x) => (
            <li key={x.id} className="flex items-center gap-4 px-6 py-4 text-sm">
              <DocumentTextIcon className="size-5 shrink-0 text-muted" />
              <span className="flex-1">
                <span className="font-medium text-secondary">{formatINR(x.amount)}</span>
                <span className="text-muted"> · {formatDay(zonedIsoDate(x.receivedAt, tz), { year: true })} · {PAYMENT_MODES[x.mode as PaymentModeKey]}</span>
              </span>
              <Link href={`/verify/receipt/${receiptCode(x.receipt!.nonce)}`} className="font-semibold text-primary hover:underline">{x.receipt!.number}</Link>
            </li>
          ))}
          {receipts.length === 0 && <li className="px-6 py-5 text-sm text-muted">No payments yet. Receipts appear here after each payment.</li>}
        </ul>
      </section>
    </PortalShell>
  );
}
