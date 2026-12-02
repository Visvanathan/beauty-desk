import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRightIcon, ArrowRightStartOnRectangleIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { clientLogout } from "@/modules/clients/login-actions";
import { BrandStyle } from "@/components/brand-style";
import { Wordmark } from "@/components/wordmark";
import { DevicesList } from "@/components/qr/devices-list";

/**
 * The parlour client's home in the portal (docs/ARCHITECTURE.md § Three logins). Bookings,
 * bills, packages and loyalty arrive with the parlour (Phase 13); today it holds the account
 * and its devices.
 */
export async function ClientHome({ clientId, sessionId }: { clientId: number; sessionId: number }) {
  const [client, settings] = await Promise.all([db.client.findUnique({ where: { id: clientId }, select: { name: true, phone: true, blockedAt: true } }), getSettings()]);
  if (!client || client.blockedAt) redirect("/login?as=client");
  const first = client.name.split(" ")[0];

  return (
    <main className="min-h-screen bg-surface text-ink">
      <BrandStyle settings={settings} />
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5">
          <Link href="/">
            <Wordmark name={settings.academy_name} logo={settings.logo} caption="My account" />
          </Link>
          <form action={clientLogout}>
            <button className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-primary">
              <ArrowRightStartOnRectangleIcon className="h-5 w-5" /> Sign out
            </button>
          </form>
        </div>
      </header>
      <section className="mx-auto max-w-3xl px-5 py-10">
        <p className="text-[10px] font-bold tracking-[.2em] text-primary">YOUR PARLOUR ACCOUNT</p>
        <h1 className="mt-3 font-[family-name:var(--font-cormorant)] text-5xl text-secondary">Hello, {first}.</h1>
        <p className="mt-2 text-sm text-muted">Signed in with {client.phone}.</p>

        <div className="mt-8 border border-line bg-card p-8">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-accent text-primary">
            <SparklesIcon className="h-6 w-6" />
          </span>
          <h2 className="mt-5 text-xl font-semibold text-secondary">Your bookings will show here</h2>
          <p className="mt-2 max-w-lg text-sm leading-6 text-muted">Appointments, bills, packages and offers appear here as you visit us. To book now, call or WhatsApp us.</p>
          <a href={settings.mobile ? `tel:${settings.mobile}` : "/contact"} className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white">
            Contact us <ArrowRightIcon className="h-4 w-4" />
          </a>
        </div>

        <div className="mt-8">
          <DevicesList kind="CLIENT" userId={clientId} currentSessionId={sessionId} timezone={settings.timezone} />
        </div>
      </section>
    </main>
  );
}
