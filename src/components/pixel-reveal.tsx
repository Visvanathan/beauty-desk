"use client";

import { useEffect, useRef } from "react";

const CELL = 10; // block size in image pixels

/**
 * Draws an image block by block, in random order, as its <footer> scrolls into view:
 * nothing when the footer top reaches the bottom of the screen, the whole image once the footer is fully shown.
 * Scrolling back up hides the blocks again. With reduced motion the image is shown whole.
 */
export function PixelReveal({ src, alt, width, height, className }: { src: string; alt: string; width: number; height: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const cols = Math.ceil(width / CELL);
    const rows = Math.ceil(height / CELL);
    const order = Array.from({ length: cols * rows }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const img = new Image();
    let drawn = 0;
    let frame = 0;

    const cell = (k: number, show: boolean) => {
      const x = (order[k] % cols) * CELL;
      const y = Math.floor(order[k] / cols) * CELL;
      if (show) ctx.drawImage(img, x, y, CELL, CELL, x, y, CELL, CELL);
      else ctx.clearRect(x, y, CELL, CELL);
    };

    const update = () => {
      frame = 0;
      const footer = canvas.closest("footer") ?? canvas;
      const rect = footer.getBoundingClientRect();
      const span = Math.min(rect.height, window.innerHeight);
      const progress = Math.max(0, Math.min(1, (window.innerHeight - rect.top) / span));
      const target = Math.round(progress * order.length);
      while (drawn < target) cell(drawn++, true);
      while (drawn > target) cell(--drawn, false);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };

    img.onload = () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        ctx.drawImage(img, 0, 0);
        return;
      }
      update();
      window.addEventListener("scroll", schedule, { passive: true });
      window.addEventListener("resize", schedule);
    };
    img.src = src;

    return () => {
      img.onload = null;
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [src, width, height]);

  return <canvas ref={ref} width={width} height={height} role="img" aria-label={alt} className={className} style={{ aspectRatio: `${width} / ${height}` }} />;
}
