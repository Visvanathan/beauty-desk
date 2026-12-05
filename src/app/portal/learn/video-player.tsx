"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowsPointingOutIcon } from "@heroicons/react/24/outline";

type Props = {
  enrolmentId: number | null;
  lessonId: number;
  playback: { kind: "file" | "embed"; url: string };
  startAt: number;
  /** name and last 4 digits of the phone, drawn over the video and moving */
  watermark: string;
  /** previews and staff: no beacons */
  track?: boolean;
};

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

/** The player announces where it is (for timestamped notes) and seeks when a note asks it to. */
export const VIDEO_TIME = "bd:video-time";
export const VIDEO_SEEK = "bd:video-seek";
const announce = (sec: number) => window.dispatchEvent(new CustomEvent(VIDEO_TIME, { detail: sec }));
const BEACON_MS = 15_000;

/**
 * The lesson player (docs/modules/02-online-learning.md § 4): speed, resume, keyboard shortcuts,
 * full screen with the watermark kept on top, progress beacons every 15 seconds and one video at a
 * time (another device starting a video pauses this one). Right-click and download are off; this
 * deters casual copying, it can't stop screen recording.
 */
export function VideoPlayer({ enrolmentId, lessonId, playback, startAt, watermark, track = true }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const state = useRef({ position: startAt, duration: 0, playing: false, lastBeacon: 0, started: false });
  const [speed, setSpeed] = useState(1);
  const [pos, setPos] = useState({ top: 12, left: 10 });
  const [notice, setNotice] = useState<string | null>(null);
  const [percent, setPercent] = useState<number | null>(null);

  const beacon = useCallback(
    async (started = false) => {
      if (!track || !enrolmentId) return;
      const s = state.current;
      const now = Date.now();
      const delta = (s.playing || started) && s.lastBeacon ? Math.round((now - s.lastBeacon) / 1000) : 0;
      s.lastBeacon = now;
      try {
        const res = await fetch("/api/video/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enrolmentId, lessonId, position: Math.floor(s.position), duration: Math.floor(s.duration), playing: s.playing, started, delta }),
          keepalive: true,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { percent?: number; pause?: boolean; completed?: boolean };
        if (typeof data.percent === "number") setPercent(data.percent);
        if (data.pause) {
          video.current?.pause();
          frame.current?.contentWindow?.postMessage(JSON.stringify({ context: "player.js", version: "0.0.11", method: "pause" }), "*");
          setNotice("Paused: a video started on another device. Only one video plays at a time.");
        }
      } catch {
        // offline for a moment: the next beacon catches up
      }
    },
    [enrolmentId, lessonId, track],
  );

  // the watermark moves every few seconds
  useEffect(() => {
    const t = setInterval(() => setPos({ top: 5 + Math.random() * 80, left: 5 + Math.random() * 65 }), 7000);
    return () => clearInterval(t);
  }, []);

  // beacons while playing, and once when leaving the page
  useEffect(() => {
    const t = setInterval(() => state.current.playing && beacon(), BEACON_MS);
    const leave = () => beacon();
    window.addEventListener("pagehide", leave);
    return () => {
      clearInterval(t);
      window.removeEventListener("pagehide", leave);
    };
  }, [beacon]);

  // Bunny's embed speaks the player.js protocol: subscribe to time and play / pause events
  useEffect(() => {
    if (playback.kind !== "embed") return;
    const send = (method: string, value?: string) => frame.current?.contentWindow?.postMessage(JSON.stringify({ context: "player.js", version: "0.0.11", method, value }), "*");
    const onMessage = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow) return;
      let msg: { context?: string; event?: string; value?: { seconds?: number; duration?: number } };
      try {
        msg = typeof ev.data === "string" ? JSON.parse(ev.data) : ev.data;
      } catch {
        return;
      }
      if (msg?.context !== "player.js") return;
      const s = state.current;
      if (msg.event === "ready") ["timeupdate", "play", "pause", "ended"].forEach((e) => send("addEventListener", e));
      if (msg.event === "timeupdate" && msg.value) {
        s.position = Number(msg.value.seconds) || 0;
        s.duration = Number(msg.value.duration) || s.duration;
        announce(s.position);
      }
      if (msg.event === "play") {
        s.playing = true;
        setNotice(null);
        beacon(true);
      }
      if (msg.event === "pause" || msg.event === "ended") {
        s.playing = false;
        beacon();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [playback.kind, beacon]);

  // a timestamped note was tapped: jump there and play
  useEffect(() => {
    const on = (e: Event) => {
      const sec = Math.max(0, Number((e as CustomEvent<number>).detail) || 0);
      if (video.current) {
        video.current.currentTime = sec;
        video.current.play().catch(() => {});
      } else {
        const post = (method: string, value?: number) => frame.current?.contentWindow?.postMessage(JSON.stringify({ context: "player.js", version: "0.0.11", method, value }), "*");
        post("setCurrentTime", sec);
        post("play");
      }
      wrap.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    window.addEventListener(VIDEO_SEEK, on);
    return () => window.removeEventListener(VIDEO_SEEK, on);
  }, []);

  const fullscreen = () => {
    const el = wrap.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else el.requestFullscreen?.().catch(() => {});
  };

  const onKey = (e: React.KeyboardEvent) => {
    const v = video.current;
    if (!v) return;
    if (e.key === " " || e.key === "k") {
      e.preventDefault();
      if (v.paused) v.play().catch(() => {});
      else v.pause();
    } else if (e.key === "ArrowRight" || e.key === "l") {
      v.currentTime = Math.min(v.duration || Infinity, v.currentTime + 10);
    } else if (e.key === "ArrowLeft" || e.key === "j") {
      v.currentTime = Math.max(0, v.currentTime - 10);
    } else if (e.key === "f") {
      fullscreen();
    }
  };

  return (
    <div>
      <div
        ref={wrap}
        tabIndex={0}
        onKeyDown={onKey}
        onContextMenu={(e) => e.preventDefault()}
        className="relative aspect-video w-full select-none overflow-hidden rounded-2xl bg-black outline-none focus-visible:ring-4 focus-visible:ring-primary/30 [&:fullscreen]:rounded-none"
      >
        {playback.kind === "file" ? (
          <video
            ref={video}
            src={playback.url}
            controls
            playsInline
            preload="metadata"
            disablePictureInPicture
            controlsList="nodownload nofullscreen noremoteplayback"
            className="size-full"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              state.current.duration = v.duration || 0;
              if (startAt > 5 && startAt < v.duration - 5) v.currentTime = startAt;
              v.playbackRate = speed;
            }}
            onTimeUpdate={(e) => {
              state.current.position = e.currentTarget.currentTime;
              announce(state.current.position);
            }}
            onPlay={() => {
              state.current.playing = true;
              setNotice(null);
              beacon(true);
            }}
            onPause={() => {
              state.current.playing = false;
              beacon();
            }}
            onEnded={() => {
              state.current.playing = false;
              beacon();
            }}
          />
        ) : (
          <iframe ref={frame} src={playback.url} title="Lesson video" className="size-full border-0" allow="autoplay; encrypted-media" loading="lazy" />
        )}
        <span
          aria-hidden
          className="pointer-events-none absolute z-10 whitespace-nowrap rounded px-2 py-1 font-mono text-xs font-semibold text-white/45 transition-all duration-[1500ms] [text-shadow:0_1px_2px_rgba(0,0,0,.6)] sm:text-sm"
          style={{ top: `${pos.top}%`, left: `${pos.left}%` }}
        >
          {watermark}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {playback.kind === "file" && (
          <div className="flex overflow-hidden rounded-full border border-line bg-card" role="group" aria-label="Speed">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSpeed(s);
                  if (video.current) video.current.playbackRate = s;
                }}
                className={s === speed ? "bg-primary px-3 py-1.5 font-semibold text-white" : "px-3 py-1.5 text-muted hover:text-secondary"}
              >
                {s}×
              </button>
            ))}
          </div>
        )}
        <button type="button" onClick={fullscreen} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-muted hover:text-secondary">
          <ArrowsPointingOutIcon className="size-4" /> Full screen
        </button>
        {percent !== null && track && <span className="ml-auto text-xs text-muted">{percent}% watched{percent >= 90 ? " · complete" : ""}</span>}
      </div>
      {notice && <p role="status" className="mt-3 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800">{notice}</p>}
      {playback.kind === "file" && <p className="mt-2 hidden text-xs text-muted sm:block">Keys: space play / pause · ← → 10 seconds · F full screen</p>}
    </div>
  );
}
