/** Receipt verify codes. Server side only (uses the secret). Unit tested. */
import { createHmac } from "node:crypto";

/**
 * The code in a receipt's verify link: "R" + 22 base64url characters of HMAC(AUTH_SECRET, nonce).
 * Only the nonce and the code's SHA-256 are stored (like ID cards), so a receipt can be printed
 * again while a database copy without the secret can't make working verify links.
 */
export function receiptCode(nonce: string, secret = process.env.AUTH_SECRET ?? ""): string {
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  return "R" + createHmac("sha256", secret).update(`receipt:${nonce}`).digest("base64url").slice(0, 22);
}

export const isReceiptCode = (code: string) => /^R[A-Za-z0-9_-]{22}$/.test(code);

/**
 * The "thank you" flag after a Razorpay payment, signed so a receipt link can't be edited to show
 * "Payment received". Only /pay/return (which has checked Razorpay's signature) can make one.
 */
export function receiptPaidToken(nonce: string, secret = process.env.AUTH_SECRET ?? ""): string {
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  return createHmac("sha256", secret).update(`receipt-paid:${nonce}`).digest("base64url").slice(0, 22);
}

export const isReceiptPaidToken = (nonce: string, token: string | string[] | undefined) =>
  typeof token === "string" && token.length === 22 && token === receiptPaidToken(nonce);
