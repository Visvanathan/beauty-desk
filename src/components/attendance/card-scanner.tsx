"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CameraIcon, CheckCircleIcon, ExclamationCircleIcon, StopIcon } from "@heroicons/react/24/outline";
import { cx } from "@/components/ui";

export type ScanAnswer =
  | { ok: true; status: string; name: string; studentId: number; hasPhoto: boolean; detail: string }
  | { ok: false; message: string; name?: string; studentId?: number; hasPhoto?: boolean };

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (opts: { formats: string[] }) => Detector;

const STATUS_WORD: Record<string, string> = { PRESENT: "Present", LATE: "Late" };

/**
 * Scan student ID cards: a text box that a USB / Bluetooth scanner types into (it ends with Enter),
 * and the device camera where the browser can read QR codes itself (BarcodeDetector: Chrome on
 * Android, Edge, Safari 17+). The same card twice within 4 seconds is read once.
 */
export function CardScanner({ action, photoUrl, big = false }: { action: (value: string) => Promise<ScanAnswer>; /** with {id} for the student id; omit where there is no staff session (a kiosk) */ photoUrl?: string; big?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [answer, setAnswer] = useState<ScanAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState<"off" | "on" | "unsupported" | "blocked">("off");
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const last = useRef<{ value: string; at: number }>({ value: "", at: 0 });
  const clearTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const submit = useCallback(
    async (raw: string) => {
      const v = raw.trim();
      if (!v) return;
      if (last.current.value === v && Date.now() - last.current.at < 4000) return;
      last.current = { value: v, at: Date.now() };
      setBusy(true);
      try {
        const a = await action(v);
        setAnswer(a);
        if (a.ok && !big) router.refresh();
      } catch {
        setAnswer({ ok: false, message: "Couldn't reach the server. Try again." });
      }
      setBusy(false);
      setValue("");
      input.current?.focus();
      clearTimeout(clearTimer.current);
      clearTimer.current = setTimeout(() => setAnswer(null), big ? 6000 : 10000);
    },
    [action, big, router],
  );

  // camera loop
  useEffect(() => {
    if (camera !== "on") return;
    const Ctor = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    if (!Ctor) {
      const t = setTimeout(() => setCamera("unsupported"), 0);
      return () => clearTimeout(t);
    }
    let stream: MediaStream | null = null;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const detector = new Ctor({ formats: ["qr_code"] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: big ? "user" : "environment" }, audio: false });
      } catch {
        if (alive) setCamera("blocked");
        return;
      }
      if (!alive || !video.current) return stream.getTracks().forEach((t) => t.stop());
      video.current.srcObject = stream;
      await video.current.play().catch(() => {});
      const tick = async () => {
        if (!alive || !video.current) return;
        try {
          const codes = await detector.detect(video.current);
          if (codes[0]?.rawValue) await submit(codes[0].rawValue);
        } catch {
          // a frame that can't be read
        }
        timer = setTimeout(tick, 350);
      };
      void tick();
    })();
    return () => {
      alive = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camera, big, submit]);

  useEffect(() => () => clearTimeout(clearTimer.current), []);

  return (
    <div className={cx("space-y-4", big && "space-y-6")}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(value);
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <input
          ref={input}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
          autoComplete="off"
          aria-label="Scan an ID card"
          placeholder="Scan an ID card"
          className={cx("min-w-0 flex-1 rounded-lg border-0 shadow-sm ring-1 ring-gray-950/10 focus:ring-2 focus:ring-primary-600", big ? "px-4 py-3 text-lg" : "py-1.5 text-sm")}
        />
        <button disabled={busy} className={cx("rounded-lg bg-primary-600 font-semibold text-white hover:bg-primary-500 disabled:opacity-60", big ? "px-5 py-3" : "px-3 py-1.5 text-sm")}>Mark</button>
        {camera === "on" ? (
          <button type="button" onClick={() => setCamera("off")} className={cx("inline-flex items-center gap-1.5 rounded-lg font-semibold ring-1 ring-gray-950/10 hover:bg-gray-50", big ? "px-4 py-3" : "px-3 py-1.5 text-sm")}>
            <StopIcon className="size-5" aria-hidden /> Stop camera
          </button>
        ) : (
          <button type="button" onClick={() => setCamera("on")} className={cx("inline-flex items-center gap-1.5 rounded-lg font-semibold ring-1 ring-gray-950/10 hover:bg-gray-50", big ? "px-4 py-3" : "px-3 py-1.5 text-sm")}>
            <CameraIcon className="size-5" aria-hidden /> Use camera
          </button>
        )}
      </form>
      {camera === "on" && <video ref={video} muted playsInline className={cx("w-full rounded-xl bg-black object-cover", big ? "max-h-80" : "max-h-56")} />}
      {camera === "unsupported" && <p className="text-sm text-amber-700">This browser can&apos;t read QR codes from the camera. Use Chrome or Edge, or a USB scanner in the box above.</p>}
      {camera === "blocked" && <p className="text-sm text-amber-700">The camera is blocked. Allow it for this site in the browser settings.</p>}

      {answer && (
        <div role="status" className={cx("flex items-center gap-4 rounded-xl p-4 ring-1", answer.ok ? "bg-green-50 ring-green-600/20" : "bg-red-50 ring-red-600/20", big && "p-6")}>
          {answer.hasPhoto && answer.studentId && photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoUrl.replace("{id}", String(answer.studentId))} alt="" className={cx("rounded-xl object-cover", big ? "size-28" : "size-14")} />
          ) : answer.ok ? (
            <CheckCircleIcon className={cx("shrink-0 text-green-600", big ? "size-24" : "size-10")} aria-hidden />
          ) : (
            <ExclamationCircleIcon className={cx("shrink-0 text-red-600", big ? "size-24" : "size-10")} aria-hidden />
          )}
          <div className="min-w-0">
            {answer.name && <p className={cx("font-semibold text-gray-950", big ? "text-3xl" : "text-base")}>{answer.name}</p>}
            {answer.ok ? (
              <p className={cx("font-medium text-green-700", big ? "text-xl" : "text-sm")}>
                {STATUS_WORD[answer.status] ?? answer.status} · {answer.detail}
              </p>
            ) : (
              <p className={cx("font-medium text-red-700", big ? "text-xl" : "text-sm")}>{answer.message}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
