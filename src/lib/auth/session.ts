import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { db } from "@/lib/db";
import type { SessionKind, SignInMethod } from "@/generated/prisma/enums";
import { hashToken, newToken } from "./tokens";

/** Cookie names. The three logins (staff, students, parlour clients) have separate sessions. */
export const SESSION_COOKIE = { STAFF: "bd_staff", STUDENT: "bd_student", CLIENT: "bd_client" } as const;

/** Default lengths; Settings → Sign-in & QR can shorten them (Phase 2). */
const SESSION_HOURS = { STAFF: 12, STUDENT: 30 * 24, CLIENT: 90 * 24 } as const;
const REMEMBER_STAFF_DAYS = 7;

type Kind = keyof typeof SessionKind;

/** Methods whose sessions may approve QR sign-ins on other devices. */
const TRUSTED_METHODS: SignInMethod[] = ["OTP", "PASSWORD", "WELCOME", "APP"];

/** A short "Chrome on Windows" label for the devices list. */
export function deviceLabel(userAgent: string | null | undefined): string {
  const ua = userAgent ?? "";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

/** The request's IP address (first hop behind nginx). */
export async function requestIp(): Promise<string | null> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim().slice(0, 45) || null;
}

/** Start a session and set its httpOnly cookie. Call from a Server Action or Route Handler. */
export async function createSession(
  kind: Kind,
  userId: number,
  { method = "PASSWORD", remember = true, approvedBySessionId }: { method?: SignInMethod; remember?: boolean; approvedBySessionId?: number } = {},
): Promise<void> {
  const token = newToken();
  const hours = kind === "STAFF" && remember ? REMEMBER_STAFF_DAYS * 24 : SESSION_HOURS[kind];
  const expiresAt = new Date(Date.now() + hours * 3_600_000);
  const userAgent = (await headers()).get("user-agent");

  await db.session.create({
    data: {
      tokenHash: hashToken(token),
      kind,
      staffId: kind === "STAFF" ? userId : null,
      studentId: kind === "STUDENT" ? userId : null,
      clientId: kind === "CLIENT" ? userId : null,
      method,
      trusted: TRUSTED_METHODS.includes(method),
      approvedBySessionId: approvedBySessionId ?? null,
      deviceLabel: deviceLabel(userAgent),
      ip: await requestIp(),
      userAgent: userAgent?.slice(0, 500) ?? null,
      expiresAt,
    },
  });

  (await cookies()).set(SESSION_COOKIE[kind], token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    ...(remember && { expires: expiresAt }),
  });
}

/** The session row behind the cookie, or null when missing / expired. */
export async function readSession(kind: Kind) {
  const token = (await cookies()).get(SESSION_COOKIE[kind])?.value;
  if (!token) return null;
  const session = await db.session.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!session || session.kind !== kind || session.expiresAt < new Date()) return null;
  return session;
}

/** End the current session and clear its cookie. */
export async function destroySession(kind: Kind): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE[kind])?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(SESSION_COOKIE[kind]);
}

/** End every session of one staff member, student or client (password change, deactivation, "sign out everywhere"). */
export async function destroyAllSessions(kind: Kind, userId: number, exceptSessionId?: number): Promise<void> {
  await db.session.deleteMany({
    where: { ...(kind === "STAFF" ? { staffId: userId } : kind === "STUDENT" ? { studentId: userId } : { clientId: userId }), ...(exceptSessionId && { NOT: { id: exceptSessionId } }) },
  });
}

/** The signed-in, active staff member with their role and branches, or null. Cached per request. */
export const currentStaff = cache(async () => {
  const session = await readSession("STAFF");
  if (!session?.staffId) return null;
  const staff = await db.staff.findUnique({
    where: { id: session.staffId },
    include: { role: true, branches: { select: { branchId: true } } },
  });
  if (!staff?.isActive) return null;
  // last seen, at most once a minute
  if (Date.now() - session.lastSeenAt.getTime() > 60_000) {
    await db.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
  }
  return { ...staff, sessionId: session.id };
});
