import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon, PlusIcon, StarIcon } from "@heroicons/react/24/solid";
import { dateOnly, formatDay, todayIso } from "@/lib/dates";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { HOME, SITE_IMAGES } from "@/content/site";
import { btn, btnOutline, container, CourseCard, Eyebrow, Photo, PublicShell, SectionHead } from "@/components/public-site";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return { title: `${settings.academy_name} · Professional beauty courses`, description: settings.tagline };
}

const gold = "text-[#e6c27f]";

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

  const batches = await db.batch.findMany({
    where: { status: { in: ["PLANNED", "OPEN"] }, startDate: { gte: dateOnly(todayIso(settings.timezone)) }, course: { status: "PUBLISHED" } },
    orderBy: { startDate: "asc" },
    take: 4,
    select: { id: true, name: true, startDate: true, capacity: true, course: { select: { name: true, slug: true } }, _count: { select: { enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } } } } } },
  });

  return (
    <PublicShell settings={settings} cta>
      {/* Hero: one full-width static photo (SITE_IMAGES.hero) with the headline over it */}
      <section className="relative isolate flex min-h-[calc(100svh-104px)] flex-col justify-end overflow-hidden bg-secondary lg:min-h-[46rem]">
        {/* Mobile: the photo fills the top and the text sits below it. Desktop: the photo fills the section. */}
        <div className="absolute inset-x-0 top-0 -z-10 h-[58%] lg:inset-0 lg:h-full">
          <Image
            src={SITE_IMAGES.hero}
            alt="A bride in traditional bridal makeup and jewellery"
            fill
            priority
            sizes="100vw"
            className="object-cover object-[60%_center]"
          />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-secondary via-secondary/30 to-transparent lg:bg-gradient-to-r lg:from-secondary/95 lg:via-secondary/55 lg:to-transparent" />
        </div>
        <div className={`${container} flex flex-1 items-end pb-12 pt-[52svh] lg:items-center lg:py-24`}>
          <div className="max-w-xl">
            <p className={`inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[.24em] ${gold}`}>
              <span className="h-px w-8 bg-current" />{HOME.eyebrow}
            </p>
            <h1 className="mt-6 font-serif text-[clamp(3rem,6.5vw,5.5rem)] font-semibold leading-[.95] tracking-tight text-white">
              {HOME.title[0]}<br /><em className={`font-medium ${gold}`}>{HOME.title[1]}</em>
            </h1>
            <p className="mt-7 max-w-lg text-lg leading-8 text-white/80">{HOME.intro}</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href="/courses" className={btn}>Explore courses <ArrowRightIcon className="size-4" /></Link>
              <Link href="/enquiry" className="inline-flex items-center justify-center gap-2 rounded-full border border-white/40 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white hover:text-secondary">Book a free demo</Link>
            </div>
            <div className="mt-9 flex items-center gap-3 text-sm text-white/75">
              {stars}<span>Loved by 2,500+ graduates</span>
            </div>
          </div>
        </div>
        <div className="border-t border-white/15 bg-secondary/40 backdrop-blur-sm">
          <dl className={`${container} grid grid-cols-2 gap-6 py-7 lg:grid-cols-4`}>
            {HOME.stats.map((s) => (
              <div key={s.label}>
                <dt className="sr-only">{s.label}</dt>
                <dd className={`font-serif text-3xl font-semibold sm:text-4xl ${gold}`}>{s.value}</dd>
                <dd className="mt-1 text-xs font-medium uppercase tracking-wider text-white/70">{s.label}</dd>
              </div>
            ))}
          </dl>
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

      {/* Upcoming batches (Admin → Batches: planned or open, starting from today) */}
      {batches.length > 0 && (
        <section className={`${container} py-20 lg:py-28`}>
          <SectionHead
            eyebrow="Upcoming batches"
            title={<>Your seat is <em className="text-primary">waiting.</em></>}
            intro="Batches stay small, so seats go quickly. Reserve yours with a free demo class."
            action={<Link href="/enquiry" className={btn}>Reserve a seat <ArrowRightIcon className="size-4" /></Link>}
          />
          <ul className="divide-y divide-line border-y border-line">
            {batches.map((b) => {
              const left = Math.max(0, b.capacity - b._count.enrolments);
              const timing = /weekend/i.test(b.name) ? "Weekend batch" : /weekday/i.test(b.name) ? "Weekday batch" : "Batch";
              return (
                <li key={b.id}>
                  <Link href={`/courses/${b.course.slug}`} className="group grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2 py-6 sm:grid-cols-[auto_1fr_auto_auto]">
                    <span className="row-span-2 grid w-20 place-items-center rounded-2xl bg-accent py-3 text-center sm:row-span-1">
                      <span className="font-serif text-3xl font-semibold leading-none text-secondary">{b.startDate.getUTCDate()}</span>
                      <span className="mt-1 text-[11px] font-bold uppercase tracking-wider text-primary">{b.startDate.toLocaleString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" })}</span>
                    </span>
                    <span>
                      <span className="block font-serif text-2xl font-semibold text-secondary transition group-hover:text-primary">{b.course.name}</span>
                      <span className="text-sm text-muted">{timing} · starts {formatDay(b.startDate, { weekday: true })}</span>
                    </span>
                    <span className={`w-fit rounded-full px-3 py-1 text-xs font-bold ${left <= 3 ? "bg-primary/10 text-primary" : "bg-card text-secondary ring-1 ring-line"}`}>
                      {left === 0 ? "Batch full" : `${left} seat${left === 1 ? "" : "s"} left`}
                    </span>
                    <ArrowRightIcon className="hidden size-5 text-secondary transition group-hover:translate-x-1 group-hover:text-primary sm:block" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Why us */}
      <section className={`${container} grid items-center gap-14 py-20 lg:grid-cols-2 lg:py-28`}>
        <Photo src={SITE_IMAGES.studio} className="aspect-[5/4] rounded-[2rem]" />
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
