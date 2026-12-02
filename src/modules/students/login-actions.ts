"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, destroySession, requestIp } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/tokens";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit/log";

export type StudentLoginState = { error?: string; admissionNo?: string };

type StudentCredential = { id: number; passwordHash: string | null; status: string };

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
  const next = String(formData.get("next") ?? "");
  redirect(/^\/q\/L[A-Za-z0-9_-]{22}$/.test(next) ? next : "/portal");
}

/** Sign out of the portal on this device. */
export async function studentLogout(): Promise<void> {
  await destroySession("STUDENT");
  redirect("/login");
}
