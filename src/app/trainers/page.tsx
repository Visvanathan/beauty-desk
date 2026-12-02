import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { TRAINERS_FALLBACK } from "@/content/site";
import { PublicSite } from "@/components/public-site";

export const metadata: Metadata = { title: "Our trainers" };

/** Trainers marked "show on site" in Admin → Trainers; the static profiles in src/content/site.ts until there are any. */
export default async function TrainersPage() {
  const s = await getSettings();
  const rows = await db.trainer.findMany({
    where: { showOnSite: true, isActive: true, staff: { isActive: true } },
    orderBy: { staff: { name: "asc" } },
    select: { bio: true, specialisations: true, experienceYears: true, instagram: true, staff: { select: { name: true, photo: true } } },
  });
  const trainers = rows.length
    ? rows.map((t) => ({
        name: t.staff.name,
        photo: t.staff.photo,
        role: [t.specialisations || "Beauty arts", t.experienceYears ? `${t.experienceYears} yrs experience` : ""].filter(Boolean).join(" · "),
        text: t.bio || "",
        instagram: t.instagram,
      }))
    : TRAINERS_FALLBACK.map((t) => ({ ...t, photo: null as string | null, instagram: null as string | null }));

  return (
    <PublicSite settings={s} eyebrow="Our trainers" title="Learn from people who do this for a living." intro="Every trainer still works with real clients, so what you learn in class is what salons and brides are asking for right now.">
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {trainers.map((t) => (
          <article key={t.name} className="rounded-3xl border border-line bg-card p-8">
            {t.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={t.photo} alt={`Photo of ${t.name}`} loading="lazy" className="size-24 rounded-full object-cover ring-4 ring-accent" />
            ) : (
              <span className="grid size-24 place-items-center rounded-full bg-accent font-serif text-3xl font-semibold text-primary">
                {t.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
              </span>
            )}
            <h2 className="mt-6 font-serif text-2xl font-semibold text-secondary">{t.name}</h2>
            <p className="mt-1 text-sm font-semibold text-primary">{t.role}</p>
            {t.text && <p className="mt-4 text-[15px] leading-7 text-muted">{t.text}</p>}
            {t.instagram && (
              <a className="mt-5 inline-block text-sm font-semibold text-primary hover:underline" href={`https://instagram.com/${t.instagram.replace(/^@/, "")}`} target="_blank" rel="noreferrer">
                Instagram ↗
              </a>
            )}
          </article>
        ))}
      </div>
    </PublicSite>
  );
}
