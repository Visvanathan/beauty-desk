/** Money helpers. Amounts are rupees (Prisma Decimal(10,2) in the database). */

export type DecimalLike = { toString(): string } | number | string | null | undefined;

/** Any Decimal / string / number → a JS number rounded to paise. */
export function toNumber(v: DecimalLike): number {
  if (v === null || v === undefined || v === "") return 0;
  const n = typeof v === "number" ? v : Number(v.toString());
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** ₹1,25,000 (Indian grouping; paise only when there are any). */
export function formatINR(v: DecimalLike): string {
  return inr.format(toNumber(v));
}

/** GST inside or on top of a price. Rate in % (18 = 18%). */
export function gstBreakup(amount: number, rate: number, inclusive: boolean): { taxable: number; gst: number; total: number } {
  if (!rate) return { taxable: amount, gst: 0, total: amount };
  if (inclusive) {
    const taxable = Math.round((amount * 100) / (100 + rate) * 100) / 100;
    return { taxable, gst: Math.round((amount - taxable) * 100) / 100, total: amount };
  }
  const gst = Math.round(amount * rate) / 100;
  return { taxable: amount, gst, total: Math.round((amount + gst) * 100) / 100 };
}
