import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, CheckIcon, PlusIcon, StarIcon } from "@heroicons/react/24/solid";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { HOME, IMAGES } from "@/content/site";
import { btn, btnOutline, container, CourseCard, Eyebrow, Photo, PublicShell, SectionHead } from "@/components/public-site";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return { title: `${settings.academy_name} · Professional beauty courses`, description: settings.tagline };
}

const stars = (
  <span className="flex gap-0.5 text-amber-500" aria-label="5 out of 5">
    {[1, 2, 3, 4, 5].map((n) => <StarIcon key={n} className="size-4" />)}
  </span>
);

export default async function HomePage() {
  const settings = await getSettings();
  const courses = await db.course.findMany({
    where: { status: "PUBLISHED" },
    orderBy: [{ featured: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
    take: 3,
    select: { id: true, name: true, slug: true, summary: true, durationValue: true, durationUnit: true, fee: true, image: true, level: true, category: { select: { name: true } } },
  });

  return (
    <PublicShell settings={settings} cta>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -left-40 top-20 size-[32rem] rounded-full bg-accent/60 blur-3xl" />
        <div className={`${container} relative grid items-center gap-14 py-14 lg:grid-cols-[1.05fr_.95fr] lg:py-24`}>
          <div>
            <Eyebrow>{HOME.eyebrow}</Eyebrow>
            <h1 className="mt-6 font-serif text-[clamp(3.2rem,7vw,5.75rem)] font-semibold leading-[.95] tracking-tight text-secondary">
              {HOME.title[0]}<br /><em className="font-medium text-primary">{HOME.title[1]}</em>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-muted">{HOME.intro}</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href="/courses" className={btn}>Explore courses <ArrowRightIcon className="size-4" /></Link>
              <Link href="/enquiry" className={btnOutline}>Book a free demo</Link>
            </div>
            <div className="mt-10 flex items-center gap-4">
              <div className="flex -space-x-3">
                {["P", "A", "M", "R"].map((l, i) => (
                  <span key={l} className={`grid size-10 place-items-center rounded-full border-2 border-surface text-sm font-semibold text-secondary ${["bg-[#ead4c5]", "bg-[#d8dccb]", "bg-[#e8c2b0]", "bg-[#d9cfe0]"][i]}`}>{l}</span>
                ))}
              </div>
              <div>
                {stars}
                <p className="mt-1 text-sm text-muted">Loved by 2,500+ graduates</p>
              </div>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-lg">
            <Photo src={IMAGES.hero} className="aspect-[4/5] rounded-t-[999px] rounded-b-[2rem] shadow-pop" />
            <div className="absolute -left-4 bottom-10 rounded-2xl bg-card p-4 shadow-lift sm:-left-10">
              <p className="font-serif text-3xl font-semibold text-secondary">12</p>
              <p className="text-xs font-medium text-muted">students per batch, max</p>
            </div>
            <div className="absolute -right-3 top-12 flex items-center gap-3 rounded-2xl bg-card p-4 shadow-lift sm:-right-8">
              <span className="grid size-10 place-items-center rounded-full bg-accent text-primary"><CheckIcon className="size-5" /></span>
              <p className="text-sm leading-5 text-secondary"><b>Pro kit included</b><br /><span className="text-muted">with career courses</span></p>
            </div>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="border-y border-line bg-card">
        <dl className={`${container} grid grid-cols-2 gap-8 py-10 lg:grid-cols-4`}>
          {HOME.stats.map((s) => (
            <div key={s.label} className="text-center lg:text-left">
              <dt className="sr-only">{s.label}</dt>
              <dd className="font-serif text-4xl font-semibold text-secondary sm:text-5xl">{s.value}</dd>
              <dd className="mt-1 text-sm text-muted">{s.label}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Crafts */}
      <section className={`${container} py-20 lg:py-28`}>
        <SectionHead eyebrow="What you can learn" title={<>Four crafts. <em className="text-primary">One studio.</em></>} intro="Start with one discipline or combine them into a complete beauty career. Every programme mixes technique, product knowledge and client care." />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {HOME.crafts.map((c) => (
            <Link key={c.title} href="/courses" className="group">
              <Photo src={c.image} shade className="aspect-[3/4] rounded-3xl transition duration-500 group-hover:shadow-lift">
                <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                  <h3 className="font-serif text-2xl font-semibold">{c.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-white/85">{c.text}</p>
                </div>
              </Photo>
            </Link>
          ))}
        </div>
      </section>

      {/* Courses */}
      {courses.length > 0 && (
        <section className="bg-card py-20 lg:py-28">
          <div className={container}>
            <SectionHead
              eyebrow="Popular courses"
              title={<>Find the course <em className="text-primary">that fits you.</em></>}
              action={<Link href="/courses" className="inline-flex items-center gap-2 text-sm font-semibold text-secondary hover:text-primary">See all courses <ArrowRightIcon className="size-4" /></Link>}
            />
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {courses.map((course) => <CourseCard key={course.id} course={course} />)}
            </div>
          </div>
        </section>
      )}

      {/* Why us */}
      <section className={`${container} grid items-center gap-14 py-20 lg:grid-cols-2 lg:py-28`}>
        <Photo src={IMAGES.studio} className="aspect-[5/4] rounded-[2rem]" />
        <div>
          <Eyebrow>Why students choose us</Eyebrow>
          <h2 className="mt-4 font-serif text-4xl font-semibold leading-[1.05] text-secondary sm:text-5xl">Confidence comes from <em className="text-primary">doing.</em></h2>
          <div className="mt-10 grid gap-8 sm:grid-cols-2">
            {HOME.pillars.map((p, i) => (
              <div key={p.title}>
                <span className="font-serif text-xl font-semibold text-primary">0{i + 1}</span>
                <h3 className="mt-2 text-lg font-semibold text-secondary">{p.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted">{p.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="bg-secondary py-20 text-on-dark lg:py-28">
        <div className={container}>
          <div className="mb-14 max-w-2xl">
            <Eyebrow light>How to join</Eyebrow>
            <h2 className="mt-4 font-serif text-4xl font-semibold leading-tight text-white sm:text-5xl">From first call to first client, in four steps.</h2>
          </div>
          <ol className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {HOME.steps.map((s, i) => (
              <li key={s.title} className="rounded-3xl border border-line-dark bg-white/[.03] p-7">
                <span className="grid size-11 place-items-center rounded-full bg-accent font-serif text-xl font-bold text-secondary">{i + 1}</span>
                <h3 className="mt-6 text-lg font-semibold text-white">{s.title}</h3>
                <p className="mt-2 text-sm leading-6 text-on-dark-muted">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Testimonials */}
      <section className={`${container} py-20 lg:py-28`}>
        <SectionHead center eyebrow="Student stories" title={<>Real students. <em className="text-primary">Real careers.</em></>} />
        <div className="grid gap-6 lg:grid-cols-3">
          {HOME.testimonials.map((t) => (
            <figure key={t.name} className="flex flex-col rounded-3xl border border-line bg-card p-8">
              {stars}
              <blockquote className="mt-5 flex-1 font-serif text-2xl leading-snug text-secondary">&ldquo;{t.quote}&rdquo;</blockquote>
              <figcaption className="mt-8 flex items-center gap-3 border-t border-line pt-6">
                <span className="grid size-11 place-items-center rounded-full bg-accent font-semibold text-primary">{t.name[0]}</span>
                <span className="text-sm"><b className="block text-secondary">{t.name}</b><span className="text-muted">{t.course}</span></span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="bg-card py-20 lg:py-28">
        <div className={`${container} grid gap-12 lg:grid-cols-[.8fr_1.2fr]`}>
          <div>
            <Eyebrow>Questions</Eyebrow>
            <h2 className="mt-4 font-serif text-4xl font-semibold leading-tight text-secondary sm:text-5xl">Good to know before you join.</h2>
            <p className="mt-5 max-w-sm text-base leading-7 text-muted">Can&apos;t find your answer? Our counsellors are happy to help.</p>
            <Link href="/contact" className={`${btnOutline} mt-8`}>Contact us</Link>
          </div>
          <div className="divide-y divide-line border-y border-line">
            {HOME.faqs.map((f, i) => (
              <details key={f.q} className="group py-6" open={i === 0}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-lg font-semibold text-secondary">
                  {f.q}
                  <PlusIcon className="size-5 shrink-0 text-primary transition group-open:rotate-45" />
                </summary>
                <p className="mt-3 max-w-2xl text-[15px] leading-7 text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <div className="h-16 lg:h-24" />
    </PublicShell>
  );
}
