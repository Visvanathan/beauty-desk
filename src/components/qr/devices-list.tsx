import { listSessions } from "@/lib/auth/session";
import { signOutDevice } from "@/modules/qr/actions";
import type { Audience } from "@/modules/qr/login-rules";

const METHOD: Record<string, string> = {
  QR: "QR from your phone",
  OTP: "Phone code",
  PASSWORD: "Password",
  WELCOME: "Welcome QR",
  KIOSK_PIN: "Kiosk",
  APP: "Staff app",
};

const TONES = {
  admin: { card: "rounded-xl bg-white p-6 shadow-sm ring-1 ring-gray-950/5", title: "text-base font-semibold text-gray-950", muted: "text-gray-500", row: "border-gray-950/5", link: "text-primary-600" },
  public: { card: "rounded-3xl border border-line bg-card p-6", title: "text-lg font-semibold text-secondary", muted: "text-muted", row: "border-line", link: "text-primary" },
} as const;

/** "My devices" (docs/QR-LOGIN.md § 13): every signed-in device, how it signed in, last seen; sign out one or all others. */
export async function DevicesList({ kind, userId, currentSessionId, timezone, tone = "public" }: { kind: Audience; userId: number; currentSessionId: number; timezone: string; tone?: keyof typeof TONES }) {
  const t = TONES[tone];
  const sessions = await listSessions(kind, userId);
  const when = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: timezone });
  const others = sessions.filter((s) => s.id !== currentSessionId).length;

  return (
    <section className={t.card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={t.title}>My devices</h2>
        {others > 0 && (
          <form action={signOutDevice.bind(null, kind, "others")}>
            <button className={`text-sm font-semibold ${t.link} hover:underline`}>Sign out everywhere else</button>
          </form>
        )}
      </div>
      <ul className="mt-4">
        {sessions.map((s) => (
          <li key={s.id} className={`flex items-center justify-between gap-4 border-t py-3 first:border-t-0 ${t.row}`}>
            <div className="min-w-0 text-sm">
              <p className="font-medium">
                {s.deviceLabel ?? "Browser"}
                {s.id === currentSessionId && <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800">This device</span>}
              </p>
              <p className={`mt-0.5 text-xs ${t.muted}`}>
                {METHOD[s.method] ?? s.method} · signed in {when(s.createdAt)} · last seen {when(s.lastSeenAt)}
                {s.ip ? ` · ${s.ip}` : ""}
              </p>
            </div>
            {s.id !== currentSessionId && (
              <form action={signOutDevice.bind(null, kind, s.id)}>
                <button className={`shrink-0 text-sm font-semibold ${t.link} hover:underline`}>Sign out</button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
