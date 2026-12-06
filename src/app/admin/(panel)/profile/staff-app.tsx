"use client";

import { useEffect, useState, useTransition } from "react";
import QRCode from "qrcode";
import { DevicePhoneMobileIcon } from "@heroicons/react/24/outline";
import { newPairingCode } from "@/modules/mobile/admin-actions";
import { Button, Card, cx } from "@/components/ui";

type Pair = { code: string; expiresAt: string; image: string };

/** "Show QR code" → a one-time QR (and the same code to type) for the staff app, with a 2-minute countdown. */
export function StaffAppCard({ site }: { site: string }) {
  const [pair, setPair] = useState<Pair | null>(null);
  const [failed, setFailed] = useState(false);
  const [left, setLeft] = useState(0);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!pair) return;
    const end = new Date(pair.expiresAt).getTime();
    const tick = () => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [pair]);

  const generate = () =>
    start(async () => {
      setFailed(false);
      try {
        const next = await newPairingCode();
        // drawn in the browser; the code never leaves this page except to the phone's camera
        const image = await QRCode.toDataURL(next.link, { width: 200, margin: 1, errorCorrectionLevel: "M", color: { dark: "#030712", light: "#ffffff" } });
        setPair({ code: next.code, expiresAt: next.expiresAt, image });
      } catch {
        setFailed(true);
      }
    });

  const live = pair && left > 0;
  return (
    <Card icon={DevicePhoneMobileIcon} title="Staff app" description="Today's classes, attendance, follow-ups and appointments on your phone. Sign in by scanning a QR code; no password is typed on the phone.">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-600">
        <li>Open the staff app and tap <span className="font-semibold text-gray-950">Scan QR to sign in</span>.</li>
        <li>Point the camera at the code below. It works once, for 2 minutes.</li>
        <li>
          No camera? Choose <span className="font-semibold text-gray-950">Pair with a code</span>, enter <span className="font-mono text-gray-950">{site}</span> and type the code.
        </li>
      </ol>
      {failed && <p className="mt-4 text-sm text-red-600">The QR code could not be made. Try again.</p>}
      {pair && (
        <div className="mt-4 rounded-xl bg-gray-50 px-4 py-5 text-center ring-1 ring-gray-950/5">
          <div className={cx("inline-flex rounded-2xl bg-white p-3 shadow-sm ring-1 ring-gray-950/5 transition-opacity", !live && "opacity-25")}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL drawn in the browser */}
            <img src={pair.image} alt="QR code to sign in to the staff app" width={200} height={200} />
          </div>
          <p className={cx("mt-3 font-mono text-2xl font-bold tracking-[.2em] text-gray-950 tabular-nums", !live && "opacity-30")}>{pair.code}</p>
          <p className="mt-1 text-xs text-gray-500 tabular-nums">{live ? `Expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Expired. Get a new code."}</p>
        </div>
      )}
      <div className="mt-4 flex gap-2">
        <Button type="button" variant={pair ? "secondary" : "primary"} disabled={pending} onClick={generate}>
          {pending ? "Making a code…" : pair ? "New code" : "Show QR code"}
        </Button>
        {pair && (
          <Button type="button" variant="secondary" onClick={() => setPair(null)}>
            Hide
          </Button>
        )}
      </div>
      <p className="mt-3 text-xs text-gray-500">A paired phone shows under My devices as “Staff app”. Sign it out there if the phone is lost.</p>
    </Card>
  );
}
