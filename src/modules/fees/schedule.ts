import "server-only";
import { db } from "@/lib/db";
import { addDays, formatDay, isoDate, todayIso } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { sendWhatsApp } from "@/modules/whatsapp/send";
import { waConnected } from "@/modules/whatsapp/config";
import { razorpayConfigured } from "@/modules/payments/razorpay";
import { audit } from "@/modules/audit/log";
import { FeeError, paymentLinkFor } from "./service";
import { instalmentBalance, instalmentStatus, lateFeeFor, reminderOffsets, reminderToSend, type LateFeeRule } from "./rules";

const money = (i: { amount: unknown; paidAmount: unknown; lateFee: unknown; lateFeeWaived: boolean }) => ({
  amount: toNumber(i.amount as never),
  paidAmount: toNumber(i.paidAmount as never),
  lateFee: toNumber(i.lateFee as never),
  lateFeeWaived: i.lateFeeWaived,
});

/**
 * The fee schedule (docs/ARCHITECTURE.md § Scheduled jobs): late fees, WhatsApp reminders with a
 * payment link, and expired links. Safe to run more often than daily: a late fee only grows to what
 * the rule allows and each reminder goes once.
 */
export async function runFeeSchedule() {
  const settings = await getSettings();
  const today = todayIso(settings.timezone);
  const result = { lateFees: 0, reminders: 0, linksExpired: 0 };

  // ── late fees ──
  const rule: LateFeeRule = {
    kind: (["none", "once", "per_day"].includes(settings.late_fee_rule) ? settings.late_fee_rule : "none") as LateFeeRule["kind"],
    amount: Math.max(0, Number(settings.late_fee_amount) || 0),
    afterDays: Math.max(0, Number(settings.late_fee_after_days) || 0),
    cap: Math.max(0, Number(settings.late_fee_cap) || 0),
  };
  if (rule.kind !== "none" && rule.amount > 0) {
    const overdue = await db.feeInstalment.findMany({
      where: { status: { in: ["DUE", "PART_PAID"] }, lateFeeWaived: false, dueDate: { lt: new Date(`${addDays(today, -rule.afterDays)}T00:00:00Z`) }, feePlan: { status: "ACTIVE" } },
      include: { feePlan: { select: { enrolment: { select: { studentId: true, student: { select: { status: true } } } } } } },
      take: 2000,
    });
    for (const i of overdue) {
      const m = money(i);
      const onHold = i.feePlan.enrolment.student.status === "ON_HOLD";
      const next = lateFeeFor(rule, { ...m, dueDate: isoDate(i.dueDate), status: i.status }, today, onHold);
      if (next === m.lateFee) continue;
      await db.feeInstalment.update({ where: { id: i.id }, data: { lateFee: next, status: instalmentStatus({ ...m, lateFee: next }) } });
      await audit({ action: "fee.latefee", entity: "student", entityId: i.feePlan.enrolment.studentId, changes: { instalment: i.label, lateFee: [m.lateFee, next] } });
      result.lateFees++;
    }
  }

  // ── reminders ──
  const offsets = reminderOffsets(settings.fee_reminder_days);
  if (settings.fee_reminders && settings.feature_whatsapp && waConnected() && offsets.length) {
    const earliest = addDays(today, -(Math.max(...offsets) + 7));
    const latest = addDays(today, -Math.min(...offsets));
    const due = await db.feeInstalment.findMany({
      where: {
        status: { in: ["DUE", "PART_PAID"] },
        dueDate: { gte: new Date(`${earliest}T00:00:00Z`), lte: new Date(`${latest}T00:00:00Z`) },
        feePlan: { status: "ACTIVE", enrolment: { status: "ACTIVE", student: { status: "ACTIVE", whatsappConsent: true } } },
      },
      include: { feePlan: { select: { enrolment: { select: { course: { select: { name: true } }, student: { select: { id: true, name: true, phone: true } } } } } } },
      orderBy: { dueDate: "asc" },
      take: 300,
    });
    for (const i of due) {
      const offset = reminderToSend(isoDate(i.dueDate), today, offsets, i.remindersSent);
      if (offset === null) continue;
      const balance = instalmentBalance(money(i));
      if (balance <= 0) continue;
      const s = i.feePlan.enrolment.student;
      let link = settings.mobile;
      if (razorpayConfigured()) {
        try {
          link = (await paymentLinkFor({ studentId: s.id, amount: balance, instalmentIds: [i.id], createdById: null, description: `${i.feePlan.enrolment.course.name}: ${i.label}` })).shortUrl ?? link;
        } catch (e) {
          if (!(e instanceof FeeError)) console.error("[fees] reminder link", e);
        }
      }
      const res = await sendWhatsApp({
        phone: s.phone,
        kind: "fee_reminder",
        template: { name: settings.fee_reminder_template, params: [s.name.split(" ")[0], formatINR(balance), formatDay(isoDate(i.dueDate), { year: true }), link] },
        summary: `Fee reminder: ${i.label} ${formatINR(balance)} due ${isoDate(i.dueDate)}`,
        dedupeKey: `fee:${i.id}:${offset}`,
      });
      // sent, skipped or a repeat: either way this offset is done
      if (res.status !== "failed") {
        await db.feeInstalment.update({ where: { id: i.id }, data: { remindersSent: { push: offset } } });
        if (res.status === "sent") result.reminders++;
      }
    }
  }

  // ── links past their expiry ──
  result.linksExpired = (await db.paymentLink.updateMany({ where: { status: "CREATED", expiresAt: { lt: new Date() } }, data: { status: "EXPIRED" } })).count;
  return result;
}
