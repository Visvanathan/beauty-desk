import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { db } from "@/lib/db";
import { readSession } from "@/lib/auth/session";
import { resolveUpload } from "@/lib/storage";
import { checkStreamSignature } from "@/modules/video/provider";

const TYPES: Record<string, string> = { ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime" };

/**
 * Local video driver: streams a private video with range requests (seek, resume). The URL is signed,
 * expires in minutes and is tied to the session that asked for it, so a copied link doesn't play
 * anywhere else. Free preview links ("p") work without a session.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/video/stream/[id]">) {
  const id = Number((await ctx.params).id);
  const url = new URL(req.url);
  const who = url.searchParams.get("who") ?? "";
  if (!Number.isInteger(id) || !checkStreamSignature(id, url.searchParams.get("exp") ?? "", who, url.searchParams.get("sig") ?? "")) {
    return new Response("Link expired. Reload the lesson.", { status: 403 });
  }
  if (who !== "p") {
    const session = await readSession(who.startsWith("s") ? "STUDENT" : "STAFF");
    if (!session || `${who[0]}${session.id}` !== who) return new Response("Signed out", { status: 403 });
  }
  const video = await db.video.findUnique({ where: { id }, select: { provider: true, providerId: true, status: true } });
  const file = video?.provider === "local" && video.status === "READY" ? resolveUpload(video.providerId) : null;
  const type = file && TYPES[path.extname(file).toLowerCase()];
  if (!file || !type) return new Response("Not found", { status: 404 });

  let size: number;
  try {
    size = (await stat(file)).size;
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const headers: Record<string, string> = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    let start: number;
    let end: number;
    if (!range[1]) {
      // the last N bytes
      start = Math.max(0, size - Number(range[2]));
      end = size - 1;
    } else {
      start = Number(range[1]);
      end = range[2] ? Math.min(size - 1, Number(range[2])) : Math.min(size - 1, start + 8 * 1024 * 1024 - 1);
    }
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    const stream = Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream;
    return new Response(stream, { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
  }
  const stream = Readable.toWeb(createReadStream(file)) as ReadableStream;
  return new Response(stream, { headers: { ...headers, "Content-Length": String(size) } });
}
