import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, isoDate, zonedIsoDate } from "@/lib/dates";
import { readSession } from "@/lib/auth/session";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { isBlockedStatus } from "@/modules/students/rules";
import { studentFees } from "@/modules/fees/service";
import { receiptCode } from "@/modules/fees/codes";
import { instalmentBalance, PAYMENT_MODES, type PaymentModeKey } from "@/modules/fees/rules";
import { razorpayConfigured } from "@/modules/payments/razorpay";
import { BrandStyle } from "@/components/brand-style";
import { Wordmark } from "@/components/wordmark";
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

  return (
    <main className="min-h-screen bg-surface text-ink">
      <BrandStyle settings={settings} />
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-5">
          <Link href="/portal"><Wordmark name={settings.academy_name} logo={settings.logo} caption="Student portal" /></Link>
          <Link href="/portal" className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-primary"><ArrowLeftIcon className="h-4 w-4" /> Home</Link>
        </div>
      </header>
      <section className="mx-auto max-w-4xl px-5 py-10">
        <p className="text-[10px] font-bold tracking-[.2em] text-primary">YOUR FEES</p>
        <h1 className="mt-3 font-[family-name:var(--font-cormorant)] text-5xl text-secondary">Fees</h1>
        {notice === "failed" && <p className="mt-6 border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">The payment didn&apos;t go through. Nothing was charged; you can try again.</p>}
        {notice === "processing" && <p className="mt-6 border border-line bg-accent px-5 py-4 text-sm text-secondary">Payment received by Razorpay. Your receipt will appear here in a minute.</p>}

        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          {[
            ["Total", formatINR(summary.total)],
            ["Paid", formatINR(summary.paid)],
            ["Balance", formatINR(summary.balance)],
          ].map(([k, v]) => (
            <div key={k} className="border border-line bg-card p-5">
              <p className="text-xs text-muted">{k}</p>
              <p className="mt-1 text-2xl font-semibold text-secondary">{v}</p>
            </div>
          ))}
        </div>
        {summary.dueNow > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border border-primary/30 bg-accent p-5">
            <p className="text-sm text-secondary"><span className="font-semibold">{formatINR(summary.dueNow)}</span> is due now{summary.overdue > 0 ? ", some of it overdue" : ""}.</p>
            {online ? <PayButton instalment="due" label={`Pay ${formatINR(summary.dueNow)} now`} primary /> : <p className="text-sm text-muted">Please pay at the academy desk.</p>}
          </div>
        )}
        {credit > 0 && <p className="mt-4 text-sm text-muted">You have {formatINR(credit)} in credit. It is used for your next fees.</p>}

        {plans.filter((p) => p.status !== "CLOSED").map((p) => (
          <article key={p.id} className="mt-8 border border-line bg-card">
            <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 py-4">
              <h2 className="text-lg font-semibold text-secondary">{p.enrolment.course.name}</h2>
              <p className="text-sm text-muted">{p.templateName} · {formatINR(p.total)}</p>
            </header>
            {p.status === "PENDING_APPROVAL" ? (
              <p className="px-5 py-4 text-sm text-muted">Your fee is being confirmed by the academy.</p>
            ) : (
              <ul className="divide-y divide-line">
                {p.instalments.filter((i) => i.status !== "CANCELLED").map((i) => {
                  const balance = instalmentBalance({ amount: toNumber(i.amount), paidAmount: toNumber(i.paidAmount), lateFee: toNumber(i.lateFee), lateFeeWaived: i.lateFeeWaived });
                  const due = isoDate(i.dueDate);
                  const overdue = balance > 0 && due < today;
                  return (
                    <li key={i.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-secondary">{i.label}</p>
                        <p className={overdue ? "text-sm font-semibold text-red-700" : "text-sm text-muted"}>
                          {balance > 0 ? `${overdue ? "Was due" : "Due"} ${formatDay(due, { year: true })}` : "Paid"}
                          {toNumber(i.lateFee) > 0 && !i.lateFeeWaived && ` · includes late fee ${formatINR(i.lateFee)}`}
                        </p>
                      </div>
                      <p className="font-semibold text-secondary">{formatINR(balance > 0 ? balance : i.amount)}</p>
                      {balance > 0 && online && <PayButton instalment={String(i.id)} label="Pay" />}
                    </li>
                  );
                })}
              </ul>
            )}
          </article>
        ))}

        <h2 className="mt-12 text-lg font-semibold text-secondary">Receipts</h2>
        <ul className="mt-3 divide-y divide-line border border-line bg-card">
          {payments.filter((x) => x.receipt && !x.voidedAt).map((x) => (
            <li key={x.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
              <span>
                <span className="font-medium text-secondary">{formatINR(x.amount)}</span>
                <span className="text-muted"> · {formatDay(zonedIsoDate(x.receivedAt, tz), { year: true })} · {PAYMENT_MODES[x.mode as PaymentModeKey]}</span>
              </span>
              <Link href={`/verify/receipt/${receiptCode(x.receipt!.nonce)}`} className="font-semibold text-primary">{x.receipt!.number}</Link>
            </li>
          ))}
          {!payments.some((x) => x.receipt && !x.voidedAt) && <li className="px-5 py-4 text-sm text-muted">No payments yet.</li>}
        </ul>
      </section>
    </main>
  );
}
