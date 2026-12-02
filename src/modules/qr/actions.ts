"use server";

import { revalidatePath } from "next/cache";
import { destroyAllSessions, destroyUserSession, readSession } from "@/lib/auth/session";
import { audit } from "@/modules/audit/log";
import { approveLoginCode, currentPhoneSession, denyLoginCode, startLoginRequest, type DecideResult, type StartResult } from "./login";
import type { Audience } from "./login-rules";

const AUDIENCES: Audience[] = ["STAFF", "STUDENT", "CLIENT"];
const asAudience = (a: unknown): Audience | null => (AUDIENCES.includes(a as Audience) ? (a as Audience) : null);

/** Sign-in page: a new code to show (docs/QR-LOGIN.md § 4.2). */
export async function startQrLogin(audience: Audience): Promise<StartResult> {
  const a = asAudience(audience);
  if (!a) return { ok: false, error: "Unknown sign-in." };
  return startLoginRequest(a);
}

/** Phone: Approve, with the number picked (staff). */
export async function approveQrLogin(code: string, picked: number | null): Promise<DecideResult> {
  return approveLoginCode(String(code), typeof picked === "number" ? picked : null);
}

/** Phone: "This wasn't me". */
export async function denyQrLogin(code: string): Promise<DecideResult> {
  return denyLoginCode(String(code));
}

/** Phone, after "This wasn't me": sign out every other device of this account. */
export async function signOutOtherDevices(audience: Audience): Promise<{ ok: boolean }> {
  const a = asAudience(audience);
  const phone = a ? await currentPhoneSession(a) : null;
  if (!a || !phone) return { ok: false };
  await destroyAllSessions(a, phone.userId, phone.id);
  await audit({ action: "signin.sign_out_others", ...(a === "STAFF" ? { staffId: phone.userId } : a === "STUDENT" ? { studentId: phone.userId } : { clientId: phone.userId }) });
  return { ok: true };
}

/** "My devices": sign out one device, or every device but this one. */
export async function signOutDevice(audience: Audience, sessionId: number | "others"): Promise<void> {
  const a = asAudience(audience);
  const session = a ? await readSession(a) : null;
  const userId = session ? (session.staffId ?? session.studentId ?? session.clientId) : null;
  if (!a || !session || !userId) return;
  if (sessionId === "others") await destroyAllSessions(a, userId, session.id);
  else if (sessionId !== session.id) await destroyUserSession(a, userId, Number(sessionId));
  await audit({ action: sessionId === "others" ? "signin.sign_out_others" : "signin.sign_out_device", ...(a === "STAFF" ? { staffId: userId } : a === "STUDENT" ? { studentId: userId } : { clientId: userId }), changes: { sessionId } });
  revalidatePath(a === "STAFF" ? "/admin/profile" : "/portal");
}
