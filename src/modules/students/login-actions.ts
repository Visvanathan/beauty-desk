"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, destroySession, requestIp } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/tokens";
import { rateLimit } from "@/lib/rate-limit";
import { sendOtp, verifyOtp } from "@/modules/otp/service";
import { normalisePhone } from "@/modules/crm/rules";
import { audit } from "@/modules/audit/log";
import { isBlockedStatus } from "./rules";
import { flagUnusualUse } from "@/modules/learning/service";

export type StudentLoginState = { error?: string; admissionNo?: string };
export type CodeState = { error?: string; sent?: boolean; phone?: string };

type StudentCredential = { id: number; passwordHash: string | null; status: string };

/** Back to the portal page that asked for sign-in (only /portal paths), else the portal home. */
const nextPath = (fd: FormData) => {
  const n = String(fd.get("next") ?? "");
  return /^\/portal(\/[\w\-/]*)?$/.test(n) ? n : "/portal";
};

const BLOCKED = "Your student account is paused. Please contact the academy.";

export async function studentLogin(_state: StudentLoginState, formData: FormData): Promise<StudentLoginState> {
  const admissionNo = String(formData.get("admissionNo") ?? "").trim().toUpperCase().slice(0, 30);
  const password = String(formData.get("password") ?? "");
  if (!admissionNo || !password) return { error: "Enter your student ID and password.", admissionNo };

  const ip = (await requestIp()) ?? "local";
  if (!(await rateLimit(`student-login:${ip}:${admissionNo}`, 10, 10 * 60)).ok) {
    return { error: "Too many sign-in attempts. Try again in a few minutes.", admissionNo };
  }

  const rows = await db.$queryRaw<StudentCredential[]>`
    SELECT id, "passwordHash", status::text AS status
    FROM students
    WHERE upper("admissionNo") = ${admissionNo}
    LIMIT 1
  `;
  const student = rows[0];
  const valid = await verifyPassword(password, student?.passwordHash);
  if (!student || !valid || student.status === "DROPPED" || student.status === "ON_HOLD") {
    return { error: "Wrong student ID or password. If you need help, contact the academy.", admissionNo };
  }

  await createSession("STUDENT", student.id, { method: "PASSWORD" });
  await audit({ studentId: student.id, action: "student.signin", entity: "student", entityId: student.id, changes: { method: "PASSWORD" } });
  await flagUnusualUse(student.id);
  redirect(nextPath(formData));
}

/** Portal sign-in, step 1: a code to the student's phone (docs/modules/01-academy-management.md § 6). Doesn't say whether the number is a student's. */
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
  await flagUnusualUse(student.id);
  redirect(nextPath(fd));
}

/** Sign out of the portal on this device. */
export async function studentLogout(): Promise<void> {
  await destroySession("STUDENT");
  redirect("/login");
}
