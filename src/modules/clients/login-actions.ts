"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, destroySession, requestIp } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { sendOtp, verifyOtp } from "@/modules/otp/service";
import { normalisePhone } from "@/modules/crm/rules";
import { getSettings } from "@/modules/settings/service";
import { audit } from "@/modules/audit/log";

/**
 * Parlour client sign-in by phone code (docs/ARCHITECTURE.md § Three logins). A new number
 * becomes a client; Phase 13 adds bookings, bills and the beauty profile to the same record.
 */
export type ClientCodeState = { error?: string; sent?: boolean; phone?: string };

const nextOrPortal = (next: FormDataEntryValue | null) => {
  const n = String(next ?? "");
  return /^\/q\/L[A-Za-z0-9_-]{22}$/.test(n) ? n : "/portal";
};

export async function sendClientCode(_s: ClientCodeState, fd: FormData): Promise<ClientCodeState> {
  const typed = String(fd.get("phone") ?? "").trim().slice(0, 20);
  const phone = normalisePhone(typed);
  if (!(await getSettings()).feature_parlour) return { error: "Client accounts aren't open.", phone: typed };
  if (!phone) return { error: "Enter your phone number.", phone: typed };
  if (!(await rateLimit(`client-otp:${(await requestIp()) ?? "local"}`, 10, 3600)).ok) return { error: "Too many tries. Please wait a while.", phone: typed };
  const client = await db.client.findUnique({ where: { phone }, select: { blockedAt: true } });
  if (!client?.blockedAt) {
    const sent = await sendOtp(phone, "client-login");
    if (!sent.ok) return { error: sent.error, phone: typed };
  }
  return { sent: true, phone: typed };
}

export async function verifyClientCode(_s: ClientCodeState, fd: FormData): Promise<ClientCodeState> {
  const typed = String(fd.get("phone") ?? "").trim().slice(0, 20);
  const phone = normalisePhone(typed);
  if (!phone) return { error: "Enter your phone number.", phone: typed };
  if (!(await rateLimit(`client-otp-check:${(await requestIp()) ?? "local"}`, 20, 600)).ok) return { sent: true, error: "Too many tries. Please wait a few minutes.", phone: typed };
  const problem = await verifyOtp(phone, "client-login", fd.get("otp"));
  if (problem) return { sent: true, error: problem, phone: typed };

  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  let client = await db.client.findUnique({ where: { phone } });
  if (client?.blockedAt) return { error: "This account can't sign in. Please contact us.", phone: typed };
  if (!client) {
    const student = await db.student.findUnique({ where: { phone }, select: { id: true, name: true } });
    client = await db.client.create({ data: { phone, name: name || student?.name || "Guest", studentId: student?.id ?? null } });
    await audit({ clientId: client.id, action: "client.created", entity: "client", entityId: client.id, changes: { via: "signin" } });
  } else if (name && client.name === "Guest") {
    client = await db.client.update({ where: { id: client.id }, data: { name } });
  }
  await createSession("CLIENT", client.id, { method: "OTP" });
  await db.client.update({ where: { id: client.id }, data: { lastSeenAt: new Date() } });
  await audit({ clientId: client.id, action: "client.signin", entity: "client", entityId: client.id, changes: { method: "OTP" } });
  redirect(nextOrPortal(fd.get("next")));
}

export async function clientLogout(): Promise<void> {
  await destroySession("CLIENT");
  redirect("/login?as=client");
}
