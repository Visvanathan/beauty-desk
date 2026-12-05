import "server-only";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { can, type StaffWithRole } from "@/modules/team/access";

/** Unrevoked tokens of the staff this viewer may manage: their own, or everyone's with team.edit. */
export function visibleTokens(viewer: StaffWithRole): Prisma.OAuthTokenWhereInput {
  return { revokedAt: null, ...(!can(viewer, "team.edit") && { staffId: viewer.id }) };
}

export type Connection = { staffId: number; staff: string; clientId: string; app: string; since: Date; last: Date };

/** One row per staff member + app that can still reach the academy: a live access token or an unexpired refresh token. */
export async function connections(viewer: StaffWithRole): Promise<Connection[]> {
  const now = new Date();
  const tokens = await db.oAuthToken.findMany({
    where: { ...visibleTokens(viewer), OR: [{ accessExpiresAt: { gt: now } }, { refreshExpiresAt: { gt: now } }] },
    include: { client: { select: { name: true } }, staff: { select: { name: true } } },
  });
  const rows = new Map<string, Connection>();
  for (const t of tokens) {
    const key = `${t.staffId}|${t.clientId}`;
    const last = t.lastUsedAt && t.lastUsedAt > t.createdAt ? t.lastUsedAt : t.createdAt;
    const row = rows.get(key);
    if (!row) rows.set(key, { staffId: t.staffId, staff: t.staff.name, clientId: t.clientId, app: t.client.name, since: t.createdAt, last });
    else {
      if (t.createdAt < row.since) row.since = t.createdAt;
      if (last > row.last) row.last = last;
    }
  }
  // a refreshed connection's first token is revoked, so look up when the app was first approved
  for (const row of rows.values()) {
    const first = await db.oAuthToken.findFirst({ where: { staffId: row.staffId, clientId: row.clientId }, orderBy: { createdAt: "asc" }, select: { createdAt: true } });
    if (first && first.createdAt < row.since) row.since = first.createdAt;
  }
  return [...rows.values()].sort((a, b) => b.last.getTime() - a.last.getTime());
}

/**
 * Claude and ChatGPT connect from their own servers, so the link only works when it is
 * public HTTPS on the standard port, not localhost or a .test site.
 */
export function isPublicLink(link: string): boolean {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || (url.port && url.port !== "443")) return false;
  const host = url.hostname;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return !/^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
  if (host.startsWith("[")) return false;
  return host.includes(".") && !/\.(test|local|localhost|internal)$/.test(host);
}
