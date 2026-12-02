"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { startQrLogin } from "@/modules/qr/actions";
import { QR_LOGIN, type Audience, type QrStatus } from "@/modules/qr/login-rules";

type Answer = { id: number; status: QrStatus; scannedByName?: string; matchNumber?: number };
type Shown = { id: number; svg: string; link: string };

const TONES = {
  admin: { title: "text-gray-950", muted: "text-gray-500", frame: "ring-1 ring-gray-950/10 bg-white", button: "bg-primary-600 text-white hover:bg-primary-500", accent: "text-primary-600", error: "text-red-700" },
  public: { title: "text-secondary", muted: "text-muted", frame: "border border-line bg-white", button: "bg-primary text-white", accent: "text-primary", error: "text-red-700" },
} as const;

/**
 * The computer's half of QR sign-in (docs/QR-LOGIN.md § 4.2): shows a code that changes every
 * 30 seconds, polls its status, shows who scanned it (and the number, for staff), and collects
 * the session once the phone approves. Stops making codes after 5 minutes without a scan.
 */
export function QrLoginPanel({ audience, next, place, tone = "public", showLink = false }: { audience: Audience; next?: string; place: string; tone?: keyof typeof TONES; showLink?: boolean }) {
  const t = TONES[tone];
  const [shown, setShown] = useState<Shown | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [idle, setIdle] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cycle, setCycle] = useState(0);
  const tracked = useRef<number | null>(null);
  const consuming = useRef(false);
  const statusRef = useRef<QrStatus>("PENDING");
  useEffect(() => {
    statusRef.current = answer?.status ?? "PENDING";
  }, [answer]);

  const status = answer?.status ?? "PENDING";
  const waiting = status === "PENDING" && !idle && !error;

  const fetchCode = useCallback(async () => {
    const r = await startQrLogin(audience);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setError(null);
    setShown({ id: r.id, svg: r.svg, link: r.link });
    tracked.current = r.id;
    setAnswer(null);
  }, [audience]);

  // a new code now and every 30 s while nobody has scanned; stop after 5 minutes
  useEffect(() => {
    if (idle) return;
    let alive = true;
    const startedAt = Date.now();
    const first = setTimeout(() => void fetchCode(), 0);
    const rotate = setInterval(() => {
      if (!alive) return;
      if (Date.now() - startedAt >= QR_LOGIN.idleSeconds * 1000) {
        setIdle(true);
        return;
      }
      if (statusRef.current === "PENDING" || statusRef.current === "EXPIRED") void fetchCode();
    }, QR_LOGIN.rotateSeconds * 1000);
    return () => {
      alive = false;
      clearTimeout(first);
      clearInterval(rotate);
    };
  }, [fetchCode, idle, cycle]);

  // poll the tracked request
  useEffect(() => {
    if (idle || !shown) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const id = tracked.current;
      if (!id || !alive) return;
      try {
        const res = await fetch(`/api/qr/login/${id}`, { cache: "no-store" });
        if (res.ok) {
          const a = (await res.json()) as Answer;
          if (!alive) return;
          if (a.id !== tracked.current) tracked.current = a.id; // an older code was scanned just before it changed
          setAnswer(a);
          if (a.status === "APPROVED" && !consuming.current) {
            consuming.current = true;
            const done = await fetch(`/api/qr/login/${a.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ next }) });
            const body = (await done.json().catch(() => ({}))) as { redirect?: string; error?: string };
            if (done.ok && body.redirect) {
              window.location.assign(body.redirect);
              return;
            }
            consuming.current = false;
            setError(body.error ?? "Couldn't finish signing in. Try again.");
            return;
          }
          if (a.status === "DENIED" || a.status === "CONSUMED" || (a.status === "EXPIRED" && a.scannedByName)) return;
        }
      } catch {
        // offline for a moment: keep trying
      }
      if (alive) timer = setTimeout(tick, document.hidden ? QR_LOGIN.pollHiddenMs : QR_LOGIN.pollMs);
    };
    timer = setTimeout(tick, QR_LOGIN.pollMs);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [shown, idle, next]);

  const again = () => {
    consuming.current = false;
    setError(null);
    setAnswer(null);
    setIdle(false);
    setCycle((c) => c + 1);
  };

  const scanned = status === "SCANNED" || status === "APPROVED";
  const stopped = status === "DENIED" || (status === "EXPIRED" && !!answer?.scannedByName);

  return (
    <div className="flex flex-col items-center text-center" data-qr-status={status}>
      <div className={`relative grid size-60 place-items-center rounded-2xl p-3 ${t.frame}`}>
        {shown && waiting ? (
          <div
            key={shown.id}
            className="size-full animate-[qrfade_.4s_ease-out] [&>svg]:size-full"
            data-link={showLink ? shown.link : undefined}
            aria-label="Sign-in QR code"
            role="img"
            dangerouslySetInnerHTML={{ __html: shown.svg }}
          />
        ) : scanned ? (
          <div className="px-4">
            {answer?.matchNumber ? (
              <>
                <p className={`text-sm ${t.muted}`}>Pick this number on your phone</p>
                <p className={`mt-2 text-7xl font-bold tabular-nums tracking-tight ${t.accent}`}>{answer.matchNumber}</p>
              </>
            ) : (
              <p className={`text-5xl ${t.accent}`} aria-hidden>
                ✓
              </p>
            )}
          </div>
        ) : (
          <button type="button" onClick={again} className={`rounded-full px-5 py-2.5 text-sm font-semibold ${t.button}`}>
            Show QR again
          </button>
        )}
      </div>

      <div className="mt-5 min-h-16" aria-live="polite">
        {error ? (
          <p role="alert" className={`text-sm ${t.error}`}>
            {error}{" "}
            <button type="button" onClick={again} className={`font-semibold underline ${t.accent}`}>
              Try again
            </button>
          </p>
        ) : status === "APPROVED" ? (
          <p className={`text-sm font-semibold ${t.title}`}>Approved. Signing you in…</p>
        ) : status === "SCANNED" ? (
          <p className={`text-sm ${t.title}`}>
            Scanned by <strong>{answer?.scannedByName ?? "your phone"}</strong>. Approve on your phone.
          </p>
        ) : stopped ? (
          <p className={`text-sm ${t.title}`}>{status === "DENIED" ? "The sign-in was stopped on the phone." : "The sign-in timed out."} Show a new code to try again.</p>
        ) : idle ? (
          <p className={`text-sm ${t.muted}`}>The code was paused because nobody scanned it.</p>
        ) : (
          <>
            <p className={`text-sm font-semibold ${t.title}`}>Scan with your phone camera</p>
            <ol className={`mt-2 space-y-0.5 text-[13px] leading-5 ${t.muted}`}>
              <li>1. Open the camera on the phone where you&apos;re signed in to the {place}.</li>
              <li>2. Point it at this code.</li>
              <li>3. Tap Approve.</li>
            </ol>
          </>
        )}
        {showLink && shown && waiting && (
          <a href={shown.link} target="_blank" rel="noreferrer" className={`mt-3 block break-all font-mono text-[11px] ${t.muted}`}>
            {shown.link}
          </a>
        )}
      </div>
      <style>{`@keyframes qrfade{from{opacity:0}to{opacity:1}}`}</style>
    </div>
  );
}
