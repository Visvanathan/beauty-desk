import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { hashToken, newToken } from "@/lib/auth/tokens";
import { can } from "@/modules/team/access";

/**
 * OAuth 2.1 for the AI assistant (/mcp/academy), copied from the E-Commerce project: Claude or
 * ChatGPT register themselves (dynamic client registration), a staff member signs in and approves on /admin/oauth/authorize,
 * and the app swaps the code (PKCE S256) for a 1-hour access token and a 30-day refresh token.
 * Only active staff whose role has "AI assistant" (ai.view).
 */

export const MCP_PATH = "/mcp/academy";
export const AUTHORIZE_PATH = "/admin/oauth/authorize";
export const SCOPE = "mcp:use";
export const AI_PERMISSION = "ai.view" as const;

const CODE_MINUTES = 10;
const ACCESS_SECONDS = 3600;
const REFRESH_DAYS = 30;

/**
 * Only Claude, ChatGPT and AI apps on the staff member's own computer may register.
 * Add more origins with AI_ASSISTANT_REDIRECT_ORIGINS="https://example.com,https://other.app".
 */
const REDIRECT_ORIGINS = ["https://claude.ai", "https://claude.com", "https://chatgpt.com"];
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

export function redirectAllowed(uri: string): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.hash) return false;
  if (url.protocol === "http:" && LOCAL_HOSTS.includes(url.hostname)) return true;
  const extra = (process.env.AI_ASSISTANT_REDIRECT_ORIGINS ?? "").split(",").map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean);
  return [...REDIRECT_ORIGINS, ...extra].includes(url.origin);
}

/** The site's public origin as the caller sees it (works behind Vercel / a reverse proxy). */
export function publicOrigin(h: Headers): string {
  const host = h.get("x-forwarded-host")?.split(",")[0].trim() || h.get("host");
  if (!host) return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() || (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

export function protectedResourceMetadata(origin: string) {
  return {
    resource: origin + MCP_PATH,
    authorization_servers: [origin],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "Academy Assistant",
  };
}

export function authorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: origin + AUTHORIZE_PATH,
    token_endpoint: origin + "/oauth/token",
    registration_endpoint: origin + "/oauth/register",
    revocation_endpoint: origin + "/oauth/revoke",
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [SCOPE],
  };
}

/** CORS for the endpoints AI apps call (browser-based MCP clients need it; bearer tokens, no cookies). */
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version",
};

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { ...CORS, "Cache-Control": "no-store", ...headers } });
}

export function oauthError(error: string, description: string, status = 400) {
  return json({ error, error_description: description }, status);
}

/** Read an OAuth request body: form-encoded (the standard) or JSON. */
export async function readParams(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get("content-type") ?? "";
  const out: Record<string, string> = {};
  try {
    if (type.includes("application/json")) {
      const body = (await request.json()) as Record<string, unknown>;
      for (const [k, v] of Object.entries(body ?? {})) if (typeof v === "string") out[k] = v;
    } else {
      new URLSearchParams(await request.text()).forEach((v, k) => (out[k] = v));
    }
  } catch {
    /* empty or malformed body: the caller reports the missing fields */
  }
  // client_id may also come in HTTP Basic auth
  const basic = request.headers.get("authorization")?.match(/^Basic\s+(.+)$/i)?.[1];
  if (basic && !out.client_id) {
    const id = Buffer.from(basic, "base64").toString("utf8").split(":")[0];
    if (id) out.client_id = decodeURIComponent(id);
  }
  return out;
}

// ───────── Clients ─────────

type Registered = { client: Awaited<ReturnType<typeof db.oAuthClient.create>> } | { error: string; description: string };

export async function registerClient(input: { client_name?: unknown; redirect_uris?: unknown }): Promise<Registered> {
  const uris = Array.isArray(input.redirect_uris) ? input.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  if (!uris.length) return { error: "invalid_redirect_uri", description: "Give at least one redirect URI." };
  const bad = uris.find((u) => !redirectAllowed(u) || u.length > 1000);
  if (bad) return { error: "invalid_redirect_uri", description: `This redirect URI is not allowed: ${bad}` };

  const name = (typeof input.client_name === "string" && input.client_name.trim().slice(0, 191)) || "AI app";
  const client = await db.oAuthClient.create({ data: { id: newToken(24), name, redirectUris: uris } });
  return { client };
}

export async function findClient(id: string | undefined | null) {
  if (!id || id.length > 64) return null;
  return db.oAuthClient.findUnique({ where: { id } });
}

export function clientRedirects(client: { redirectUris: unknown }): string[] {
  return Array.isArray(client.redirectUris) ? (client.redirectUris as string[]) : [];
}

// ───────── Authorization codes ─────────

export async function issueCode(input: { clientId: string; staffId: number; redirectUri: string; codeChallenge: string }) {
  const code = newToken();
  await db.oAuthCode.create({
    data: { ...input, codeHash: hashToken(code), expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) },
  });
  return code;
}

function pkceMatches(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  const a = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** An active staff member who may still use the AI assistant, or null. */
async function allowedStaff(staffId: number) {
  const staff = await db.staff.findUnique({ where: { id: staffId }, include: { role: true } });
  return staff?.isActive && can(staff, AI_PERMISSION) ? staff : null;
}

async function issueTokens(clientId: string, staffId: number) {
  const access = newToken();
  const refresh = newToken();
  const now = Date.now();
  await db.oAuthToken.create({
    data: {
      clientId,
      staffId,
      accessHash: hashToken(access),
      accessExpiresAt: new Date(now + ACCESS_SECONDS * 1000),
      refreshHash: hashToken(refresh),
      refreshExpiresAt: new Date(now + REFRESH_DAYS * 86_400_000),
    },
  });
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: refresh, scope: SCOPE };
}

type TokenResult = { tokens: Awaited<ReturnType<typeof issueTokens>> } | { error: string; description: string };

export async function exchangeCode(p: Record<string, string>): Promise<TokenResult> {
  if (!p.code || !p.code_verifier || !p.client_id) return { error: "invalid_request", description: "code, code_verifier and client_id are required." };
  const row = await db.oAuthCode.findUnique({ where: { codeHash: hashToken(p.code) } });
  // single use: delete it whatever happens next
  if (row) await db.oAuthCode.delete({ where: { id: row.id } }).catch(() => null);
  if (!row || row.expiresAt < new Date()) return { error: "invalid_grant", description: "The code is invalid or has expired. Connect again." };
  if (row.clientId !== p.client_id) return { error: "invalid_grant", description: "The code was issued to another app." };
  if (p.redirect_uri && p.redirect_uri !== row.redirectUri) return { error: "invalid_grant", description: "redirect_uri does not match." };
  if (!pkceMatches(p.code_verifier, row.codeChallenge)) return { error: "invalid_grant", description: "PKCE check failed." };
  if (!(await allowedStaff(row.staffId))) return { error: "invalid_grant", description: "This staff member can no longer use the AI assistant." };
  return { tokens: await issueTokens(row.clientId, row.staffId) };
}

export async function refreshTokens(p: Record<string, string>): Promise<TokenResult> {
  if (!p.refresh_token) return { error: "invalid_request", description: "refresh_token is required." };
  const row = await db.oAuthToken.findUnique({ where: { refreshHash: hashToken(p.refresh_token) } });
  if (!row || row.revokedAt || row.refreshExpiresAt < new Date()) return { error: "invalid_grant", description: "The refresh token is invalid or has expired. Connect again." };
  if (p.client_id && p.client_id !== row.clientId) return { error: "invalid_grant", description: "The token was issued to another app." };
  if (!(await allowedStaff(row.staffId))) return { error: "invalid_grant", description: "This staff member can no longer use the AI assistant." };
  // rotate: the old pair stops working
  const { count } = await db.oAuthToken.updateMany({ where: { id: row.id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (!count) return { error: "invalid_grant", description: "The refresh token was already used." };
  return { tokens: await issueTokens(row.clientId, row.staffId) };
}

/** RFC 7009: revoke by access or refresh token. Always succeeds from the caller's view. */
export async function revokeToken(token: string | undefined) {
  if (!token) return;
  const hash = hashToken(token);
  await db.oAuthToken.updateMany({ where: { OR: [{ accessHash: hash }, { refreshHash: hash }], revokedAt: null }, data: { revokedAt: new Date() } });
}

// ───────── Bearer check for /mcp/academy ─────────

/**
 * The staff member behind a bearer token: "invalid" (401, sign in again) or "forbidden" (403),
 * checked on every request, so switching someone off or removing the permission cuts every app at once.
 */
export async function staffForBearer(authorization: string | null) {
  const token = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return { status: "missing" } as const;
  const row = await db.oAuthToken.findUnique({
    where: { accessHash: hashToken(token) },
    include: { staff: { include: { role: true, branches: { select: { branchId: true } } } } },
  });
  if (!row || row.revokedAt || row.accessExpiresAt < new Date()) return { status: "invalid" } as const;
  if (!row.staff.isActive || !can(row.staff, AI_PERMISSION)) return { status: "forbidden" } as const;

  // note when the app was last used, at most every 5 minutes
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 300_000) {
    await db.oAuthToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => null);
  }
  return { status: "ok", staff: { ...row.staff, sessionId: 0 } } as const;
}

/** The caller's IP for rate limits (the proxy's last hop, as for sign-in). */
export function clientIp(request: Request): string {
  const hops = (request.headers.get("x-forwarded-for") ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  return (hops.at(-1) || request.headers.get("x-real-ip") || "local").slice(0, 45);
}
