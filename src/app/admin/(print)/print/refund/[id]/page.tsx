import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatDay, zonedIsoDate } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff } from "@/modules/team/access";
import { formatPhone } from "@/modules/crm/rules";
import { PAYMENT_MODES, type PaymentModeKey } from "@/modules/fees/rules";
import { Wordmark } from "@/components/wordmark";

export const metadata: Metadata = { title: "Refund note", robots: { index: false } };

/** A refund note with its own number (docs § 8 Refunds). A5; print or save as PDF. */
export default async function RefundNotePage({ params }: PageProps<"/admin/print/refund/[id]">) {
  const me = await requireStaff("fees.view");
  const id = Number((await params).id);
  const scope = branchScope(me);
  const r = Number.isInteger(id)
    ? await db.refund.findFirst({ where: { id, ...(scope && { branchId: { in: scope } }) }, include: { branch: true, student: true, enrolment: { select: { course: { select: { name: true } } } } } })
    : null;
  if (!r) notFound();
  const settings = await getSettings();
  const tz = settings.timezone;
  const by = r.approvedById ? await db.staff.findUnique({ where: { id: r.approvedById }, select: { name: true } }) : null;

  return (
    <>
      <style>{`
        @page { size: A5; margin: 0; }
        @media print { .no-print { display: none !important; } body { background: #fff !important; } .sheet { box-shadow: none !important; margin: 0 !important; } }
      `}</style>
      <div className="no-print sticky top-0 z-10 flex items-center justify-center gap-3 bg-gray-900 px-4 py-3 text-sm text-white">
        <span className="font-semibold">Refund note {r.number}</span>
        <span className="text-gray-400">Press Ctrl + P (Save as PDF).</span>
      </div>
      <main className="min-h-screen bg-gray-200 py-8 print:bg-white print:py-0" style={{ fontFamily: "var(--font-store)" }}>
        <div className="sheet mx-auto flex flex-col bg-white text-gray-800 shadow-xl" style={{ width: "148mm", minHeight: "210mm", padding: "9mm", fontSize: "9.5pt" }}>
          <header className="flex items-start justify-between gap-6 border-b-2 border-primary-600 pb-3">
            <div>
              <Wordmark name={settings.academy_name} logo={settings.logo} caption="" />
              <p className="mt-2 text-gray-500">{[r.branch.address ?? settings.address, r.branch.phone ?? settings.mobile].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="text-right">
              <p className="text-xs font-bold tracking-widest text-primary-700">REFUND NOTE</p>
              <p className="mt-1 text-base font-bold text-gray-950">{r.number}</p>
              <p className="text-gray-500">{formatDay(zonedIsoDate(r.paidAt, tz), { year: true })}</p>
            </div>
          </header>
          <dl className="mt-5 space-y-2">
            {[
              ["Paid to", `${r.student.name} (${r.student.admissionNo})`],
              ["Phone", formatPhone(r.student.phone)],
              ["Course", r.enrolment?.course.name],
              ["Reason", r.reason],
              ["Paid back by", `${PAYMENT_MODES[r.mode as PaymentModeKey]}${r.reference ? ` · ${r.reference}` : ""}`],
              ["From", r.fromCredit ? "The student's credit balance" : "Fees paid"],
            ]
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="flex justify-between gap-6"><dt className="text-gray-500">{k}</dt><dd className="text-right font-medium text-gray-950">{v}</dd></div>
              ))}
          </dl>
          <p className="mt-6 flex justify-between border-y border-gray-300 py-3 text-lg font-bold text-gray-950"><span>Amount refunded</span><span>{formatINR(r.amount)}</span></p>
          <footer className="mt-auto pt-10">
            <div className="grid grid-cols-2 gap-12 text-center text-xs text-gray-500">
              <div className="border-t border-gray-400 pt-1">Received by the student</div>
              <div className="border-t border-gray-400 pt-1">{by ? `Approved by ${by.name}` : `For ${settings.academy_name}`}</div>
            </div>
          </footer>
        </div>
      </main>
    </>
  );
}
