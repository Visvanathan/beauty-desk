"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUturnLeftIcon, PencilIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { saveMarkup } from "@/modules/learning/admin-actions";
import { Button } from "@/components/ui";

const COLOURS = ["#e11d48", "#facc15", "#22c55e", "#ffffff", "#111827"];
const MAX_SIDE = 2000;

/**
 * Draw on a submitted photo (docs/modules/02-online-learning.md § 8): circle the blending line,
 * arrow the brow. Pen colour and size, undo and clear; saved as a JPEG beside the original.
 */
export function MarkupEditor({ submissionId, index, src, hasMarkup }: { submissionId: number; index: number; src: string; hasMarkup: boolean }) {
  const [open, setOpen] = useState(false);
  const [colour, setColour] = useState(COLOURS[0]);
  const [size, setSize] = useState(6);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const image = useRef<HTMLImageElement | null>(null);
  const history = useRef<ImageData[]>([]);
  const drawing = useRef<{ x: number; y: number } | null>(null);

  const ctx = () => canvas.current?.getContext("2d") ?? null;

  const reset = useCallback(() => {
    const c = canvas.current;
    const img = image.current;
    const g = ctx();
    if (!c || !img || !g) return;
    g.drawImage(img, 0, 0, c.width, c.height);
    history.current = [];
  }, []);

  useEffect(() => {
    if (!open) return;
    const img = new Image();
    img.onload = () => {
      const c = canvas.current;
      if (!c) return;
      const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      image.current = img;
      reset();
    };
    img.src = src;
  }, [open, src, reset]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };
  // the pen is sized against the picture, so it looks the same on a phone and a desktop
  const lineWidth = () => (size / 1000) * Math.max(canvas.current?.width ?? 1000, canvas.current?.height ?? 1000);

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = ctx();
    const c = canvas.current;
    if (!g || !c) return;
    c.setPointerCapture(e.pointerId);
    history.current = [...history.current.slice(-19), g.getImageData(0, 0, c.width, c.height)];
    drawing.current = point(e);
    g.beginPath();
    g.arc(drawing.current.x, drawing.current.y, lineWidth() / 2, 0, Math.PI * 2);
    g.fillStyle = colour;
    g.fill();
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = ctx();
    if (!g || !drawing.current) return;
    const p = point(e);
    g.strokeStyle = colour;
    g.lineWidth = lineWidth();
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    g.moveTo(drawing.current.x, drawing.current.y);
    g.lineTo(p.x, p.y);
    g.stroke();
    drawing.current = p;
  };
  const up = () => (drawing.current = null);

  const undo = () => {
    const g = ctx();
    const last = history.current.pop();
    if (g && last) g.putImageData(last, 0, 0);
  };

  const save = () => {
    const c = canvas.current;
    if (!c) return;
    setBusy(true);
    setMessage(null);
    c.toBlob(
      async (blob) => {
        if (!blob) {
          setBusy(false);
          setMessage({ ok: false, text: "Couldn't make the picture. Try again." });
          return;
        }
        const fd = new FormData();
        fd.set("file", new File([blob], "markup.jpg", { type: "image/jpeg" }));
        const r = await saveMarkup(submissionId, index, fd);
        setBusy(false);
        if (r?.ok) {
          setOpen(false);
          setMessage({ ok: true, text: r.ok });
        } else setMessage({ ok: false, text: r?.error ?? "Couldn't save." });
      },
      "image/jpeg",
      0.9,
    );
  };

  return (
    <>
      <div className="mt-1.5 flex items-center gap-3 text-xs">
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 font-semibold text-primary-600 hover:underline"><PencilIcon className="size-3.5" /> Mark up</button>
        {hasMarkup && <a href={`${src}?markup=1`} target="_blank" rel="noreferrer" className="text-gray-500 hover:underline">Your mark-up</a>}
        {message && <span className={message.ok ? "text-green-700" : "text-red-700"}>{message.text}</span>}
      </div>
      {open && (
        <div className="fixed inset-0 z-50 flex flex-col bg-gray-950/90" role="dialog" aria-modal aria-label="Mark up photo">
          <div className="flex flex-wrap items-center gap-3 bg-gray-900 px-4 py-3 text-sm text-white">
            <span className="font-semibold">Draw on the photo</span>
            <div className="flex gap-1.5" role="group" aria-label="Colour">
              {COLOURS.map((c) => (
                <button key={c} type="button" onClick={() => setColour(c)} aria-label={`Colour ${c}`} className={`size-7 rounded-full ring-2 ${colour === c ? "ring-white" : "ring-transparent"}`} style={{ background: c }} />
              ))}
            </div>
            <label className="flex items-center gap-2">Pen <input type="range" min={2} max={20} value={size} onChange={(e) => setSize(Number(e.target.value))} /></label>
            <button type="button" onClick={undo} className="inline-flex items-center gap-1 rounded-md px-2 py-1 hover:bg-white/10"><ArrowUturnLeftIcon className="size-4" /> Undo</button>
            <button type="button" onClick={reset} className="rounded-md px-2 py-1 hover:bg-white/10">Clear</button>
            <span className="ml-auto flex items-center gap-2">
              {message && !message.ok && <span className="text-red-300">{message.text}</span>}
              <Button type="button" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save mark-up"}</Button>
              <button type="button" onClick={() => setOpen(false)} className="rounded-md p-1.5 hover:bg-white/10" aria-label="Close"><XMarkIcon className="size-5" /></button>
            </span>
          </div>
          <div className="flex flex-1 items-center justify-center overflow-auto p-4">
            <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="max-h-full max-w-full touch-none cursor-crosshair bg-white shadow-2xl" />
          </div>
        </div>
      )}
    </>
  );
}
