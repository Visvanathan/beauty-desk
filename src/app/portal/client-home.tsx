import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, formatTime, zonedIsoDate, zonedTime } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { formatPhone } from "@/modules/crm/rules";
import { clientLogout } from "@/modules/clients/login-actions";
import { APPOINTMENT_STATUS, billNumber, PAY_MODES, type PayMode } from "@/modules/parlour/rules";
import { DevicesList } from "@/components/account/devices-list";
import { PortalShell } from "./portal-shell";

/** A regular client's home in the portal: their appointments and bills, and a link to book again. */
export async function ClientHome({ clientId, sessionId }: { clientId: number; sessionId: number }) {
  const [client, settings] = await Promise.all([
    db.client.findUnique({
      where: { id: clientId },
      select: {
        name: true,
        phone: true,
        blockedAt: true,
        appointments: { orderBy: { startsAt: "desc" }, take: 20, select: { id: true, startsAt: true, status: true, service: { select: { name: true } }, stylist: { select: { name: true } } } },
        bills: { orderBy: { createdAt: "desc" }, take: 20, select: { id: true, createdAt: true, total: true, mode: true, lines: { select: { name: true, qty: true } } } },
      },
    }),
    getSettings(),
  ]);
  if (!client || client.blockedAt) redirect("/login?as=client");
  const tz = settings.timezone;
  const first = client.name.split(" ")[0];
  const when = (d: Date) => `${formatDay(zonedIsoDate(d, tz), { weekday: true })}, ${formatTime(zonedTime(d, tz))}`;
  const now = new Date();
  const upcoming = client.appointments.filter((a) => a.status === "BOOKED" && a.startsAt >= now).reverse();
  const past = client.appointments.filter((a) => !upcoming.includes(a));
  const card = "rounded-3xl border border-line bg-card p-6";

  return (
    <PortalShell settings={settings} caption="My account" logout={clientLogout}>
      <p className="text-sm font-medium text-muted">Welcome back,</p>
      <h1 className="mt-1 font-serif text-5xl font-semibold text-secondary">{first}</h1>
      <p className="mt-2 text-sm text-muted">Logged in with {formatPhone(client.phone)}</p>

      <div className="mt-8 flex flex-col justify-between gap-6 rounded-3xl bg-secondary p-8 text-on-dark sm:flex-row sm:items-center">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-white">Book your next visit</h2>
          <p className="mt-2 text-sm text-on-dark-muted">Pick a service and a time. We&apos;ll confirm your slot.</p>
        </div>
        <Link href="/book" className="inline-flex shrink-0 items-center gap-2 rounded-full bg-card px-6 py-3.5 text-sm font-semibold text-secondary">Book now <ArrowRightIcon className="size-4" /></Link>
      </div>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <section className={card}>
          <h2 className="font-semibold text-secondary">My appointments</h2>
          {client.appointments.length === 0 && <p className="mt-3 text-sm text-muted">No appointments yet.</p>}
          <ul className="mt-3 divide-y divide-line text-sm">
            {[...upcoming, ...past].map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="font-medium text-secondary">{a.service.name}{a.stylist && <span className="font-normal text-muted"> · {a.stylist.name}</span>}</p>
                  <p className="text-muted">{when(a.startsAt)}</p>
                </div>
                <span className="shrink-0 text-xs font-semibold uppercase tracking-wider text-muted">{upcoming.includes(a) ? "Upcoming" : APPOINTMENT_STATUS[a.status].label}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className={card}>
          <h2 className="font-semibold text-secondary">My bills</h2>
          {client.bills.length === 0 && <p className="mt-3 text-sm text-muted">No bills yet.</p>}
          <ul className="mt-3 divide-y divide-line text-sm">
            {client.bills.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate font-medium text-secondary">{b.lines.map((l) => (l.qty > 1 ? `${l.name} ×${l.qty}` : l.name)).join(", ")}</p>
                  <p className="text-muted">{billNumber(b.id)} · {formatDay(zonedIsoDate(b.createdAt, tz), { year: true })} · {PAY_MODES[b.mode as PayMode] ?? b.mode}</p>
                </div>
                <span className="shrink-0 font-semibold text-secondary">{formatINR(b.total)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <p className="mt-6 text-sm text-muted">Looking for prices? <Link href="/services" className="font-semibold text-primary hover:underline">See our services</Link></p>

      <div className="mt-10 max-w-3xl">
        <DevicesList kind="CLIENT" userId={clientId} currentSessionId={sessionId} timezone={settings.timezone} />
      </div>
    </PortalShell>
  );
}
