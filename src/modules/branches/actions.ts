"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { db } from "@/lib/db";
import { requireStaff } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { audit, diff } from "@/modules/audit/log";

const optional = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const coord = (min: number, max: number) =>
  z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < min || n > max) {
      ctx.addIssue({ code: "custom", message: `Enter a number between ${min} and ${max}` });
      return z.NEVER;
    }
    return n;
  });

const BranchSchema = z.object({
  name: z.string().trim().min(2, "Enter the branch name").max(120),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,10}$/, "2 to 10 letters or digits, e.g. CHN"),
  address: optional(500),
  phone: optional(20),
  whatsapp: optional(20),
  email: z.union([z.literal(""), z.email("Enter a valid email")]).optional().transform((v) => v || null),
  gstin: optional(20),
  lat: coord(-90, 90),
  lng: coord(-180, 180),
  attendanceRadiusM: z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 20 || n > 5000) {
      ctx.addIssue({ code: "custom", message: "Between 20 and 5000 metres, or blank for no check" });
      return z.NEVER;
    }
    return n;
  }),
  hasAcademy: z.preprocess((v) => v === "on", z.boolean()),
  hasParlour: z.preprocess((v) => v === "on", z.boolean()),
  isActive: z.preprocess((v) => v === "on", z.boolean()),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});

export async function saveBranch(branchId: number | null, _s: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff("settings.edit");
  const parsed = BranchSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors as Record<string, string[]> };
  const data = parsed.data;

  if (!data.hasAcademy && !data.hasParlour) return { errors: { hasAcademy: ["A branch runs the academy, the parlour, or both"] } };

  const existing = branchId ? await db.branch.findUnique({ where: { id: branchId } }) : null;
  if (branchId && !existing) return { error: "Branch not found." };

  const clash = await db.branch.findFirst({ where: { code: data.code, NOT: branchId ? { id: branchId } : undefined } });
  if (clash) return { errors: { code: [`${clash.name} already uses this code`] } };

  if (existing?.isActive && !data.isActive) {
    const active = await db.branch.count({ where: { isActive: true } });
    if (active <= 1) return { errors: { isActive: ["This is the only active branch"] } };
  }

  if (existing) {
    await db.branch.update({ where: { id: existing.id }, data });
    await audit({ staffId: me.id, action: "branch.updated", entity: "branch", entityId: existing.id, changes: diff(existing as never, data as never) });
  } else {
    const created = await db.branch.create({ data });
    await audit({ staffId: me.id, action: "branch.created", entity: "branch", entityId: created.id, changes: { name: data.name, code: data.code } });
  }

  revalidatePath("/admin", "layout");
  redirect("/admin/settings/branches");
}
