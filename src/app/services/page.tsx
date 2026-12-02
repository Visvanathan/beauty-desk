import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSettings } from "@/modules/settings/service";
import { IMAGES, SERVICES } from "@/content/site";
import { btn, Photo, PublicSite } from "@/components/public-site";

export const metadata: Metadata = { title: "Beauty services" };

export default async function ServicesPage() {
  const s = await getSettings();
  if (!s.feature_parlour) notFound();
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
        </div>
      </div>
    </PublicSite>
  );
}
