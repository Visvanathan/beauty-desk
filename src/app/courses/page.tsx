import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { formatINR, toNumber } from "@/lib/money";
import { onlinePrice } from "@/modules/learning/checkout";
import { bundleSaving } from "@/modules/learning/rules";
import { getSettings } from "@/modules/settings/service";
import { btn, CourseCard, PublicSite } from "@/components/public-site";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return { title: `Courses · ${settings.academy_name}`, description: "Makeup, hair, skin and nail courses for beginners and professionals." };
}

export default async function CoursesPage() {
  const settings = await getSettings();
  const courses = await db.course.findMany({
    where: { status: "PUBLISHED" },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, slug: true, summary: true, durationValue: true, durationUnit: true, fee: true, image: true, level: true, category: { select: { name: true } } },
  });
  const bundleRows = settings.feature_online_learning ? await db.bundle.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }) : [];
  const bundleCourses = bundleRows.length
    ? await db.course.findMany({ where: { id: { in: bundleRows.flatMap((b) => b.courseIds) }, status: "PUBLISHED" }, select: { id: true, name: true, fee: true, registrationFee: true } })
    : [];
  const bundles = bundleRows
    .map((b) => {
      const list = b.courseIds.map((id) => bundleCourses.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c);
      return { ...b, list, saving: bundleSaving(list.reduce((a, c) => a + onlinePrice(c), 0), toNumber(b.price)) };
    })
    .filter((b) => b.list.length === b.courseIds.length);
  // group by category, keeping the catalogue order
  const groups = new Map<string, typeof courses>();
  for (const c of courses) groups.set(c.category.name, [...(groups.get(c.category.name) ?? []), c]);

  return (
    <PublicSite
      settings={settings}
      cta
      eyebrow="Courses"
      title={<>Find the course <em className="text-primary">that feels like you.</em></>}
      intro="From two-week short courses to six-month career programmes, every course is hands-on and taught in small batches. Not sure where to start? Book a free demo and we'll help you choose."
    >
      {courses.length > 0 && groups.size > 1 && (
        <nav className="-mt-4 mb-12 flex flex-wrap gap-2" aria-label="Course categories">
          {[...groups.keys()].map((name) => (
            <a key={name} href={`#${encodeURIComponent(name)}`} className="rounded-full border border-line bg-card px-4 py-2 text-sm font-medium text-secondary transition hover:border-primary hover:text-primary">{name}</a>
          ))}
        </nav>
      )}
      {bundles.length > 0 && (
        <section className="mb-16">
          <h2 className="mb-6 font-serif text-3xl font-semibold text-secondary">Online course bundles</h2>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {bundles.map((b) => (
              <Link key={b.id} href={`/checkout/bundle/${b.slug}`} className="group flex flex-col rounded-[2rem] border border-line bg-card p-7 transition hover:border-primary">
                <p className="text-xs font-bold uppercase tracking-[.16em] text-primary">{b.list.length} courses{b.saving ? ` · save ${b.saving.percent}%` : ""}</p>
                <h3 className="mt-3 font-serif text-2xl font-semibold leading-tight text-secondary">{b.name}</h3>
                {b.description && <p className="mt-2 text-sm leading-6 text-muted">{b.description}</p>}
                <ul className="mt-4 flex-1 space-y-1 text-sm text-secondary">{b.list.map((c) => <li key={c.id}>· {c.name}</li>)}</ul>
                <p className="mt-6 text-lg font-semibold text-secondary">{formatINR(b.price)}{b.saving && <s className="ml-2 text-sm font-normal text-muted">{formatINR(b.price ? toNumber(b.price) + b.saving.amount : 0)}</s>}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
      {courses.length ? (
        <div className="space-y-16">
          {[...groups.entries()].map(([name, list]) => (
            <section key={name} id={encodeURIComponent(name)} className="scroll-mt-28">
              {groups.size > 1 && <h2 className="mb-6 font-serif text-3xl font-semibold text-secondary">{name}</h2>}
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {list.map((course) => <CourseCard key={course.id} course={course} />)}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="rounded-[2rem] border border-line bg-card p-10 text-center">
          <h2 className="font-serif text-3xl font-semibold text-secondary">New batches are being scheduled</h2>
          <p className="mx-auto mt-3 max-w-md text-[15px] leading-7 text-muted">Our course list is being updated. Talk to a counsellor and we&apos;ll tell you what&apos;s starting next.</p>
          <Link className={`${btn} mt-7`} href="/enquiry">Ask about courses</Link>
        </div>
      )}
    </PublicSite>
  );
}
