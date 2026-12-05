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
import { fyLabel, isInterState, round2 } from "@/modules/fees/rules";
import { captureLead, getStages, sourceForKind } from "@/modules/crm/service";
import { audit } from "@/modules/audit/log";
import { Prisma } from "@/generated/prisma/client";
import { accessEnd, checkoutTotal, couponDiscount, couponProblem, invoiceCounterKey, invoiceNumber, ORDER_TTL_MINUTES, splitByWeight, type CheckoutTotal, type CouponRule } from "./rules";

export class CheckoutError extends Error {}

type Course = { id: number; name: string; fee: unknown; registrationFee: unknown; gstRate: unknown; gstInclusive: boolean; kitFee: unknown; onlineForOffline?: boolean };
type BundleRow = { id: number; name: string; slug: string; price: unknown; gstRate: unknown; gstInclusive: boolean; courseIds: number[] };

/** What is being bought: one course, or a bundle of courses at one price. */
export type Purchase = { kind: "course"; course: Course } | { kind: "bundle"; bundle: BundleRow; courses: Course[] };

/** One course of a purchase, as frozen on the order: its share of the price and its GST terms. */
export type OrderItem = { courseId: number; name: string; fee: number; registrationFee: number; discount: number; gstRate: number; gstInclusive: boolean };

/** The online price: course fee + registration fee (the kit isn't part of an online purchase). */
export const onlinePrice = (c: { fee: unknown; registrationFee: unknown }) => toNumber(c.fee as never) + toNumber(c.registrationFee as never);

export const purchaseName = (p: Purchase) => (p.kind === "course" ? p.course.name : p.bundle.name);
export const purchaseCourses = (p: Purchase) => (p.kind === "course" ? [p.course] : p.courses);

/** The lines of a purchase before any coupon. A bundle's price is shared by each course's own price, at the bundle's GST. */
export function purchaseItems(p: Purchase, discount = 0): OrderItem[] {
  let items: OrderItem[];
  if (p.kind === "course") {
    const c = p.course;
    items = [{ courseId: c.id, name: c.name, fee: toNumber(c.fee as never), registrationFee: toNumber(c.registrationFee as never), discount: 0, gstRate: toNumber(c.gstRate as never), gstInclusive: c.gstInclusive }];
  } else {
    const shares = splitByWeight(toNumber(p.bundle.price as never), p.courses.map(onlinePrice));
    items = p.courses.map((c, i) => ({ courseId: c.id, name: c.name, fee: shares[i], registrationFee: 0, discount: 0, gstRate: toNumber(p.bundle.gstRate as never), gstInclusive: p.bundle.gstInclusive }));
  }
  const d = splitByWeight(Math.min(discount, purchasePriceOf(items)), items.map((i) => i.fee + i.registrationFee));
  return items.map((i, k) => ({ ...i, discount: discount > 0 ? d[k] : 0 }));
}

const purchasePriceOf = (items: OrderItem[]) => round2(items.reduce((a, i) => a + i.fee + i.registrationFee, 0));
export const purchasePrice = (p: Purchase) => purchasePriceOf(purchaseItems(p));

const couponRule = (c: { kind: "PERCENT" | "AMOUNT"; value: unknown; maxDiscount: unknown; minAmount: unknown; courseIds: number[]; firstPurchaseOnly: boolean; startsAt: Date | null; endsAt: Date | null; usageLimit: number | null; perPhoneLimit: number; usedCount: number; isActive: boolean }): CouponRule => ({
  ...c,
  value: toNumber(c.value as never),
  maxDiscount: c.maxDiscount === null ? null : toNumber(c.maxDiscount as never),
  minAmount: toNumber(c.minAmount as never),
});

/**
 * Look up a coupon for a buyer: the coupon and its discount, or the reason it can't be used.
 * A coupon limited to certain courses doesn't apply to bundles.
 */
export async function applyCoupon(code: string, p: Purchase, phone: string | null) {
  const clean = code.trim().toUpperCase().slice(0, 40);
  if (!clean) return { coupon: null, discount: 0, problem: null };
  const price = purchasePrice(p);
  if (price <= 0) return { coupon: null, discount: 0, problem: "This course is free: no coupon needed." };
  const coupon = await db.coupon.findUnique({ where: { code: clean } });
  if (!coupon) return { coupon: null, discount: 0, problem: "That coupon code isn't valid." };
  const [usesByPhone, purchases] = phone
    ? await Promise.all([db.couponUse.count({ where: { couponId: coupon.id, phone } }), db.onlineOrder.count({ where: { phone, status: "PAID", total: { gt: 0 } } })])
    : [0, 0];
  const rule = couponRule(coupon);
  const problem = couponProblem(rule, { courseId: p.kind === "course" ? p.course.id : 0, amount: price, usesByPhone, hasPurchased: purchases > 0, now: new Date() });
  return { coupon: problem ? null : coupon, discount: problem ? 0 : couponDiscount(rule, price), problem };
}

/** The fee terms of one course of an online purchase, frozen on its enrolment like an admission's. */
export function itemSnapshot(item: OrderItem, couponCode: string | null, bundleName: string | null = null): FeeSnapshot {
  return feeSnapshot({
    course: { fee: item.fee as never, kitFee: 0 as never, registrationFee: item.registrationFee as never, gstRate: item.gstRate as never, gstInclusive: item.gstInclusive },
    plan: { name: bundleName ? `Online bundle: ${bundleName}` : "Online purchase", kind: "FULL", parts: [{ label: "Online purchase", percent: 100, due: "ADMISSION", days: 0 }], fullPaymentDiscount: 0 },
    kitMode: "OWN",
    discount: item.discount,
    discountReason: couponCode ? `Coupon ${couponCode}` : null,
  });
}

const addTotals = (a: CheckoutTotal, b: CheckoutTotal): CheckoutTotal => ({
  subtotal: round2(a.subtotal + b.subtotal),
  discount: round2(a.discount + b.discount),
  taxable: round2(a.taxable + b.taxable),
  gst: round2(a.gst + b.gst),
  cgst: round2(a.cgst + b.cgst),
  sgst: round2(a.sgst + b.sgst),
  igst: round2(a.igst + b.igst),
  total: round2(a.total + b.total),
});
const ZERO: CheckoutTotal = { subtotal: 0, discount: 0, taxable: 0, gst: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };

/** Each line's GST split, and their sum. */
export function itemTotals(items: OrderItem[], interState: boolean) {
  const lines = items.map((i) => checkoutTotal({ price: i.fee + i.registrationFee, discount: i.discount, gstRate: i.gstRate, gstInclusive: i.gstInclusive, interState }));
  return { lines, total: lines.reduce(addTotals, ZERO) };
}

/** What the buyer pays, with the GST split for the summary. */
export async function quote(p: Purchase, discount: number, buyerState: string | null) {
  const settings = await getSettings();
  return itemTotals(purchaseItems(p, discount), isInterState(settings.gst_state, buyerState)).total;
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

/** The learner (who gets the course). For a gift, `giftFrom` is who pays. */
export type BuyerInput = { name: string; phone: string; email: string | null; state: string | null; giftFrom?: { name: string; phone: string; message: string | null } | null };

/**
 * A pending order and its Razorpay payment link. A free order (a free course or a 100% coupon) is
 * fulfilled at once. Returns where to send the buyer.
 */
export async function createOrder(p: Purchase, buyer: BuyerInput, couponCode: string | null): Promise<{ order: { id: number; reference: string }; redirect: string }> {
  const settings = await getSettings();
  await cancelStaleOrders().catch((e) => console.error("[checkout] stale orders", e));
  const { coupon, discount, problem } = await applyCoupon(couponCode ?? "", p, buyer.phone);
  if (problem && couponCode) throw new CheckoutError(problem);
  const items = purchaseItems(p, discount);
  const snapshots = items.map((i) => itemSnapshot(i, coupon?.code ?? null, p.kind === "bundle" ? p.bundle.name : null));
  const split = itemTotals(items, isInterState(settings.gst_state, buyer.state)).total;
  const total = round2(snapshots.reduce((a, s) => a + s.total, 0));
  const now = new Date();
  const name = purchaseName(p);
  const gift = buyer.giftFrom ?? null;
  const order = await db.onlineOrder.create({
    data: {
      reference: `OL${newToken(9)}`.replace(/[^A-Za-z0-9]/g, "").slice(0, 20),
      courseId: items[0].courseId,
      bundleId: p.kind === "bundle" ? p.bundle.id : null,
      items: items as unknown as Prisma.InputJsonValue,
      name: buyer.name,
      phone: buyer.phone,
      email: buyer.email,
      state: buyer.state,
      giftFromName: gift?.name ?? null,
      giftFromPhone: gift?.phone ?? null,
      giftMessage: gift?.message ?? null,
      subtotal: split.subtotal,
      discount: round2(snapshots.reduce((a, s) => a + s.discount, 0)),
      gst: round2(snapshots.reduce((a, s) => a + s.gst, 0)),
      total,
      couponId: coupon?.id ?? null,
      expiresAt: new Date(now.getTime() + ORDER_TTL_MINUTES * 60_000),
    },
  });
  if (total <= 0) {
    await fulfilOrder(order.id, null);
    return { order, redirect: `/checkout/done/${order.reference}` };
  }
  if (!razorpayConfigured()) {
    await db.onlineOrder.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
    throw new CheckoutError("Online payment isn't available right now. Please call or WhatsApp us to enrol.");
  }
  try {
    const payer = gift ? { name: gift.name, contact: gift.phone, email: null } : { name: buyer.name, contact: buyer.phone, email: buyer.email };
    const link = await createPaymentLink({
      amount: total,
      reference: order.reference,
      description: `${name} (online ${p.kind === "bundle" ? "bundle" : "course"})${gift ? ` for ${buyer.name}` : ""}`.slice(0, 2000),
      customer: payer,
      // Razorpay needs at least 15 minutes; unpaid orders are cancelled after an hour, as the next checkout starts
      expiresAt: new Date(Math.max(order.expiresAt.getTime(), now.getTime() + 16 * 60_000)),
      callbackUrl: `${await siteUrl()}/pay/return`,
      notes: { order: order.reference, course: name.slice(0, 200), academy: settings.academy_name.slice(0, 200) },
    });
    await db.onlineOrder.update({ where: { id: order.id }, data: { razorpayLinkId: link.id, shortUrl: link.shortUrl } });
    return { order, redirect: link.shortUrl };
  } catch (e) {
    await db.onlineOrder.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
    if (e instanceof RazorpayError) throw new CheckoutError(e.message);
    throw e;
  }
}

/** The frozen lines of an order (orders made before bundles have none: one line from the course). */
function orderItems(order: { items: unknown; discount: unknown; course: Course }): OrderItem[] {
  if (Array.isArray(order.items) && order.items.length) return order.items as OrderItem[];
  return purchaseItems({ kind: "course", course: order.course }, toNumber(order.discount as never));
}

/**
 * The order is paid (Razorpay callback or webhook, whichever is first; or a free order): in one
 * transaction, find or make the student, enrol them in each course with online access, make the
 * fee plans, record the payment (against these plans only) and its receipt, issue the tax invoice,
 * count the coupon and mark the enquiry Admitted. Safe to call twice: the order row is locked and a
 * paid order is returned as it is.
 */
export async function fulfilOrder(orderId: number, razorpayPaymentId: string | null) {
  const settings = await getSettings();
  const tz = settings.timezone;
  const { won } = await getStages("ACADEMY");
  const result = await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM online_orders WHERE id = ${orderId} FOR UPDATE`;
      const order = await tx.onlineOrder.findUniqueOrThrow({ where: { id: orderId }, include: { course: true, coupon: true, bundle: { select: { name: true } } } });
      if (order.status === "PAID") return { order, fresh: false, receiptId: order.receiptId, studentId: order.studentId!, free: false };
      if (order.status === "REFUNDED") throw new CheckoutError("This order was refunded.");
      const items = orderItems(order);
      const free = items.every((i) => i.fee + i.registrationFee <= 0);
      const courses = await tx.course.findMany({ where: { id: { in: items.map((i) => i.courseId) } }, select: { id: true, accessDays: true } });
      const accessDays = new Map(courses.map((c) => [c.id, c.accessDays]));

      // the student (the learner): matched by phone, or a new ONLINE student in the main branch
      let student = await tx.student.findUnique({ where: { phone: order.phone }, include: { branch: true } });
      if (!student) {
        const branch = await tx.branch.findFirst({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
        if (!branch) throw new CheckoutError("No branch is set up.");
        const fy = financialYear(todayIso(tz));
        const key = admissionCounterKey(branch.id, fy);
        const counter = await tx.counter.upsert({ where: { key }, create: { key, value: 1 }, update: { value: { increment: 1 } } });
        const lead = await tx.lead.findFirst({ where: { phone: order.phone, type: "ACADEMY" }, select: { id: true } });
        student = await tx.student.create({
          data: { admissionNo: admissionNumber(branch.code, fy, counter.value), type: "ONLINE", name: order.name, phone: order.phone, email: order.email, state: order.state, branchId: branch.id, sourceLeadId: lead?.id ?? null, whatsappConsent: true },
          include: { branch: true },
        });
      } else {
        await tx.student.update({
          where: { id: student.id },
          data: { ...(student.email ? {} : { email: order.email }), ...(student.state ? {} : { state: order.state }), ...(student.status === "COMPLETED" || student.status === "ALUMNI" ? { status: "ACTIVE" } : {}) },
        });
      }

      const now = new Date();
      const today = todayIso(tz);
      const bundleName = order.bundle?.name ?? (order.bundleId ? "Bundle" : null);
      const enrolmentIds: number[] = [];
      const instalmentIds: number[] = [];
      let total = 0;
      for (const item of items) {
        const snapshot = itemSnapshot(item, order.coupon?.code ?? null, bundleName);
        total = round2(total + snapshot.total);
        const enrolment = await tx.enrolment.create({
          data: { studentId: student.id, courseId: item.courseId, mode: "ONLINE", startDate: new Date(`${today}T00:00:00Z`), status: "ACTIVE", feeSnapshot: snapshot, kitMode: "OWN", accessEndsAt: accessEnd(now, accessDays.get(item.courseId)) },
        });
        enrolmentIds.push(enrolment.id);
        const plan = await createFeePlan(tx, { enrolmentId: enrolment.id, snapshot, admittedIso: today, startIso: today, status: "ACTIVE" });
        // a free line (free course, 100% coupon) has nothing to pay: its ₹0 instalment isn't "due"
        if (snapshot.total <= 0) await tx.feeInstalment.updateMany({ where: { feePlanId: plan.id }, data: { status: "PAID" } });
        else instalmentIds.push(...(await tx.feeInstalment.findMany({ where: { feePlanId: plan.id }, select: { id: true } })).map((i) => i.id));
      }
      // the payment pays these plans only, never older dues of the same student
      const paid = toNumber(order.total) > 0
        ? await recordPayment(tx, { studentId: student.id, amount: toNumber(order.total), mode: "RAZORPAY", reference: razorpayPaymentId, razorpayPaymentId, note: `Online order ${order.reference}${order.giftFromName ? ` (gift from ${order.giftFromName})` : ""}`, chosen: instalmentIds })
        : null;
      if (order.couponId) {
        await tx.couponUse.create({ data: { couponId: order.couponId, orderId: order.id, phone: order.phone } });
        await tx.coupon.update({ where: { id: order.couponId }, data: { usedCount: { increment: 1 } } });
      }

      // the tax invoice (INV series) for a paid order
      if (toNumber(order.total) > 0) {
        const interState = isInterState(settings.gst_state, order.state ?? student.state);
        const { lines, total: sum } = itemTotals(items, interState);
        const fy = fyLabel(today);
        const key = invoiceCounterKey(student.branchId, fy);
        const counter = await tx.counter.upsert({ where: { key }, create: { key, value: 1 }, update: { value: { increment: 1 } } });
        await tx.invoice.create({
          data: {
            number: invoiceNumber(student.branch.code, fy, counter.value),
            branchId: student.branchId,
            studentId: student.id,
            orderId: order.id,
            billName: order.name,
            billPhone: order.phone,
            billEmail: order.email,
            billState: order.state ?? student.state,
            seller: { name: settings.academy_name, gstin: student.branch.gstin || settings.gstin || null, address: student.branch.address ?? settings.address ?? null, phone: student.branch.phone ?? settings.mobile ?? null, state: settings.gst_state || null },
            items: items.map((i, k) => ({ name: i.name, sac: "999293", price: round2(i.fee + i.registrationFee), discount: i.discount, taxable: lines[k].taxable, gstRate: i.gstRate, cgst: lines[k].cgst, sgst: lines[k].sgst, igst: lines[k].igst, total: lines[k].total })),
            subtotal: sum.subtotal,
            discount: sum.discount,
            taxable: sum.taxable,
            cgst: sum.cgst,
            sgst: sum.sgst,
            igst: sum.igst,
            total: sum.total,
          },
        });
      }

      // the enquiry from this phone, if any, becomes Admitted with source "Online" (a free course is a lead, not an admission)
      const lead = free ? null : await tx.lead.findFirst({ where: { phone: order.phone, type: "ACADEMY" }, include: { stage: true } });
      if (lead) {
        await tx.lead.update({
          where: { id: lead.id },
          data: {
            studentId: student.id,
            lastActivityAt: now,
            ...(won && !lead.stage.isWon && { stageId: won.id, stageChangedAt: now, nextFollowUpAt: null, lostReason: null, lostNote: null }),
            activities: { create: { kind: "STAGE", body: `Bought ${bundleName ?? order.course.name} online (order ${order.reference}). Admission no. ${student.admissionNo}.`, meta: { from: lead.stage.name, to: won?.name ?? lead.stage.name, source: "Online" } } },
          },
        });
      }
      const updated = await tx.onlineOrder.update({
        where: { id: order.id },
        data: { status: "PAID", paidAt: now, studentId: student.id, enrolmentId: enrolmentIds[0], enrolmentIds, receiptId: paid?.receipt.id ?? null, paymentId: razorpayPaymentId },
      });
      return { order: updated, fresh: true, receiptId: paid?.receipt.id ?? null, studentId: student.id, free };
    },
    { timeout: 30_000 },
  );
  if (result.fresh) {
    await audit({ studentId: result.studentId, action: "learning.purchase", entity: "online_order", entityId: result.order.id, changes: { reference: result.order.reference, total: toNumber(result.order.total), ...(result.order.bundleId && { bundleId: result.order.bundleId }), ...(result.order.giftFromPhone && { giftFrom: result.order.giftFromName }) } });
    if (result.free) await freeCourseLead(result.order.id);
    if (result.receiptId) await sendReceipt(result.receiptId);
    await sendWelcome(result.order.id);
  }
  return result.order;
}

/**
 * A free course is a lead magnet (docs § 2): the learner becomes an enquiry for the counsellors to
 * follow up, at the first stage, with the course noted. An existing enquiry gets an activity instead.
 */
async function freeCourseLead(orderId: number) {
  try {
    const o = await db.onlineOrder.findUnique({ where: { id: orderId }, include: { course: { select: { id: true, name: true } } } });
    if (!o) return;
    const source = await sourceForKind("WEBSITE");
    await captureLead({ name: o.name, phone: o.phone, email: o.email, sourceId: source.id, subSource: "Free course", courseIds: [o.course.id], message: `Signed up for the free course ${o.course.name}.`, phoneVerified: true, via: "Free course" });
  } catch (e) {
    console.error("[checkout] free course lead failed", orderId, e);
  }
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

/** Unpaid orders past their hour: cancelled, and their links cancelled at Razorpay. Run as each new checkout starts. */
export async function cancelStaleOrders(now = new Date()) {
  const stale = await db.onlineOrder.findMany({ where: { status: "PENDING", expiresAt: { lt: now } }, select: { id: true, razorpayLinkId: true }, take: 200 });
  for (const o of stale) {
    const r = await db.onlineOrder.updateMany({ where: { id: o.id, status: "PENDING" }, data: { status: "CANCELLED" } });
    if (r.count && o.razorpayLinkId) await cancelPaymentLink(o.razorpayLinkId);
  }
  return stale.length;
}

/** What an order gives, for messages: the bundle's name or the course's. */
export const orderTitle = (o: { bundle?: { name: string } | null; course: { name: string } }) => o.bundle?.name ?? o.course.name;

/** Email and / or WhatsApp after a purchase: Start learning (to the learner; a gift says who it's from). Never throws. */
export async function sendWelcome(orderId: number) {
  try {
    const settings = await getSettings();
    const o = await db.onlineOrder.findUnique({ where: { id: orderId }, include: { course: { select: { name: true } }, bundle: { select: { name: true } } } });
    if (!o || o.status !== "PAID") return;
    const url = `${await siteUrl()}/login?next=${encodeURIComponent("/portal/learn")}`;
    const first = o.name.split(" ")[0];
    const title = orderTitle(o);
    if (o.email) {
      const intro = o.giftFromName
        ? [`${o.giftFromName} has given you ${title}.`, ...(o.giftMessage ? [`"${o.giftMessage}"`] : [])]
        : toNumber(o.total) > 0
          ? [`Thank you for buying ${title}. You paid ${formatINR(o.total)}.`]
          : [`You're enrolled in ${title}.`];
      const lines = [`Hi ${first},`, "", ...intro, "Sign in with your phone number to start learning: LINK", "", settings.academy_name];
      await sendMail({
        to: o.email,
        subject: `Start learning · ${title}`,
        text: lines.join("\n").replace("LINK", url),
        html: lines.map((l) => (l ? `<p>${l.endsWith("LINK") ? `${esc(l.replace(": LINK", ":"))} <a href="${esc(url)}">Start learning</a>` : esc(l)}</p>` : "")).join(""),
        fromName: settings.academy_name,
      });
    }
    if (settings.learning_welcome_whatsapp) {
      await sendWhatsApp({ phone: o.phone, kind: "learning_welcome", dedupeKey: `order:${o.id}`, template: { name: settings.learning_welcome_template, params: [first, title, url] } });
    }
  } catch (e) {
    console.error("[checkout] welcome failed", orderId, e);
  }
}
