import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff } from "@/modules/team/access";
import { InvoiceSheet, PRINT_CSS } from "@/components/invoice-sheet";

export const metadata: Metadata = { title: "Invoice", robots: { index: false } };

/** An online order's tax invoice, for staff. Print or save as PDF. */
export default async function InvoicePrintPage({ params }: PageProps<"/admin/print/invoice/[id]">) {
  const me = await requireStaff("fees.view");
  const id = Number((await params).id);
  const scope = branchScope(me);
  const inv = Number.isInteger(id)
    ? await db.invoice.findFirst({ where: { id, ...(scope && { branchId: { in: scope } }) }, include: { order: { select: { reference: true, paymentId: true, giftFromName: true, receiptId: true } } } })
    : null;
  if (!inv) notFound();
  const [settings, receipt] = await Promise.all([getSettings(), inv.order.receiptId ? db.receipt.findUnique({ where: { id: inv.order.receiptId }, select: { number: true } }) : null]);
  return (
    <>
      <style>{PRINT_CSS}</style>
      <div className="no-print sticky top-0 z-10 flex items-center justify-center gap-3 bg-gray-900 px-4 py-3 text-sm text-white">
        <span className="font-semibold">Invoice {inv.number}</span>
        <span className="text-gray-400">Press Ctrl + P (Save as PDF).</span>
      </div>
      <main className="min-h-screen bg-gray-200 py-8 print:bg-white print:py-0" style={{ fontFamily: "var(--font-store)" }}>
        <InvoiceSheet inv={inv} logo={settings.logo} tz={settings.timezone} receiptNumber={receipt?.number ?? null} />
      </main>
    </>
  );
}
