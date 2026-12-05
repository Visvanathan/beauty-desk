"use server";

import { requireStaff } from "@/modules/team/access";
import { createPairingCode } from "./pairing";

/** A fresh one-time code to pair the staff app with the signed-in staff member (2 minutes). */
export async function newPairingCode(): Promise<{ code: string; expiresAt: string }> {
  const me = await requireStaff();
  const { code, expiresAt } = await createPairingCode(me.id);
  return { code, expiresAt: expiresAt.toISOString() };
}
