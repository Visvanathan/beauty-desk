import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";

export type SitePhoto = { image: string; caption: string };

/**
 * The public site's dynamic photos: only images uploaded in the admin panel (static brand photos
 * are SITE_IMAGES in src/content/site.ts).
 * Academy photos come from published courses (Admin → Courses); salon photos from active
 * services (Admin → Bookings), and only while Bookings is switched on.
 */
export const getSitePhotos = cache(async () => {
  const settings = await getSettings();
  const [courses, services] = await Promise.all([
    db.course.findMany({
      where: { status: "PUBLISHED", image: { not: null } },
      orderBy: [{ featured: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
      select: { name: true, image: true },
    }),
    settings.feature_parlour
      ? db.parlourService.findMany({ where: { isActive: true, image: { not: null } }, orderBy: { name: "asc" }, select: { name: true, image: true } })
      : Promise.resolve([]),
  ]);
  const academy: SitePhoto[] = courses.map((c) => ({ image: c.image!, caption: c.name }));
  const salon: SitePhoto[] = services.map((s) => ({ image: s.image!, caption: s.name }));
  return { academy, salon };
});
