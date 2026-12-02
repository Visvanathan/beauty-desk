"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/lib/db";
import { destroyAllSessions } from "@/lib/auth/session";
import { audit } from "@/modules/audit/log";
import { hashPassword, verifyPassword } from "@/lib/auth/tokens";
import { DEMO_LOCKED, isDemoAdmin } from "@/lib/demo";
import { requireStaff } from "./access";
import { passwordRule, type FormState } from "./schemas";

const ProfileSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(120),
  phone: z.string().trim().max(15).optional().transform((v) => v || null),
});

export async function updateProfile(_s: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireStaff();
  const parsed = ProfileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors };

  await db.staff.update({ where: { id: admin.id }, data: parsed.data });
  revalidatePath("/admin", "layout");
  return { ok: "Profile saved." };
}

const PasswordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    password: passwordRule,
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "Passwords don't match" });

export async function changePassword(_s: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireStaff();
  if (isDemoAdmin(admin.email)) return { errors: { current: [DEMO_LOCKED] } };
  const parsed = PasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors };

  if (!(await verifyPassword(parsed.data.current, admin.passwordHash))) {
    return { errors: { current: ["Current password is wrong"] } };
  }

  await db.staff.update({ where: { id: admin.id }, data: { passwordHash: await hashPassword(parsed.data.password) } });
  // Sign out every other device; this one stays signed in.
  await destroyAllSessions("STAFF", admin.id, admin.sessionId);
  await audit({ staffId: admin.id, action: "password.changed", entity: "staff", entityId: admin.id });
  return { ok: "Password changed. Other devices have been signed out." };
}
