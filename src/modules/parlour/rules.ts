/** Parlour rules with no database access, so they can be unit tested (tests/unit/parlour.test.ts). */

import { formatINR, toNumber, type DecimalLike } from "@/lib/money";

export const PAY_MODES = { CASH: "Cash", UPI: "UPI", CARD: "Card" } as const;
export type PayMode = keyof typeof PAY_MODES;

export const APPOINTMENT_STATUS = {
  BOOKED: { label: "Booked", tone: "blue" },
  DONE: { label: "Billed", tone: "green" },
  CANCELLED: { label: "Cancelled", tone: "gray" },
  NO_SHOW: { label: "No-show", tone: "red" },
} as const;

export type BillLine = { name: string; price: number; qty: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** What the client pays for a service: the offer price when there is one below the regular price, else the regular price. */
export function servicePrice(s: { price: DecimalLike; offerPrice?: DecimalLike }): { price: number; regular: number; onOffer: boolean } {
  const regular = toNumber(s.price);
  const offer = s.offerPrice === null || s.offerPrice === undefined ? null : toNumber(s.offerPrice);
  const onOffer = offer !== null && offer < regular;
  return { price: onOffer ? offer : regular, regular, onOffer };
}

/** "₹500" or "₹500 (was ₹800)", for dropdowns and other plain text. */
export function servicePriceText(s: { price: DecimalLike; offerPrice?: DecimalLike }): string {
  const p = servicePrice(s);
  return p.onOffer ? `${formatINR(p.price)} (was ${formatINR(p.regular)})` : formatINR(p.price);
}

/** Subtotal, discount (capped at the subtotal) and total of a bill. */
export function billTotals(lines: BillLine[], discount: number): { subtotal: number; discount: number; total: number } {
  const subtotal = r2(lines.reduce((a, l) => a + l.price * l.qty, 0));
  const d = r2(Math.min(Math.max(discount, 0), subtotal));
  return { subtotal, discount: d, total: r2(subtotal - d) };
}

/** Do two time ranges overlap? Touching ends (10:00–10:30 and 10:30–11:00) don't count. */
export function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** Bill number shown on screen and on the receipt. */
export const billNumber = (id: number) => `P-${String(id).padStart(5, "0")}`;
