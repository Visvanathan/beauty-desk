"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircleIcon, ExclamationCircleIcon, MapPinIcon } from "@heroicons/react/24/outline";
import { scanClassCode, scanStaffCode } from "@/modules/attendance/actions";

type Result = { ok: true; title: string; detail: string; status?: string } | { ok: false; message: string; signIn?: boolean; needLocation?: boolean };

function where(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  });
}

/**
 * The phone's half of class attendance (C) and staff check-in (S): marks as soon as the page opens
 * (docs/QR-LOGIN.md § 8.3, § 9). When the branch asks for location, the phone shares it on a tap.
 */
export function AttendanceScan({ code, kind, askLocation = false }: { code: string; kind: "C" | "S"; askLocation?: boolean }) {
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(true);

  const run = useCallback(
    async (withLocation: boolean) => {
      setBusy(true);
      const loc = withLocation ? await where() : null;
      if (withLocation && !loc) {
        setResult({ ok: false, message: "Location is blocked on this phone. Allow it for this site in the browser settings, then try again.", needLocation: true });
        setBusy(false);
        return;
      }
      try {
        const r = kind === "C" ? await scanClassCode(code, loc?.lat, loc?.lng) : await scanStaffCode(code, loc?.lat, loc?.lng);
        setResult(r);
      } catch {
        setResult({ ok: false, message: "Couldn't reach the academy. Check the internet and scan again." });
      }
      setBusy(false);
    },
    [code, kind],
  );

  useEffect(() => {
    const t = setTimeout(() => void run(askLocation), 0);
    return () => clearTimeout(t);
  }, [run, askLocation]);

  const label = kind === "C" ? "CLASS ATTENDANCE" : "STAFF CHECK-IN";
  if (busy || !result) {
    return (
      <>
        <p className="text-xs font-bold tracking-[.18em] text-primary">{label}</p>
        <p className="mt-4 text-sm text-muted" role="status">{kind === "C" ? "Marking your attendance…" : "Checking you in…"}</p>
      </>
    );
  }
  if (result.ok) {
    return (
      <div className="text-center" role="status">
        <CheckCircleIcon className="mx-auto size-20 text-green-600" aria-hidden />
        <h1 className="mt-3 text-2xl font-semibold text-secondary">{result.title}</h1>
        <p className="mt-2 text-sm text-muted">{result.detail}</p>
      </div>
    );
  }
  return (
    <div role="alert">
      <p className="text-xs font-bold tracking-[.18em] text-primary">{label}</p>
      <div className="mt-4 flex items-start gap-3">
        <ExclamationCircleIcon className="size-7 shrink-0 text-red-600" aria-hidden />
        <p className="text-base font-medium text-secondary">{result.message}</p>
      </div>
      {result.needLocation && (
        <button type="button" onClick={() => void run(true)} className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white">
          <MapPinIcon className="size-5" aria-hidden /> Share location and try again
        </button>
      )}
      {result.signIn && (
        <Link href={kind === "C" ? "/login" : "/admin/login"} className="mt-6 inline-flex rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white">
          Sign in on this phone
        </Link>
      )}
    </div>
  );
}
