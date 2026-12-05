import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/dates";
import { servicePriceText } from "@/modules/parlour/rules";
import { readSession } from "@/lib/auth/session";
import { getSettings } from "@/modules/settings/service";
import { PublicSite } from "@/components/public-site";
import { BookingForm } from "./booking-form";

export const metadata: Metadata = { title: "Book an appointment" };

/** Public booking request. Guests type name and phone; signed-in regular clients don't. Staff confirm the time. */
export default async function BookPage() {
  const settings = await getSettings();
  if (!settings.feature_parlour) notFound();
  const session = await readSession("CLIENT");
  const [services, client] = await Promise.all([
    db.parlourService.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, price: true, offerPrice: true } }),
    session?.clientId ? db.client.findUnique({ where: { id: session.clientId }, select: { name: true } }) : null,
  ]);

  return (
    <PublicSite settings={settings} eyebrow="Book" title="Book an appointment." intro="Pick a service and a time that suits you. We'll call or WhatsApp you to confirm.">
      <div className="mx-auto max-w-xl rounded-3xl border border-line bg-card p-8">
        <BookingForm services={services.map((s) => ({ id: s.id, label: `${s.name} · ${servicePriceText(s)}` }))} signedInAs={client?.name ?? null} today={todayIso(settings.timezone)} />
      </div>
    </PublicSite>
  );
}
