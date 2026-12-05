import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { PLAN_KINDS, servicePrice, type PlanKind } from "@/modules/parlour/rules";
import { btn, btnOutline, Photo, PublicSite } from "@/components/public-site";

export const metadata: Metadata = { title: "Beauty services" };

/** Services, packages and memberships switched on in Admin → Appointments, with the photos uploaded there. */
export default async function ServicesPage() {
  const s = await getSettings();
  if (!s.feature_parlour) notFound();
  const [services, plans, team] = await Promise.all([
    db.parlourService.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, price: true, offerPrice: true, durationMin: true, image: true } }),
    db.parlourPlan.findMany({
      where: { isActive: true },
      orderBy: [{ kind: "desc" }, { price: "asc" }],
      select: { id: true, kind: true, name: true, price: true, validDays: true, sessions: true, discountPercent: true, image: true, service: { select: { name: true } } },
    }),
    // staff ticked "Show on the website" in Admin → Team → Staff
    db.staff.findMany({ where: { showOnSite: true, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, photo: true, siteBio: true } }),
  ]);
  return (
    <PublicSite
      settings={s}
      eyebrow="Salon services"
      title="Beauty services by our salon team."
      intro="Alongside the academy we run a working salon. Pick a bridal, occasion, hair, skin or nail service below and book a time. Looking to learn instead? See our courses."
      aside={<Link href="/book" className={btn}>Book an appointment</Link>}
    >
      {services.length === 0 ? (
        <p className="text-muted">Our service menu is coming soon. <Link href="/contact" className="font-semibold text-primary hover:underline">Contact us</Link> to book.</p>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((x) => {
            const p = servicePrice(x);
            return (
              <article key={x.id} className="overflow-hidden rounded-3xl border border-line bg-card">
                <Photo src={x.image} className="aspect-[4/3]" />
                <div className="p-6">
                  <div className="flex items-baseline justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-semibold text-secondary">{x.name}</h2>
                      <p className="mt-1 text-sm text-muted">{x.durationMin} min</p>
                    </div>
                    <p className="whitespace-nowrap text-right font-serif text-xl font-semibold text-primary">
                      {formatINR(p.price)}
                      {p.onOffer && <s className="ml-2 font-sans text-sm font-normal text-muted">{formatINR(p.regular)}</s>}
                    </p>
                  </div>
                  <Link href={`/book?service=${x.id}`} className={`${btnOutline} mt-5 w-full py-2.5`}>Book this service</Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {plans.length > 0 && (
        <section className="mt-20">
          <h2 className="font-serif text-3xl font-semibold text-secondary">Packages & memberships</h2>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {plans.map((x) => (
              <article key={x.id} className="overflow-hidden rounded-3xl border border-line bg-card">
                <Photo src={x.image} className="aspect-[4/3]">
                  <span className="absolute left-4 top-4 rounded-full bg-card/95 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-secondary">{PLAN_KINDS[x.kind as PlanKind] ?? x.kind}</span>
                </Photo>
                <div className="p-6">
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="text-lg font-semibold text-secondary">{x.name}</h3>
                    <p className="whitespace-nowrap font-serif text-xl font-semibold text-primary">{formatINR(x.price)}</p>
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {x.kind === "PACKAGE" ? `${x.sessions} × ${x.service?.name ?? "sessions"}` : `${x.discountPercent}% off every service`} · valid {x.validDays} days
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <p className="mt-10 text-sm leading-6 text-muted">
        Bridal and group bookings depend on the look, products and number of people. <Link href="/enquiry/bridal" className="font-semibold text-primary hover:underline">Enquire about bridal</Link> and we confirm a quote before you book.
      </p>

      {team.length > 0 && (
        <section id="team" className="mt-20 scroll-mt-28">
          <h2 className="font-serif text-3xl font-semibold text-secondary">Our salon team</h2>
          <p className="mt-2 text-[15px] text-muted">The stylists and artists who take your appointments. Academy classes are taught by our <Link href="/trainers" className="font-semibold text-primary hover:underline">trainers</Link>.</p>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {team.map((t) => (
              <article key={t.id} className="overflow-hidden rounded-3xl border border-line bg-card">
                {t.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={t.photo} alt={`Photo of ${t.name}`} loading="lazy" className="aspect-[4/5] w-full object-cover" />
                ) : (
                  <span className="grid aspect-[4/5] w-full place-items-center bg-accent font-serif text-6xl font-semibold text-primary">
                    {t.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
                  </span>
                )}
                <div className="p-8">
                  <h3 className="font-serif text-2xl font-semibold text-secondary">{t.name}</h3>
                  {t.siteBio && <p className="mt-3 text-[15px] leading-7 text-muted">{t.siteBio}</p>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </PublicSite>
  );
}
