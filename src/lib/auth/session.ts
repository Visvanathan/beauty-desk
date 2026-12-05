import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { db } from "@/lib/db";
import type { SessionKind, SignInMethod } from "@/generated/prisma/enums";
import { hashToken, newToken } from "./tokens";
import { appToken } from "./app-token";
import { getSettings } from "@/modules/settings/service";
import { sessionsToEnd } from "@/modules/learning/rules";

/** Cookie names. The three logins (staff, students, parlour clients) have separate sessions. */
export const SESSION_COOKIE = { STAFF: "bd_staff", STUDENT: "bd_student", CLIENT: "bd_client" } as const;

/** "Remember me" on the staff password form keeps the session this long. */
const REMEMBER_STAFF_DAYS = 7;

/** Session length in hours from Settings → Sign-in: staff 1–168 hours, students and clients 1–90 days. */
export async function sessionHours(kind: Kind): Promise<number> {
  const s = await getSettings();
  const clamp = (n: unknown, min: number, max: number, fallback: number) => {
    const v = Math.round(Number(n));
    return Number.isFinite(v) && v > 0 ? Math.min(max, Math.max(min, v)) : fallback;
  };
  return kind === "STAFF" ? clamp(s.staff_session_hours, 1, 168, 12) : clamp(s.student_session_days, 1, 90, 30) * 24;
}

type Kind = keyof typeof SessionKind;

/** A short "Chrome on Windows" label for the devices list. */
export function deviceLabel(userAgent: string | null | undefined): string {
  const ua = userAgent ?? "";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

/**
 * The request's IP address.
 *
 * X-Forwarded-For is "client, proxy1, proxy2…", so the *last* entry is the one appended by the
 * proxy nearest to us and is the only one a client can't forge. Behind two trusted proxies (a CDN
 * in front of nginx) set TRUSTED_PROXY_HOPS=2 and the entry that many from the end is used.
 * Preferring the first hop would let anyone rotate the header to dodge rate limits and the staff
 * network allow-list.
 */
export async function requestIp(): Promise<string | null> {
  const h = await headers();
  const forwarded = (h.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const hops = Math.max(1, Math.min(10, Math.round(Number(process.env.TRUSTED_PROXY_HOPS)) || 1));
  const fromList = forwarded.length ? forwarded[Math.max(0, forwarded.length - hops)] : "";
  const raw = fromList || h.get("x-real-ip") || h.get("x-vercel-forwarded-for") || "";
  return raw.trim().slice(0, 45) || null;
}

/** Start a session and set its httpOnly cookie. Call from a Server Action or Route Handler. Returns the session id. */
export async function createSession(
  kind: Kind,
  userId: number,
  { method = "PASSWORD", remember = true }: { method?: SignInMethod; remember?: boolean } = {},
): Promise<number> {
  const token = newToken();
  const hours = kind === "STAFF" && remember ? REMEMBER_STAFF_DAYS * 24 : await sessionHours(kind);
  const expiresAt = new Date(Date.now() + hours * 3_600_000);
  const userAgent = (await headers()).get("user-agent");

  const session = await db.session.create({
    data: {
      tokenHash: hashToken(token),
      kind,
      staffId: kind === "STAFF" ? userId : null,
      studentId: kind === "STUDENT" ? userId : null,
      clientId: kind === "CLIENT" ? userId : null,
      method,
      deviceLabel: deviceLabel(userAgent),
      ip: await requestIp(),
      userAgent: userAgent?.slice(0, 500) ?? null,
      expiresAt,
    },
  });

  // students: only so many signed-in devices; the least recently used are signed out (Settings → Online learning)
  if (kind === "STUDENT") await enforceDeviceLimit(userId, session.id);

  (await cookies()).set(SESSION_COOKIE[kind], token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    ...((remember || kind !== "STAFF") && { expires: expiresAt }),
  });
  return session.id;
}

async function enforceDeviceLimit(studentId: number, keepId: number) {
  const limit = Math.max(0, Math.round(Number((await getSettings()).learning_device_limit)) || 0);
  if (!limit) return;
  const others = await db.session.findMany({ where: { studentId, expiresAt: { gt: new Date() }, NOT: { id: keepId } }, select: { id: true, lastSeenAt: true } });
  const end = sessionsToEnd(others, limit);
  if (end.length) await db.session.deleteMany({ where: { id: { in: end } } });
}

/** The session row behind the cookie, or null when missing / expired. */
export async function readSession(kind: Kind) {
  // inside /api/app/* the staff app's bearer token stands in for the cookie
  const fromApp = kind === "STAFF" ? appToken() : undefined;
  const token = fromApp ?? (await cookies()).get(SESSION_COOKIE[kind])?.value;
  if (!token) return null;
  const session = await db.session.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!session || session.kind !== kind || session.expiresAt < new Date()) return null;
  // app sessions only work through the app API, browser sessions only through the cookie
  if ((session.method === "APP") !== !!fromApp) return null;
  // last seen, at most once a minute (the devices list); an app in use stays signed in
  if (Date.now() - session.lastSeenAt.getTime() > 60_000) {
    const data = { lastSeenAt: new Date(), ...(fromApp && { expiresAt: new Date(Date.now() + APP_SESSION_DAYS * 86_400_000) }) };
    await db.session.update({ where: { id: session.id }, data }).catch(() => {});
  }
  return session;
}

/** The staff app stays signed in this long after it was last used. */
export const APP_SESSION_DAYS = 60;

/** A staff session for the paired staff app. Returns the bearer token once; only its hash is stored. */
export async function createAppSession(staffId: number, device: string, ip: string | null): Promise<string> {
  const token = newToken();
  await db.session.create({
    data: {
      tokenHash: hashToken(token),
      kind: "STAFF",
      staffId,
      method: "APP",
      deviceLabel: device.slice(0, 120),
      ip,
      expiresAt: new Date(Date.now() + APP_SESSION_DAYS * 86_400_000),
    },
  });
  return token;
}

/** End the current session and clear its cookie. */
export async function destroySession(kind: Kind): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE[kind])?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(SESSION_COOKIE[kind]);
}

/** Every live session of one user, newest first, for the "My devices" list. */
export function listSessions(kind: Kind, userId: number) {
  return db.session.findMany({
    where: { ...ownerWhere(kind, userId), expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, method: true, deviceLabel: true, ip: true, lastSeenAt: true, createdAt: true },
  });
}

/** End one session of this user (the devices list). Returns false when it isn't theirs. */
export async function destroyUserSession(kind: Kind, userId: number, sessionId: number): Promise<boolean> {
  const r = await db.session.deleteMany({ where: { id: sessionId, ...ownerWhere(kind, userId) } });
  return r.count > 0;
}

const ownerWhere = (kind: Kind, userId: number) => (kind === "STAFF" ? { staffId: userId } : kind === "STUDENT" ? { studentId: userId } : { clientId: userId });

/** End every session of one staff member, student or client (password change, deactivation, "sign out everywhere"). */
export async function destroyAllSessions(kind: Kind, userId: number, exceptSessionId?: number): Promise<void> {
  await db.session.deleteMany({ where: { ...ownerWhere(kind, userId), ...(exceptSessionId && { NOT: { id: exceptSessionId } }) } });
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
  return { ...staff, sessionId: session.id };
});

/** The signed-in parlour client, or null. Cached per request. */
export const currentClient = cache(async () => {
  const session = await readSession("CLIENT");
  if (!session?.clientId) return null;
  const client = await db.client.findUnique({ where: { id: session.clientId } });
  if (!client || client.blockedAt) return null;
  return { ...client, sessionId: session.id };
});
