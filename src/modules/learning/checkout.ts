import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { newToken } from "@/lib/auth/tokens";
import { todayIso } from "@/lib/dates";
import { esc, sendMail } from "@/lib/mail";
import { formatINR, toNumber } from "@/lib/money";
import { siteUrl } from "@/lib/site-url";
import { getSettings } from "@/modules/settings/service";
import { sendWhatsApp } from "@/modules/whatsapp/send";
import { cancelPaymentLink, createPaymentLink, razorpayConfigured, RazorpayError } from "@/modules/payments/razorpay";
import { admissionCounterKey, admissionNumber, feeSnapshot, financialYear, type FeeSnapshot } from "@/modules/admissions/rules";
import { createFeePlan, recordPayment, sendReceipt } from "@/modules/fees/service";
import { isInterState } from "@/modules/fees/rules";
import { getStages } from "@/modules/crm/service";
import { audit } from "@/modules/audit/log";
import { Prisma } from "@/generated/prisma/client";
import { accessEnd, checkoutTotal, couponDiscount, couponProblem, ORDER_TTL_MINUTES, type CouponRule } from "./rules";

export class CheckoutError extends Error {}

type Course = { id: number; fee: unknown; registrationFee: unknown; gstRate: unknown; gstInclusive: boolean; kitFee: unknown };

/** The online price: course fee + registration fee (the kit isn't part of an online purchase). */
export const onlinePrice = (c: { fee: unknown; registrationFee: unknown }) => toNumber(c.fee as never) + toNumber(c.registrationFee as never);

const couponRule = (c: { kind: "PERCENT" | "AMOUNT"; value: unknown; maxDiscount: unknown; minAmount: unknown; courseIds: number[]; firstPurchaseOnly: boolean; startsAt: Date | null; endsAt: Date | null; usageLimit: number | null; perPhoneLimit: number; usedCount: number; isActive: boolean }): CouponRule => ({
  ...c,
  value: toNumber(c.value as never),
  maxDiscount: c.maxDiscount === null ? null : toNumber(c.maxDiscount as never),
  minAmount: toNumber(c.minAmount as never),
});

/** Look up a coupon for a buyer: the coupon and its discount, or the reason it can't be used. */
export async function applyCoupon(code: string, course: Course, phone: string | null) {
  const clean = code.trim().toUpperCase().slice(0, 40);
  if (!clean) return { coupon: null, discount: 0, problem: null };
  const coupon = await db.coupon.findUnique({ where: { code: clean } });
  if (!coupon) return { coupon: null, discount: 0, problem: "That coupon code isn't valid." };
  const [usesByPhone, purchases] = phone
    ? await Promise.all([db.couponUse.count({ where: { couponId: coupon.id, phone } }), db.onlineOrder.count({ where: { phone, status: "PAID" } })])
    : [0, 0];
  const rule = couponRule(coupon);
  const price = onlinePrice(course);
  const problem = couponProblem(rule, { courseId: course.id, amount: price, usesByPhone, hasPurchased: purchases > 0, now: new Date() });
  return { coupon: problem ? null : coupon, discount: problem ? 0 : couponDiscount(rule, price), problem };
}

/** The fee terms of an online purchase, frozen on the enrolment like an admission's. */
export function onlineSnapshot(course: Course, discount: number, couponCode: string | null): FeeSnapshot {
  return feeSnapshot({
    course: { fee: course.fee as never, kitFee: course.kitFee as never, registrationFee: course.registrationFee as never, gstRate: course.gstRate as never, gstInclusive: course.gstInclusive },
    plan: { name: "Online purchase", kind: "FULL", parts: [{ label: "Online purchase", percent: 100, due: "ADMISSION", days: 0 }], fullPaymentDiscount: 0 },
    kitMode: "OWN",
    discount,
    discountReason: couponCode ? `Coupon ${couponCode}` : null,
  });
}

/** What the buyer pays, with the GST split for the summary. */
export async function quote(course: Course, discount: number, buyerState: string | null) {
  const settings = await getSettings();
  return checkoutTotal({ price: onlinePrice(course), discount, gstRate: toNumber(course.gstRate as never), gstInclusive: course.gstInclusive, interState: isInterState(settings.gst_state, buyerState) });
}

// ───────────── The browser that started the checkout ─────────────

/** Cookie set when a checkout starts, so the thank-you page can sign in only the buyer's own browser. */
export const CHECKOUT_COOKIE = "bd_checkout";

export function checkoutToken(reference: string): string {
  return `${reference}.${createHmac("sha256", process.env.AUTH_SECRET ?? "").update(`checkout:${reference}`).digest("base64url").slice(0, 32)}`;
}

export function checkoutTokenOk(token: string | undefined, reference: string): boolean {
  if (!token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(checkoutToken(reference));
  return a.length === b.length && timingSafeEqual(a, b);
}

// ───────────── Orders ─────────────

export type BuyerInput = { name: string; phone: string; email: string | null; state: string | null };

/**
 * A pending order and its Razorpay payment link. A free order (a 100% coupon) is fulfilled at once.
 * Returns where to send the buyer.
 */
export async function createOrder(course: Course & { name: string }, buyer: BuyerInput, couponCode: string | null): Promise<{ order: { id: number; reference: string }; redirect: string }> {
  const settings = await getSettings();
  const { coupon, discount, problem } = await applyCoupon(couponCode ?? "", course, buyer.phone);
  if (problem) throw new CheckoutError(problem);
  const snapshot = onlineSnapshot(course, discount, coupon?.code ?? null);
  const split = await quote(course, discount, buyer.state);
  const now = new Date();
  const order = await db.onlineOrder.create({
    data: {
      reference: `OL${newToken(9)}`.replace(/[^A-Za-z0-9]/g, "").slice(0, 20),
      courseId: course.id,
      name: buyer.name,
      phone: buyer.phone,
      email: buyer.email,
      state: buyer.state,
      subtotal: split.subtotal,
      discount: snapshot.discount,
      gst: snapshot.gst,
      total: snapshot.total,
      couponId: coupon?.id ?? null,
      expiresAt: new Date(now.getTime() + ORDER_TTL_MINUTES * 60_000),
    },
  });
  if (snapshot.total <= 0) {
    await fulfilOrder(order.id, null);
    return { order, redirect: `/checkout/done/${order.reference}` };
  }
  if (!razorpayConfigured()) {
    await db.onlineOrder.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
    throw new CheckoutError("Online payment isn't available right now. Please call or WhatsApp us to enrol.");
  }
  try {
    const link = await createPaymentLink({
      amount: snapshot.total,
      reference: order.reference,
      description: `${course.name} (online course)`,
      customer: { name: buyer.name, contact: buyer.phone, email: buyer.email },
      // Razorpay needs at least 15 minutes; the schedule cancels unpaid orders after an hour
      expiresAt: new Date(Math.max(order.expiresAt.getTime(), now.getTime() + 16 * 60_000)),
      callbackUrl: `${await siteUrl()}/pay/return`,
      notes: { order: order.reference, course: course.name.slice(0, 200), academy: settings.academy_name.slice(0, 200) },
    });
    await db.onlineOrder.update({ where: { id: order.id }, data: { razorpayLinkId: link.id, shortUrl: link.shortUrl } });
    return { order, redirect: link.shortUrl };
  } catch (e) {
    await db.onlineOrder.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
    if (e instanceof RazorpayError) throw new CheckoutError(e.message);
    throw e;
  }
}

/**
 * The order is paid (Razorpay callback or webhook, whichever is first; or a free order): in one
 * transaction, find or make the student, enrol them with online access, make the fee plan, record
 * the payment and its receipt (the tax invoice), count the coupon and mark the enquiry Admitted.
 * Safe to call twice: the order row is locked and a paid order is returned as it is.
 */
export async function fulfilOrder(orderId: number, razorpayPaymentId: string | null) {
  const settings = await getSettings();
  const tz = settings.timezone;
  const { won } = await getStages("ACADEMY");
  const result = await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM online_orders WHERE id = ${orderId} FOR UPDATE`;
      const order = await tx.onlineOrder.findUniqueOrThrow({ where: { id: orderId }, include: { course: true, coupon: true } });
      if (order.status === "PAID") return { order, fresh: false, receiptId: order.receiptId, studentId: order.studentId! };
      if (order.status === "REFUNDED") throw new CheckoutError("This order was refunded.");
      const course = order.course;
      const snapshot = onlineSnapshot(course, toNumber(order.discount), order.coupon?.code ?? null);

      // the student: matched by phone, or a new ONLINE student in the main branch
      let student = await tx.student.findUnique({ where: { phone: order.phone } });
      if (!student) {
        const branch = await tx.branch.findFirst({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
        if (!branch) throw new CheckoutError("No branch is set up.");
        const fy = financialYear(todayIso(tz));
        const key = admissionCounterKey(branch.id, fy);
        const counter = await tx.counter.upsert({ where: { key }, create: { key, value: 1 }, update: { value: { increment: 1 } } });
        const lead = await tx.lead.findFirst({ where: { phone: order.phone, type: "ACADEMY" }, select: { id: true } });
        student = await tx.student.create({
          data: { admissionNo: admissionNumber(branch.code, fy, counter.value), type: "ONLINE", name: order.name, phone: order.phone, email: order.email, state: order.state, branchId: branch.id, sourceLeadId: lead?.id ?? null, whatsappConsent: true },
        });
      } else {
        await tx.student.update({
          where: { id: student.id },
          data: { ...(student.email ? {} : { email: order.email }), ...(student.state ? {} : { state: order.state }), ...(student.status === "COMPLETED" || student.status === "ALUMNI" ? { status: "ACTIVE" } : {}) },
        });
      }

      const now = new Date();
      const today = todayIso(tz);
      const enrolment = await tx.enrolment.create({
        data: { studentId: student.id, courseId: course.id, mode: "ONLINE", startDate: new Date(`${today}T00:00:00Z`), status: "ACTIVE", feeSnapshot: snapshot, kitMode: "OWN", accessEndsAt: accessEnd(now, course.accessDays) },
      });
      const plan = await createFeePlan(tx, { enrolmentId: enrolment.id, snapshot, admittedIso: today, startIso: today, status: "ACTIVE" });
      // a free order (100% coupon) has nothing to pay: its ₹0 instalment isn't "due"
      if (snapshot.total <= 0) await tx.feeInstalment.updateMany({ where: { feePlanId: plan.id }, data: { status: "PAID" } });
      const paid = snapshot.total > 0
        ? await recordPayment(tx, { studentId: student.id, amount: toNumber(order.total), mode: "RAZORPAY", reference: razorpayPaymentId, razorpayPaymentId, note: `Online order ${order.reference}` })
        : null;
      if (order.couponId) {
        await tx.couponUse.create({ data: { couponId: order.couponId, orderId: order.id, phone: order.phone } });
        await tx.coupon.update({ where: { id: order.couponId }, data: { usedCount: { increment: 1 } } });
      }
      // the enquiry from this phone, if any, becomes Admitted with source "Online"
      const lead = await tx.lead.findFirst({ where: { phone: order.phone, type: "ACADEMY" }, include: { stage: true } });
      if (lead) {
        await tx.lead.update({
          where: { id: lead.id },
          data: {
            studentId: student.id,
            lastActivityAt: now,
            ...(won && !lead.stage.isWon && { stageId: won.id, stageChangedAt: now, nextFollowUpAt: null, lostReason: null, lostNote: null }),
            activities: { create: { kind: "STAGE", body: `Bought ${course.name} online (order ${order.reference}). Admission no. ${student.admissionNo}.`, meta: { from: lead.stage.name, to: won?.name ?? lead.stage.name, source: "Online" } } },
          },
        });
      }
      const updated = await tx.onlineOrder.update({
        where: { id: order.id },
        data: { status: "PAID", paidAt: now, studentId: student.id, enrolmentId: enrolment.id, receiptId: paid?.receipt.id ?? null, paymentId: razorpayPaymentId },
      });
      return { order: updated, fresh: true, receiptId: paid?.receipt.id ?? null, studentId: student.id };
    },
    { timeout: 20_000 },
  );
  if (result.fresh) {
    await audit({ studentId: result.studentId, action: "learning.purchase", entity: "online_order", entityId: result.order.id, changes: { reference: result.order.reference, total: toNumber(result.order.total) } });
    if (result.receiptId) await sendReceipt(result.receiptId);
    await sendWelcome(result.order.id);
  }
  return result.order;
}

/** Record a paid order from Razorpay (callback or webhook). Returns the order, or null when the link isn't an order's. */
export async function recordOrderPayment(razorpayLinkId: string, razorpayPaymentId: string) {
  const order = await db.onlineOrder.findUnique({ where: { razorpayLinkId } });
  if (!order) return null;
  if (order.status === "PAID") return order;
  try {
    return await fulfilOrder(order.id, razorpayPaymentId);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return db.onlineOrder.findUnique({ where: { id: order.id } });
    throw e;
  }
}

/** Unpaid orders past their hour: cancelled, and their links cancelled at Razorpay. */
export async function cancelStaleOrders(now = new Date()) {
  const stale = await db.onlineOrder.findMany({ where: { status: "PENDING", expiresAt: { lt: now } }, select: { id: true, razorpayLinkId: true }, take: 200 });
  for (const o of stale) {
    const r = await db.onlineOrder.updateMany({ where: { id: o.id, status: "PENDING" }, data: { status: "CANCELLED" } });
    if (r.count && o.razorpayLinkId) await cancelPaymentLink(o.razorpayLinkId);
  }
  return stale.length;
}

/** Email and / or WhatsApp after a purchase: Start learning. Never throws. */
export async function sendWelcome(orderId: number) {
  try {
    const settings = await getSettings();
    const o = await db.onlineOrder.findUnique({ where: { id: orderId }, include: { course: { select: { name: true } } } });
    if (!o || o.status !== "PAID") return;
    const url = `${await siteUrl()}/login?next=${encodeURIComponent("/portal/learn")}`;
    const first = o.name.split(" ")[0];
    if (o.email) {
      const lines = [`Hi ${first},`, "", `Thank you for buying ${o.course.name}. You paid ${formatINR(o.total)}.`, "Sign in with your phone number to start learning: LINK", "", settings.academy_name];
      await sendMail({
        to: o.email,
        subject: `Start learning · ${o.course.name}`,
        text: lines.join("\n").replace("LINK", url),
        html: lines.map((l) => (l ? `<p>${l.endsWith("LINK") ? `${esc(l.replace(": LINK", ":"))} <a href="${esc(url)}">Start learning</a>` : esc(l)}</p>` : "")).join(""),
        fromName: settings.academy_name,
      });
    }
    if (settings.learning_welcome_whatsapp) {
      await sendWhatsApp({ phone: o.phone, kind: "learning_welcome", dedupeKey: `order:${o.id}`, template: { name: settings.learning_welcome_template, params: [first, o.course.name, url] } });
    }
  } catch (e) {
    console.error("[checkout] welcome failed", orderId, e);
  }
}
