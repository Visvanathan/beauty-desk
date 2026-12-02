import "server-only";
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, open, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { resolveUpload, UPLOAD_ROOT, UPLOAD_URL_PREFIX } from "@/lib/storage";
import { createBunnyUpload, deleteBunnyVideo, getBunnyStatus, LOCAL_VIDEO_TYPES, MAX_LOCAL_VIDEO_MB, VideoError, videoProvider } from "./provider";

const FOLDER = "private/videos";

/**
 * Start a video upload. Local: an empty private file that chunks are appended to. Bunny: the video
 * at Bunny and the tus credentials for the browser.
 */
export async function startUpload(input: { title: string; sizeBytes: number; type: string; durationSec: number; staffId: number }) {
  const provider = videoProvider();
  if (provider === "bunny") {
    const up = await createBunnyUpload(input.title);
    const video = await db.video.create({ data: { provider, providerId: up.providerId, title: input.title.slice(0, 200), sizeBytes: BigInt(Math.max(0, input.sizeBytes)), durationSec: input.durationSec, createdById: input.staffId } });
    return { videoId: video.id, provider, tus: up.tus };
  }
  const ext = LOCAL_VIDEO_TYPES[input.type];
  if (!ext) throw new VideoError("Upload an MP4 or WebM video.");
  if (input.sizeBytes <= 0 || input.sizeBytes > MAX_LOCAL_VIDEO_MB * 1024 * 1024) throw new VideoError(`Videos can be up to ${MAX_LOCAL_VIDEO_MB / 1024} GB.`);
  await mkdir(path.join(UPLOAD_ROOT, FOLDER), { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  await writeFile(path.join(UPLOAD_ROOT, FOLDER, name), new Uint8Array());
  const video = await db.video.create({
    data: { provider, providerId: `${UPLOAD_URL_PREFIX}${FOLDER}/${name}`, title: input.title.slice(0, 200), sizeBytes: BigInt(input.sizeBytes), durationSec: input.durationSec, createdById: input.staffId },
  });
  return { videoId: video.id, provider, tus: null };
}

/** Is this really a video file? MP4 / MOV carry "ftyp" at byte 4, WebM starts with the EBML magic. */
async function looksLikeVideo(file: string): Promise<boolean> {
  const fh = await open(file, "r");
  try {
    const b = Buffer.alloc(12);
    await fh.read(b, 0, 12, 0);
    return b.subarray(4, 8).toString("ascii") === "ftyp" || (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3);
  } finally {
    await fh.close();
  }
}

/**
 * Local driver: append one chunk at the expected offset. A chunk at the wrong offset is refused with
 * the offset we have, so the browser can resume after a dropped connection.
 */
export async function appendChunk(videoId: number, offset: number, bytes: Uint8Array): Promise<{ received: number; done: boolean }> {
  const video = await db.video.findUnique({ where: { id: videoId } });
  if (!video || video.provider !== "local") throw new VideoError("Video not found.");
  const file = resolveUpload(video.providerId);
  if (!file) throw new VideoError("Video not found.");
  const have = (await stat(file)).size;
  if (offset !== have) return { received: have, done: false };
  const size = Number(video.sizeBytes);
  if (have + bytes.length > size) throw new VideoError("More bytes than the file's size.");
  await appendFile(file, bytes);
  const received = have + bytes.length;
  const done = received === size;
  if (done && !(await looksLikeVideo(file))) {
    await unlink(file).catch(() => {});
    await db.video.update({ where: { id: video.id }, data: { status: "FAILED", receivedBytes: BigInt(received) } });
    throw new VideoError("That file isn't a video.");
  }
  await db.video.update({ where: { id: video.id }, data: { receivedBytes: BigInt(received), ...(done && { status: "READY" }) } });
  return { received, done };
}

/** Bunny: read the status (and duration and thumbnail) back from Bunny. */
export async function refreshVideo(videoId: number) {
  const video = await db.video.findUnique({ where: { id: videoId } });
  if (!video || video.provider !== "bunny" || !video.providerId || video.status === "READY" || video.status === "FAILED") return video;
  try {
    const s = await getBunnyStatus(video.providerId);
    return db.video.update({
      where: { id: video.id },
      data: { status: s.status, ...(s.durationSec ? { durationSec: s.durationSec } : {}), ...(s.thumbnail ? { thumbnail: s.thumbnail } : {}) },
    });
  } catch (e) {
    console.warn("[video] refresh", video.id, (e as Error).message);
    return video;
  }
}

/** The browser finished the tus upload: Bunny now encodes. */
export async function markUploaded(videoId: number) {
  await db.video.updateMany({ where: { id: videoId, status: "UPLOADING", provider: "bunny" }, data: { status: "PROCESSING" } });
  return refreshVideo(videoId);
}

/** Delete a video no lesson uses any more (the file, or the video at Bunny). */
export async function deleteVideo(videoId: number) {
  const video = await db.video.findUnique({ where: { id: videoId }, include: { _count: { select: { lessons: true } } } });
  if (!video || video._count.lessons > 0) return false;
  if (video.provider === "bunny" && video.providerId) await deleteBunnyVideo(video.providerId);
  if (video.provider === "local") {
    const file = resolveUpload(video.providerId);
    if (file) await unlink(file).catch(() => {});
  }
  await db.video.delete({ where: { id: video.id } });
  return true;
}
