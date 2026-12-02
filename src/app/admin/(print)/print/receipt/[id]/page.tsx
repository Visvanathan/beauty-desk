import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatDay, isoDate, zonedIsoDate, zonedTime, formatTime } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff } from "@/modules/team/access";
import { formatPhone } from "@/modules/crm/rules";
import { qrSvg } from "@/modules/crm/poster-qr";
import { receiptUrl } from "@/modules/fees/service";
import { PAYMENT_MODES, round2, type PaymentModeKey } from "@/modules/fees/rules";
import { Wordmark } from "@/components/wordmark";

export const metadata: Metadata = { title: "Receipt", robots: { index: false } };

/**
 * A fee receipt (docs/modules/01-academy-management.md § 8 Receipts): number, student, what the
 * payment paid, GST break-up, balance left, next due date and a verify QR. A5 by default.
 * Opens in its own tab; use the browser's Print → Save as PDF.
 */
export default async function ReceiptPrintPage({ params, searchParams }: PageProps<"/admin/print/receipt/[id]">) {
  const me = await requireStaff("fees.view");
  const id = Number((await params).id);
  const size = (await searchParams).size === "a4" ? "a4" : "a5";
  const scope = branchScope(me);
  const r = Number.isInteger(id)
    ? await db.receipt.findFirst({
        where: { id, ...(scope && { branchId: { in: scope } }) },
        include: {
          branch: true,
          student: true,
          payment: { include: { allocations: { include: { instalment: { include: { feePlan: { select: { enrolment: { select: { course: { select: { name: true } } } } } } } } } } } },
        },
      })
    : null;
  if (!r) notFound();
  const settings = await getSettings();
  const tz = settings.timezone;
  const url = await receiptUrl(r.nonce);
  const svg = await qrSvg(url);
  const p = r.payment;
  const allocated = round2(p.allocations.reduce((a, x) => a + toNumber(x.amount), 0));
  const credit = round2(toNumber(r.amount) - allocated);
  const gst = round2(toNumber(r.cgst) + toNumber(r.sgst) + toNumber(r.igst));
  const staff = p.receivedById ? await db.staff.findUnique({ where: { id: p.receivedById }, select: { name: true } }) : null;
  const gstin = r.branch.gstin || settings.gstin;
  const w = size === "a4" ? "210mm" : "148mm";
  const h = size === "a4" ? "297mm" : "210mm";

  return (
    <>
      <style>{`
        @page { size: ${size.toUpperCase()}; margin: 0; }
        @media print { .no-print { display: none !important; } body { background: #fff !important; } .sheet { box-shadow: none !important; margin: 0 !important; } }
        .qr svg { width: 100%; height: 100%; display: block; }
      `}</style>
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-center gap-3 bg-gray-900 px-4 py-3 text-sm text-white">
        <span className="font-semibold">Receipt {r.number}</span>
        <a href="?size=a5" className={size === "a5" ? "rounded-md bg-white px-2 py-1 font-semibold text-gray-900" : "rounded-md px-2 py-1 hover:bg-white/10"}>A5</a>
        <a href="?size=a4" className={size === "a4" ? "rounded-md bg-white px-2 py-1 font-semibold text-gray-900" : "rounded-md px-2 py-1 hover:bg-white/10"}>A4</a>
        <span className="text-gray-400">Then press Ctrl + P (Save as PDF).</span>
      </div>
      <main className="min-h-screen bg-gray-200 py-8 print:bg-white print:py-0" style={{ fontFamily: "var(--font-store)" }}>
        <div className="sheet relative mx-auto flex flex-col overflow-hidden bg-white text-gray-800 shadow-xl" style={{ width: w, minHeight: h, padding: size === "a4" ? "14mm" : "9mm", fontSize: size === "a4" ? "10.5pt" : "9pt" }}>
          {r.voidedAt && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden>
              <span className="-rotate-30 rounded-lg border-8 border-red-600/40 px-8 text-[64pt] font-black tracking-widest text-red-600/40">VOID</span>
            </div>
          )}
          <header className="flex items-start justify-between gap-6 border-b-2 border-primary-600 pb-3">
            <div>
              <Wordmark name={settings.academy_name} logo={settings.logo} caption="" />
              <p className="mt-2 text-gray-500">{[r.branch.address ?? settings.address, r.branch.phone ?? settings.mobile].filter(Boolean).join(" · ")}</p>
              {gstin && <p className="text-gray-500">GSTIN {gstin}</p>}
            </div>
            <div className="text-right">
              <p className="text-xs font-bold tracking-widest text-primary-700">FEE RECEIPT</p>
              <p className="mt-1 text-base font-bold text-gray-950">{r.number}</p>
              <p className="text-gray-500">{formatDay(zonedIsoDate(r.createdAt, tz), { year: true })}</p>
            </div>
          </header>

          <section className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1">
            <p><span className="text-gray-500">Received from </span><span className="font-semibold text-gray-950">{r.student.name}</span></p>
            <p className="text-right"><span className="text-gray-500">Admission no. </span><span className="font-medium">{r.student.admissionNo}</span></p>
            <p><span className="text-gray-500">Phone </span>{formatPhone(r.student.phone)}</p>
            <p className="text-right"><span className="text-gray-500">Paid on </span>{formatDay(zonedIsoDate(p.receivedAt, tz), { year: true, weekday: false })}, {formatTime(zonedTime(p.receivedAt, tz))}</p>
          </section>

          <table className="mt-4 w-full text-left">
            <thead className="border-b border-gray-300 text-xs text-gray-500">
              <tr>
                <th className="py-1 font-medium">For</th>
                <th className="py-1 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {p.allocations.map((a) => (
                <tr key={a.id}>
                  <td className="py-1.5">{a.instalment.feePlan.enrolment.course.name} · {a.instalment.label}</td>
                  <td className="py-1.5 text-right">{formatINR(a.amount)}</td>
                </tr>
              ))}
              {credit > 0 && (
                <tr>
                  <td className="py-1.5">Advance (kept as credit for the next fees)</td>
                  <td className="py-1.5 text-right">{formatINR(credit)}</td>
                </tr>
              )}
              <tr className="font-bold text-gray-950">
                <td className="py-2">Total received</td>
                <td className="py-2 text-right">{formatINR(r.amount)}</td>
              </tr>
            </tbody>
          </table>

          <section className="mt-2 grid grid-cols-2 gap-6">
            <dl className="space-y-1">
              <div className="flex justify-between"><dt className="text-gray-500">Mode</dt><dd>{PAYMENT_MODES[p.mode as PaymentModeKey]}</dd></div>
              {p.reference && <div className="flex justify-between gap-3"><dt className="text-gray-500">Reference</dt><dd className="truncate">{p.reference}</dd></div>}
              {gst > 0 && (
                <>
                  <div className="flex justify-between"><dt className="text-gray-500">Taxable value</dt><dd>{formatINR(r.taxable)}</dd></div>
                  {toNumber(r.igst) > 0 ? (
                    <div className="flex justify-between"><dt className="text-gray-500">IGST</dt><dd>{formatINR(r.igst)}</dd></div>
                  ) : (
                    <>
                      <div className="flex justify-between"><dt className="text-gray-500">CGST</dt><dd>{formatINR(r.cgst)}</dd></div>
                      <div className="flex justify-between"><dt className="text-gray-500">SGST</dt><dd>{formatINR(r.sgst)}</dd></div>
                    </>
                  )}
                </>
              )}
              <div className="flex justify-between border-t border-gray-200 pt-1 font-semibold text-gray-950"><dt>Balance after this</dt><dd>{formatINR(r.balanceAfter)}</dd></div>
              {r.nextDueDate && <div className="flex justify-between"><dt className="text-gray-500">Next due</dt><dd>{formatDay(isoDate(r.nextDueDate), { year: true, weekday: false })}</dd></div>}
            </dl>
            <div className="text-center">
              <div className="qr mx-auto size-[26mm]" dangerouslySetInnerHTML={{ __html: svg }} />
              <p className="mt-1 text-[8pt] text-gray-500">Scan to check this receipt</p>
            </div>
          </section>

          {r.voidedAt && <p className="mt-4 rounded bg-red-50 px-3 py-2 text-red-800">Void on {formatDay(zonedIsoDate(r.voidedAt, tz), { year: true })}: {r.voidReason}</p>}

          <footer className="mt-auto pt-6">
            <div className="flex items-end justify-between gap-6 text-xs text-gray-500">
              <p className="max-w-[60%]">{settings.receipt_footer}</p>
              <div className="w-40 border-t border-gray-400 pt-1 text-center">{staff ? `Received by ${staff.name}` : `For ${settings.academy_name}`}</div>
            </div>
          </footer>
        </div>
      </main>
    </>
  );
}
