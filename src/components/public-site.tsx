import Link from "next/link";
import { ArrowRightIcon, ArrowUpRightIcon, Bars3Icon, ClockIcon, EnvelopeIcon, MapPinIcon, PhoneIcon, XMarkIcon } from "@heroicons/react/24/outline";
import type { Settings } from "@/modules/settings/defaults";
import { formatINR, type DecimalLike } from "@/lib/money";
import { ANNOUNCEMENT, NAV } from "@/content/site";
import { BrandStyle } from "@/components/brand-style";
import { Wordmark } from "@/components/wordmark";
import { PixelReveal } from "@/components/pixel-reveal";
import { cx } from "@/components/ui";

// ───────────────────────── Shared styles ─────────────────────────

export const btn = "inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-700 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60";
export const btnOutline = "inline-flex items-center justify-center gap-2 rounded-full border border-secondary/15 bg-card px-6 py-3.5 text-sm font-semibold text-secondary transition hover:border-primary hover:text-primary";
export const btnLight = "inline-flex items-center justify-center gap-2 rounded-full bg-card px-6 py-3.5 text-sm font-semibold text-secondary transition hover:bg-accent";
export const field = "w-full rounded-xl border border-line-strong/60 bg-white px-4 py-3 text-[15px] text-ink outline-none transition placeholder:text-muted/70 focus:border-primary focus:ring-4 focus:ring-primary/10";
export const container = "mx-auto w-full max-w-7xl px-5 lg:px-8";

// ───────────────────────── Page shell ─────────────────────────

/** A standard inner page: header, a hero band with title and intro, the content and the footer. */
export function PublicSite({ settings, eyebrow, title, intro, children, aside, cta }: { settings: Settings; eyebrow: string; title: React.ReactNode; intro: string; children: React.ReactNode; aside?: React.ReactNode; cta?: boolean }) {
  return (
    <PublicShell settings={settings} cta={cta}>
      <section className="relative overflow-hidden border-b border-line bg-card">
        <div aria-hidden className="pointer-events-none absolute -right-40 -top-40 size-[28rem] rounded-full bg-accent/70 blur-3xl" />
        <div className={cx(container, "relative grid gap-10 py-16 lg:grid-cols-[1fr_auto] lg:items-end lg:py-24")}>
          <div className="max-w-3xl">
            <Eyebrow>{eyebrow}</Eyebrow>
            <h1 className="mt-5 font-serif text-5xl font-semibold leading-[1.02] tracking-tight text-secondary sm:text-6xl lg:text-7xl">{title}</h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-muted">{intro}</p>
          </div>
          {aside}
        </div>
      </section>
      <div className={cx(container, "py-16 lg:py-24")}>{children}</div>
    </PublicShell>
  );
}

/** Header + footer around any public page. `cta` adds the free-demo band; only the academy pages that sell courses turn it on. */
export function PublicShell({ settings, children, cta = false }: { settings: Settings; children: React.ReactNode; cta?: boolean }) {
  return (
    <main className="min-h-screen bg-surface text-ink" style={{ fontFamily: "var(--font-store, inherit)" }}>
      <BrandStyle settings={settings} />
      <PublicHeader settings={settings} />
      {children}
      {cta && <CtaBand />}
      <PublicFooter settings={settings} />
    </main>
  );
}

// ───────────────────────── Header ─────────────────────────

/** Main menu: academy pages first, then Services (salon) when it is switched on. Booking starts from the Services page. */
function navLinks(settings: Settings) {
  const links = NAV.filter((n) => n.href !== "/contact");
  if (settings.feature_parlour) links.push({ href: "/services", label: "Services" });
  return [...links, ...NAV.filter((n) => n.href === "/contact")];
}

export function PublicHeader({ settings }: { settings: Settings }) {
  return (
    <>
      <div className="bg-secondary px-4 py-2 text-center text-[11px] font-medium leading-5 tracking-wide text-on-dark sm:text-xs">{ANNOUNCEMENT}</div>
      <header className="relative z-40 border-b border-line/70 bg-surface">
        <div className={cx(container, "flex h-16 items-center justify-between gap-4 lg:h-18 lg:gap-6")}>
          <Link href="/" className="min-w-0 shrink" aria-label={`${settings.academy_name} home`}>
            <Wordmark name={settings.academy_name} logo={settings.logo} caption="Beauty Academy" />
          </Link>
          <nav className="hidden items-center gap-8 text-[15px] font-medium text-secondary/80 lg:flex" aria-label="Main navigation">
            {navLinks(settings).map((n) => <Link key={n.href} href={n.href} className="transition hover:text-primary">{n.label}</Link>)}
          </nav>
          <div className="hidden items-center gap-3 lg:flex">
            <Link href="/login" className="rounded-full px-4 py-2.5 text-sm font-semibold text-secondary transition hover:text-primary">Log in</Link>
            <Link href="/enquiry" className={cx(btn, "px-5 py-2.5")}>Free demo class</Link>
          </div>
          <details className="group lg:hidden">
            <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-full border border-line bg-card px-4 text-sm font-semibold text-secondary [&::-webkit-details-marker]:hidden" aria-label="Open menu">
              <Bars3Icon className="size-5 group-open:hidden" />
              <XMarkIcon className="hidden size-5 group-open:block" />
              Menu
            </summary>
            <div className="absolute inset-x-0 top-full border-b border-line bg-card shadow-pop">
              <nav className={cx(container, "grid divide-y divide-line py-2 text-base font-medium text-secondary")} aria-label="Mobile navigation">
                {navLinks(settings).map((n) => (
                  <Link key={n.href} href={n.href} className="flex items-center justify-between py-3.5 hover:text-primary">
                    {n.label}<ArrowRightIcon className="size-4 text-muted" />
                  </Link>
                ))}
              </nav>
              <div className={cx(container, "grid grid-cols-2 gap-3 pb-5 pt-2")}>
                <Link href="/login" className={cx(btnOutline, "px-4 py-3")}>Log in</Link>
                <Link href="/enquiry" className={cx(btn, "px-4 py-3")}>Free demo</Link>
              </div>
            </div>
          </details>
        </div>
      </header>
    </>
  );
}

// ───────────────────────── Footer ─────────────────────────

export function PublicFooter({ settings }: { settings: Settings }) {
  const phone = settings.mobile.replace(/[^\d+]/g, "");
  const socials = [
    ["Instagram", settings.instagram_url],
    ["Facebook", settings.facebook_url],
    ["YouTube", settings.youtube_url],
  ].filter((item): item is [string, string] => Boolean(item[1]));
  const col = "text-xs font-bold uppercase tracking-[.18em] text-on-dark";
  const linkCls = "transition hover:text-white";
  return (
    <footer className="bg-secondary text-on-dark-muted">
      <div className={cx(container, "grid gap-12 py-16 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.3fr] lg:py-20")}>
        <div>
          <Link href="/" className="inline-block rounded-xl bg-card px-4 py-3" aria-label={`${settings.academy_name} home`}>
            <Wordmark name={settings.academy_name} logo={settings.logo} caption="Beauty Academy" />
          </Link>
          <p className="mt-6 max-w-xs text-sm leading-7">{settings.tagline} Learn from working artists in a real studio.</p>
          {socials.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-2">
              {socials.map(([name, url]) => <a key={name} href={url} target="_blank" rel="noreferrer" className="rounded-full border border-line-dark px-4 py-2 text-xs font-semibold text-on-dark transition hover:bg-white/10">{name}</a>)}
            </div>
          )}
        </div>
        <div>
          <h2 className={col}>Academy</h2>
          <ul className="mt-5 space-y-3 text-sm">
            <li><Link className={linkCls} href="/courses">All courses</Link></li>
            <li><Link className={linkCls} href="/about">About us</Link></li>
            <li><Link className={linkCls} href="/trainers">Our trainers</Link></li>
            <li><Link className={linkCls} href="/gallery">Student work</Link></li>
          </ul>
          {settings.feature_parlour && (
            <>
              <h2 className={cx(col, "mt-10")}>Salon</h2>
              <ul className="mt-5 space-y-3 text-sm">
                <li><Link className={linkCls} href="/services">Services and prices</Link></li>
                <li><Link className={linkCls} href="/services#team">Our salon team</Link></li>
                <li><Link className={linkCls} href="/gallery#salon">Salon work</Link></li>
              </ul>
            </>
          )}
        </div>
        <div>
          <h2 className={col}>Help</h2>
          <ul className="mt-5 space-y-3 text-sm">
            <li><Link className={linkCls} href="/enquiry">Free demo class</Link></li>
            <li><Link className={linkCls} href="/login">Student log in</Link></li>
            <li><Link className={linkCls} href="/contact">Contact us</Link></li>
            <li><Link className={linkCls} href="/policies/refunds">Refund policy</Link></li>
            <li><Link className={linkCls} href="/policies/privacy">Privacy</Link></li>
            <li><Link className={linkCls} href="/policies/terms">Terms</Link></li>
          </ul>
        </div>
        <div>
          <h2 className={col}>Visit the studio</h2>
          <address className="mt-5 space-y-4 text-sm not-italic leading-6">
            <p className="flex gap-3"><MapPinIcon className="mt-0.5 size-5 shrink-0 text-accent" />{settings.address}</p>
            {settings.mobile && <p className="flex gap-3"><PhoneIcon className="mt-0.5 size-5 shrink-0 text-accent" /><a className={linkCls} href={`tel:${phone}`}>{settings.mobile}</a></p>}
            <p className="flex gap-3"><EnvelopeIcon className="mt-0.5 size-5 shrink-0 text-accent" /><a className={linkCls} href={`mailto:${settings.email}`}>{settings.email}</a></p>
            <p className="flex gap-3"><ClockIcon className="mt-0.5 size-5 shrink-0 text-accent" />{settings.hours}</p>
          </address>
        </div>
      </div>
      <div className={cx(container, "pb-10 lg:pb-14")}>
        <PixelReveal src="/images/branzia.png" alt="Branzia" width={1200} height={213} className="block h-auto w-full" />
      </div>
      <div className="border-t border-line-dark">
        <div className={cx(container, "flex flex-wrap items-center justify-between gap-3 py-6 text-xs")}>
          <span>© {new Date().getFullYear()} {settings.academy_name}. All rights reserved.</span>
          <Link className={linkCls} href="/policies/data-deletion">Data and privacy requests</Link>
        </div>
      </div>
    </footer>
  );
}

// ───────────────────────── Blocks ─────────────────────────

export function Eyebrow({ children, light }: { children: React.ReactNode; light?: boolean }) {
  return (
    <p className={cx("inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[.22em]", light ? "text-accent" : "text-primary")}>
      <span className={cx("h-px w-8", light ? "bg-accent" : "bg-primary")} />
      {children}
    </p>
  );
}

export function SectionHead({ eyebrow, title, intro, action, center }: { eyebrow: string; title: React.ReactNode; intro?: string; action?: React.ReactNode; center?: boolean }) {
  return (
    <div className={cx("mb-12 flex flex-wrap items-end justify-between gap-6", center && "flex-col items-center text-center")}>
      <div className={cx("max-w-2xl", center && "mx-auto")}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 className="mt-4 font-serif text-4xl font-semibold leading-[1.05] tracking-tight text-secondary sm:text-5xl">{title}</h2>
        {intro && <p className="mt-4 text-base leading-7 text-muted">{intro}</p>}
      </div>
      {action}
    </div>
  );
}

/** A photo as a CSS background, with a warm placeholder while it loads (dark when text sits on it and there's no photo). */
export function Photo({ src, className, children, shade }: { src?: string | null; className?: string; children?: React.ReactNode; shade?: boolean }) {
  return (
    <div
      className={cx("relative overflow-hidden bg-cover bg-center", shade && !src ? "bg-secondary" : "bg-accent", className)}
      style={src ? { backgroundImage: `${shade ? "linear-gradient(180deg, transparent 40%, rgba(20,16,13,.55)), " : ""}url("${src}")` } : undefined}
    >
      {children}
    </div>
  );
}

export type CourseCardData = {
  name: string;
  slug: string;
  summary: string | null;
  durationValue: number;
  durationUnit: string;
  fee: DecimalLike;
  image: string | null;
  level?: string;
  category: { name: string };
};

export function duration(value: number, unit: string) {
  const label = unit.toLowerCase();
  return `${value} ${value === 1 ? label.replace(/s$/, "") : label}`;
}

export function CourseCard({ course }: { course: CourseCardData }) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-3xl border border-line bg-card transition duration-300 hover:-translate-y-1 hover:shadow-lift">
      <Link href={`/courses/${course.slug}`} className="flex flex-1 flex-col">
        <Photo src={course.image} className="h-56">
          <span className="absolute left-4 top-4 rounded-full bg-card/95 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-secondary">{course.category.name}</span>
        </Photo>
        <div className="flex flex-1 flex-col p-6">
          <h3 className="font-serif text-[1.7rem] font-semibold leading-tight text-secondary">{course.name}</h3>
          <p className="mt-2 line-clamp-2 flex-1 text-sm leading-6 text-muted">{course.summary || "Practical, hands-on training with expert guidance and live-model practice."}</p>
          <div className="mt-6 flex items-center justify-between border-t border-line pt-4 text-sm">
            <span className="inline-flex items-center gap-1.5 text-muted"><ClockIcon className="size-4" />{duration(course.durationValue, course.durationUnit)}{course.level ? ` · ${course.level.toLowerCase().replace("_", " ")}` : ""}</span>
            {Number(course.fee) > 0 && <span className="font-semibold text-secondary">{formatINR(course.fee)}</span>}
          </div>
          <span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-primary">View course <ArrowRightIcon className="size-4 transition group-hover:translate-x-1" /></span>
        </div>
      </Link>
    </article>
  );
}

/** The closing call to action above the footer. */
export function CtaBand() {
  return (
    <section className="bg-surface pb-16 lg:pb-24">
      <div className={container}>
        <div className="relative overflow-hidden rounded-[2rem] bg-primary px-8 py-14 text-white sm:px-14 lg:py-16">
          <div aria-hidden className="absolute -right-24 -top-24 size-80 rounded-full bg-white/10" />
          <div aria-hidden className="absolute -bottom-32 right-40 size-72 rounded-full bg-white/5" />
          <div className="relative flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <h2 className="font-serif text-4xl font-semibold leading-tight sm:text-5xl">Not sure which course is right for you?</h2>
              <p className="mt-4 text-base leading-7 text-white/80">Come for a free demo class. Meet a trainer, try the techniques yourself and get honest advice on where to start.</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <Link href="/enquiry" className={btnLight}>Book a free demo <ArrowRightIcon className="size-4" /></Link>
              <Link href="/courses" className="inline-flex items-center gap-2 rounded-full border border-white/30 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10">Browse courses</Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function PublicCta({ label = "Book a free demo" }: { label?: string }) {
  return <Link href="/enquiry" className={btn}>{label} <ArrowRightIcon className="size-4" /></Link>;
}

export function TextCard({ title, children, icon }: { title: string; children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <article className="rounded-3xl border border-line bg-card p-7 sm:p-8">
      {icon && <span className="mb-5 grid size-12 place-items-center rounded-2xl bg-accent text-primary">{icon}</span>}
      <h2 className="font-serif text-2xl font-semibold text-secondary">{title}</h2>
      <div className="mt-3 text-[15px] leading-7 text-muted">{children}</div>
    </article>
  );
}

export function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <a href={href} className="inline-flex items-center gap-2 font-semibold text-primary hover:underline">{children}<ArrowUpRightIcon className="size-4" /></a>;
}
