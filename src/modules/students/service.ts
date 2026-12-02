import "server-only";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { newToken, hashToken } from "@/lib/auth/tokens";
import { isoDate, todayIso } from "@/lib/dates";
import { resolveUpload } from "@/lib/storage";
import { siteUrl } from "@/modules/crm/poster-qr";
import { getSettings } from "@/modules/settings/service";
import type { Prisma } from "@/generated/prisma/client";
import { idCardValidUntil, WELCOME_RULES, welcomeCheck, type QrKind } from "./rules";
import { qrCode } from "./codes";

type Tx = Prisma.TransactionClient | typeof db;

/** Where uploaded documents, photos and signatures of one student live. Never served by /uploads. */
export const privateFolder = (studentId: number) => `private/students/${studentId}`;

export async function qrUrl(kind: QrKind, nonce: string): Promise<string> {
  return `${await siteUrl()}/q/${qrCode(kind, nonce)}`;
}

/** A new welcome code; the older ones stop working at once (docs/QR-LOGIN.md § 5). */
export async function issueWelcomeCode(tx: Tx, studentId: number, issuedById: number | null) {
  const now = new Date();
  await tx.welcomeCode.updateMany({ where: { studentId, usedAt: null, revokedAt: null }, data: { revokedAt: now } });
  const nonce = newToken(16);
  return tx.welcomeCode.create({
    data: { studentId, nonce, codeHash: hashToken(qrCode("W", nonce)), issuedById, expiresAt: new Date(now.getTime() + WELCOME_RULES.days * 86_400_000) },
  });
}

/** A new ID card; the old card's QR stops working at once (docs/QR-LOGIN.md § 10). */
export async function issueIdCard(tx: Tx, studentId: number, issuedById: number | null) {
  const settings = await getSettings();
  const enrolments = await tx.enrolment.findMany({ where: { studentId, status: { in: ["ACTIVE", "ON_HOLD"] } }, select: { batch: { select: { endDate: true } } } });
  const validUntil = idCardValidUntil(todayIso(settings.timezone), Number(settings.id_card_months) || 12, enrolments.map((e) => (e.batch?.endDate ? isoDate(e.batch.endDate) : null)));
  await tx.idCard.updateMany({ where: { studentId, revokedAt: null }, data: { revokedAt: new Date() } });
  const nonce = newToken(16);
  return tx.idCard.create({ data: { studentId, nonce, codeHash: hashToken(qrCode("I", nonce)), validUntil: new Date(`${validUntil}T00:00:00Z`), issuedById } });
}

/** The newest welcome code with its state, and its link while it can still be used. */
export async function currentWelcome(studentId: number) {
  const row = await db.welcomeCode.findFirst({ where: { studentId }, orderBy: { createdAt: "desc" } });
  if (!row) return null;
  const state = welcomeCheck(row, new Date());
  return { row, state, url: state === "ok" ? await qrUrl("W", row.nonce) : null };
}

/** The student's card in use, with its link. */
export async function currentIdCard(studentId: number) {
  const row = await db.idCard.findFirst({ where: { studentId, revokedAt: null }, orderBy: { createdAt: "desc" } });
  return row ? { row, url: await qrUrl("I", row.nonce) } : null;
}

const FILE_TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".pdf": "application/pdf" };

/** A private file as a response: never cached, never sniffed, opened inline. */
export async function privateFileResponse(url: string | null | undefined, downloadName?: string | null): Promise<Response> {
  const file = resolveUpload(url);
  const type = file && FILE_TYPES[path.extname(file).toLowerCase()];
  if (!file || !type || !url?.startsWith("/uploads/private/")) return new Response("Not found", { status: 404 });
  try {
    const info = await stat(file);
    if (!info.isFile()) return new Response("Not found", { status: 404 });
    const body = await readFile(file);
    const name = (downloadName ?? path.basename(file)).replace(/[^\w.\- ]/g, "_");
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": type,
        "Content-Length": String(info.size),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `inline; filename="${name}"`,
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
