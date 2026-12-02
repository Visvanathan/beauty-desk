import type { Metadata } from "next";
import Link from "next/link";
import { CheckBadgeIcon, XCircleIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/auth/tokens";
import { formatDay, isoDate, zonedIsoDate } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { isReceiptCode, isReceiptPaidToken } from "@/modules/fees/codes";
import { PAYMENT_MODES, type PaymentModeKey } from "@/modules/fees/rules";
import { BrandStyle } from "@/components/brand-style";
import { Wordmark } from "@/components/wordmark";

export const metadata: Metadata = { title: "Receipt", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * Public receipt check (the link printed on a receipt and sent after a payment). Shows that the receipt
 * is genuine: number, date, amount and the student's first name only. Void receipts say so.
 */
export default async function VerifyReceiptPage({ params, searchParams }: PageProps<"/verify/receipt/[code]">) {
  const code = (await params).code;
  const settings = await getSettings();
  const r = isReceiptCode(code)
    ? await db.receipt.findUnique({ where: { codeHash: hashToken(code) }, include: { student: { select: { name: true, admissionNo: true } }, payment: { select: { mode: true, receivedAt: true } } } })
    : null;
  // the flag is signed by /pay/return, so adding ?paid=… by hand doesn't change the heading
  const paid = !!r && isReceiptPaidToken(r.nonce, (await searchParams).paid);
  const tz = settings.timezone;

  return (
    <main className="min-h-screen bg-surface px-5 py-8 text-ink">
      <BrandStyle settings={settings} />
      <div className="mx-auto max-w-md">
        <Link href="/">
          <Wordmark name={settings.academy_name} logo={settings.logo} caption="" />
        </Link>
        <section className="mt-8 rounded-3xl border border-line bg-card p-7 shadow-soft">
          {!r ? (
            <>
              <XCircleIcon className="size-10 text-red-600" aria-hidden />
              <h1 className="mt-3 text-2xl font-semibold text-secondary">Receipt not found</h1>
              <p className="mt-3 text-sm leading-6 text-muted">This link isn&apos;t a receipt from {settings.academy_name}. Check with the academy desk.</p>
            </>
          ) : (
            <>
              {r.voidedAt ? <XCircleIcon className="size-10 text-red-600" aria-hidden /> : <CheckBadgeIcon className="size-10 text-green-600" aria-hidden />}
              <h1 className="mt-3 text-2xl font-semibold text-secondary">{r.voidedAt ? "This receipt was cancelled" : paid ? "Payment received. Thank you!" : "Genuine receipt"}</h1>
              {r.voidedAt && <p className="mt-2 text-sm text-muted">It was voided on {formatDay(zonedIsoDate(r.voidedAt, tz), { year: true })}. Ask the desk for the correct receipt.</p>}
              <dl className="mt-6 space-y-3 text-sm">
                {[
                  ["Receipt", r.number],
                  ["Student", `${r.student.name.split(" ")[0]} · ${r.student.admissionNo}`],
                  ["Amount", formatINR(r.amount)],
                  ["Paid", `${formatDay(zonedIsoDate(r.payment.receivedAt, tz), { year: true })} · ${PAYMENT_MODES[r.payment.mode as PaymentModeKey]}`],
                  ...(!r.voidedAt ? [["Balance left", toNumber(r.balanceAfter) > 0 ? `${formatINR(r.balanceAfter)}${r.nextDueDate ? `, next due ${formatDay(isoDate(r.nextDueDate), { year: true })}` : ""}` : "Fully paid"]] : []),
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 border-b border-line pb-3 last:border-0">
                    <dt className="text-muted">{k}</dt>
                    <dd className="text-right font-semibold text-secondary">{v}</dd>
                  </div>
                ))}
              </dl>
              <Link href="/portal/fees" className="mt-6 inline-block text-sm font-semibold text-primary">Open your fees in the student portal →</Link>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
