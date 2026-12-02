"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Sign with a finger or the mouse. The drawing is sent as a PNG data URL in a hidden input
 * named `name` (blank until something is drawn).
 */
export function SignaturePad({ name, disabled }: { name: string; disabled?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [value, setValue] = useState("");

  // match the canvas pixels to its size on screen, so lines are sharp and land under the finger
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio;
    c.height = c.offsetHeight * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111827";
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const clear = () => {
    const c = canvas.current;
    if (!c) return;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setValue("");
  };

  return (
    <div className={disabled ? "pointer-events-none opacity-40" : undefined}>
      <canvas
        ref={canvas}
        aria-label="Signature box: sign with your finger or the mouse"
        className="h-36 w-full touch-none rounded-lg bg-white ring-1 ring-inset ring-gray-950/10"
        onPointerDown={(e) => {
          drawing.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const ctx = e.currentTarget.getContext("2d")!;
          const p = point(e);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + 0.1, p.y + 0.1);
          ctx.stroke();
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const ctx = e.currentTarget.getContext("2d")!;
          const p = point(e);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }}
        onPointerUp={(e) => {
          drawing.current = false;
          setValue(e.currentTarget.toDataURL("image/png"));
        }}
        onPointerCancel={() => (drawing.current = false)}
      />
      <input type="hidden" name={name} value={disabled ? "" : value} />
      <div className="mt-1 flex justify-between text-xs text-gray-500">
        <span>{value ? "Signed" : "Sign above"}</span>
        <button type="button" onClick={clear} className="font-medium text-primary-600 hover:underline">Clear</button>
      </div>
    </div>
  );
}
