import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { refreshVideo } from "@/modules/video/service";

/**
 * Bunny Stream encoding webhook: in the library's settings set the webhook URL to
 * {APP_URL}/api/webhooks/video?secret=VIDEO_WEBHOOK_SECRET. Bunny posts { VideoGuid, Status };
 * the status is read back from Bunny rather than trusted from the body. The admin page and the
 * schedule also poll videos still processing, so a missed webhook only delays READY.
 */
export async function POST(req: Request) {
  const secret = process.env.VIDEO_WEBHOOK_SECRET?.trim();
  const given = new URL(req.url).searchParams.get("secret") ?? "";
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) return new Response("Forbidden", { status: 403 });
  let body: { VideoGuid?: string };
  try {
    body = await req.json();
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  if (!body.VideoGuid) return new Response("ok");
  const video = await db.video.findFirst({ where: { provider: "bunny", providerId: body.VideoGuid }, select: { id: true } });
  if (video) await refreshVideo(video.id);
  return new Response("ok");
}
