"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowsPointingOutIcon } from "@heroicons/react/24/outline";

type Live = {
  state: "open" | "closed" | "not_open" | "cancelled";
  expected: number;
  present: number;
  code: { svg: string; link: string; nextIn: number } | null;
  recent: { name: string; status: string; at: string; method: string }[];
};

/**
 * The trainer's class screen (docs/QR-LOGIN.md § 8.1): the class QR that changes every 15 seconds,
 * "14 of 18 present" and the names filling in. Made for a projector or TV: Full screen hides the rest.
 * Polls every 3 seconds and fetches a new code the moment the old window ends.
 */
export function ClassScreen({ sessionId, title, subtitle, showLink = false }: { sessionId: number; title: string; subtitle: string; showLink?: boolean }) {
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const lastCount = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      let wait = 3000;
      try {
        const res = await fetch(`/api/attendance/session/${sessionId}`, { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as Live;
          if (!alive) return;
          setLive(data);
          setError(null);
          if (data.code) wait = Math.min(wait, Math.max(250, data.code.nextIn + 150));
          // keep the register list below in step with new marks
          if (lastCount.current !== null && lastCount.current !== data.present) router.refresh();
          lastCount.current = data.present;
          if (data.state !== "open") wait = 10000;
        } else setError(res.status === 401 ? "Signed out. Sign in again to show the class QR." : "Couldn't load the class.");
      } catch {
        setError("No connection. Retrying…");
      }
      if (alive) timer = setTimeout(tick, wait);
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [sessionId, router]);

  const full = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void box.current?.requestFullscreen?.();
  };

  if (!live) return <div className="rounded-xl bg-white p-8 text-sm text-gray-500 shadow-sm ring-1 ring-gray-950/5">{error ?? "Loading the class QR…"}</div>;
  if (live.state !== "open") return null;

  return (
    <div ref={box} className="relative overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-950/5 [&:fullscreen]:flex [&:fullscreen]:items-center [&:fullscreen]:rounded-none">
      <div className="grid w-full gap-8 p-6 md:grid-cols-[minmax(0,26rem)_1fr] md:p-8">
        <div>
          <p className="text-xs font-bold tracking-[.18em] text-primary-600">SCAN TO MARK ATTENDANCE</p>
          <h2 className="mt-1 text-xl font-bold text-gray-950">{title}</h2>
          <p className="text-sm text-gray-500">{subtitle}</p>
          <div className="mt-4 aspect-square w-full max-w-[26rem] rounded-2xl bg-white p-3 ring-1 ring-gray-950/10 [&_svg]:h-full [&_svg]:w-full" aria-label="Class QR code" dangerouslySetInnerHTML={{ __html: live.code?.svg ?? "" }} />
          <p className="mt-3 text-sm text-gray-500">Open the phone camera and point it at the code. It changes every 15 seconds.</p>
          {showLink && live.code && (
            <a href={live.code.link} target="_blank" rel="noreferrer" className="mt-2 block truncate font-mono text-xs text-primary-600">{live.code.link}</a>
          )}
        </div>
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-4">
            <p className="text-5xl font-bold tabular-nums text-gray-950">
              {live.present}
              <span className="text-2xl font-semibold text-gray-400"> of {live.expected}</span>
            </p>
            <button type="button" onClick={full} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ring-1 ring-gray-950/10 hover:bg-gray-50">
              <ArrowsPointingOutIcon className="size-5" aria-hidden /> Full screen
            </button>
          </div>
          <p className="text-sm text-gray-500">present</p>
          <ul className="mt-5 grid max-h-[28rem] gap-x-6 gap-y-2 overflow-y-auto sm:grid-cols-2" aria-live="polite">
            {live.recent.map((r, i) => (
              <li key={`${r.name}-${i}`} className="flex items-center justify-between gap-3 border-b border-gray-100 pb-2 text-base">
                <span className="truncate font-medium text-gray-900">{r.name}</span>
                <span className={r.status === "LATE" ? "text-sm text-amber-700" : "text-sm text-gray-500"}>{r.status === "LATE" ? "Late " : ""}{r.at}</span>
              </li>
            ))}
          </ul>
          {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
        </div>
      </div>
    </div>
  );
}
