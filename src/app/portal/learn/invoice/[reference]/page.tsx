import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { requireLearner } from "@/modules/learning/service";
import { InvoiceSheet, PRINT_CSS } from "@/components/invoice-sheet";

export const metadata: Metadata = { title: "Invoice", robots: { index: false, follow: false } };

/** The student's own invoice for an online purchase. Print or save as PDF. */
export default async function MyInvoicePage({ params }: PageProps<"/portal/learn/invoice/[reference]">) {
  const { reference } = await params;
  const { student } = await requireLearner(`/portal/learn/invoice/${encodeURIComponent(reference)}`);
  const order = await db.onlineOrder.findFirst({ where: { reference, studentId: student.id }, select: { id: true, receiptId: true } });
  const inv = order ? await db.invoice.findUnique({ where: { orderId: order.id }, include: { order: { select: { reference: true, paymentId: true, giftFromName: true } } } }) : null;
  if (!inv) notFound();
  const [settings, receipt] = await Promise.all([getSettings(), order?.receiptId ? db.receipt.findUnique({ where: { id: order.receiptId }, select: { number: true } }) : null]);
  return (
    <>
      <style>{PRINT_CSS}</style>
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-center gap-4 bg-gray-900 px-4 py-3 text-sm text-white">
        <Link href="/portal/learn" className="hover:underline">← My courses</Link>
        <span className="font-semibold">Invoice {inv.number}</span>
        <span className="text-gray-400">Press Ctrl + P to save it as a PDF.</span>
      </div>
      <main className="min-h-screen bg-gray-200 py-8 print:bg-white print:py-0" style={{ fontFamily: "var(--font-store)" }}>
        <InvoiceSheet inv={inv} logo={settings.logo} tz={settings.timezone} receiptNumber={receipt?.number ?? null} />
      </main>
    </>
  );
}
