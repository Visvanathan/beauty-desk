import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Local file storage. Files live in <project>/storage/uploads (or the folder in UPLOAD_DIR) and
 * are served by the /uploads/[...path] route (files in /public added after build are not served).
 * On a host with a read-only bundle, set UPLOAD_DIR to a mounted persistent volume; a serverless
 * filesystem loses the files on the next deploy. Swap this module for S3 later without touching callers.
 */
const configuredRoot = process.env.UPLOAD_DIR?.trim();
export const UPLOAD_ROOT = configuredRoot
  ? path.resolve(process.cwd(), configuredRoot)
  : path.join(process.cwd(), "storage", "uploads");
export const UPLOAD_URL_PREFIX = "/uploads/";

/** Vercel's filesystem is read-only except /tmp, which is wiped; warn rather than fail silently. */
let warnedEphemeral = false;
function warnIfEphemeral() {
  if (warnedEphemeral || !process.env.VERCEL || process.env.UPLOAD_DIR) return;
  warnedEphemeral = true;
  console.warn("[storage] Running on Vercel without UPLOAD_DIR: uploads will not survive a deploy. Mount a volume or use object storage.");
}

export const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

export const DOCUMENT_TYPES: Record<string, string> = {
  ...IMAGE_TYPES,
  "application/pdf": "pdf",
  "image/svg+xml": "svg",
};

export class UploadError extends Error {}

/** A real, non-empty file from a form field (browsers send an empty File for untouched inputs). */
export function isFile(value: FormDataEntryValue | null): value is File {
  return typeof value === "object" && value !== null && "arrayBuffer" in value && value.size > 0;
}

/**
 * Save an uploaded file and return its public URL (e.g. /uploads/products/ab12….jpg).
 * Throws UploadError with a friendly message when the type or size is not allowed.
 */
export async function saveUpload(
  file: File,
  folder: string,
  { types = IMAGE_TYPES, maxMb = 5 }: { types?: Record<string, string>; maxMb?: number } = {},
): Promise<string> {
  const ext = types[file.type];
  if (!ext) throw new UploadError(`“${file.name}” is not an allowed file type.`);
  if (file.size > maxMb * 1024 * 1024) throw new UploadError(`“${file.name}” is larger than ${maxMb} MB.`);

  const bytes = Buffer.from(await file.arrayBuffer());
  if (!looksLike(ext, bytes)) throw new UploadError(`“${file.name}” is not a real ${ext.toUpperCase()} file.`);

  warnIfEphemeral();
  const safeFolder = folder.replace(/[^a-z0-9/_-]/gi, "").replace(/^\/+|\/+$/g, "");
  const dir = path.join(UPLOAD_ROOT, safeFolder);
  await mkdir(dir, { recursive: true });

  const name = `${randomUUID()}.${ext}`;
  await writeFile(path.join(dir, name), bytes);
  return `${UPLOAD_URL_PREFIX}${safeFolder}/${name}`;
}

/**
 * Check the first bytes, not just the browser's Content-Type. SVG is text and is only used for
 * staff-made brand images, so it has no binary signature; every other type must match.
 */
function looksLike(ext: string, b: Buffer): boolean {
  const text = (from: number, to: number) => b.subarray(from, to).toString("ascii");
  switch (ext) {
    case "jpg":
      return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case "png":
      return text(0, 8) === "\x89PNG\r\n\x1a\n";
    case "gif":
      return text(0, 6) === "GIF87a" || text(0, 6) === "GIF89a";
    case "webp":
      return text(0, 4) === "RIFF" && text(8, 12) === "WEBP";
    case "pdf":
      return text(0, 5) === "%PDF-";
    default:
      return true;
  }
}

/** Files people may upload as student documents: photos and PDFs, never SVG (it can carry scripts). */
export const PRIVATE_DOCUMENT_TYPES: Record<string, string> = { ...IMAGE_TYPES, "application/pdf": "pdf" };

/** Save bytes we made ourselves (e.g. a drawn signature) and return the URL, like saveUpload. */
export async function saveBytes(bytes: Buffer, folder: string, ext: string): Promise<string> {
  warnIfEphemeral();
  const safeFolder = folder.replace(/[^a-z0-9/_-]/gi, "").replace(/^\/+|\/+$/g, "");
  const dir = path.join(UPLOAD_ROOT, safeFolder);
  await mkdir(dir, { recursive: true });
  const name = `${randomUUID()}.${ext.replace(/[^a-z0-9]/gi, "")}`;
  await writeFile(path.join(dir, name), bytes);
  return `${UPLOAD_URL_PREFIX}${safeFolder}/${name}`;
}

/** Delete a file we stored earlier. URLs that are not ours (e.g. demo photos) are ignored. */
export async function deleteUpload(url: string | null | undefined): Promise<void> {
  const file = resolveUpload(url);
  if (file) await unlink(file).catch(() => {});
}

/** Map an /uploads/… URL to a path inside UPLOAD_ROOT, or null if it points elsewhere. */
export function resolveUpload(url: string | null | undefined): string | null {
  if (!url?.startsWith(UPLOAD_URL_PREFIX)) return null;
  const full = path.resolve(UPLOAD_ROOT, url.slice(UPLOAD_URL_PREFIX.length));
  return full.startsWith(UPLOAD_ROOT + path.sep) ? full : null;
}
