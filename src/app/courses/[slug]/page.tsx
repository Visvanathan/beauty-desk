import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AcademicCapIcon, ArrowLeftIcon, ArrowRightIcon, CheckCircleIcon, ClockIcon, ComputerDesktopIcon, PlusIcon, UserGroupIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { courseImage } from "@/content/site";
import { btn, container, duration, Eyebrow, Photo, PublicShell } from "@/components/public-site";

type Props = PageProps<"/courses/[slug]">;

async function getCourse(slug: string) {
  return db.course.findFirst({
    where: { slug, status: "PUBLISHED" },
    include: { category: { select: { name: true } }, modules: { orderBy: { sortOrder: "asc" }, include: { topics: { orderBy: { sortOrder: "asc" }, select: { title: true } } } } },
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
          <section className="mt-14 first:mt-0 rounded-3xl bg-secondary p-8 text-on-dark">
            <h2 className="font-serif text-2xl font-semibold text-white">Every career course includes</h2>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {INCLUDED.map((x) => <li key={x} className="flex gap-3 text-sm"><CheckCircleIcon className="size-5 shrink-0 text-accent" />{x}</li>)}
            </ul>
          </section>
        </div>

        <aside className="h-fit rounded-[2rem] border border-line bg-card p-8 shadow-soft lg:sticky lg:top-28">
          <p className="text-sm text-muted">Course fee</p>
          <p className="mt-1 font-serif text-5xl font-semibold text-secondary">{formatINR(course.fee)}</p>
          {Number(course.registrationFee) > 0 && <p className="mt-2 text-sm text-muted">+ {formatINR(course.registrationFee)} registration</p>}
          <ul className="mt-6 space-y-3 border-t border-line pt-6 text-sm text-secondary">
            <li className="flex gap-3"><CheckCircleIcon className="size-5 text-primary" />Easy instalment plans</li>
            <li className="flex gap-3"><CheckCircleIcon className="size-5 text-primary" />Free demo class before you join</li>
            <li className="flex gap-3"><CheckCircleIcon className="size-5 text-primary" />Weekday and weekend batches</li>
          </ul>
          <Link href={actionHref} className={`${btn} mt-7 w-full`}>{checkout ? "Enrol now" : "Enquire about this course"} <ArrowRightIcon className="size-4" /></Link>
          <Link href={`/enquiry?course=${course.id}`} className="mt-3 block text-center text-sm font-semibold text-primary hover:underline">{checkout ? "Have a question first?" : "Book a free demo"}</Link>
        </aside>
      </div>
    </PublicShell>
  );
}
