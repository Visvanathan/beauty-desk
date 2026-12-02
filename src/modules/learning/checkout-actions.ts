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
import { accessState } from "./rules";
import { applyCoupon, CHECKOUT_COOKIE, checkoutToken, CheckoutError, createOrder, quote } from "./checkout";

export type CheckoutState = {
  error?: string;
  errors?: Record<string, string[] | undefined>;
  codeSent?: boolean;
  coupon?: { code: string; discount: string; total: string; ok: boolean; message: string };
  values?: Record<string, string>;
};

const Schema = z.object({
  name: z.string().trim().min(2, "Enter your full name").max(120),
  phone: z.string().trim().min(1, "Enter your phone number").refine((v) => normalisePhone(v) !== null, "Enter a valid 10-digit mobile number"),
  email: z.string().trim().max(191).optional().transform((v) => v || null).refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email, or leave it blank"),
  state: z.string().trim().max(80).optional().transform((v) => v || null),
  coupon: z.string().trim().max(40).optional().transform((v) => v?.toUpperCase() || null),
});

const fieldErrors = (e: z.ZodError) => z.flattenError(e).fieldErrors as Record<string, string[]>;

async function sellableCourse(courseId: number) {
  return db.course.findFirst({ where: { id: courseId, status: "PUBLISHED", mode: { in: ["ONLINE", "HYBRID"] } } });
}

/** Does checkout ask for a phone code? Setting on, a channel set up, and the buyer not signed in. */
export async function checkoutNeedsCode(): Promise<boolean> {
  return (await getSettings()).learning_checkout_otp && otpDriver() !== null;
}

/**
 * One form, three buttons: "apply" checks a coupon, "code" sends the phone code, "pay" starts the
 * payment. Signed-in students skip the code (docs/modules/02-online-learning.md § 3).
 */
export async function checkout(courseId: number, _s: CheckoutState, fd: FormData): Promise<CheckoutState> {
  const intent = String(fd.get("intent") ?? "pay");
  const values = Object.fromEntries(["name", "phone", "email", "state", "coupon", "otp"].map((k) => [k, String(fd.get(k) ?? "")]));
  const course = await sellableCourse(courseId);
  if (!course) return { error: "This course isn't available to buy online.", values };
  const ip = (await requestIp()) ?? "local";

  if (intent === "apply") {
    if (!(await rateLimit(`coupon:${ip}`, 30, 600)).ok) return { error: "Too many tries. Please wait a few minutes.", values };
    const phone = normalisePhone(values.phone);
    const r = await applyCoupon(values.coupon, course, phone);
    const q = await quote(course, r.discount, values.state || null);
    return { values, coupon: { code: values.coupon.trim().toUpperCase(), ok: !r.problem && !!r.coupon, discount: formatINR(r.discount), total: formatINR(q.total), message: r.problem ?? (r.coupon ? `Coupon applied: ${formatINR(r.discount)} off.` : "") } };
  }

  const parsed = Schema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const d = parsed.data;
  const phone = normalisePhone(d.phone)!;

  // already has this course with access: sign in instead of paying twice
  const existing = await db.enrolment.findFirst({ where: { courseId, student: { phone }, status: { in: ["ACTIVE", "COMPLETED"] } }, select: { mode: true, status: true, accessEndsAt: true, accessRevokedAt: true } });
  if (existing && accessState({ ...existing, onlineForOffline: course.onlineForOffline }, new Date()) === "active") {
    return { values, error: "You already have this course. Sign in to the student portal with this phone number to continue learning." };
  }

  // phone code, unless this browser is already signed in as this student
  const session = await readSession("STUDENT");
  const signedIn = session?.studentId ? await db.student.findFirst({ where: { id: session.studentId, phone }, select: { id: true } }) : null;
  const needsCode = !signedIn && (await checkoutNeedsCode());
  if (needsCode && intent === "code") {
    if (!(await rateLimit(`checkout-otp:${ip}`, 10, 3600)).ok) return { values, error: "Too many codes. Please wait a while." };
    const sent = await sendOtp(phone, "checkout");
    return sent.ok ? { values, codeSent: true } : { values, error: sent.error };
  }
  if (needsCode) {
    if (!(await rateLimit(`checkout-otp-check:${ip}`, 20, 600)).ok) return { values, codeSent: true, error: "Too many tries. Please wait a few minutes." };
    const problem = await verifyOtp(phone, "checkout", values.otp);
    if (problem) return { values, codeSent: true, errors: { otp: [problem] } };
  }
  if (!(await rateLimit(`checkout:${ip}`, 20, 3600)).ok) return { values, error: "Too many checkouts from this connection. Please try again later." };

  let target: string;
  try {
    const { order, redirect: to } = await createOrder(course, { name: d.name, phone, email: d.email, state: d.state }, d.coupon);
    // only this browser may be signed in from the thank-you page
    (await cookies()).set(CHECKOUT_COOKIE, checkoutToken(order.reference), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 6 * 3600 });
    target = to;
  } catch (e) {
    if (e instanceof CheckoutError) return { values, codeSent: needsCode, error: e.message };
    throw e;
  }
  redirect(target);
}
