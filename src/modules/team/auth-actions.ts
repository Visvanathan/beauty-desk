"use server";

import { redirect } from "next/navigation";
import * as z from "zod";
import { db } from "@/lib/db";
import { createSession, destroySession, requestIp } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/tokens";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit/log";
import { getSettings } from "@/modules/settings/service";

export type LoginState = { error?: string; email?: string } | undefined;

const LoginSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1),
  next: z.string().optional(),
});

/** Only allow redirects back into the admin panel, or to a scanned QR sign-in code (a phone signing in to approve a computer). */
function safeNext(next?: string) {
  return next && (next.startsWith("/admin") || /^\/q\/L[A-Za-z0-9_-]{22}$/.test(next)) && !next.startsWith("//") ? next : "/admin";
}

/** Email + password sign-in for staff, the fallback to QR sign-in. Settings can switch it off for everyone but Owners. */
export async function staffLogin(_state: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = LoginSchema.safeParse(Object.fromEntries(formData));
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { error: "Enter your email and password.", email };

  const ip = (await requestIp()) ?? "local";
  const limit = await rateLimit(`staff-login:${ip}:${parsed.data.email}`, 10, 10 * 60);
  if (!limit.ok) return { error: `Too many attempts. Try again in ${Math.ceil(limit.retryAfter / 60)} min.`, email };

  const staff = await db.staff.findUnique({ where: { email: parsed.data.email } });
  const valid = await verifyPassword(parsed.data.password, staff?.passwordHash);
  if (!staff || !valid) {
    await audit({ action: "signin.failed", entity: "staff", entityId: staff?.id, changes: { email: parsed.data.email } });
    return { error: "Wrong email or password.", email };
  }
  if (!staff.isActive) return { error: "This account is switched off. Ask the academy owner.", email };
  if (!(await getSettings()).staff_password_login) {
    const role = await db.role.findUnique({ where: { id: staff.roleId }, select: { isOwner: true } });
    if (!role?.isOwner) return { error: "Staff sign in by QR at this academy. Scan the code with your phone.", email };
  }

  await createSession("STAFF", staff.id, { method: "PASSWORD", remember: formData.get("remember") === "on" });
  await db.staff.update({ where: { id: staff.id }, data: { lastLoginAt: new Date() } });
  await audit({ staffId: staff.id, action: "signin.password", entity: "staff", entityId: staff.id });
  redirect(safeNext(parsed.data.next));
}

export async function staffLogout(): Promise<void> {
  await destroySession("STAFF");
  redirect("/admin/login");
}
