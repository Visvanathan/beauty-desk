"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, requestIp } from "@/lib/auth/session";
import { hashToken } from "@/lib/auth/tokens";
import { rateLimit } from "@/lib/rate-limit";
import { sendOtp, verifyOtp } from "@/modules/otp/service";
import { normalisePhone } from "@/modules/crm/rules";
import { audit } from "@/modules/audit/log";
import { isBlockedStatus, qrKindOf, WELCOME_MESSAGES, WELCOME_RULES, welcomeCheck } from "./rules";

/** After sign-in: back to a scanned QR sign-in code on this phone, else the portal. */
function portalNext(next: FormDataEntryValue | null): string {
  const n = String(next ?? "");
  return /^\/q\/L[A-Za-z0-9_-]{22}$/.test(n) ? n : "/portal";
}

export type CodeState = { error?: string; sent?: boolean; phone?: string };

const BLOCKED = "Your student account is paused. Please contact the academy.";

async function findWelcome(code: string) {
  if (qrKindOf(code) !== "W") return null;
  return db.welcomeCode.findUnique({ where: { codeHash: hashToken(code) }, include: { student: { select: { id: true, phone: true, status: true } } } });
}

/** Welcome QR, step 1: send a code to the phone on record (docs/QR-LOGIN.md § 5). */
export async function sendWelcomeCode(code: string): Promise<CodeState> {
  const row = await findWelcome(code);
  const check = welcomeCheck(row, new Date());
  if (check !== "ok") return { error: WELCOME_MESSAGES[check] };
  if (isBlockedStatus(row!.student.status)) return { error: BLOCKED };
  if (!(await rateLimit(`welcome-send:${(await requestIp()) ?? "local"}`, 10, 3600)).ok) return { error: "Too many tries. Please wait a while, or ask the desk." };
  const sent = await sendOtp(row!.student.phone, "welcome");
  return sent.ok ? { sent: true } : { error: sent.error };
}

/** Welcome QR, step 2: the right code opens a trusted student session on this phone; the QR is used up. */
export async function confirmWelcome(code: string, _s: CodeState, fd: FormData): Promise<CodeState> {
  const row = await findWelcome(code);
  const check = welcomeCheck(row, new Date());
  if (check !== "ok") return { error: WELCOME_MESSAGES[check] };
  if (isBlockedStatus(row!.student.status)) return { error: BLOCKED };
  const problem = await verifyOtp(row!.student.phone, "welcome", fd.get("otp"));
  if (problem) {
    const updated = await db.welcomeCode.update({ where: { id: row!.id }, data: { otpTries: { increment: 1 } } });
    return { sent: true, error: updated.otpTries >= WELCOME_RULES.maxOtpTries ? WELCOME_MESSAGES.locked : problem };
  }
  // only one phone can use the QR
  const used = await db.welcomeCode.updateMany({ where: { id: row!.id, usedAt: null, revokedAt: null }, data: { usedAt: new Date() } });
  if (!used.count) return { error: WELCOME_MESSAGES.used };
  await createSession("STUDENT", row!.student.id, { method: "WELCOME" });
  await audit({ studentId: row!.student.id, action: "student.welcome.used", entity: "student", entityId: row!.student.id });
  redirect("/portal?welcome=1");
}

/** Portal sign-in, step 1: a code to the student's phone (docs/QR-LOGIN.md § 12). Doesn't say whether the number is a student's. */
export async function sendLoginCode(_s: CodeState, fd: FormData): Promise<CodeState> {
  const typed = String(fd.get("phone") ?? "").trim().slice(0, 20);
  const phone = normalisePhone(typed);
  if (!phone) return { error: "Enter your phone number.", phone: typed };
  const ip = (await requestIp()) ?? "local";
  if (!(await rateLimit(`student-otp:${ip}`, 10, 3600)).ok) return { error: "Too many tries. Please wait a while.", phone: typed };
  const student = await db.student.findUnique({ where: { phone }, select: { status: true, archivedAt: true } });
  if (student && !student.archivedAt && !isBlockedStatus(student.status)) {
    const sent = await sendOtp(phone, "student-login");
    if (!sent.ok) return { error: sent.error, phone: typed };
  }
  return { sent: true, phone: typed };
}

/** Portal sign-in, step 2. */
export async function verifyLoginCode(_s: CodeState, fd: FormData): Promise<CodeState> {
  const typed = String(fd.get("phone") ?? "").trim().slice(0, 20);
  const phone = normalisePhone(typed);
  if (!phone) return { error: "Enter your phone number.", phone: typed };
  if (!(await rateLimit(`student-otp-check:${(await requestIp()) ?? "local"}`, 20, 600)).ok) return { sent: true, error: "Too many tries. Please wait a few minutes.", phone: typed };
  const student = await db.student.findUnique({ where: { phone }, select: { id: true, status: true, archivedAt: true } });
  const problem = await verifyOtp(phone, "student-login", fd.get("otp"));
  if (problem || !student || student.archivedAt) return { sent: true, error: problem ?? "That code isn't right.", phone: typed };
  if (isBlockedStatus(student.status)) return { error: BLOCKED, phone: typed };
  await createSession("STUDENT", student.id, { method: "OTP" });
  await audit({ studentId: student.id, action: "student.signin", entity: "student", entityId: student.id, changes: { method: "OTP" } });
  redirect(portalNext(fd.get("next")));
}
