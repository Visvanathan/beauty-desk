import type { Metadata } from "next";
import { getSettings } from "@/modules/settings/service";
import { GALLERY } from "@/content/site";
import { Photo, PublicSite } from "@/components/public-site";

export const metadata: Metadata = { title: "Gallery" };

const SHAPES = ["aspect-[4/5]", "aspect-square", "aspect-[3/4]"];

export default async function GalleryPage() {
  const s = await getSettings();
  return (
    <PublicSite settings={s} eyebrow="Gallery" title="Inside the studio." intro="A look at everyday life at the academy: practicals, portfolio shoots and the work our students create.">
      <div className="columns-1 gap-5 sm:columns-2 lg:columns-3">
        {GALLERY.map((g, i) => (
          <figure key={g.caption} className="mb-5 break-inside-avoid">
            <Photo src={g.image} shade className={`${SHAPES[i % 3]} rounded-3xl`}>
              <figcaption className="absolute bottom-0 left-0 p-5 text-sm font-semibold text-white">{g.caption}</figcaption>
            </Photo>
          </figure>
        ))}
      </div>
    </PublicSite>
  );
}
