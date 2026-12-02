/**
 * One-time codes: making, hashing and checking them. Plain functions, unit tested.
 * Only an HMAC of the code is stored, keyed with AUTH_SECRET, so a database copy can't be read back.
 */
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

export const OTP_RULES = {
  digits: 6,
  /** a code works for this long */
  ttlMinutes: 10,
  /** wrong tries before the code stops working */
  maxTries: 5,
  /** wait before another code can be sent to the same phone */
  resendSeconds: 30,
  /** codes per phone per hour */
  perHour: 5,
} as const;

export const makeCode = (digits: number = OTP_RULES.digits) => String(randomInt(0, 10 ** digits)).padStart(digits, "0");

export function hashCode(phone: string, purpose: string, code: string, secret = process.env.AUTH_SECRET ?? ""): string {
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  return createHmac("sha256", secret).update(`otp:${purpose}:${phone}:${code}`).digest("hex");
}

export type OtpCheck = "ok" | "missing" | "expired" | "used" | "locked" | "wrong";

/** Check a typed code against the latest code sent to that phone. */
export function checkCode(row: { codeHash: string; tries: number; expiresAt: Date; usedAt: Date | null } | null, givenHash: string, now: Date): OtpCheck {
  if (!row) return "missing";
  if (row.usedAt) return "used";
  if (row.tries >= OTP_RULES.maxTries) return "locked";
  if (row.expiresAt <= now) return "expired";
  const a = Buffer.from(row.codeHash, "hex");
  const b = Buffer.from(givenHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b) ? "ok" : "wrong";
}

export const OTP_MESSAGES: Record<Exclude<OtpCheck, "ok">, string> = {
  missing: "Tap “Send code” to get a code on your phone.",
  used: "This code was already used. Send a new one.",
  locked: "Too many wrong tries. Send a new code.",
  expired: "The code has expired. Send a new one.",
  wrong: "That code isn't right. Check the message and try again.",
};

/** "123 456" or "123-456" as typed → "123456"; null unless it's the right number of digits. */
export function cleanCode(input: unknown): string | null {
  const digits = String(input ?? "").replace(/\D/g, "");
  return digits.length === OTP_RULES.digits ? digits : null;
}
