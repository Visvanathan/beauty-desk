import { formatDay, zonedIsoDate } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { formatPhone } from "@/modules/crm/rules";
import { Wordmark } from "@/components/wordmark";

type Item = { name: string; sac: string; price: number; discount: number; taxable: number; gstRate: number; cgst: number; sgst: number; igst: number; total: number };
type Seller = { name: string; gstin: string | null; address: string | null; phone: string | null; state: string | null };

export type InvoiceData = {
  number: string;
  issuedAt: Date;
  billName: string;
  billPhone: string;
  billEmail: string | null;
  billState: string | null;
  seller: unknown;
  items: unknown;
  subtotal: unknown;
  discount: unknown;
  taxable: unknown;
  cgst: unknown;
  sgst: unknown;
  igst: unknown;
  total: unknown;
  order: { reference: string; paymentId: string | null; giftFromName: string | null };
};

/**
 * A tax invoice for an online order (docs/modules/02-online-learning.md § 3: number series INV).
 * A4 print page: the browser's Print → Save as PDF makes the PDF.
 */
export function InvoiceSheet({ inv, logo, tz, receiptNumber }: { inv: InvoiceData; logo: string | null; tz: string; receiptNumber: string | null }) {
  const seller = inv.seller as Seller;
  const items = (Array.isArray(inv.items) ? inv.items : []) as Item[];
  const igst = toNumber(inv.igst as never) > 0;
  const n = (v: unknown) => formatINR(toNumber(v as never));
  return (
    <div className="sheet mx-auto flex flex-col bg-white text-gray-800 shadow-xl" style={{ width: "210mm", minHeight: "297mm", padding: "14mm", fontSize: "10pt" }}>
      <header className="flex items-start justify-between gap-6 border-b-2 border-primary-600 pb-3">
        <div>
          <Wordmark name={seller.name} logo={logo} caption="" />
          <p className="mt-2 max-w-sm text-gray-500">{[seller.address, seller.phone].filter(Boolean).join(" · ")}</p>
          {seller.gstin && <p className="text-gray-500">GSTIN {seller.gstin}</p>}
          {seller.state && <p className="text-gray-500">State {seller.state}</p>}
        </div>
        <div className="text-right">
          <p className="text-xs font-bold tracking-widest text-primary-700">TAX INVOICE</p>
          <p className="mt-1 text-base font-bold text-gray-950">{inv.number}</p>
          <p className="text-gray-500">{formatDay(zonedIsoDate(inv.issuedAt, tz), { year: true })}</p>
        </div>
      </header>

      <section className="mt-5 grid grid-cols-2 gap-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Bill to</p>
          <p className="mt-1 font-semibold text-gray-950">{inv.billName}</p>
          <p>{formatPhone(inv.billPhone)}</p>
          {inv.billEmail && <p>{inv.billEmail}</p>}
          {inv.billState && <p className="text-gray-500">Place of supply: {inv.billState}</p>}
        </div>
        <div className="text-right">
          <p><span className="text-gray-500">Order </span><span className="font-mono">{inv.order.reference}</span></p>
          {inv.order.paymentId && <p><span className="text-gray-500">Razorpay payment </span><span className="font-mono">{inv.order.paymentId}</span></p>}
          {receiptNumber && <p><span className="text-gray-500">Receipt </span>{receiptNumber}</p>}
          {inv.order.giftFromName && <p className="text-gray-500">Paid by {inv.order.giftFromName} (gift)</p>}
        </div>
      </section>

      <table className="mt-6 w-full text-left">
        <thead className="border-b border-gray-300 text-xs text-gray-500">
          <tr>
            <th className="py-1.5 font-medium">Description</th>
            <th className="py-1.5 font-medium">SAC</th>
            <th className="py-1.5 text-right font-medium">Price</th>
            <th className="py-1.5 text-right font-medium">Discount</th>
            <th className="py-1.5 text-right font-medium">Taxable</th>
            <th className="py-1.5 text-right font-medium">GST</th>
            {igst ? <th className="py-1.5 text-right font-medium">IGST</th> : <><th className="py-1.5 text-right font-medium">CGST</th><th className="py-1.5 text-right font-medium">SGST</th></>}
            <th className="py-1.5 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {items.map((i, k) => (
            <tr key={k}>
              <td className="py-2">{i.name} <span className="text-gray-500">(online course)</span></td>
              <td className="py-2">{i.sac}</td>
              <td className="py-2 text-right">{formatINR(i.price)}</td>
              <td className="py-2 text-right">{i.discount ? `−${formatINR(i.discount)}` : "—"}</td>
              <td className="py-2 text-right">{formatINR(i.taxable)}</td>
              <td className="py-2 text-right">{i.gstRate}%</td>
              {igst ? <td className="py-2 text-right">{formatINR(i.igst)}</td> : <><td className="py-2 text-right">{formatINR(i.cgst)}</td><td className="py-2 text-right">{formatINR(i.sgst)}</td></>}
              <td className="py-2 text-right font-medium">{formatINR(i.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="ml-auto mt-4 w-72 space-y-1">
        <div className="flex justify-between"><dt className="text-gray-500">Subtotal</dt><dd>{n(inv.subtotal)}</dd></div>
        {toNumber(inv.discount as never) > 0 && <div className="flex justify-between"><dt className="text-gray-500">Discount</dt><dd>−{n(inv.discount)}</dd></div>}
        <div className="flex justify-between"><dt className="text-gray-500">Taxable value</dt><dd>{n(inv.taxable)}</dd></div>
        {igst ? (
          <div className="flex justify-between"><dt className="text-gray-500">IGST</dt><dd>{n(inv.igst)}</dd></div>
        ) : (
          <>
            <div className="flex justify-between"><dt className="text-gray-500">CGST</dt><dd>{n(inv.cgst)}</dd></div>
            <div className="flex justify-between"><dt className="text-gray-500">SGST</dt><dd>{n(inv.sgst)}</dd></div>
          </>
        )}
        <div className="flex justify-between border-t border-gray-300 pt-1.5 text-base font-bold text-gray-950"><dt>Total paid</dt><dd>{n(inv.total)}</dd></div>
      </dl>

      <p className="mt-auto pt-10 text-center text-[8pt] text-gray-500">This is a computer-generated invoice and needs no signature. Paid online.</p>
    </div>
  );
}

export const PRINT_CSS = `
  @page { size: A4; margin: 0; }
  @media print { .no-print { display: none !important; } body { background: #fff !important; } .sheet { box-shadow: none !important; margin: 0 !important; } }
`;
