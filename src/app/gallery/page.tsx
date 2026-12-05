import type { Metadata } from "next";
import Link from "next/link";
import { getSettings } from "@/modules/settings/service";
import { GALLERY, SALON_GALLERY } from "@/content/site";
import { Photo, PublicSite } from "@/components/public-site";

export const metadata: Metadata = { title: "Gallery" };

const SHAPES = ["aspect-[4/5]", "aspect-square", "aspect-[3/4]"];

function Grid({ items }: { items: { image: string; caption: string }[] }) {
  return (
    <div className="columns-1 gap-5 sm:columns-2 lg:columns-3">
      {items.map((g, i) => (
        <figure key={g.caption} className="mb-5 break-inside-avoid">
          <Photo src={g.image} shade className={`${SHAPES[i % 3]} rounded-3xl`}>
            <figcaption className="absolute bottom-0 left-0 p-5 text-sm font-semibold text-white">{g.caption}</figcaption>
          </Photo>
        </figure>
      ))}
    </div>
  );
}

/** Two clearly labelled halves: academy (classes and student work) and, when Services is on, salon (client work). */
export default async function GalleryPage() {
  const s = await getSettings();
  const salon = s.feature_parlour;
  return (
    <PublicSite
      settings={s}
      eyebrow="Gallery"
      title={salon ? "Academy and salon." : "Inside the academy."}
      intro={salon ? "Classes and student work from the academy, and looks our salon team has created for clients." : "A look at everyday life at the academy: practicals, portfolio shoots and the work our students create."}
    >
      {salon && (
        <nav className="-mt-4 mb-12 flex flex-wrap gap-2" aria-label="Gallery sections">
          <a href="#academy" className="rounded-full border border-line bg-card px-4 py-2 text-sm font-semibold text-secondary hover:border-primary hover:text-primary">Academy</a>
          <a href="#salon" className="rounded-full border border-line bg-card px-4 py-2 text-sm font-semibold text-secondary hover:border-primary hover:text-primary">Salon</a>
        </nav>
      )}
      <section id="academy" className="scroll-mt-28">
        {salon && (
          <div className="mb-8">
            <h2 className="font-serif text-3xl font-semibold text-secondary">Academy: classes and student work</h2>
            <p className="mt-2 text-[15px] text-muted">Practicals, portfolio shoots and work by our students. <Link href="/courses" className="font-semibold text-primary hover:underline">See the courses</Link></p>
          </div>
        )}
        <Grid items={GALLERY} />
      </section>
      {salon && (
        <section id="salon" className="mt-20 scroll-mt-28">
          <div className="mb-8">
            <h2 className="font-serif text-3xl font-semibold text-secondary">Salon: work for our clients</h2>
            <p className="mt-2 text-[15px] text-muted">Done by our salon team. <Link href="/services" className="font-semibold text-primary hover:underline">See services and book</Link></p>
          </div>
          <Grid items={SALON_GALLERY} />
        </section>
      )}
    </PublicSite>
  );
}
