import "server-only";
import { createHmac } from "node:crypto";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";
import { createSession, deviceLabel, readSession, requestIp } from "@/lib/auth/session";
import { hashToken, newToken } from "@/lib/auth/tokens";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit/log";
import { getSettings } from "@/modules/settings/service";
import type { Settings } from "@/modules/settings/defaults";
import { qrSvg, siteUrl } from "@/modules/crm/poster-qr";
import { isBlockedStatus } from "@/modules/students/rules";
import {
  AUDIENCE,
  QR_LOGIN,
  REFUSAL_MESSAGES,
  consumeProblem,
  effectiveStatus,
  ipAllowed,
  isLoginCode,
  logCode,
  makeMatchNumber,
  matchChoices,
  moveProblem,
  parseIpList,
  scannedExpiry,
  shortName,
  statusAnswer,
  type Audience,
  type PhoneSession,
  type Refusal,
} from "./login-rules";

/**
 * QR sign-in, Flow A (docs/QR-LOGIN.md § 4). The computer makes a request and shows its code;
 * a signed-in phone scans and approves; the computer collects its session. The browser is bound
 * by the bd_qr cookie, so a photo of the screen is useless. Every state change is a conditional
 * update on the expected status, so two phones or two tabs can't both win.
 */

const QR_COOKIE = "bd_qr";

/** Staff number-match choices, signed with AUTH_SECRET. Fail closed, like every other signed code. */
function matchChoicesFor(requestId: number, number: number) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  return matchChoices(number, createHmac("sha256", secret).update(`qr-match:${requestId}`).digest());
}

export function qrEnabled(audience: Audience, settings: Settings): boolean {
  return audience === "STAFF" ? settings.qr_login_staff : audience === "STUDENT" ? settings.qr_login_student : settings.qr_login_client && settings.feature_parlour;
}

/** The browser's secret: one per browser, reused across the rotating codes. Only its hash is stored. */
async function browserSecret(create: boolean): Promise<string | null> {
  const jar = await cookies();
  const existing = jar.get(QR_COOKIE)?.value;
  if (existing && /^[A-Za-z0-9_-]{43}$/.test(existing)) return existing;
  if (!create) return null;
  const secret = newToken();
  jar.set(QR_COOKIE, secret, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 3600 });
  return secret;
}

export type StartResult = { ok: true; id: number; svg: string; link: string; expiresAt: string } | { ok: false; error: string };

/** The computer asks for a code to show. Call from a Server Action (it sets the bd_qr cookie). */
export async function startLoginRequest(audience: Audience): Promise<StartResult> {
  const settings = await getSettings();
  if (!qrEnabled(audience, settings)) return { ok: false, error: "QR sign-in is switched off." };
  const ip = await requestIp();
  if (!(await rateLimit(`qr-start:${ip ?? "local"}`, QR_LOGIN.startsPer10Min, 600)).ok) return { ok: false, error: "Too many codes from this computer. Wait a few minutes and try again." };

  const secret = (await browserSecret(true))!;
  const code = `L${newToken(16)}`;
  const agent = (await headers()).get("user-agent");
  const row = await db.qrLoginRequest.create({
    data: {
      codeHash: hashToken(code),
      browserSecretHash: hashToken(secret),
      audience,
      matchNumber: audience === "STAFF" && settings.qr_number_match ? makeMatchNumber() : null,
      requesterIp: ip,
      requesterAgent: agent?.slice(0, 500) ?? null,
      requesterDevice: deviceLabel(agent),
      expiresAt: new Date(Date.now() + QR_LOGIN.pendingSeconds * 1000),
    },
    select: { id: true, expiresAt: true },
  });
  const link = `${await siteUrl()}/q/${code}`;
  return { ok: true, id: row.id, svg: await qrSvg(link), link, expiresAt: row.expiresAt.toISOString() };
}

/**
 * The computer polls. Only the browser that made the request gets an answer (null = 404).
 * While its shown code is still waiting, an older code from the same browser that was scanned
 * just before the rotation is reported instead, so the page follows it.
 */
export async function pollLoginRequest(id: number) {
  const secret = await browserSecret(false);
  if (!secret) return null;
  const secretHash = hashToken(secret);
  const now = new Date();
  let row = await db.qrLoginRequest.findUnique({ where: { id } });
  if (!row || row.browserSecretHash !== secretHash) return null;

  if (effectiveStatus(row, now) === "PENDING") {
    const scanned = await db.qrLoginRequest.findFirst({
      where: { browserSecretHash: secretHash, audience: row.audience, status: { in: ["SCANNED", "APPROVED"] }, expiresAt: { gt: now } },
      orderBy: { scannedAt: "desc" },
    });
    if (scanned) row = scanned;
  }
  const answer = statusAnswer(row, now);
  if (answer.status === "EXPIRED" && row.status !== "EXPIRED") {
    await db.qrLoginRequest.updateMany({ where: { id: row.id, status: row.status }, data: { status: "EXPIRED" } });
    if (row.scannedAt) await audit({ action: "qr.expired_after_scan", entity: "qr_login", entityId: row.id, ...actor(row.audience, row) });
  }
  return answer;
}

export type ConsumeResult = { ok: true; redirect: string } | { ok: false; status: number; error: string };

/** The computer collects its session once approved. Call from a Route Handler (it sets cookies). */
export async function consumeLoginRequest(id: number, next: string | null): Promise<ConsumeResult> {
  const secret = await browserSecret(false);
  const secretHash = secret ? hashToken(secret) : null;
  const now = new Date();
  const row = await db.qrLoginRequest.findUnique({ where: { id } });
  const problem = consumeProblem(row, secretHash, now);
  if (problem === "not_this_browser") return { ok: false, status: 404, error: "Not found." };
  if (problem) return { ok: false, status: 409, error: problem === "waiting" ? "Not approved yet." : "This sign-in has expired. Scan a new code." };

  // one computer, one time
  const won = await db.qrLoginRequest.updateMany({ where: { id, status: "APPROVED", browserSecretHash: secretHash!, expiresAt: { gt: now } }, data: { status: "CONSUMED", consumedAt: now } });
  if (!won.count) return { ok: false, status: 409, error: "This sign-in was already used." };

  const audience = row!.audience as Audience;
  const userId = row!.staffId ?? row!.studentId ?? row!.clientId;
  const user = userId ? await eligibleUser(audience, userId) : null;
  if (!user) return { ok: false, status: 403, error: "This account can't sign in right now." };

  const sessionId = await createSession(audience, userId!, { method: "QR", approvedBySessionId: row!.scannedSessionId });
  await db.qrLoginRequest.update({ where: { id }, data: { createdSessionId: sessionId } });
  if (audience === "STAFF") await db.staff.update({ where: { id: userId! }, data: { lastLoginAt: now } });
  (await cookies()).delete(QR_COOKIE);
  await audit({ action: "qr.consumed", entity: "qr_login", entityId: id, changes: { device: row!.requesterDevice, sessionId }, ...actor(audience, row!) });
  return { ok: true, redirect: safeNext(audience, next) };
}

/** Only redirect back into the area this kind of user signs in to. */
export function safeNext(audience: Audience, next: string | null | undefined): string {
  const home = AUDIENCE[audience].home;
  if (!next || next.startsWith("//") || !next.startsWith("/")) return home;
  return next.startsWith(home) ? next : home;
}

// ───────────── Phone side ─────────────

/** Active user of this kind with a display name, or null when they can't sign in. */
async function eligibleUser(kind: Audience, userId: number): Promise<{ name: string } | null> {
  if (kind === "STAFF") {
    const s = await db.staff.findUnique({ where: { id: userId }, select: { name: true, isActive: true } });
    return s?.isActive ? { name: s.name } : null;
  }
  if (kind === "STUDENT") {
    const s = await db.student.findUnique({ where: { id: userId }, select: { name: true, status: true, archivedAt: true } });
    return s && !s.archivedAt && !isBlockedStatus(s.status) ? { name: s.name } : null;
  }
  const c = await db.client.findUnique({ where: { id: userId }, select: { name: true, blockedAt: true } });
  return c && !c.blockedAt ? { name: c.name } : null;
}

function actor(kind: Audience | string, row: { staffId: number | null; studentId: number | null; clientId: number | null }) {
  return kind === "STAFF" ? { staffId: row.staffId } : kind === "STUDENT" ? { studentId: row.studentId } : { clientId: row.clientId };
}

async function phoneSession(kind: Audience): Promise<(PhoneSession & { name: string }) | null> {
  const s = await readSession(kind);
  const userId = s ? (s.staffId ?? s.studentId ?? s.clientId) : null;
  if (!s || !userId) return null;
  const user = await eligibleUser(kind, userId);
  return user ? { id: s.id, kind, trusted: s.trusted, userId, name: user.name } : null;
}

const userColumns = (kind: Audience, userId: number) => ({ staffId: kind === "STAFF" ? userId : null, studentId: kind === "STUDENT" ? userId : null, clientId: kind === "CLIENT" ? userId : null });

export type ScanView =
  | { state: "refused"; message: string }
  | { state: "sign_in"; audience: Audience; loginUrl: string }
  | {
      state: "approve";
      audience: Audience;
      name: string;
      device: string;
      ip: string | null;
      madeAt: string;
      choices: number[] | null;
      ipWarning: boolean;
    };

/**
 * A phone opened /q/L<code>. The first trusted phone of the right kind wins the request (PENDING → SCANNED);
 * opening the link again on the same phone shows the same screen.
 */
export async function scanLoginCode(code: string): Promise<ScanView> {
  const refused = (r: Refusal): ScanView => ({ state: "refused", message: messageFor(r) });
  if (!isLoginCode(code)) return refused("expired");
  if (!(await rateLimit(`qr-scan:${(await requestIp()) ?? "local"}`, QR_LOGIN.scansPerMinute, 60)).ok) return { state: "refused", message: "Too many scans. Wait a minute and try again." };

  const row = await db.qrLoginRequest.findUnique({ where: { codeHash: hashToken(code) } });
  if (!row) return refused("expired");
  const audience = row.audience as Audience;
  const phone = await phoneSession(audience);
  if (!phone) {
    if (effectiveStatus(row, new Date()) !== "PENDING") return refused("expired");
    const login = AUDIENCE[audience].login;
    return { state: "sign_in", audience, loginUrl: `${login}${login.includes("?") ? "&" : "?"}next=${encodeURIComponent(`/q/${code}`)}` };
  }

  const now = new Date();
  const problem = moveProblem("scan", row, phone, now);
  if (problem) return refused(problem);

  if (row.status === "PENDING") {
    const won = await db.qrLoginRequest.updateMany({
      where: { id: row.id, status: "PENDING", expiresAt: { gt: now } },
      data: { status: "SCANNED", scannedSessionId: phone.id, ...userColumns(audience, phone.userId), scannedByName: shortName(phone.name), scannedAt: now, expiresAt: scannedExpiry(row.expiresAt, now) },
    });
    if (!won.count) return refused("taken");
    await audit({ action: "qr.scanned", entity: "qr_login", entityId: row.id, changes: { code: logCode(code), device: row.requesterDevice }, ...actor(audience, userColumns(audience, phone.userId)) });
  }

  const myIp = await requestIp();
  return {
    state: "approve",
    audience,
    name: phone.name,
    device: row.requesterDevice ?? "A browser",
    ip: row.requesterIp,
    madeAt: row.createdAt.toISOString(),
    choices: audience === "STAFF" && row.matchNumber ? matchChoicesFor(row.id, row.matchNumber) : null,
    // a different network is normal (phone on mobile data), so it is a gentle hint, not a block
    ipWarning: !!row.requesterIp && !!myIp && row.requesterIp !== myIp,
  };
}

const messageFor = (r: Refusal) => REFUSAL_MESSAGES[r];

export type DecideResult = { ok: true; device: string } | { ok: false; error: string; denied?: boolean };

/** The phone taps Approve (staff: with the number they picked). */
export async function approveLoginCode(code: string, picked: number | null): Promise<DecideResult> {
  if (!isLoginCode(code)) return { ok: false, error: messageFor("expired") };
  const row = await db.qrLoginRequest.findUnique({ where: { codeHash: hashToken(code) } });
  const audience = (row?.audience ?? "STUDENT") as Audience;
  const phone = await phoneSession(audience);
  if (!row || !phone) return { ok: false, error: messageFor(phone ? "expired" : "inactive") };
  const now = new Date();
  const problem = moveProblem("approve", row, phone, now);
  if (problem) return { ok: false, error: messageFor(problem) };
  const who = actor(audience, userColumns(audience, phone.userId));

  if (audience === "STAFF") {
    if (row.matchNumber && picked !== row.matchNumber) {
      await db.qrLoginRequest.updateMany({ where: { id: row.id, status: "SCANNED", scannedSessionId: phone.id }, data: { status: "DENIED", decidedAt: now } });
      await audit({ action: "qr.wrong_number", entity: "qr_login", entityId: row.id, changes: { device: row.requesterDevice, ip: row.requesterIp }, ...who });
      return { ok: false, error: messageFor("wrong_number"), denied: true };
    }
    const allowList = parseIpList((await getSettings()).qr_staff_ips);
    if (!ipAllowed(row.requesterIp, allowList)) {
      await db.qrLoginRequest.updateMany({ where: { id: row.id, status: "SCANNED", scannedSessionId: phone.id }, data: { status: "DENIED", decidedAt: now } });
      await audit({ action: "qr.network_refused", entity: "qr_login", entityId: row.id, changes: { ip: row.requesterIp }, ...who });
      return { ok: false, error: messageFor("network"), denied: true };
    }
  }

  const won = await db.qrLoginRequest.updateMany({ where: { id: row.id, status: "SCANNED", scannedSessionId: phone.id, expiresAt: { gt: now } }, data: { status: "APPROVED", decidedAt: now } });
  if (!won.count) return { ok: false, error: messageFor("expired") };
  await audit({ action: "qr.approved", entity: "qr_login", entityId: row.id, changes: { device: row.requesterDevice, ip: row.requesterIp }, ...who });
  return { ok: true, device: row.requesterDevice ?? "the computer" };
}

/** "This wasn't me": stop the sign-in, log it and, for staff, tell the Owners. */
export async function denyLoginCode(code: string): Promise<DecideResult> {
  if (!isLoginCode(code)) return { ok: false, error: messageFor("expired") };
  const row = await db.qrLoginRequest.findUnique({ where: { codeHash: hashToken(code) } });
  const audience = (row?.audience ?? "STUDENT") as Audience;
  const phone = await phoneSession(audience);
  if (!row || !phone) return { ok: false, error: messageFor(phone ? "expired" : "inactive") };
  const now = new Date();
  const problem = moveProblem("deny", row, phone, now);
  if (problem) return { ok: false, error: messageFor(problem) };

  await db.qrLoginRequest.updateMany({ where: { id: row.id, status: "SCANNED", scannedSessionId: phone.id }, data: { status: "DENIED", decidedAt: now } });
  await audit({ action: "qr.denied", entity: "qr_login", entityId: row.id, changes: { device: row.requesterDevice, ip: row.requesterIp }, ...actor(audience, userColumns(audience, phone.userId)) });

  if (audience === "STAFF") {
    const owners = await db.staff.findMany({ where: { isActive: true, role: { isOwner: true } }, select: { id: true } });
    if (owners.length) {
      await db.staffNotification.createMany({
        data: owners.map((o) => ({
          staffId: o.id,
          icon: "warning",
          title: `${phone.name} stopped a QR sign-in`,
          body: `“This wasn't me” on a sign-in from ${row.requesterDevice ?? "a browser"}${row.requesterIp ? ` (${row.requesterIp})` : ""}.`,
          url: "/admin/team/users",
        })),
      });
    }
  }
  return { ok: false, error: "Stopped. That computer was not signed in.", denied: true };
}

/** Old rows are deleted after a day (run by the schedule every 15 minutes). */
export function deleteOldQrRequests(now = new Date()) {
  return db.qrLoginRequest.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 86_400_000) } } });
}

/** The signed-in, eligible phone session of this kind (for "Sign out all my other devices"). */
export const currentPhoneSession = phoneSession;
