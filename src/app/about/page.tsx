import type { Metadata } from "next";
import { getSettings } from "@/modules/settings/service";
import { ABOUT, HOME, SITE_IMAGES } from "@/content/site";
import { Eyebrow, Photo, PublicCta, PublicSite } from "@/components/public-site";

export const metadata: Metadata = { title: "About us", description: "Who we are and how we teach." };

export default async function AboutPage() {
  const settings = await getSettings();
  return (
    <PublicSite settings={settings} eyebrow="About the academy" title={ABOUT.title} intro={ABOUT.intro}>
      <section className="grid items-center gap-14 lg:grid-cols-2">
        <Photo src={SITE_IMAGES.story} className="aspect-[4/3] rounded-[2rem]" />
        <div>
          <Eyebrow>Our story</Eyebrow>
          <h2 className="mt-4 font-serif text-4xl font-semibold leading-tight text-secondary">Taught by artists who still work with clients.</h2>
          {ABOUT.story.map((p) => <p key={p.slice(0, 24)} className="mt-5 text-[15px] leading-7 text-muted">{p}</p>)}
          <div className="mt-8"><PublicCta label="Visit the studio" /></div>
        </div>
      </section>

      <dl className="mt-20 grid grid-cols-2 gap-6 rounded-[2rem] border border-line bg-card p-8 lg:grid-cols-4 lg:p-10">
        {HOME.stats.map((s) => (
          <div key={s.label}>
            <dt className="text-sm text-muted">{s.label}</dt>
            <dd className="mt-1 font-serif text-4xl font-semibold text-secondary">{s.value}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-20">
        <Eyebrow>What we believe</Eyebrow>
        <h2 className="mt-4 max-w-xl font-serif text-4xl font-semibold leading-tight text-secondary">Four things you&apos;ll notice in every class.</h2>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {ABOUT.values.map((v, i) => (
            <div key={v.title} className="rounded-3xl border border-line bg-card p-7">
              <span className="font-serif text-2xl font-semibold text-primary">0{i + 1}</span>
              <h3 className="mt-3 text-lg font-semibold text-secondary">{v.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{v.text}</p>
            </div>
          ))}
        </div>
      </section>
    </PublicSite>
  );
}
