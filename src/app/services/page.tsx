import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { IMAGES, SERVICES } from "@/content/site";
import { btn, Photo, PublicSite } from "@/components/public-site";

export const metadata: Metadata = { title: "Beauty services" };

export default async function ServicesPage() {
  const s = await getSettings();
  if (!s.feature_parlour) notFound();
  // staff ticked "Show on the website" in Admin → Team → Staff
  const team = await db.staff.findMany({
    where: { showOnSite: true, isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, photo: true, siteBio: true },
  });
  return (
    <PublicSite
      settings={s}
      eyebrow="Salon & bridal"
      title="Beauty services by our senior artists."
      intro="Our studio is also a working salon. Book bridal, occasion, hair, skin and nail services with the same artists who train our students."
      aside={<Link href="/enquiry/bridal" className={btn}>Enquire about bridal</Link>}
    >
      <div className="grid gap-10 lg:grid-cols-[1fr_.8fr]">
        <ul className="divide-y divide-line rounded-[2rem] border border-line bg-card px-8">
          {SERVICES.map((x) => (
            <li key={x.title} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-6">
              <div className="max-w-md">
                <h2 className="text-lg font-semibold text-secondary">{x.title}</h2>
                <p className="mt-1 text-sm leading-6 text-muted">{x.text}</p>
              </div>
              <p className="font-serif text-xl font-semibold text-primary">{x.price}</p>
            </li>
          ))}
        </ul>
        <div>
          <Photo src={IMAGES.makeup} className="aspect-[4/5] rounded-[2rem]" />
          <p className="mt-5 text-sm leading-6 text-muted">Prices are a starting guide and depend on the look, products and number of people. We confirm a quote before you book.</p>
          <Link href="/book" className="mt-5 inline-flex rounded-full bg-primary px-6 py-3 text-sm font-semibold text-white hover:opacity-90">Book an appointment</Link>
        </div>
      </div>
      {team.length > 0 && (
        <section className="mt-20">
          <h2 className="font-serif text-3xl font-semibold text-secondary">Meet our team</h2>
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
