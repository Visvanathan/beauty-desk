"use client";

import { useState } from "react";
import { QrLoginPanel } from "@/components/qr/qr-login-panel";
import { LoginForm } from "./login-form";

/** Staff sign-in: scan the QR with your phone (default), or email and password. */
export function StaffSignIn({ next, qr, password, showLink }: { next?: string; qr: boolean; password: "on" | "owners"; showLink: boolean }) {
  const [mode, setMode] = useState<"qr" | "password">(qr ? "qr" : "password");
  // a phone arriving from a scanned code signs in with its password, never by QR
  const fromScan = !!next?.startsWith("/q/");
  if (!qr || fromScan) return <LoginForm next={next} />;

  return (
    <div>
      <div className="mb-8 grid grid-cols-2 rounded-lg bg-gray-100 p-1 text-sm font-semibold" role="tablist">
        {(["qr", "password"] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={mode === m ? "rounded-md bg-white py-2 text-gray-950 shadow-sm" : "py-2 text-gray-500 hover:text-gray-700"}>
            {m === "qr" ? "Scan QR" : password === "on" ? "Email & password" : "Owner sign-in"}
          </button>
        ))}
      </div>
      {mode === "qr" ? (
        <QrLoginPanel audience="STAFF" next={next} place="admin panel" tone="admin" showLink={showLink} />
      ) : (
        <>
          {password === "owners" && <p className="mb-6 text-sm text-gray-500">Staff sign in by QR. Only Owners can use a password here.</p>}
          <LoginForm next={next} />
        </>
      )}
    </div>
  );
}
