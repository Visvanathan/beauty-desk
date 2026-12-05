"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireStaff } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { audit } from "@/modules/audit/log";
import { AI_PERMISSION } from "./oauth";
import { visibleTokens } from "./connections";

/** Remove one app's access for one staff member: every token it holds stops working at once. */
export async function disconnectApp(staffId: number, clientId: string): Promise<FormState> {
  const viewer = await requireStaff(AI_PERMISSION);
  const { count } = await db.oAuthToken.updateMany({ where: { ...visibleTokens(viewer), staffId, clientId }, data: { revokedAt: new Date() } });
  if (!count) return { error: "That connection was already removed." };
  await audit({ staffId: viewer.id, action: "ai.disconnected", entity: "staff", entityId: staffId, changes: { clientId } });
  revalidatePath("/admin/settings/ai-assistant");
  return { ok: "App disconnected" };
}
