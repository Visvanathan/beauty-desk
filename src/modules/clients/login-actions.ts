"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, destroySession, requestIp } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/tokens";
import { rateLimit } from "@/lib/rate-limit";
import { sendOtp, verifyOtp } from "@/modules/otp/service";
import { normalisePhone } from "@/modules/crm/rules";
import { getSettings } from "@/modules/settings/service";
import { audit } from "@/modules/audit/log";

/**
 * Client sign-in (docs/ARCHITECTURE.md § Three logins): phone number + the password staff set on
 * the client's page, or a phone code when SMS / WhatsApp is set up (a new number then becomes a client).
 */
export type ClientCodeState = { error?: string; sent?: boolean; phone?: string };
export type ClientLoginState = { error?: string; phone?: string };

const nextOrPortal = (next: FormDataEntryValue | null) => {
  const n = String(next ?? "");
  return /^\/q\/L[A-Za-z0-9_-]{22}$/.test(n) ? n : "/portal";
};

export async function clientLogin(_s: ClientLoginState, fd: FormData): Promise<ClientLoginState> {
  const typed = String(fd.get("phone") ?? "").trim().slice(0, 20);
  const phone = normalisePhone(typed);
  const password = String(fd.get("password") ?? "");
  if (!(await getSettings()).feature_parlour) return { error: "Client accounts aren't open.", phone: typed };
  if (!phone || !password) return { error: "Enter your phone number and password.", phone: typed };
  if (!(await rateLimit(`client-login:${(await requestIp()) ?? "local"}:${phone}`, 10, 600)).ok) return { error: "Too many sign-in attempts. Try again in a few minutes.", phone: typed };
  const client = await db.client.findUnique({ where: { phone }, select: { id: true, passwordHash: true, blockedAt: true } });
  const valid = await verifyPassword(password, client?.passwordHash);
  if (!client || !valid) return { error: "Wrong phone number or password. Ask us at the front desk if you need a password.", phone: typed };
  if (client.blockedAt) return { error: "This account can't sign in. Please contact us.", phone: typed };
  await createSession("CLIENT", client.id, { method: "PASSWORD" });
  await db.client.update({ where: { id: client.id }, data: { lastSeenAt: new Date() } });
  await audit({ clientId: client.id, action: "client.signin", entity: "client", entityId: client.id, changes: { method: "PASSWORD" } });
  redirect(nextOrPortal(fd.get("next")));
}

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
