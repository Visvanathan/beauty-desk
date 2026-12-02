/**
 * The rotating class (C) and staff check-in (S) QR codes (docs/QR-LOGIN.md § 8.2). They are signed,
 * never stored:
 *   C.<classSessionId>.<window>.<signature>      window = floor(unixSeconds / 15)
 *   S.<branchId>.<window>.<signature>            the kiosk's staff check-in screen
 *   S.<branchId>.P.<signature>                   the printed branch poster (permanent; location checked)
 *   signature = base64url(HMAC-SHA256(HKDF(AUTH_SECRET, purpose), "C|id|window"))[0..16]
 * The server accepts the current window and the one before it, so a code is at most 30 seconds old.
 * Server side only (uses the secret). Unit tested.
 */
import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";

export const CODE_SECONDS = 15;
export type SignedKind = "C" | "S";

const keys = new Map<string, Buffer>();
function keyFor(kind: SignedKind, secret: string): Buffer {
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  const id = `${kind}:${secret}`;
  let key = keys.get(id);
  if (!key) {
    key = Buffer.from(hkdfSync("sha256", secret, "", kind === "C" ? "class-qr" : "staff-qr", 32));
    keys.set(id, key);
  }
  return key;
}

const sign = (kind: SignedKind, id: number, window: string, secret: string) => createHmac("sha256", keyFor(kind, secret)).update(`${kind}|${id}|${window}`).digest("base64url").slice(0, 16);

export const windowOf = (now: Date | number) => Math.floor((typeof now === "number" ? now : now.getTime()) / 1000 / CODE_SECONDS);

/** The code for this moment. `poster` makes the permanent staff check-in code. */
export function signedCode(kind: SignedKind, id: number, now: Date | number, { poster = false, secret = process.env.AUTH_SECRET ?? "" } = {}): string {
  const window = poster ? "P" : String(windowOf(now));
  return `${kind}.${id}.${window}.${sign(kind, id, window, secret)}`;
}

const PATTERN = /^([CS])\.(\d{1,9})\.(\d{1,12}|P)\.([A-Za-z0-9_-]{16})$/;

export const isSignedCode = (code: string) => PATTERN.test(code);

export type CodeCheck = { ok: true; kind: SignedKind; id: number; poster: boolean } | { ok: false; reason: "invalid" | "stale" };

/** Check a scanned code: the signature, then that its window is the current one or the one before. */
export function checkSignedCode(code: string, now: Date | number, secret = process.env.AUTH_SECRET ?? ""): CodeCheck {
  const m = PATTERN.exec(code);
  if (!m) return { ok: false, reason: "invalid" };
  const kind = m[1] as SignedKind;
  const id = Number(m[2]);
  const window = m[3];
  if (window === "P" && kind !== "S") return { ok: false, reason: "invalid" };
  const want = Buffer.from(sign(kind, id, window, secret));
  const got = Buffer.from(m[4]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, reason: "invalid" };
  if (window === "P") return { ok: true, kind, id, poster: true };
  const age = windowOf(now) - Number(window);
  return age === 0 || age === 1 ? { ok: true, kind, id, poster: false } : { ok: false, reason: "stale" };
}
