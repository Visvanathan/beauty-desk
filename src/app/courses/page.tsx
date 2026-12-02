import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, ClockIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { BrandStyle } from "@/components/brand-style";
import { PublicHeader, PublicFooter } from "@/components/public-site";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return { title: `Courses · ${settings.academy_name}`, description: "Explore beauty courses and find the right next step for your career." };
}

export default async function CoursesPage() {
  const settings = await getSettings();
  const courses = await db.course.findMany({ where: { status: "PUBLISHED" }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { name: true, slug: true, summary: true, durationValue: true, durationUnit: true, fee: true, image: true, mode: true, level: true, category: { select: { name: true } } } });
  return <main className="min-h-screen bg-surface text-ink"><BrandStyle settings={settings} /><PublicHeader settings={settings} /><section className="mx-auto max-w-7xl px-5 pb-14 pt-10 lg:px-10"><p className="text-[10px] font-bold tracking-[.24em] text-primary">LEARN A CRAFT. BUILD A CAREER.</p><h1 className="mt-4 max-w-3xl font-[family-name:var(--font-cormorant)] text-6xl leading-[.95] text-secondary sm:text-7xl">Find the course<br /><em className="text-primary">that feels like you.</em></h1><p className="mt-6 max-w-xl leading-7 text-muted">Explore our published programmes, compare the learning format and duration, then speak with our admissions team about the next batch.</p>{courses.length ? <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">{courses.map((course) => <article key={course.slug} className="overflow-hidden border border-line bg-card transition hover:-translate-y-1 hover:shadow-lift"><Link href={`/courses/${course.slug}`} className="block"><div className="h-52 bg-[#ead4c5] bg-cover bg-center" style={course.image ? { backgroundImage: `linear-gradient(180deg, transparent, rgba(29,26,22,.15)), url("${course.image}")` } : undefined} /><div className="p-6"><div className="flex items-center justify-between text-[10px] font-bold tracking-[.16em] text-primary"><span>{course.category.name}</span><span>{course.level.toLowerCase().replace("_", " ")}</span></div><h2 className="mt-3 font-[family-name:var(--font-cormorant)] text-3xl text-secondary">{course.name}</h2><p className="mt-2 min-h-12 text-sm leading-6 text-muted">{course.summary || "Build practical skills with guided learning and expert support."}</p><div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-sm"><span className="inline-flex items-center gap-2 text-muted"><ClockIcon className="h-4 w-4" />{course.durationValue} {course.durationUnit.toLowerCase()}</span><span className="font-semibold text-secondary">{formatINR(course.fee)}</span></div><span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-primary">Explore course <ArrowRightIcon className="h-4 w-4" /></span></div></Link></article>)}</div> : <div className="mt-12 border border-line bg-card p-8"><h2 className="text-xl font-semibold text-secondary">Courses are being updated</h2><p className="mt-2 text-sm text-muted">Contact our admissions team and we’ll help you find the right programme.</p><Link className="mt-5 inline-flex rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white" href="/enquiry">Ask about courses</Link></div>}</section><PublicFooter settings={settings} /></main>;
}
