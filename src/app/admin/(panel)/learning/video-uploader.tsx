"use client";

import { useRef, useState } from "react";
import { ArrowUpTrayIcon } from "@heroicons/react/24/outline";
import { finishVideoUpload, startVideoUpload } from "@/modules/learning/admin-actions";
import { Alert, Button } from "@/components/ui";
import { showToast } from "@/components/admin/action-modal";

const CHUNK = 4 * 1024 * 1024;

/** The video's length, read by the browser before upload (no ffprobe needed on the server). */
function readDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    const url = URL.createObjectURL(file);
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(v.duration) ? Math.round(v.duration) : 0);
    };
    v.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    v.src = url;
  });
}

/** Local driver: POST chunks in order, resuming from the offset the server reports. */
async function uploadLocal(videoId: number, file: File, onProgress: (n: number) => void) {
  let offset = 0;
  let tries = 0;
  while (offset < file.size) {
    const chunk = file.slice(offset, offset + CHUNK);
    try {
      const res = await fetch(`/api/learning/videos/${videoId}/chunk?offset=${offset}`, { method: "POST", body: chunk, headers: { "Content-Type": "application/octet-stream" } });
      const data = (await res.json()) as { received?: number; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      offset = data.received ?? offset;
      tries = 0;
      onProgress(offset / file.size);
    } catch (e) {
      if (++tries > 5) throw e;
      await new Promise((r) => setTimeout(r, 1500 * tries));
    }
  }
}

/** Bunny: the tus protocol, straight from the browser to Bunny with the signed headers. */
async function uploadTus(tus: { endpoint: string; headers: Record<string, string> }, file: File, onProgress: (n: number) => void) {
  const b64 = (s: string) => btoa(unescape(encodeURIComponent(s)));
  const create = await fetch(tus.endpoint, {
    method: "POST",
    headers: { ...tus.headers, "Tus-Resumable": "1.0.0", "Upload-Length": String(file.size), "Upload-Metadata": `filetype ${b64(file.type)},title ${b64(file.name)}` },
  });
  if (!create.ok) throw new Error(`Bunny refused the upload (${create.status})`);
  const location = new URL(create.headers.get("Location") ?? "", tus.endpoint).toString();
  let offset = 0;
  let tries = 0;
  while (offset < file.size) {
    try {
      const res = await fetch(location, {
        method: "PATCH",
        headers: { ...tus.headers, "Tus-Resumable": "1.0.0", "Upload-Offset": String(offset), "Content-Type": "application/offset+octet-stream" },
        body: file.slice(offset, offset + CHUNK * 2),
      });
      if (!res.ok) throw new Error(`Upload failed (${res.status})`);
      offset = Number(res.headers.get("Upload-Offset")) || offset + CHUNK * 2;
      tries = 0;
      onProgress(offset / file.size);
    } catch (e) {
      if (++tries > 5) throw e;
      await new Promise((r) => setTimeout(r, 1500 * tries));
      const head = await fetch(location, { method: "HEAD", headers: { ...tus.headers, "Tus-Resumable": "1.0.0" } }).catch(() => null);
      if (head?.ok) offset = Number(head.headers.get("Upload-Offset")) || offset;
    }
  }
}

export function VideoUploader({ lessonId, hasVideo }: { lessonId: number; hasVideo: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const upload = async (file: File) => {
    setError(null);
    setProgress(0);
    try {
      const durationSec = await readDuration(file);
      const start = await startVideoUpload(lessonId, { name: file.name, size: file.size, type: file.type, durationSec });
      if (start.error || !start.videoId) throw new Error(start.error ?? "Could not start the upload");
      if (start.provider === "bunny" && start.tus) await uploadTus(start.tus, file, setProgress);
      else await uploadLocal(start.videoId, file, setProgress);
      const done = await finishVideoUpload(lessonId, start.videoId);
      if (done?.error) throw new Error(done.error);
      showToast(done?.ok ?? "Uploaded");
      setProgress(null);
    } catch (e) {
      setError((e as Error).message);
      setProgress(null);
    }
  };

  return (
    <div className="space-y-3">
      {error && <Alert>{error}</Alert>}
      <input ref={input} type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      {progress !== null ? (
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full bg-primary-600 transition-all" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
          <p className="mt-1 text-sm text-gray-500">Uploading… {Math.round(progress * 100)}%. Keep this page open.</p>
        </div>
      ) : (
        <Button type="button" variant="secondary" icon={ArrowUpTrayIcon} onClick={() => input.current?.click()}>{hasVideo ? "Replace video" : "Upload video"}</Button>
      )}
      <p className="text-xs text-gray-500">MP4 (H.264) plays everywhere. Screen recording can&apos;t be fully stopped on the web; students see a moving watermark with their name and phone.</p>
    </div>
  );
}
