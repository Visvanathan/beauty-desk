"use server";

import { requireStaff } from "@/modules/team/access";
import { siteUrl } from "@/lib/site-url";
import { createPairingCode, pairingLink } from "./pairing";

/** A fresh one-time code to pair the staff app with the signed-in staff member (2 minutes), and the QR link for it. */
export async function newPairingCode(): Promise<{ code: string; link: string; expiresAt: string }> {
  const me = await requireStaff();
  const { code, expiresAt } = await createPairingCode(me.id);
  return { code, link: pairingLink(code, await siteUrl()), expiresAt: expiresAt.toISOString() };
}
