/**
 * QR sign-in (docs/QR-LOGIN.md § 4, Flow A): the state machine and the checks, as plain functions.
 * No database here, so every allowed and refused move is unit tested.
 */

export type Audience = "STAFF" | "STUDENT" | "CLIENT";
export type QrStatus = "PENDING" | "SCANNED" | "APPROVED" | "DENIED" | "CONSUMED" | "EXPIRED";

export const QR_LOGIN = {
  /** a fresh request lives this long… */
  pendingSeconds: 60,
  /** …and once scanned, this long from the scan (time to approve and hand over) */
  scannedSeconds: 120,
  /** the sign-in page shows a new code this often */
  rotateSeconds: 30,
  /** the page stops making codes after this long without a scan ("Show QR again") */
  idleSeconds: 300,
  /** status polling, visible tab / hidden tab */
  pollMs: 2000,
  pollHiddenMs: 5000,
  /** new requests per IP per 10 minutes (one page cycle makes 10) */
  startsPer10Min: 40,
  /** /q/<code> opens per IP per minute */
  scansPerMinute: 60,
} as const;

/** Code in the QR: "L" + 22 base64url characters (128 bits). */
export const isLoginCode = (code: string) => /^L[A-Za-z0-9_-]{22}$/.test(code);

/** Where each kind of user lands after signing in, and where it signs in. */
export const AUDIENCE = {
  STAFF: { home: "/admin", login: "/admin/login", place: "admin panel" },
  STUDENT: { home: "/portal", login: "/login", place: "student portal" },
  CLIENT: { home: "/portal", login: "/login?as=client", place: "client account" },
} as const satisfies Record<Audience, { home: string; login: string; place: string }>;

/** The status as seen now: a live status past its expiry reads as EXPIRED. */
export function effectiveStatus(row: { status: QrStatus; expiresAt: Date }, now: Date): QrStatus {
  const live = row.status === "PENDING" || row.status === "SCANNED" || row.status === "APPROVED";
  return live && row.expiresAt <= now ? "EXPIRED" : row.status;
}

export type Move = "scan" | "approve" | "deny" | "consume";

/** Status a move needs and the status it leads to. Every change in the database is a conditional update on `from`. */
export const MOVES: Record<Move, { from: QrStatus; to: QrStatus }> = {
  scan: { from: "PENDING", to: "SCANNED" },
  approve: { from: "SCANNED", to: "APPROVED" },
  deny: { from: "SCANNED", to: "DENIED" },
  consume: { from: "APPROVED", to: "CONSUMED" },
};

/** The phone session that wants to scan or decide. */
export type PhoneSession = { id: number; kind: Audience; trusted: boolean; userId: number };

export type Refusal =
  | "expired"
  | "used"
  | "wrong_kind"
  | "untrusted"
  | "taken"
  | "not_yours"
  | "inactive"
  | "network"
  | "wrong_number";

export const REFUSAL_MESSAGES: Record<Refusal, string> = {
  expired: "This code has expired. Refresh the page on the computer and scan again.",
  used: "This code was already used. Refresh the page on the computer and scan again.",
  wrong_kind: "This code is for a different sign-in. Scan it with the right account.",
  untrusted: "This phone was itself signed in by QR or at a kiosk, so it can't approve other devices. Sign in on this phone with your phone number or password first.",
  taken: "Another phone already scanned this code. Refresh the page on the computer and scan again.",
  not_yours: "This sign-in was scanned by someone else.",
  inactive: "Your account can't sign in right now. Please contact the academy.",
  network: "Staff QR sign-in is only allowed from the academy's network. Use the computer at the academy.",
  wrong_number: "That wasn't the number on the computer, so the sign-in was stopped. Refresh the page on the computer to try again.",
};

type Row = { status: QrStatus; expiresAt: Date; audience: Audience; scannedSessionId: number | null };

/**
 * Can this phone session make this move now? Returns null when allowed.
 * Only trusted sessions of the same kind may scan, and only the phone that scanned may decide.
 */
export function moveProblem(move: "scan" | "approve" | "deny", row: Row | null, phone: PhoneSession, now: Date): Refusal | null {
  if (!row) return "expired";
  const status = effectiveStatus(row, now);
  if (status === "EXPIRED") return "expired";
  if (row.audience !== phone.kind) return "wrong_kind";
  if (!phone.trusted) return "untrusted";
  if (move === "scan") {
    if (status === "PENDING") return null;
    // the same phone opening the link again is fine
    if (status === "SCANNED" && row.scannedSessionId === phone.id) return null;
    if (status === "SCANNED" || status === "APPROVED") return row.scannedSessionId === phone.id ? "used" : "taken";
    return "used";
  }
  if (status !== "SCANNED") return status === "PENDING" ? "expired" : "used";
  return row.scannedSessionId === phone.id ? null : "not_yours";
}

/** Can the computer collect its session? It needs the APPROVED request and the same browser secret it was made with. */
export function consumeProblem(row: { status: QrStatus; expiresAt: Date; browserSecretHash: string } | null, browserSecretHash: string | null, now: Date): "expired" | "used" | "not_this_browser" | "waiting" | null {
  if (!row) return "expired";
  if (!browserSecretHash || row.browserSecretHash !== browserSecretHash) return "not_this_browser";
  const status = effectiveStatus(row, now);
  if (status === "APPROVED") return null;
  if (status === "PENDING" || status === "SCANNED") return "waiting";
  return status === "EXPIRED" ? "expired" : "used";
}

/** New expiry once scanned: two minutes from the scan, never shorter than it already was. */
export function scannedExpiry(current: Date, now: Date): Date {
  const extended = new Date(now.getTime() + QR_LOGIN.scannedSeconds * 1000);
  return extended > current ? extended : current;
}

// ───────────── Number match (staff) ─────────────

/** The 2-digit number shown on the computer, 10–99. */
export function makeMatchNumber(random: () => number = Math.random): number {
  return 10 + Math.floor(random() * 90);
}

/**
 * The three numbers the phone offers: the right one and two others, in a fixed order for this
 * request (so a refresh doesn't shuffle them). `bytes` is a 32-byte HMAC of the request id (made server side).
 */
export function matchChoices(matchNumber: number, bytes: Uint8Array): number[] {
  const out = new Set<number>([matchNumber]);
  let i = 0;
  while (out.size < 3) {
    const n = 10 + (bytes[i % bytes.length] % 90);
    i++;
    if (Math.abs(n - matchNumber) >= 3 && ![...out].some((m) => Math.abs(m - n) < 3)) out.add(n);
    if (i > 200) out.add(10 + ((matchNumber + 30 * out.size) % 90));
  }
  const list = [...out];
  const shift = bytes[31] % 3;
  return [...list.slice(shift), ...list.slice(0, shift)];
}

// ───────────── Network allow-list (staff) ─────────────

/** "1.2.3.4, 10.0.0.0/24" (commas, spaces or new lines) → the entries. */
export function parseIpList(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function ipv4ToInt(ip: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip.replace(/^::ffff:/, ""));
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((p) => p > 255)) return null;
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

/** Is the IP in the list? An empty list allows every IP. Entries are exact IPs (v4 or v6) or IPv4 CIDR ranges. */
export function ipAllowed(ip: string | null, list: string[]): boolean {
  if (!list.length) return true;
  if (!ip) return false;
  const clean = ip.replace(/^::ffff:/, "");
  for (const entry of list) {
    if (!entry.includes("/")) {
      if (entry.replace(/^::ffff:/, "") === clean) return true;
      continue;
    }
    const [base, bitsText] = entry.split("/");
    const bits = Number(bitsText);
    const a = ipv4ToInt(clean);
    const b = ipv4ToInt(base);
    if (a === null || b === null || !Number.isInteger(bits) || bits < 0 || bits > 32) continue;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    if ((a & mask) >>> 0 === (b & mask) >>> 0) return true;
  }
  return false;
}

// ───────────── Status answer for the computer ─────────────

/** What the polling computer is told: never more than the status, the first name and (staff, once scanned) the number. */
export function statusAnswer(row: { id: number; status: QrStatus; expiresAt: Date; audience: Audience; scannedByName: string | null; matchNumber: number | null }, now: Date) {
  const status = effectiveStatus(row, now);
  const scanned = status === "SCANNED" || status === "APPROVED";
  return {
    id: row.id,
    status,
    ...(scanned && row.scannedByName ? { scannedByName: row.scannedByName } : {}),
    ...(status === "SCANNED" && row.audience === "STAFF" && row.matchNumber ? { matchNumber: row.matchNumber } : {}),
  };
}

/** "Priya Sharma" → "Priya S." for the computer screen. */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return parts[0] ?? "";
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

/** First 6 characters only, for logs. */
export const logCode = (code: string) => `${code.slice(0, 6)}…`;
