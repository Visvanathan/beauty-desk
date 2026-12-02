/** Receipt verify codes. Server side only (uses the secret). Unit tested. */
import { createHmac } from "node:crypto";

/**
 * The code in a receipt's verify QR: "R" + 22 base64url characters of HMAC(AUTH_SECRET, nonce).
 * Only the nonce and the code's SHA-256 are stored (like ID cards), so a receipt can be printed
 * again while a database copy without the secret can't make working verify links.
 */
export function receiptCode(nonce: string, secret = process.env.AUTH_SECRET ?? ""): string {
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  return "R" + createHmac("sha256", secret).update(`receipt:${nonce}`).digest("base64url").slice(0, 22);
}

export const isReceiptCode = (code: string) => /^R[A-Za-z0-9_-]{22}$/.test(code);
