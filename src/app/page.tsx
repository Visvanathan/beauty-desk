import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownIcon, ArrowRightIcon, ArrowUpRightIcon, CheckIcon, ClockIcon, SparklesIcon, StarIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { BrandStyle } from "@/components/brand-style";
import { PublicHeader, PublicFooter } from "@/components/public-site";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return { title: `${settings.academy_name} | Learn beauty. Build your future.`, description: settings.tagline };
}

function duration(value: number, unit: string) {
  const label = unit.toLowerCase();
  return `${value} ${value === 1 ? label.slice(0, -1) : label}`;
}

const eyebrow = "flex items-center gap-3 text-[10px] font-bold tracking-[.24em] text-primary";
const cta = "inline-flex items-center gap-3 rounded-full bg-primary px-6 py-3.5 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:shadow-lg";
const starIcons = <span className="flex gap-0.5 text-[#b38b53]">{[1, 2, 3, 4, 5].map((n) => <StarIcon key={n} className="h-3.5 w-3.5 fill-current" />)}</span>;

export default async function HomePage() {
  const settings = await getSettings();
  const courses = await db.course.findMany({
    where: { status: "PUBLISHED", featured: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }], take: 3,
    select: { id: true, name: true, slug: true, summary: true, durationValue: true, durationUnit: true, fee: true, image: true, category: { select: { name: true } } },
  });
  return (
    <main className="overflow-hidden bg-surface text-ink">
      <BrandStyle settings={settings} />
      <div className="flex items-center justify-center gap-2 bg-secondary px-4 py-2 text-center text-[10px] font-medium tracking-wide text-white sm:text-xs"><SparklesIcon className="h-4 w-4 text-accent" /> A new skill can change everything <span className="text-white/40">·</span> Admissions now open</div>
      <PublicHeader settings={settings} />

      <section className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 pb-16 pt-8 lg:min-h-[610px] lg:grid-cols-[.95fr_1.05fr] lg:px-10 lg:pb-24 lg:pt-10">
        <div className="relative z-10 max-w-xl">
          <div className={eyebrow}><span className="h-px w-7 bg-primary" /> YOUR NEXT CHAPTER STARTS HERE</div>
          <h1 className="mt-6 font-[family-name:var(--font-cormorant)] text-[clamp(3.6rem,8vw,6.6rem)] leading-[.88] tracking-[-.045em] text-secondary">Make your<br />passion your <em className="font-medium text-primary">profession.</em></h1>
          <p className="mt-7 max-w-md text-base leading-7 text-muted">{settings.tagline} Learn by doing, grow with expert mentors, and graduate ready to make your mark.</p>
          <div className="mt-8 flex flex-wrap items-center gap-5"><Link href="/courses" className={cta}>Explore our courses <ArrowRightIcon className="h-4 w-4" /></Link><a href="#approach" className="inline-flex items-center gap-2 text-sm font-medium text-secondary hover:text-primary"><span className="grid h-9 w-9 place-items-center rounded-full border border-line text-primary">↓</span> Get to know us</a></div>
          <div className="mt-10 flex items-center gap-3"><div className="flex -space-x-2"><span className="grid h-9 w-9 place-items-center rounded-full border-2 border-surface bg-[#ead4c5] text-xs font-semibold text-secondary">R</span><span className="grid h-9 w-9 place-items-center rounded-full border-2 border-surface bg-[#c9d2c4] text-xs font-semibold text-secondary">A</span><span className="grid h-9 w-9 place-items-center rounded-full border-2 border-surface bg-[#e8c2b0] text-xs font-semibold text-secondary">M</span><span className="grid h-9 w-9 place-items-center rounded-full border-2 border-surface bg-accent text-xs font-semibold text-primary">+</span></div><div>{starIcons}<p className="mt-1 text-xs text-muted">Built around real hands-on learning</p></div></div>
        </div>
        <div className="relative mx-auto h-[400px] w-full max-w-xl sm:h-[510px] lg:h-[560px]">
          <div className="absolute inset-0 overflow-hidden rounded-[46%_46%_5px_5px] bg-[#e9d4c5]" style={{ backgroundImage: "linear-gradient(180deg, transparent 50%, rgba(29,26,22,.18)), url('https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=1200&q=85')", backgroundSize: "cover", backgroundPosition: "center" }} />
          <div className="absolute bottom-8 left-[-14px] flex items-center gap-3 rounded-sm bg-card px-4 py-3 shadow-soft sm:bottom-12 sm:left-[-36px]"><span className="h-2 w-2 rounded-full bg-primary" /><span className="text-[9px] leading-4 tracking-[.15em] text-muted">LEARN THE ART.<br /><b className="text-secondary">OWN YOUR FUTURE.</b></span></div>
          <div className="absolute right-[-5px] top-10 flex items-center gap-3 rounded-sm bg-card/95 p-3.5 shadow-soft backdrop-blur sm:right-[-20px] sm:top-16"><span className="grid h-10 w-10 place-items-center rounded-full bg-accent text-primary"><SparklesIcon className="h-5 w-5" /></span><span className="text-xs leading-5 text-muted"><b className="text-secondary">Your talent,</b><br />with a little direction.</span></div>
          <span className="absolute bottom-2 right-1 text-[10px] font-semibold tracking-[.2em] text-white">01 <i className="mx-2 inline-block h-px w-8 bg-white/60 align-middle" /> 04</span>
        </div>
        <a href="#courses" className="absolute bottom-6 left-10 hidden items-center gap-2 text-[9px] font-semibold tracking-[.2em] text-muted lg:flex"><ArrowDownIcon className="h-4 w-4" /> SCROLL TO EXPLORE</a>
      </section>

      <section className="border-y border-line bg-card"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-12 gap-y-5 px-5 py-7 md:justify-between lg:px-10"><div><b className="font-[family-name:var(--font-cormorant)] text-2xl text-secondary">Learn</b><span className="ml-2 text-xs text-muted">by doing, every day</span></div><div><b className="font-[family-name:var(--font-cormorant)] text-2xl text-secondary">Small</b><span className="ml-2 text-xs text-muted">batches, real attention</span></div><div><b className="font-[family-name:var(--font-cormorant)] text-2xl text-secondary">Industry</b><span className="ml-2 text-xs text-muted">ready from day one</span></div><Link className="inline-flex items-center gap-2 text-xs font-semibold text-primary" href="/enquiry">Come see for yourself <ArrowUpRightIcon className="h-4 w-4" /></Link></div></section>

      <section className="mx-auto max-w-7xl px-5 py-20 lg:px-10 lg:py-28" id="courses">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-6"><div><div className={eyebrow}><span className="h-px w-7 bg-primary" /> FIND YOUR THING</div><h2 className="mt-4 font-[family-name:var(--font-cormorant)] text-5xl leading-[.98] tracking-tight text-secondary sm:text-6xl">A craft you love.<br /><em className="text-primary">A career you shape.</em></h2></div><Link href="/courses" className="inline-flex items-center gap-2 pb-1 text-sm font-semibold text-secondary transition hover:text-primary">See all courses <ArrowRightIcon className="h-4 w-4" /></Link></div>
        {courses.length ? <div className="grid gap-6 md:grid-cols-3">{courses.map((course, index) => <article className="group overflow-hidden border border-line bg-card transition duration-300 hover:-translate-y-1 hover:shadow-lift" key={course.id}>
          <div className="relative h-64 overflow-hidden bg-[#e9d4c5]" style={course.image ? { backgroundImage: `linear-gradient(180deg, transparent 50%, rgba(20,16,13,.3)), url("${course.image}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}><span className="absolute left-4 top-4 text-xs font-medium text-white/80">{String(index + 1).padStart(2, "0")}</span><span className="absolute bottom-4 left-4 rounded-full bg-card/90 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-secondary">{course.category.name}</span></div>
          <div className="p-6"><h3 className="font-[family-name:var(--font-cormorant)] text-2xl font-semibold text-secondary">{course.name}</h3><p className="mt-2 min-h-12 text-sm leading-6 text-muted">{course.summary || "Build practical skills with expert guidance and hands-on studio learning."}</p><div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-xs text-muted"><span className="inline-flex items-center gap-1.5"><ClockIcon className="h-4 w-4" />{duration(course.durationValue, course.durationUnit)}</span>{Number(course.fee) > 0 && <span>From {formatINR(course.fee)}</span>}</div><Link href={course.slug ? `/courses/${course.slug}` : "/courses"} className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-primary">Course details <ArrowUpRightIcon className="h-4 w-4 transition group-hover:translate-x-0.5" /></Link></div>
        </article>)}</div> : <div className="border border-line bg-card p-7"><p className="text-sm text-muted">There are no featured courses right now.</p><Link href="/courses" className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-primary">View all published courses <ArrowRightIcon className="h-4 w-4" /></Link></div>}
      </section>

      <section className="grid bg-[#eee8de] lg:grid-cols-2" id="approach"><div className="relative min-h-[360px] overflow-hidden bg-[#bba796] sm:min-h-[480px]" style={{ backgroundImage: "linear-gradient(0deg, rgba(29,26,22,.56), transparent 68%), url('https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=1200&q=85')", backgroundSize: "cover", backgroundPosition: "center" }}><div className="absolute bottom-10 left-7 text-white sm:bottom-14 sm:left-12"><span className="text-[10px] tracking-[.25em]">YOUR JOURNEY,</span><p className="mt-2 font-[family-name:var(--font-cormorant)] text-5xl leading-[.9]">beautifully<br />in motion.</p></div></div><div className="flex items-center px-7 py-16 sm:px-14 lg:px-16"><div className="max-w-lg"><div className={eyebrow}><span className="h-px w-7 bg-primary" /> MORE THAN A CLASSROOM</div><h2 className="mt-5 font-[family-name:var(--font-cormorant)] text-5xl leading-[.98] text-secondary">Confidence comes<br />from <em className="text-primary">doing.</em></h2><p className="mt-5 text-sm leading-7 text-muted">Beautiful work takes practice. Here, you spend less time watching and more time creating, with mentors who know the craft and care about your progress.</p><ul className="my-7 space-y-3 text-sm text-secondary"><li className="flex items-center gap-3"><CheckIcon className="h-4 w-4 text-primary" />Practice on real models and clients</li><li className="flex items-center gap-3"><CheckIcon className="h-4 w-4 text-primary" />Learn from working beauty professionals</li><li className="flex items-center gap-3"><CheckIcon className="h-4 w-4 text-primary" />Build a portfolio while you learn</li></ul><Link href="/enquiry" className={cta}>Take the first step <ArrowRightIcon className="h-4 w-4" /></Link></div></div></section>

      <section className="mx-auto grid max-w-7xl gap-12 px-5 py-20 md:grid-cols-[1.3fr_.7fr] md:items-center lg:px-10 lg:py-24" id="stories"><div className="relative pl-10 sm:pl-16"><span className="absolute left-0 top-[-2.3rem] font-[family-name:var(--font-cormorant)] text-8xl leading-none text-primary/20">“</span>{starIcons}<blockquote className="mt-5 max-w-3xl font-[family-name:var(--font-cormorant)] text-3xl leading-tight text-secondary sm:text-4xl">I came in with a love for makeup. I left with the confidence to make it my work.</blockquote><div className="mt-6 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-full bg-accent font-semibold text-primary">S</span><span className="text-xs"><b className="block text-secondary">A student, just like you</b><span className="mt-1 block text-muted">Professional Makeup Artistry</span></span></div></div><div className="border-l border-line pl-8 font-[family-name:var(--font-cormorant)] text-3xl leading-tight text-secondary md:pl-12">Every great career<br />begins with a <em className="text-primary">yes.</em><Link href="/enquiry" className="mt-5 flex items-center gap-2 font-sans text-sm font-semibold text-primary">Say yes to yours <ArrowRightIcon className="h-4 w-4" /></Link></div></section>

      <section className="bg-secondary px-5 py-16 text-white sm:py-20"><div className="mx-auto flex max-w-7xl flex-col justify-between gap-8 md:flex-row md:items-end lg:px-10"><div><div className="flex items-center gap-3 text-[10px] font-bold tracking-[.24em] text-accent"><span className="h-px w-7 bg-accent" /> YOUR FUTURE IS CALLING</div><h2 className="mt-5 font-[family-name:var(--font-cormorant)] text-5xl leading-[.95] sm:text-6xl">Let’s make something<br /><em className="text-[#dca58f]">beautiful of it.</em></h2></div><div className="max-w-sm"><p className="mb-5 text-sm leading-6 text-white/65">Tell us what you dream of doing. We’ll help you find the course that gets you there.</p><Link href="/enquiry" className="inline-flex items-center gap-3 rounded-full bg-card px-6 py-3.5 text-sm font-semibold text-secondary transition hover:-translate-y-0.5">Talk to a course advisor <ArrowRightIcon className="h-4 w-4" /></Link></div></div></section>

      <PublicFooter settings={settings} />
    </main>
  );
}
