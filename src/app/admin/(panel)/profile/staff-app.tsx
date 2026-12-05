"use client";

import { useEffect, useState, useTransition } from "react";
import { DevicePhoneMobileIcon } from "@heroicons/react/24/outline";
import { newPairingCode } from "@/modules/mobile/admin-actions";
import { Button, Card, cx } from "@/components/ui";

/** "Get a code" → a one-time code to type into the staff app, with a 2-minute countdown. */
export function StaffAppCard({ site }: { site: string }) {
  const [pair, setPair] = useState<{ code: string; expiresAt: string } | null>(null);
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

  const live = pair && left > 0;
  return (
    <Card icon={DevicePhoneMobileIcon} title="Staff app" description="Today's classes, attendance, follow-ups and appointments on your phone. Pair it with a one-time code; no password is typed on the phone.">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-600">
        <li>Open the staff app and choose <span className="font-semibold text-gray-950">Pair with a code</span>.</li>
        <li>Website: <span className="font-mono text-gray-950">{site}</span></li>
        <li>Type the code below. It works once, for 2 minutes.</li>
      </ol>
      {pair && (
        <div className="mt-4 rounded-xl bg-gray-50 px-4 py-5 text-center ring-1 ring-gray-950/5">
          <p className={cx("font-mono text-3xl font-bold tracking-[.2em] text-gray-950 tabular-nums", !live && "opacity-30")}>{pair.code}</p>
          <p className="mt-2 text-xs text-gray-500 tabular-nums">{live ? `Expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Expired. Get a new code."}</p>
        </div>
      )}
      <div className="mt-4">
        <Button type="button" variant={pair ? "secondary" : "primary"} disabled={pending} onClick={() => start(async () => setPair(await newPairingCode()))}>
          {pending ? "Getting a code…" : pair ? "New code" : "Get a code"}
        </Button>
      </div>
      <p className="mt-3 text-xs text-gray-500">A paired phone shows under My devices as “Staff app”. Sign it out there if the phone is lost.</p>
    </Card>
  );
}
