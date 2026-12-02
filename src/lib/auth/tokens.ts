import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";

/** A random URL-safe token (sent to the browser/app). */
export function newToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** SHA-256 hex of a token. Only this is stored in the database. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

let dummyHash: string | undefined;

export async function verifyPassword(password: string, hash: string | null | undefined): Promise<boolean> {
  if (hash) return bcrypt.compare(password, hash);
  // Compare against a dummy hash when there is no user, so timing does not reveal which emails exist.
  dummyHash ??= await bcrypt.hash("no-user", 12);
  await bcrypt.compare(password, dummyHash);
  return false;
}

/** A readable random password, e.g. for the first admin. */
export function randomPassword(length = 14): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
  const bytes = randomBytes(length);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}
