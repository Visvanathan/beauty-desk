import "server-only";
import { addDays, isIsoDate, todayIso, zonedToUtc } from "@/lib/dates";
import { like } from "@/lib/search";
import { branchScope, type StaffWithRole } from "@/modules/team/access";
import type { Prisma } from "@/generated/prisma/client";
import type { PaymentMode } from "@/generated/prisma/enums";
import { PAYMENT_MODES } from "./rules";

export type PaymentFilters = { from: string; to: string; mode: string; q: string; voided: boolean };

/** Payment list filters from the URL. Default: this month so far. */
export function paymentFilters(sp: Record<string, string | string[] | undefined>, tz: string): PaymentFilters {
  const today = todayIso(tz);
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim() : "");
  const from = isIsoDate(str("from")) ? str("from") : `${today.slice(0, 8)}01`;
  const to = isIsoDate(str("to")) && str("to") >= from ? str("to") : today;
  return { from, to, mode: str("mode") in PAYMENT_MODES ? str("mode") : "", q: str("q").slice(0, 120), voided: str("voided") === "1" };
}

/** Payments in the staff member's branches matching the filters. */
export function paymentWhere(me: StaffWithRole, f: PaymentFilters, tz: string): Prisma.PaymentWhereInput {
  const scope = branchScope(me);
  return {
    receivedAt: { gte: zonedToUtc(f.from, "00:00", tz), lt: zonedToUtc(addDays(f.to, 1), "00:00", tz) },
    ...(scope && { branchId: { in: scope } }),
    ...(f.mode && { mode: f.mode as PaymentMode }),
    ...(!f.voided && { voidedAt: null }),
    ...(f.q && { OR: [{ reference: like(f.q) }, { receipt: { number: like(f.q) } }, { student: { OR: [{ name: like(f.q) }, { admissionNo: like(f.q) }] } }] }),
  };
}
