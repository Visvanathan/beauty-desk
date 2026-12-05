import type { Metadata } from "next";
import { forbidden, notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatDay, formatTime, zonedIsoDate, zonedTime } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { formatPhone } from "@/modules/crm/rules";
import { billNumber, gstHalves, PAY_MODES, type PayMode } from "@/modules/parlour/rules";
import { Wordmark } from "@/components/wordmark";

export const metadata: Metadata = { title: "Bill", robots: { index: false } };

/** A parlour bill to print: A5, or 80 mm for a thermal printer. Use the browser's Print. */
export default async function ParlourBillPrintPage({ params, searchParams }: PageProps<"/admin/print/parlour-bill/[id]">) {
  const me = await requireStaff("parlour.view");
  if (me.role.ownRecordsOnly) forbidden();
  const id = Number((await params).id);
  const thermal = (await searchParams).size === "80mm";
  const b = Number.isInteger(id) ? await db.parlourBill.findUnique({ where: { id }, include: { client: true, lines: true, voucher: { select: { code: true } }, vouchersSold: true, plansSold: true } }) : null;
  if (!b) notFound();
  const settings = await getSettings();
  const tz = settings.timezone;
  const gst = toNumber(b.gst);
  const tab = (on: boolean) => (on ? "rounded-md bg-white px-2 py-1 font-semibold text-gray-900" : "rounded-md px-2 py-1 hover:bg-white/10");

  return (
    <>
      <style>{`
        @page { size: ${thermal ? "80mm auto" : "A5"}; margin: 0; }
        @media print { .no-print { display: none !important; } body { background: #fff !important; } .sheet { box-shadow: none !important; margin: 0 !important; } }
      `}</style>
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-center gap-3 bg-gray-900 px-4 py-3 text-sm text-white">
        <a href="/admin/parlour" className="rounded-md px-2 py-1 hover:bg-white/10">← Appointments</a>
        <span className="font-semibold">Bill {billNumber(b.id)}</span>
        <a href="?size=a5" className={tab(!thermal)}>A5</a>
        <a href="?size=80mm" className={tab(thermal)}>80 mm</a>
        <span className="text-gray-400">Then press Ctrl + P.</span>
      </div>
      <main className="min-h-screen bg-gray-200 py-8 print:bg-white print:py-0" style={{ fontFamily: "var(--font-store)" }}>
        <div className="sheet mx-auto bg-white text-gray-800 shadow-xl" style={{ width: thermal ? "80mm" : "148mm", minHeight: thermal ? undefined : "210mm", padding: thermal ? "4mm" : "9mm", fontSize: thermal ? "8.5pt" : "9pt" }}>
          <header className={thermal ? "border-b border-dashed border-gray-400 pb-2 text-center" : "flex items-start justify-between gap-6 border-b-2 border-primary-600 pb-3"}>
            <div>
              {thermal ? <p className="text-base font-bold text-gray-950">{settings.academy_name}</p> : <Wordmark name={settings.academy_name} logo={settings.logo} caption="" />}
              <p className="mt-1 text-gray-500">{[settings.address, settings.mobile].filter(Boolean).join(" · ")}</p>
              {settings.gstin && <p className="text-gray-500">GSTIN {settings.gstin}</p>}
            </div>
            <div className={thermal ? "mt-2" : "text-right"}>
              <p className="text-xs font-bold tracking-widest text-primary-700">{gst > 0 ? "TAX INVOICE" : "BILL"}</p>
              <p className="font-bold text-gray-950">{billNumber(b.id)}</p>
              <p className="text-gray-500">{formatDay(zonedIsoDate(b.createdAt, tz), { year: true })}, {formatTime(zonedTime(b.createdAt, tz))}</p>
            </div>
          </header>

          <p className="mt-3"><span className="text-gray-500">Client </span><span className="font-semibold text-gray-950">{b.client.name}</span> · {formatPhone(b.client.phone)}</p>

          <table className="mt-3 w-full text-left">
            <thead className="border-b border-gray-300 text-xs text-gray-500">
              <tr><th className="py-1 font-medium">Service</th><th className="py-1 text-right font-medium">Qty</th><th className="py-1 text-right font-medium">Amount</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {b.lines.map((l) => (
                <tr key={l.id}>
                  <td className="py-1.5">{l.name}</td>
                  <td className="py-1.5 text-right">{l.qty}</td>
                  <td className="py-1.5 text-right">{formatINR(toNumber(l.price) * l.qty)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <dl className="mt-2 space-y-1 border-t border-gray-300 pt-2">
            <div className="flex justify-between"><dt className="text-gray-500">Subtotal</dt><dd>{formatINR(b.subtotal)}</dd></div>
            {toNumber(b.memberDiscount) > 0 && <div className="flex justify-between"><dt className="text-gray-500">Membership discount</dt><dd>− {formatINR(b.memberDiscount)}</dd></div>}
            {toNumber(b.discount) > 0 && <div className="flex justify-between"><dt className="text-gray-500">Discount</dt><dd>− {formatINR(b.discount)}</dd></div>}
            {gst > 0 && (
              <>
                <div className="flex justify-between"><dt className="text-gray-500">CGST {toNumber(b.gstRate) / 2}%{b.gstInclusive ? " (included)" : ""}</dt><dd>{formatINR(gstHalves(gst).cgst)}</dd></div>
                <div className="flex justify-between"><dt className="text-gray-500">SGST {toNumber(b.gstRate) / 2}%{b.gstInclusive ? " (included)" : ""}</dt><dd>{formatINR(gstHalves(gst).sgst)}</dd></div>
              </>
            )}
            <div className="flex justify-between text-base font-bold text-gray-950"><dt>Total</dt><dd>{formatINR(b.total)}</dd></div>
            {toNumber(b.voucherUsed) > 0 && <div className="flex justify-between"><dt className="text-gray-500">Gift voucher {b.voucher?.code}</dt><dd>− {formatINR(b.voucherUsed)}</dd></div>}
            {toNumber(b.voucherUsed) > 0 && <div className="flex justify-between font-semibold text-gray-950"><dt>Paid</dt><dd>{formatINR(toNumber(b.total) - toNumber(b.voucherUsed))}</dd></div>}
            <div className="flex justify-between"><dt className="text-gray-500">Paid by</dt><dd>{PAY_MODES[b.mode as PayMode] ?? b.mode}</dd></div>
          </dl>

          {(b.plansSold.length > 0 || b.vouchersSold.length > 0) && (
            <div className="mt-4 space-y-1 rounded border border-dashed border-gray-400 p-2">
              {b.plansSold.map((p) => (
                <p key={p.id}><span className="font-semibold text-gray-950">{p.name}</span>{p.sessions ? `: ${p.sessions} sessions` : p.discountPercent ? `: ${p.discountPercent}% off services` : ""}, valid till {formatDay(zonedIsoDate(p.endsAt, tz), { year: true })}</p>
              ))}
              {b.vouchersSold.map((v) => (
                <p key={v.id}>Gift voucher <span className="font-mono text-base font-bold tracking-wider text-gray-950">{v.code}</span> for {formatINR(v.amount)}, valid till {formatDay(zonedIsoDate(v.expiresAt, tz), { year: true })}</p>
              ))}
            </div>
          )}

          <p className="mt-6 text-center text-gray-500">Thank you! See you again.</p>
        </div>
      </main>
    </>
  );
}
