import "server-only";
import { randomInt } from "node:crypto";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/auth/tokens";

/**
 * Pairing the staff app: Admin → Profile → Staff app shows a one-time code for 2 minutes; the
 * app posts it to /api/app/pair and gets a bearer token. The app never handles a password.
 */
export const PAIRING_SECONDS = 120;

/** No 0/O, 1/I/L: easy to read off a screen and type on a phone. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** "K7QM-2XPA" → "K7QM2XPA" (spaces, dashes and case don't matter). */
export const normaliseCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function formatCode(code: string) {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** A new code for this staff member; any older unused code stops working. Returns the plain code once. */
export async function createPairingCode(staffId: number) {
  const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  const expiresAt = new Date(Date.now() + PAIRING_SECONDS * 1000);
  await db.$transaction([
    db.appPairingCode.deleteMany({ where: { staffId, usedAt: null } }),
    db.appPairingCode.create({ data: { staffId, codeHash: hashToken(code), expiresAt } }),
  ]);
  return { code: formatCode(code), expiresAt };
}

/** Use up a code and return its staff member, or null when it's unknown, expired or used. */
export async function consumePairingCode(code: string) {
  const codeHash = hashToken(normaliseCode(code));
  const now = new Date();
  // only one caller can set usedAt, so a code can't be used twice
  const { count } = await db.appPairingCode.updateMany({ where: { codeHash, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
  if (!count) return null;
  const row = await db.appPairingCode.findUnique({ where: { codeHash }, include: { staff: { include: { role: true, branches: { select: { branchId: true } } } } } });
  return row?.staff ?? null;
}
