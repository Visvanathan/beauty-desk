import "server-only";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { isoDate, todayIso } from "@/lib/dates";
import { resolveUpload } from "@/lib/storage";
import { getSettings } from "@/modules/settings/service";
import type { Prisma } from "@/generated/prisma/client";
import { idCardValidUntil } from "./rules";

type Tx = Prisma.TransactionClient | typeof db;

/** Where uploaded documents, photos and signatures of one student live. Never served by /uploads. */
export const privateFolder = (studentId: number) => `private/students/${studentId}`;

/** A new ID card row; the old card is revoked at once (docs/modules/01-academy-management.md § 6). */
export async function issueIdCard(tx: Tx, studentId: number, issuedById: number | null) {
  const settings = await getSettings();
  const enrolments = await tx.enrolment.findMany({ where: { studentId, status: { in: ["ACTIVE", "ON_HOLD"] } }, select: { batch: { select: { endDate: true } } } });
  const validUntil = idCardValidUntil(todayIso(settings.timezone), Number(settings.id_card_months) || 12, enrolments.map((e) => (e.batch?.endDate ? isoDate(e.batch.endDate) : null)));
  await tx.idCard.updateMany({ where: { studentId, revokedAt: null }, data: { revokedAt: new Date() } });
  return tx.idCard.create({ data: { studentId, validUntil: new Date(`${validUntil}T00:00:00Z`), issuedById } });
}

/** The student's card in use. */
export async function currentIdCard(studentId: number) {
  const row = await db.idCard.findFirst({ where: { studentId, revokedAt: null }, orderBy: { createdAt: "desc" } });
  return row ? { row } : null;
}

const FILE_TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".pdf": "application/pdf", ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime" };

/** A private file as a response: never cached, never sniffed, opened inline. */
export async function privateFileResponse(url: string | null | undefined, downloadName?: string | null, disposition: "inline" | "attachment" = "inline"): Promise<Response> {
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
        "Content-Disposition": `${disposition}; filename="${name}"`,
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
