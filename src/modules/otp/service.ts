import "server-only";
import { db } from "@/lib/db";
import { channelOn } from "@/lib/channels";
import { getSettings } from "@/modules/settings/service";
import { waCredentials, otpTemplate } from "@/modules/whatsapp/config";
import { sendWhatsApp } from "@/modules/whatsapp/send";
import { OTP_MESSAGES, OTP_RULES, checkCode, cleanCode, hashCode, makeCode } from "./codes";

/**
 * Phone codes (docs/ARCHITECTURE.md § OTP). OTP_DRIVER in .env picks the channel:
 *   whatsapp  the authentication template (WHATSAPP_OTP_TEMPLATE) on the WhatsApp number
 *   msg91     SMS through MSG91 (MSG91_AUTH_KEY, MSG91_OTP_TEMPLATE_ID with an ##OTP## variable); SMS_ENABLED=false switches it off
 *   console   prints the code in the server log: development only, ignored in production
 * Blank = no channel, and every feature that asks for a code works without one.
 */
export type OtpDriver = "whatsapp" | "msg91" | "console";

export function otpDriver(): OtpDriver | null {
  const driver = (process.env.OTP_DRIVER ?? "").trim().toLowerCase();
  if (driver === "whatsapp") return waCredentials() ? "whatsapp" : null;
  if (driver === "msg91") return channelOn("SMS_ENABLED") && process.env.MSG91_AUTH_KEY && process.env.MSG91_OTP_TEMPLATE_ID ? "msg91" : null;
  if (driver === "console") return process.env.NODE_ENV === "production" ? null : "console";
  return null;
}

/** Does the public enquiry form ask for a code? Only when switched on AND a channel works. */
export async function enquiryOtpOn(): Promise<boolean> {
  return (await getSettings()).enquiry_otp && otpDriver() !== null;
}

async function deliver(driver: OtpDriver, phone: string, code: string): Promise<string | null> {
  if (driver === "console") {
    console.info(`[otp] code for ${phone}: ${code}`);
    return null;
  }
  if (driver === "whatsapp") {
    // authentication templates take the code in the body and in the copy-code button
    const r = await sendWhatsApp({
      phone,
      kind: "otp",
      template: { name: otpTemplate(), params: [code], extra: [{ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] }] },
    });
    return r.status === "sent" ? null : (r.error ?? "Couldn't send the code on WhatsApp.");
  }
  try {
    const url = `https://control.msg91.com/api/v5/otp?${new URLSearchParams({ template_id: process.env.MSG91_OTP_TEMPLATE_ID!, mobile: phone.replace(/\D/g, ""), otp: code })}`;
    const res = await fetch(url, { method: "POST", headers: { authkey: process.env.MSG91_AUTH_KEY!, "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(15_000) });
    const json = (await res.json().catch(() => ({}))) as { type?: string; message?: string };
    if (!res.ok || json.type === "error") {
      console.warn("[otp] msg91 refused:", json.message ?? res.status);
      return "Couldn't send the SMS.";
    }
    return null;
  } catch (e) {
    console.warn("[otp] msg91 unreachable:", (e as Error).message);
    return "Couldn't send the SMS.";
  }
}

/** Send a new code. Limits: one every 30 seconds and 5 an hour per phone. */
export async function sendOtp(phone: string, purpose: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const driver = otpDriver();
  if (!driver) return { ok: false, error: "Phone codes aren't set up." };
  const now = new Date();
  const recent = await db.otpCode.findMany({
    where: { phone, purpose, createdAt: { gte: new Date(now.getTime() - 3600_000) } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (recent[0] && now.getTime() - recent[0].createdAt.getTime() < OTP_RULES.resendSeconds * 1000) {
    return { ok: false, error: `Please wait ${OTP_RULES.resendSeconds} seconds before asking for another code.` };
  }
  if (recent.length >= OTP_RULES.perHour) return { ok: false, error: "Too many codes for this number. Please try again in an hour, or call us." };

  await deleteOldOtps(now);
  const code = makeCode();
  const row = await db.otpCode.create({
    data: { phone, purpose, codeHash: hashCode(phone, purpose, code), expiresAt: new Date(now.getTime() + OTP_RULES.ttlMinutes * 60_000) },
  });
  const problem = await deliver(driver, phone, code);
  if (problem) {
    await db.otpCode.delete({ where: { id: row.id } }).catch(() => {});
    return { ok: false, error: `${problem} Please try again, or call us.` };
  }
  return { ok: true };
}

/** Check a typed code against the latest one sent; a right code is used up. Returns null when fine, or the message to show. */
export async function verifyOtp(phone: string, purpose: string, typed: unknown): Promise<string | null> {
  const code = cleanCode(typed);
  const row = await db.otpCode.findFirst({ where: { phone, purpose }, orderBy: { createdAt: "desc" } });
  if (!code) return row ? `Enter the ${OTP_RULES.digits}-digit code we sent.` : OTP_MESSAGES.missing;
  const result = checkCode(row, hashCode(phone, purpose, code), new Date());
  if (result === "ok") {
    // only one request can use the code
    const used = await db.otpCode.updateMany({ where: { id: row!.id, usedAt: null }, data: { usedAt: new Date() } });
    return used.count ? null : OTP_MESSAGES.used;
  }
  if (result === "wrong") await db.otpCode.update({ where: { id: row!.id }, data: { tries: { increment: 1 } } });
  return OTP_MESSAGES[result];
}

/** Old codes are deleted after a day (done each time a new code is made). */
export function deleteOldOtps(now = new Date()) {
  return db.otpCode.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 86_400_000) } } });
}
