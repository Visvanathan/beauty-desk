import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AcademicCapIcon, ArrowLeftIcon, ArrowRightIcon, CheckCircleIcon, ClockIcon, ComputerDesktopIcon, LockClosedIcon, PlayCircleIcon, PlusIcon, UserGroupIcon } from "@heroicons/react/24/outline";
import { StarIcon } from "@heroicons/react/24/solid";
import { db } from "@/lib/db";
import { formatINR, toNumber } from "@/lib/money";
import { siteUrl } from "@/lib/site-url";
import { averageRating, bundleSaving, formatDuration, LESSON_KINDS } from "@/modules/learning/rules";
import { onlinePrice } from "@/modules/learning/checkout";
import { getSettings } from "@/modules/settings/service";
import { courseImage } from "@/content/site";
import { btn, container, duration, Eyebrow, Photo, PublicShell } from "@/components/public-site";

type Props = PageProps<"/courses/[slug]">;

async function getCourse(slug: string) {
  return db.course.findFirst({
    where: { slug, status: "PUBLISHED" },
    include: {
      category: { select: { name: true } },
      modules: { orderBy: { sortOrder: "asc" }, include: { topics: { orderBy: { sortOrder: "asc" }, select: { title: true } } } },
      sections: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, title: true, lessons: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, title: true, kind: true, isPreview: true, durationSec: true, video: { select: { durationSec: true } } } } } },
      reviews: { where: { status: "APPROVED" }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, rating: true, body: true, reply: true, createdAt: true, student: { select: { name: true } } } },
    },
  });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const course = await getCourse(slug);
  return course ? { title: `${course.name} · Courses`, description: course.summary || course.description || undefined } : { title: "Course not found" };
}

const INCLUDED = ["Live-model practicals every week", "Professional starter kit", "Certificate on completion", "Portfolio photo shoot", "Career and pricing guidance"];

export default async function CoursePage({ params }: Props) {
  const { slug } = await params;
  const [course, settings] = await Promise.all([getCourse(slug), getSettings()]);
  if (!course) notFound();
  const rating = averageRating(course.reviews.map((r) => r.rating));
  const price = onlinePrice(course);
  const mrp = toNumber(course.mrp);
  const lessonCount = course.sections.reduce((n, sec) => n + sec.lessons.length, 0);
  const free = price <= 0;
  // bundles with this course, for "save with a bundle"
  const bundleRows = await db.bundle.findMany({ where: { isActive: true, courseIds: { has: course.id } }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], take: 3 });
  const bundleCourses = bundleRows.length ? await db.course.findMany({ where: { id: { in: bundleRows.flatMap((b) => b.courseIds) } }, select: { id: true, name: true, fee: true, registrationFee: true } }) : [];
  const bundles = bundleRows.map((b) => {
    const list = b.courseIds.map((id) => bundleCourses.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c);
    return { ...b, list, saving: bundleSaving(list.reduce((a, c) => a + onlinePrice(c), 0), toNumber(b.price)) };
  });
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Course",
    name: course.name,
    description: course.summary || course.description || course.name,
    provider: { "@type": "Organization", name: settings.academy_name, sameAs: await siteUrl() },
    ...(rating !== null && { aggregateRating: { "@type": "AggregateRating", ratingValue: rating, reviewCount: course.reviews.length } }),
    offers: { "@type": "Offer", category: price > 0 ? "Paid" : "Free", price, priceCurrency: "INR" },
    hasCourseInstance: { "@type": "CourseInstance", courseMode: course.mode === "OFFLINE" ? "Onsite" : course.mode === "ONLINE" ? "Online" : "Blended" },
  };
  const highlights = Array.isArray(course.highlights) ? course.highlights.filter((item): item is string => typeof item === "string") : [];
  const checkout = course.mode === "ONLINE" || course.mode === "HYBRID";
  const actionHref = checkout ? `/checkout/${course.slug}` : `/enquiry?course=${course.id}`;
  const level = course.level.toLowerCase().replace("_", " ");
  const facts = [
    { icon: ClockIcon, label: "Duration", value: duration(course.durationValue, course.durationUnit) },
    { icon: AcademicCapIcon, label: "Level", value: level.charAt(0).toUpperCase() + level.slice(1) },
    { icon: ComputerDesktopIcon, label: "Format", value: course.mode === "OFFLINE" ? "In the studio" : course.mode === "ONLINE" ? "Online" : "Studio + online" },
    ...(course.totalHours ? [{ icon: UserGroupIcon, label: "Guided hours", value: `${course.totalHours} hours` }] : []),
  ];

  return (
    <PublicShell settings={settings}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <section className="border-b border-line bg-card">
        <div className={`${container} py-10 lg:py-14`}>
          <Link href="/courses" className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-primary"><ArrowLeftIcon className="size-4" /> All courses</Link>
          <div className="mt-8 grid items-center gap-10 lg:grid-cols-[1.1fr_.9fr]">
            <div>
              <Eyebrow>{course.category.name}</Eyebrow>
              <h1 className="mt-5 font-serif text-5xl font-semibold leading-[1.02] tracking-tight text-secondary sm:text-6xl">{course.name}</h1>
              {course.summary && <p className="mt-6 max-w-2xl text-lg leading-8 text-muted">{course.summary}</p>}
              <dl className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
                {facts.map((f) => (
                  <div key={f.label} className="rounded-2xl border border-line bg-surface p-4">
                    <f.icon className="size-5 text-primary" />
                    <dt className="mt-3 text-xs text-muted">{f.label}</dt>
                    <dd className="text-sm font-semibold text-secondary">{f.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <Photo src={courseImage(course.image, course.name, course.category.name)} className="aspect-[4/3] rounded-[2rem]" />
          </div>
        </div>
      </section>

      <div className={`${container} grid gap-12 py-16 lg:grid-cols-[1fr_380px] lg:py-20`}>
        <div className="min-w-0">
          {course.description && (
            <section>
              <h2 className="font-serif text-3xl font-semibold text-secondary">About this course</h2>
              <div className="mt-4 max-w-2xl whitespace-pre-line text-[15px] leading-8 text-muted">{course.description}</div>
            </section>
          )}
          {highlights.length > 0 && (
            <section className="mt-14 first:mt-0">
              <h2 className="font-serif text-3xl font-semibold text-secondary">What you&apos;ll learn</h2>
              <ul className="mt-6 grid gap-4 sm:grid-cols-2">
                {highlights.map((item) => (
                  <li key={item} className="flex gap-3 rounded-2xl border border-line bg-card p-4 text-[15px] leading-6 text-secondary">
                    <CheckCircleIcon className="size-6 shrink-0 text-primary" />{item}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {course.modules.length > 0 && (
            <section className="mt-14 first:mt-0">
              <h2 className="font-serif text-3xl font-semibold text-secondary">Course outline</h2>
              <p className="mt-2 text-sm text-muted">{course.modules.length} modules</p>
              <div className="mt-6 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-card">
                {course.modules.map((module, index) => (
                  <details key={module.id} className="group" open={index === 0}>
                    <summary className="flex cursor-pointer list-none items-center gap-4 px-6 py-5">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-primary">{index + 1}</span>
                      <span className="flex-1 font-semibold text-secondary">{module.title}</span>
                      <PlusIcon className="size-5 text-primary transition group-open:rotate-45" />
                    </summary>
                    {module.topics.length > 0 && (
                      <ul className="space-y-2 px-6 pb-6 pl-[4.75rem] text-sm text-muted">
                        {module.topics.map((topic) => <li key={topic.title} className="list-disc">{topic.title}</li>)}
                      </ul>
                    )}
                  </details>
                ))}
              </div>
            </section>
          )}
          {lessonCount > 0 && (
            <section className="mt-14 first:mt-0">
              <h2 className="font-serif text-3xl font-semibold text-secondary">Online lessons</h2>
              <p className="mt-2 text-sm text-muted">{course.sections.length} sections · {lessonCount} lessons</p>
              <div className="mt-6 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-card">
                {course.sections.map((sec, index) => (
                  <details key={sec.id} className="group" open={index === 0}>
                    <summary className="flex cursor-pointer list-none items-center gap-4 px-6 py-5">
                      <span className="flex-1 font-semibold text-secondary">{sec.title}</span>
                      <span className="text-xs text-muted">{sec.lessons.length} lessons</span>
                      <PlusIcon className="size-5 text-primary transition group-open:rotate-45" />
                    </summary>
                    <ul className="space-y-1 px-6 pb-5">
                      {sec.lessons.map((l) => {
                        const dur = formatDuration(l.video?.durationSec || l.durationSec);
                        return (
                          <li key={l.id} className="flex items-center gap-3 text-sm">
                            {l.isPreview ? <PlayCircleIcon className="size-5 shrink-0 text-primary" /> : <LockClosedIcon className="size-4 shrink-0 text-muted" />}
                            {l.isPreview ? <Link href={`/courses/${course.slug}/preview/${l.id}`} className="flex-1 font-medium text-primary hover:underline">{l.title}</Link> : <span className="flex-1 text-muted">{l.title}</span>}
                            {l.isPreview && <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-primary">Free preview</span>}
                            <span className="w-14 text-right text-xs tabular-nums text-muted">{dur || LESSON_KINDS[l.kind].split(" ")[0]}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                ))}
              </div>
            </section>
          )}
          {course.reviews.length > 0 && (
            <section className="mt-14 first:mt-0">
              <h2 className="font-serif text-3xl font-semibold text-secondary">What students say</h2>
              <p className="mt-2 flex items-center gap-2 text-sm text-muted"><StarIcon className="size-5 text-amber-400" /> <b className="text-secondary">{rating}</b> from {course.reviews.length} review{course.reviews.length === 1 ? "" : "s"}</p>
              <ul className="mt-6 grid gap-4 sm:grid-cols-2">
                {course.reviews.map((r) => (
                  <li key={r.id} className="rounded-2xl border border-line bg-card p-5">
                    <span className="flex">{[1, 2, 3, 4, 5].map((n) => <StarIcon key={n} className={`size-4 ${n <= r.rating ? "text-amber-400" : "text-line-strong"}`} />)}</span>
                    {r.body && <p className="mt-3 text-[15px] leading-7 text-ink">{r.body}</p>}
                    <p className="mt-3 text-sm font-semibold text-secondary">{r.student.name.split(" ")[0]}</p>
                    {r.reply && <p className="mt-3 rounded-xl bg-surface p-3 text-sm text-muted"><b className="text-secondary">{settings.academy_name}:</b> {r.reply}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="mt-14 first:mt-0 rounded-3xl bg-secondary p-8 text-on-dark">
            <h2 className="font-serif text-2xl font-semibold text-white">Every career course includes</h2>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {INCLUDED.map((x) => <li key={x} className="flex gap-3 text-sm"><CheckCircleIcon className="size-5 shrink-0 text-accent" />{x}</li>)}
            </ul>
          </section>
        </div>

        <aside className="h-fit rounded-[2rem] border border-line bg-card p-8 shadow-soft lg:sticky lg:top-28">
          <p className="text-sm text-muted">{checkout ? "Online price" : "Course fee"}</p>
          {checkout ? (
            <>
              <p className="mt-1 font-serif text-5xl font-semibold text-secondary">{free ? "Free" : formatINR(price)}</p>
              {!free && mrp > price && <p className="mt-1 text-sm text-muted"><s>{formatINR(mrp)}</s> · save {Math.round(((mrp - price) / mrp) * 100)}%</p>}
              <p className="mt-2 text-xs text-muted">{!free && toNumber(course.gstRate) > 0 ? (course.gstInclusive ? `Includes ${toNumber(course.gstRate)}% GST · ` : `+ ${toNumber(course.gstRate)}% GST · `) : ""}{course.accessDays ? `${course.accessDays} days access` : "Lifetime access"}</p>
            </>
          ) : (
            <>
              <p className="mt-1 font-serif text-5xl font-semibold text-secondary">{formatINR(course.fee)}</p>
              {Number(course.registrationFee) > 0 && <p className="mt-2 text-sm text-muted">+ {formatINR(course.registrationFee)} registration</p>}
            </>
          )}
          {rating !== null && <p className="mt-3 flex items-center gap-1.5 text-sm text-muted"><StarIcon className="size-4 text-amber-400" /><b className="text-secondary">{rating}</b> ({course.reviews.length})</p>}
          <ul className="mt-6 space-y-3 border-t border-line pt-6 text-sm text-secondary">
            <li className="flex gap-3"><CheckCircleIcon className="size-5 text-primary" />Easy instalment plans</li>
            <li className="flex gap-3"><CheckCircleIcon className="size-5 text-primary" />Free demo class before you join</li>
            <li className="flex gap-3"><CheckCircleIcon className="size-5 text-primary" />Weekday and weekend batches</li>
          </ul>
          <Link href={actionHref} className={`${btn} mt-7 w-full`}>{checkout ? (free ? "Enrol free" : lessonCount ? "Buy now" : "Enrol now") : "Enquire about this course"} <ArrowRightIcon className="size-4" /></Link>
          <Link href={`/enquiry?course=${course.id}`} className="mt-3 block text-center text-sm font-semibold text-primary hover:underline">{checkout ? "Have a question first?" : "Book a free demo"}</Link>
          {checkout && bundles.length > 0 && (
            <div className="mt-6 space-y-3 border-t border-line pt-6">
              <p className="text-xs font-bold uppercase tracking-[.16em] text-primary">Save with a bundle</p>
              {bundles.map((b) => (
                <Link key={b.id} href={`/checkout/bundle/${b.slug}`} className="block rounded-2xl border border-line p-4 transition hover:border-primary">
                  <p className="font-semibold text-secondary">{b.name}</p>
                  <p className="mt-1 text-xs text-muted">{b.list.map((c) => c.name).join(" + ")}</p>
                  <p className="mt-2 text-sm"><b className="text-secondary">{formatINR(b.price)}</b>{b.saving && <span className="text-muted"> · save {b.saving.percent}%</span>}</p>
                </Link>
              ))}
            </div>
          )}
        </aside>
      </div>
    </PublicShell>
  );
}
