import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Video provider (docs/modules/02-online-learning.md § 4). VIDEO_PROVIDER in .env picks the driver:
 *
 *   local  (default) videos are uploaded in chunks to storage/uploads/private/videos and streamed
 *          to signed-in students by /api/video/stream with range requests. Fine for a demo or a
 *          small academy on its own server. Not for Vercel (its disk is wiped on each deploy).
 *   bunny  Bunny Stream: the admin's browser uploads straight to Bunny (tus), Bunny encodes to HLS
 *          with adaptive quality, and students get a signed embed URL that expires in minutes.
 *          BUNNY_LIBRARY_ID, BUNNY_API_KEY, BUNNY_TOKEN_KEY (Embed view token authentication key),
 *          BUNNY_CDN_HOST (vz-xxxx.b-cdn.net, for thumbnails), VIDEO_WEBHOOK_SECRET (optional).
 *
 * Screen recording can't be fully stopped on the web; the moving watermark is the deterrent.
 */

export type ProviderName = "local" | "bunny";
export type ProviderStatus = { status: "UPLOADING" | "PROCESSING" | "READY" | "FAILED"; durationSec?: number; thumbnail?: string | null };

export class VideoError extends Error {}

export function videoProvider(): ProviderName {
  return (process.env.VIDEO_PROVIDER ?? "").trim().toLowerCase() === "bunny" ? "bunny" : "local";
}

export function bunnyConfigured(): boolean {
  return Boolean(process.env.BUNNY_LIBRARY_ID?.trim() && process.env.BUNNY_API_KEY?.trim() && process.env.BUNNY_TOKEN_KEY?.trim());
}

/** Playback URLs live this long. The player asks for a new one when it reloads. */
export const PLAYBACK_TTL_SECONDS = 15 * 60;

const bunny = () => ({
  library: process.env.BUNNY_LIBRARY_ID!.trim(),
  apiKey: process.env.BUNNY_API_KEY!.trim(),
  tokenKey: process.env.BUNNY_TOKEN_KEY!.trim(),
  cdnHost: process.env.BUNNY_CDN_HOST?.trim() || null,
});

async function bunnyCall<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { library, apiKey } = bunny();
  let res: Response;
  try {
    res = await fetch(`https://video.bunnycdn.com/library/${encodeURIComponent(library)}${path}`, {
      method,
      headers: { AccessKey: apiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch (e) {
    console.error("[bunny]", path, e);
    throw new VideoError("Bunny Stream could not be reached. Try again in a minute.");
  }
  if (!res.ok) {
    console.error("[bunny]", method, path, res.status, (await res.text().catch(() => "")).slice(0, 300));
    throw new VideoError(res.status === 401 ? "Bunny rejected the API key in .env." : `Bunny said no (${res.status}).`);
  }
  return (res.status === 204 ? {} : await res.json()) as T;
}

/**
 * Bunny: make the video and the tus credentials the admin's browser uploads with.
 * The signature is sha256(library + api key + expiry + video id); the key itself never leaves the server.
 */
export async function createBunnyUpload(title: string): Promise<{ providerId: string; tus: { endpoint: string; headers: Record<string, string> } }> {
  if (!bunnyConfigured()) throw new VideoError("Bunny Stream isn't set up. Add the BUNNY_ keys in .env.");
  const { library, apiKey } = bunny();
  const created = await bunnyCall<{ guid?: string }>("POST", "/videos", { title: title.slice(0, 200) });
  if (!created.guid) throw new VideoError("Bunny didn't return a video id.");
  const expire = Math.floor(Date.now() / 1000) + 6 * 3600;
  const signature = createHash("sha256").update(`${library}${apiKey}${expire}${created.guid}`).digest("hex");
  return {
    providerId: created.guid,
    tus: {
      endpoint: "https://video.bunnycdn.com/tusupload",
      headers: { AuthorizationSignature: signature, AuthorizationExpire: String(expire), VideoId: created.guid, LibraryId: library },
    },
  };
}

/** Bunny's status codes: 0 created, 1 uploaded, 2 processing, 3 transcoding, 4 finished, 5 error, 6 upload failed. */
export function bunnyStatus(code: number): ProviderStatus["status"] {
  if (code === 4) return "READY";
  if (code === 5 || code === 6) return "FAILED";
  if (code === 0) return "UPLOADING";
  return "PROCESSING";
}

export async function getBunnyStatus(providerId: string): Promise<ProviderStatus> {
  const v = await bunnyCall<{ status?: number; length?: number; thumbnailFileName?: string }>("GET", `/videos/${encodeURIComponent(providerId)}`);
  const host = bunny().cdnHost;
  return {
    status: bunnyStatus(Number(v.status ?? 0)),
    durationSec: Math.round(Number(v.length) || 0),
    thumbnail: host && v.thumbnailFileName ? `https://${host}/${providerId}/${v.thumbnailFileName}` : null,
  };
}

export async function deleteBunnyVideo(providerId: string): Promise<void> {
  try {
    await bunnyCall("DELETE", `/videos/${encodeURIComponent(providerId)}`);
  } catch (e) {
    console.warn("[bunny] delete", providerId, (e as Error).message);
  }
}

/** The signed embed URL (Bunny's embed token: sha256(token key + video id + expiry)). */
export function bunnyEmbedUrl(providerId: string, startSec = 0): string {
  const { library, tokenKey } = bunny();
  const expires = Math.floor(Date.now() / 1000) + PLAYBACK_TTL_SECONDS;
  const token = createHash("sha256").update(`${tokenKey}${providerId}${expires}`).digest("hex");
  const q = new URLSearchParams({ token, expires: String(expires), autoplay: "false", preload: "true", responsive: "true", ...(startSec > 5 && { t: String(Math.floor(startSec)) }) });
  return `https://iframe.mediadelivery.net/embed/${encodeURIComponent(library)}/${encodeURIComponent(providerId)}?${q}`;
}

// ───────────── Local driver: signed stream URLs ─────────────

const secret = () => process.env.AUTH_SECRET ?? "";

/**
 * A stream URL for one video, tied to who asked: "s<sessionId>" (student), "t<sessionId>" (staff)
 * or "p" (a free preview, anyone). It expires in minutes and only works with the same session cookie.
 */
export function localStreamUrl(videoId: number, who: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + PLAYBACK_TTL_SECONDS;
  const sig = createHmac("sha256", secret()).update(`${videoId}.${exp}.${who}`).digest("base64url").slice(0, 32);
  return `/api/video/stream/${videoId}?exp=${exp}&who=${encodeURIComponent(who)}&sig=${sig}`;
}

export function checkStreamSignature(videoId: number, exp: string, who: string, sig: string, now = Date.now()): boolean {
  const e = Number(exp);
  if (!Number.isFinite(e) || e * 1000 < now || !/^(p|[st]\d+)$/.test(who)) return false;
  const expected = createHmac("sha256", secret()).update(`${videoId}.${e}.${who}`).digest("base64url").slice(0, 32);
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Local upload chunk size (under Vercel's and most proxies' body limits). */
export const CHUNK_BYTES = 4 * 1024 * 1024;
/** Largest local video. */
export const MAX_LOCAL_VIDEO_MB = 2048;
export const LOCAL_VIDEO_TYPES: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" };
