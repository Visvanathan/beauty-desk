/** Certificate verify codes. Server side only (uses the secret). Unit tested. */
import { createHmac } from "node:crypto";

/**
 * The code in a certificate's verify link: "C" + 22 base64url characters of HMAC(AUTH_SECRET, nonce).
 * Only the nonce and the code's SHA-256 are stored (like receipts), so a certificate can be printed
 * again while a database copy without the secret can't make working verify links.
 */
export function certificateCode(nonce: string, secret = process.env.AUTH_SECRET ?? ""): string {
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  return "C" + createHmac("sha256", secret).update(`certificate:${nonce}`).digest("base64url").slice(0, 22);
}

export const isCertificateCode = (code: string) => /^C[A-Za-z0-9_-]{22}$/.test(code);
