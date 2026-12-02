"use server";

import { revalidatePath } from "next/cache";
import { destroyAllSessions, destroyUserSession, readSession } from "@/lib/auth/session";
import { audit } from "@/modules/audit/log";

export type DeviceKind = "STAFF" | "STUDENT" | "CLIENT";

const KINDS: DeviceKind[] = ["STAFF", "STUDENT", "CLIENT"];
const asKind = (kind: unknown): DeviceKind | null => (KINDS.includes(kind as DeviceKind) ? (kind as DeviceKind) : null);

/** "My devices": sign out one device, or every device but this one. */
export async function signOutDevice(kind: DeviceKind, sessionId: number | "others"): Promise<void> {
  const k = asKind(kind);
  const session = k ? await readSession(k) : null;
  const userId = session ? (session.staffId ?? session.studentId ?? session.clientId) : null;
  if (!k || !session || !userId) return;
  if (sessionId === "others") await destroyAllSessions(k, userId, session.id);
  else if (sessionId !== session.id) await destroyUserSession(k, userId, Number(sessionId));
  await audit({ action: sessionId === "others" ? "signin.sign_out_others" : "signin.sign_out_device", ...(k === "STAFF" ? { staffId: userId } : k === "STUDENT" ? { studentId: userId } : { clientId: userId }), changes: { sessionId } });
  revalidatePath(k === "STAFF" ? "/admin/profile" : "/portal");
}
