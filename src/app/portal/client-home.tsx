import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRightIcon, CalendarDaysIcon, GiftIcon, ReceiptPercentIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { clientLogout } from "@/modules/clients/login-actions";
import { DevicesList } from "@/components/account/devices-list";
import { PortalShell } from "./portal-shell";

const COMING = [
  { icon: CalendarDaysIcon, title: "Appointments", text: "Upcoming and past visits" },
  { icon: ReceiptPercentIcon, title: "Bills", text: "Every bill, ready to download" },
  { icon: GiftIcon, title: "Packages & offers", text: "Your packages and rewards" },
];

/**
 * The parlour client's home in the portal (docs/ARCHITECTURE.md § Three logins). Bookings,
 * bills, packages and loyalty arrive with the parlour (Phase 13); today it holds the account
 * and its devices.
 */
export async function ClientHome({ clientId, sessionId }: { clientId: number; sessionId: number }) {
  const [client, settings] = await Promise.all([db.client.findUnique({ where: { id: clientId }, select: { name: true, phone: true, blockedAt: true } }), getSettings()]);
  if (!client || client.blockedAt) redirect("/login?as=client");
  const first = client.name.split(" ")[0];
  const contact = settings.whatsapp ? `https://wa.me/${settings.whatsapp}` : settings.mobile ? `tel:${settings.mobile}` : "/contact";

  return (
    <PortalShell settings={settings} caption="My account" logout={clientLogout}>
      <p className="text-sm font-medium text-muted">Welcome back,</p>
      <h1 className="mt-1 font-serif text-5xl font-semibold text-secondary">{first}</h1>
      <p className="mt-2 text-sm text-muted">Logged in with {client.phone}</p>

      <div className="mt-8 flex flex-col justify-between gap-6 rounded-3xl bg-secondary p-8 text-on-dark sm:flex-row sm:items-center">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-white">Book your next visit</h2>
          <p className="mt-2 text-sm text-on-dark-muted">Message us with the service and a time that suits you. We&apos;ll confirm your slot.</p>
        </div>
        <a href={contact} className="inline-flex shrink-0 items-center gap-2 rounded-full bg-card px-6 py-3.5 text-sm font-semibold text-secondary">Book now <ArrowRightIcon className="size-4" /></a>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {COMING.map((c) => (
          <div key={c.title} className="rounded-3xl border border-line bg-card p-6">
            <span className="grid size-11 place-items-center rounded-2xl bg-accent text-primary"><c.icon className="size-5" /></span>
            <p className="mt-4 font-semibold text-secondary">{c.title}</p>
            <p className="text-sm text-muted">{c.text}</p>
            <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-muted">Coming soon</p>
          </div>
        ))}
      </div>

      <p className="mt-6 text-sm text-muted">Looking for prices? <Link href="/services" className="font-semibold text-primary hover:underline">See our services</Link></p>

      <div className="mt-10 max-w-3xl">
        <DevicesList kind="CLIENT" userId={clientId} currentSessionId={sessionId} timezone={settings.timezone} />
      </div>
    </PortalShell>
  );
}
