"use server";

import { redirect } from "next/navigation";
import * as z from "zod";
import { db } from "@/lib/db";
import { createSession, destroySession, requestIp } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/tokens";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit/log";

export type LoginState = { error?: string; email?: string } | undefined;

const LoginSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1),
  next: z.string().optional(),
});

/** Only allow redirects back into the admin panel. */
function safeNext(next?: string) {
  return next && next.startsWith("/admin") && !next.startsWith("//") ? next : "/admin";
}

/** Email + password sign-in for the web dashboard. The staff mobile app is paired from the dashboard later (Phase 14). */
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

  await createSession("STAFF", staff.id, { method: "PASSWORD", remember: formData.get("remember") === "on" });
  await db.staff.update({ where: { id: staff.id }, data: { lastLoginAt: new Date() } });
  await audit({ staffId: staff.id, action: "signin.password", entity: "staff", entityId: staff.id });
  redirect(safeNext(parsed.data.next));
}

export async function staffLogout(): Promise<void> {
  await destroySession("STAFF");
  redirect("/admin/login");
}
