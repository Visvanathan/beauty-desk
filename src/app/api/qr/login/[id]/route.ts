import type { NextRequest } from "next/server";
import { consumeLoginRequest, pollLoginRequest } from "@/modules/qr/login";

/**
 * QR sign-in, computer side (docs/QR-LOGIN.md § 4.6). Only the browser holding the bd_qr cookie
 * the request was made with gets an answer; everyone else gets 404.
 *   GET   status: { id, status, scannedByName?, matchNumber? }
 *   POST  collect the session once APPROVED: { redirect }
 */
const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/qr/login/[id]">) {
  const id = parseId((await ctx.params).id);
  const answer = id ? await pollLoginRequest(id) : null;
  if (!answer) return Response.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
  return Response.json(answer, { headers: NO_STORE });
}

export async function POST(req: NextRequest, ctx: RouteContext<"/api/qr/login/[id]">) {
  const id = parseId((await ctx.params).id);
  if (!id) return Response.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
  const body = (await req.json().catch(() => ({}))) as { next?: unknown };
  const result = await consumeLoginRequest(id, typeof body.next === "string" ? body.next.slice(0, 300) : null);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status, headers: NO_STORE });
  return Response.json({ redirect: result.redirect }, { headers: NO_STORE });
}
