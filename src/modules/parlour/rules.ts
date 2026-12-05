/** Parlour rules with no database access, so they can be unit tested (tests/unit/parlour.test.ts). */

import { formatINR, toNumber, type DecimalLike } from "@/lib/money";

export const PAY_MODES = { CASH: "Cash", UPI: "UPI", CARD: "Card" } as const;
export type PayMode = keyof typeof PAY_MODES;

export const APPOINTMENT_STATUS = {
  REQUESTED: { label: "Requested", tone: "amber" },
  BOOKED: { label: "Booked", tone: "blue" },
  DONE: { label: "Billed", tone: "green" },
  CANCELLED: { label: "Cancelled", tone: "gray" },
  NO_SHOW: { label: "No-show", tone: "red" },
} as const;

/**
 * SERVICE: a service done today. PACKAGE / MEMBERSHIP: a plan sold (ref = plan id).
 * PACKAGE_USE: one session from the client's package, ₹0 (ref = client plan id). VOUCHER: a gift voucher sold.
 */
export const LINE_KINDS = ["SERVICE", "PACKAGE", "MEMBERSHIP", "PACKAGE_USE", "VOUCHER"] as const;
export type LineKind = (typeof LINE_KINDS)[number];
export type BillLine = { name: string; price: number; qty: number; kind?: LineKind; ref?: number };

export const PLAN_KINDS = { PACKAGE: "Package", MEMBERSHIP: "Membership" } as const;
export type PlanKind = keyof typeof PLAN_KINDS;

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

export type BillOptions = {
  /** the client's membership: % off SERVICE lines */
  memberPercent?: number;
  /** GST % (0 = none). Inclusive: prices already include it; otherwise it is added on top. */
  gstRate?: number;
  gstInclusive?: boolean;
  /** balance of the gift voucher the client is paying with */
  voucherBalance?: number;
};

export type BillTotals = { subtotal: number; memberDiscount: number; discount: number; gst: number; total: number; voucherUsed: number; toPay: number };

/**
 * A bill's totals. In order: the membership % comes off services, then the desk's discount
 * (both capped so nothing goes below zero), then GST on everything except gift vouchers sold
 * (a voucher is taxed when it is spent), then the voucher pays what it can and `toPay` is the rest.
 */
export function billTotals(lines: BillLine[], discount: number, o: BillOptions = {}): BillTotals {
  const sum = (ls: BillLine[]) => r2(ls.reduce((a, l) => a + l.price * l.qty, 0));
  const subtotal = sum(lines);
  const services = sum(lines.filter((l) => (l.kind ?? "SERVICE") === "SERVICE"));
  const memberDiscount = r2((services * Math.min(Math.max(o.memberPercent ?? 0, 0), 100)) / 100);
  const d = r2(Math.min(Math.max(discount, 0), subtotal - memberDiscount));
  const afterDiscounts = r2(subtotal - memberDiscount - d);

  // discounts come off taxable lines first; vouchers sold carry no GST
  const taxable = Math.max(0, r2(subtotal - sum(lines.filter((l) => l.kind === "VOUCHER")) - memberDiscount - d));
  const rate = Math.max(o.gstRate ?? 0, 0);
  const inclusive = o.gstInclusive ?? true;
  const gst = rate ? (inclusive ? r2(taxable - (taxable * 100) / (100 + rate)) : r2((taxable * rate) / 100)) : 0;
  const total = inclusive ? afterDiscounts : r2(afterDiscounts + gst);

  const voucherUsed = r2(Math.min(Math.max(o.voucherBalance ?? 0, 0), total));
  return { subtotal, memberDiscount, discount: d, gst, total, voucherUsed, toPay: r2(total - voucherUsed) };
}

/** CGST and SGST are half each (the salon and the client are in the same state). */
export const gstHalves = (gst: number) => {
  const cgst = Math.round((gst / 2) * 100) / 100;
  return { cgst, sgst: r2(gst - cgst) };
};

/** When a plan or voucher sold now runs out: `days` days later. */
export function validUntil(from: Date, days: number): Date {
  return new Date(from.getTime() + days * 86_400_000);
}

/** A voucher code people can read out over the phone: 8 letters and digits, no 0/O or 1/I. The server passes crypto's randomInt. */
export function voucherCode(random: (n: number) => number = (n) => Math.floor(Math.random() * n)): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 8 }, () => chars[random(chars.length)]).join("");
}

/** "Hi Anitha, …": the marketing message with {name} replaced by the client's first name. */
export const personalise = (message: string, name: string) => message.replaceAll("{name}", name.trim().split(/\s+/)[0] ?? "");

/** Do two time ranges overlap? Touching ends (10:00–10:30 and 10:30–11:00) don't count. */
export function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** Bill number shown on screen and on the receipt. */
export const billNumber = (id: number) => `P-${String(id).padStart(5, "0")}`;
