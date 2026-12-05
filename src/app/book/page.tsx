import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { todayIso, zonedTime } from "@/lib/dates";
import { servicePriceText } from "@/modules/parlour/rules";
import { readSession } from "@/lib/auth/session";
import { getSettings } from "@/modules/settings/service";
import { PublicSite } from "@/components/public-site";
import { BookingForm } from "./booking-form";

export const metadata: Metadata = { title: "Book an appointment" };

/** Public booking request: pick a service, a day on the calendar and a time. Guests type name and phone; signed-in regular clients don't. Staff confirm the time. */
export default async function BookPage({ searchParams }: PageProps<"/book">) {
  const picked = Number((await searchParams).service) || undefined;
  const settings = await getSettings();
  if (!settings.feature_parlour) notFound();
  const session = await readSession("CLIENT");
  const [services, client] = await Promise.all([
    db.parlourService.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, price: true, offerPrice: true, durationMin: true, image: true } }),
    session?.clientId ? db.client.findUnique({ where: { id: session.clientId }, select: { name: true } }) : null,
  ]);

  return (
    <PublicSite settings={settings} eyebrow="Salon appointment" title="Book an appointment." intro="Pick a salon service, a day and a time that suits you. We'll call or WhatsApp you to confirm.">
      <BookingForm
        services={services.map((s) => ({ id: s.id, name: s.name, price: servicePriceText(s), durationMin: s.durationMin, image: s.image }))}
        signedInAs={client?.name ?? null}
        picked={services.some((x) => x.id === picked) ? picked : services.length === 1 ? services[0].id : undefined}
        calendar={{
          today: todayIso(settings.timezone),
          now: zonedTime(new Date(), settings.timezone),
          open: settings.book_open_time,
          last: settings.book_last_time,
          step: Number(settings.book_slot_minutes) || 30,
          closed: settings.book_closed_days.map(Number),
          daysAhead: Math.max(1, settings.book_days_ahead || 60),
        }}
      />
    </PublicSite>
  );
}
