"use server";

import { after } from "next/server";
import * as z from "zod";
import { db } from "@/lib/db";
import { isIsoDate } from "@/lib/dates";
import { requestIp } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/modules/settings/service";
import { enquiryOtpOn, sendOtp, verifyOtp } from "@/modules/otp/service";
import { EVENT_TYPES } from "./labels";
import { normalisePhone } from "./rules";
import { captureLead, sourceForKind } from "./service";
import { afterWebsiteEnquiry } from "./automations";

export type EnquiryState = { sent?: boolean; error?: string; errors?: Record<string, string[] | undefined>; values?: Record<string, string> } | undefined;

/** What the visitor typed, sent back with an error so the form keeps it. */
const typed = (fd: FormData) => Object.fromEntries(["name", "phone", "courseId", "branchId", "timing", "message", "eventDate", "eventType", "eventPlace"].map((k) => [k, String(fd.get(k) ?? "").slice(0, 1000)]));

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;

const EnquirySchema = z.object({
  name: z.string().trim().min(2, "Please enter your name").max(120),
  phone: z.string().trim().min(1, "Please enter your mobile number").refine((v) => normalisePhone(v) !== null, "Please check the mobile number"),
  courseId: z.string().optional().transform((v) => (v && /^\d+$/.test(v) ? Number(v) : null)),
  branchId: z.string().optional().transform((v) => (v && /^\d+$/.test(v) ? Number(v) : null)),
  timing: z.string().trim().max(40).optional().transform((v) => v || null),
  message: z.string().trim().max(1000).optional().transform((v) => v || null),
  // bridal and events form
  eventDate: z.string().trim().optional().transform((v) => (v && isIsoDate(v) ? v : null)),
  eventType: z.string().trim().optional().transform((v) => (EVENT_TYPES as readonly string[]).includes(v ?? "") ? v! : null),
  eventPlace: z.string().trim().max(200).optional().transform((v) => v || null),
});

/**
 * "Send code" on the public form, when Settings → Enquiries asks for a phone check. Limited per
 * connection and per phone; the code itself is limited again in sendOtp.
 */
export async function sendEnquiryCode(phoneInput: string): Promise<{ ok?: boolean; error?: string }> {
  if (!(await enquiryOtpOn())) return { error: "Phone codes are switched off." };
  const phone = normalisePhone(phoneInput);
  if (!phone) return { error: "Please check the mobile number." };
  const ip = (await requestIp()) ?? "unknown";
  if (!(await rateLimit(`otp:ip:${ip}`, 6, 3600)).ok) return { error: "Too many codes from this connection. Please try again later, or call us." };
  const r = await sendOtp(phone, "enquiry");
  return r.ok ? { ok: true } : { error: r.error };
}

/**
 * The public enquiry forms: /enquiry, every poster at /e/<slug>, and the bridal form at /enquiry/bridal.
 * Spam guards: a hidden honeypot field, a limit per IP address and per phone number, and (optional)
 * a one-time code to the phone. A phone that already enquired joins its lead.
 */
export async function submitEnquiry(_s: EnquiryState, fd: FormData): Promise<EnquiryState> {
  // bots fill every field, people never see this one: pretend it worked
  if (String(fd.get("company") ?? "").trim()) return { sent: true };

  const ip = (await requestIp()) ?? "unknown";
  if (!(await rateLimit(`enquiry:ip:${ip}`, 5, 600)).ok) return { error: "Too many enquiries from this connection. Please try again in a few minutes, or call us." };

  const parsed = EnquirySchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors as Record<string, string[]>, values: typed(fd) };
  const d = parsed.data;
  const phone = normalisePhone(d.phone)!;
  const bridal = fd.get("kind") === "bridal";
  if (bridal && !(await getSettings()).feature_parlour) return { error: "Bridal enquiries aren't taken online. Please call us." };

  const otpOn = await enquiryOtpOn();
  if (otpOn) {
    const problem = await verifyOtp(phone, "enquiry", fd.get("otp"));
    if (problem) return { errors: { otp: [problem] }, values: typed(fd) };
  }
  if (!(await rateLimit(`enquiry:phone:${phone}`, 3, 3600)).ok) return { sent: true };

  const slug = String(fd.get("poster") ?? "").trim();
  const poster = slug ? await db.enquiryPoster.findFirst({ where: { slug, isActive: true }, include: { source: true } }) : null;
  const [course, branch] = await Promise.all([
    d.courseId && !bridal ? db.course.findFirst({ where: { id: d.courseId, status: "PUBLISHED" }, select: { id: true } }) : null,
    d.branchId ? db.branch.findFirst({ where: { id: d.branchId, isActive: true }, select: { id: true } }) : null,
  ]);

  const utm = Object.fromEntries(
    UTM_KEYS.map((k) => [k, String(fd.get(k) ?? "").trim().slice(0, 120)]).filter(([, v]) => v),
  ) as Record<string, string>;
  const source = poster?.source ?? (await sourceForKind(utm.utm_medium && /cpc|ppc|paid|ads?/i.test(utm.utm_medium) ? "ADS" : "WEBSITE"));
  const landing = String(fd.get("landing") ?? "").trim().slice(0, 255);

  try {
    const { leadId } = await captureLead({
      type: bridal ? "PARLOUR" : "ACADEMY",
      name: d.name,
      phone,
      courseIds: course ? [course.id] : [],
      branchId: branch?.id ?? poster?.branchId ?? null,
      preferredTiming: bridal ? null : d.timing,
      message: d.message,
      sourceId: source.id,
      subSource: poster?.subSource ?? utm.utm_campaign ?? null,
      posterId: poster?.id ?? null,
      utm,
      landingPage: landing.startsWith("/") ? landing : null,
      phoneVerified: otpOn,
      eventDate: bridal && d.eventDate ? new Date(`${d.eventDate}T00:00:00Z`) : null,
      eventType: bridal ? d.eventType : null,
      eventPlace: bridal ? d.eventPlace : null,
      via: poster ? `QR poster “${poster.name}”` : bridal ? "the bridal enquiry form" : "the website form",
    });
    after(() => afterWebsiteEnquiry(leadId));
  } catch (e) {
    console.error("[enquiry] could not save", e);
    return { error: "Sorry, something went wrong. Please call or WhatsApp us." };
  }
  return { sent: true };
}
