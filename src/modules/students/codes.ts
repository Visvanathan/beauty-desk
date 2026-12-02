/** QR codes for the welcome QR and the ID card. Server side only (uses the secret). Unit tested. */
import { createHmac } from "node:crypto";
import type { QrKind } from "./rules";

/**
 * The code printed in a QR: prefix + 22 base64url characters of HMAC(AUTH_SECRET, kind:nonce).
 * Only the nonce and the code's SHA-256 are stored, so the slip or card can be printed again,
 * while a database copy without the secret can't make a working code.
 */
export function qrCode(kind: QrKind, nonce: string, secret = process.env.AUTH_SECRET ?? ""): string {
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  return kind + createHmac("sha256", secret).update(`qr:${kind}:${nonce}`).digest("base64url").slice(0, 22);
}
