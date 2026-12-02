"use client";

import { useEffect, useState } from "react";

type Code = { svg: string; link: string; nextIn: number };

/**
 * The rotating staff check-in QR for a kiosk in Staff mode (docs/QR-LOGIN.md § 9). Polls the
 * branch's signed code and swaps it the moment the current 30-second window ends.
 */
export function StaffCodeScreen() {
  const [code, setCode] = useState<Code | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      let wait = 5000;
      try {
        const res = await fetch("/api/attendance/staff-code", { cache: "no-store" });
        if (!res.ok) throw new Error(res.status === 403 ? "This kiosk isn't allowed to show a staff code." : "Couldn't load the code.");
        const data = (await res.json()) as Code;
        if (!alive) return;
        setCode(data);
        setError(null);
        wait = Math.max(500, data.nextIn + 200);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Couldn't load the code.");
      }
      if (alive) timer = setTimeout(tick, wait);
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  return (
    <section className="rounded-3xl bg-white p-8 text-center shadow-sm ring-1 ring-gray-950/5">
      <p className="text-sm font-bold tracking-[.18em] text-primary-600">STAFF CHECK-IN</p>
      <div className="mx-auto mt-4 aspect-square w-full max-w-md rounded-2xl bg-white p-4 ring-1 ring-gray-950/10 [&_svg]:h-full [&_svg]:w-full" aria-label="Staff check-in QR code" dangerouslySetInnerHTML={{ __html: code?.svg ?? "" }} />
      <p className="mt-4 text-lg text-gray-600">Open the admin panel on your phone and scan this code.</p>
      <p className="mt-1 text-sm text-gray-500">It changes every 30 seconds. Scan again when you leave.</p>
      {error && <p className="mt-3 text-sm font-medium text-red-700">{error}</p>}
    </section>
  );
}
