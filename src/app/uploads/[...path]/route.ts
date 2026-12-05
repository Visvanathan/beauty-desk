import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { resolveUpload } from "@/lib/storage";

const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
};

/**
 * Serves public uploads (course, trainer and gallery photos). Private files
 * (student documents, ID proofs) are stored under /uploads/private and are never served here.
 */
export async function GET(_req: Request, ctx: RouteContext<"/uploads/[...path]">) {
  const parts = (await ctx.params).path;
  if (parts[0] === "private") return new Response("Not found", { status: 404 });

  const file = resolveUpload(`/uploads/${parts.join("/")}`);
  const type = file && CONTENT_TYPES[path.extname(file).toLowerCase()];
  if (!file || !type) return new Response("Not found", { status: 404 });

  try {
    const info = await stat(file);
    if (!info.isFile()) return new Response("Not found", { status: 404 });
    const body = await readFile(file);
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": type,
        "Content-Length": String(info.size),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        // SVGs may contain scripts: never let them run
        ...(type === "image/svg+xml" && { "Content-Security-Policy": "script-src 'none'; sandbox" }),
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
