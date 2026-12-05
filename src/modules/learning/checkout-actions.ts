"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import * as z from "zod";
import { db } from "@/lib/db";
import { readSession, requestIp } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { formatINR } from "@/lib/money";
import { normalisePhone } from "@/modules/crm/rules";
import { otpDriver, sendOtp, verifyOtp } from "@/modules/otp/service";
import { getSettings } from "@/modules/settings/service";
import { accessState, giftProblem } from "./rules";
import { applyCoupon, CHECKOUT_COOKIE, checkoutToken, CheckoutError, createOrder, purchaseCourses, quote, type Purchase } from "./checkout";

export type CheckoutState = {
  error?: string;
  errors?: Record<string, string[] | undefined>;
  codeSent?: boolean;
  coupon?: { code: string; discount: string; total: string; ok: boolean; message: string };
  values?: Record<string, string>;
};

const phoneField = (msg: string) => z.string().trim().min(1, msg).refine((v) => normalisePhone(v) !== null, "Enter a valid 10-digit mobile number");
const emailField = z.string().trim().max(191).optional().transform((v) => v || null).refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email, or leave it blank");

const Schema = z.object({
  name: z.string().trim().min(2, "Enter your full name").max(120),
  phone: phoneField("Enter your phone number"),
  email: emailField,
  state: z.string().trim().max(80).optional().transform((v) => v || null),
  coupon: z.string().trim().max(40).optional().transform((v) => v?.toUpperCase() || null),
});

const GiftSchema = z.object({
  learnerName: z.string().trim().min(2, "Enter the learner's full name").max(120),
  learnerPhone: phoneField("Enter the learner's phone number"),
  learnerEmail: emailField,
  giftMessage: z.string().trim().max(300).optional().transform((v) => v || null),
});

const FIELDS = ["name", "phone", "email", "state", "coupon", "otp", "gift", "learnerName", "learnerPhone", "learnerEmail", "giftMessage"];
const fieldErrors = (e: z.ZodError) => z.flattenError(e).fieldErrors as Record<string, string[]>;

const COURSE_SELECT = { id: true, name: true, fee: true, registrationFee: true, gstRate: true, gstInclusive: true, kitFee: true, onlineForOffline: true } as const;

async function coursePurchase(courseId: number): Promise<Purchase | null> {
  const course = await db.course.findFirst({ where: { id: courseId, status: "PUBLISHED", mode: { in: ["ONLINE", "HYBRID"] } }, select: COURSE_SELECT });
  return course ? { kind: "course", course } : null;
}

async function bundlePurchase(bundleId: number): Promise<Purchase | null> {
  const bundle = await db.bundle.findFirst({ where: { id: bundleId, isActive: true } });
  if (!bundle) return null;
  const rows = await db.course.findMany({ where: { id: { in: bundle.courseIds }, status: "PUBLISHED", mode: { in: ["ONLINE", "HYBRID"] } }, select: COURSE_SELECT });
  const courses = bundle.courseIds.map((id) => rows.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c);
  return courses.length >= 2 && courses.length === bundle.courseIds.length ? { kind: "bundle", bundle, courses } : null;
}

/** Does checkout ask for a phone code? Setting on, a channel set up, and the buyer not signed in. */
export async function checkoutNeedsCode(): Promise<boolean> {
  return (await getSettings()).learning_checkout_otp && otpDriver() !== null;
}

export async function checkout(courseId: number, s: CheckoutState, fd: FormData): Promise<CheckoutState> {
  return runCheckout(await coursePurchase(courseId), s, fd);
}

export async function checkoutBundle(bundleId: number, s: CheckoutState, fd: FormData): Promise<CheckoutState> {
  return runCheckout(await bundlePurchase(bundleId), s, fd);
}

/**
 * One form, three buttons: "apply" checks a coupon, "code" sends the phone code, "pay" starts the
 * payment. The phone code goes to whoever pays; signed-in students skip it
 * (docs/modules/02-online-learning.md § 3). A gift enrols the learner's phone, not the payer's.
 */
async function runCheckout(p: Purchase | null, _s: CheckoutState, fd: FormData): Promise<CheckoutState> {
  const intent = String(fd.get("intent") ?? "pay");
  const values = Object.fromEntries(FIELDS.map((k) => [k, String(fd.get(k) ?? "")]));
  if (!p) return { error: "This isn't available to buy online right now.", values };
  const ip = (await requestIp()) ?? "local";
  const isGift = values.gift === "on";

  if (intent === "apply") {
    if (!(await rateLimit(`coupon:${ip}`, 30, 600)).ok) return { error: "Too many tries. Please wait a few minutes.", values };
    const phone = normalisePhone(isGift ? values.learnerPhone : values.phone);
    const r = await applyCoupon(values.coupon, p, phone);
    const q = await quote(p, r.discount, values.state || null);
    return { values, coupon: { code: values.coupon.trim().toUpperCase(), ok: !r.problem && !!r.coupon, discount: formatINR(r.discount), total: formatINR(q.total), message: r.problem ?? (r.coupon ? `Coupon applied: ${formatINR(r.discount)} off.` : "") } };
  }

  const parsed = Schema.safeParse(values);
  const gift = isGift ? GiftSchema.safeParse(values) : null;
  if (!parsed.success || (gift && !gift.success)) return { errors: { ...(parsed.success ? {} : fieldErrors(parsed.error)), ...(gift && !gift.success ? fieldErrors(gift.error) : {}) }, values };
  const d = parsed.data;
  const payerPhone = normalisePhone(d.phone)!;
  const g = gift?.success ? gift.data : null;
  const learnerPhone = g ? normalisePhone(g.learnerPhone) : payerPhone;
  if (g) {
    const problem = giftProblem(payerPhone, learnerPhone);
    if (problem) return { values, errors: { learnerPhone: [problem] } };
  }

  // the learner already has a course with access: sign in instead of paying twice
  const owned = await db.enrolment.findMany({ where: { courseId: { in: purchaseCourses(p).map((c) => c.id) }, student: { phone: learnerPhone! }, status: { in: ["ACTIVE", "COMPLETED"] } }, select: { courseId: true, mode: true, status: true, accessEndsAt: true, accessRevokedAt: true } });
  const now = new Date();
  const has = purchaseCourses(p).filter((c) => owned.some((e) => e.courseId === c.id && accessState({ ...e, onlineForOffline: c.onlineForOffline ?? false }, now) === "active"));
  if (has.length) {
    const who = g ? `${g.learnerName.split(" ")[0]} already has` : "You already have";
    return { values, error: p.kind === "course" ? `${who} this course.${g ? "" : " Sign in to the student portal with this phone number to continue learning."}` : `${who} ${has.map((c) => c.name).join(", ")}. Buy the other courses on their own instead.` };
  }

  // phone code to the payer, unless this browser is already signed in as them
  const session = await readSession("STUDENT");
  const signedIn = session?.studentId ? await db.student.findFirst({ where: { id: session.studentId, phone: payerPhone }, select: { id: true } }) : null;
  const needsCode = !signedIn && (await checkoutNeedsCode());
  if (needsCode && intent === "code") {
    if (!(await rateLimit(`checkout-otp:${ip}`, 10, 3600)).ok) return { values, error: "Too many codes. Please wait a while." };
    const sent = await sendOtp(payerPhone, "checkout");
    return sent.ok ? { values, codeSent: true } : { values, error: sent.error };
  }
  if (needsCode) {
    if (!(await rateLimit(`checkout-otp-check:${ip}`, 20, 600)).ok) return { values, codeSent: true, error: "Too many tries. Please wait a few minutes." };
    const problem = await verifyOtp(payerPhone, "checkout", values.otp);
    if (problem) return { values, codeSent: true, errors: { otp: [problem] } };
  }
  if (!(await rateLimit(`checkout:${ip}`, 20, 3600)).ok) return { values, error: "Too many checkouts from this connection. Please try again later." };

  let target: string;
  try {
    const buyer = g
      ? { name: g.learnerName, phone: learnerPhone!, email: g.learnerEmail, state: d.state, giftFrom: { name: d.name, phone: payerPhone, message: g.giftMessage } }
      : { name: d.name, phone: payerPhone, email: d.email, state: d.state };
    const { order, redirect: to } = await createOrder(p, buyer, d.coupon);
    // only this browser may be signed in from the thank-you page (never for a gift: the learner signs in themselves)
    if (!g) (await cookies()).set(CHECKOUT_COOKIE, checkoutToken(order.reference), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 6 * 3600 });
    target = to;
  } catch (e) {
    if (e instanceof CheckoutError) return { values, codeSent: needsCode, error: e.message };
    throw e;
  }
  redirect(target);
}
