import Link from "next/link";
import { ArrowRightIcon, ArrowUpRightIcon } from "@heroicons/react/24/outline";
import type { Settings } from "@/modules/settings/defaults";
import { BrandStyle } from "@/components/brand-style";
import { Wordmark } from "@/components/wordmark";

export function PublicSite({ settings, eyebrow, title, intro, children }: { settings: Settings; eyebrow: string; title: string; intro: string; children: React.ReactNode }) {
  return <main className="min-h-screen bg-surface text-ink"><BrandStyle settings={settings} /><PublicHeader settings={settings} /><section className="border-y border-line bg-card"><div className="mx-auto max-w-7xl px-5 py-16 lg:px-10 lg:py-20"><p className="text-[10px] font-bold tracking-[.24em] text-primary">{eyebrow}</p><h1 className="mt-5 max-w-4xl font-[family-name:var(--font-cormorant)] text-6xl leading-[.95] text-secondary sm:text-7xl">{title}</h1><p className="mt-6 max-w-2xl text-base leading-7 text-muted">{intro}</p></div></section><div className="mx-auto max-w-7xl px-5 py-14 lg:px-10 lg:py-20">{children}</div><PublicFooter settings={settings} /></main>;
}

export function PublicHeader({ settings }: { settings: Settings }) {
  return <header className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-5 lg:px-10"><Link href="/"><Wordmark name={settings.academy_name} logo={settings.logo} caption="Beauty Academy" /></Link><nav className="flex flex-wrap items-center justify-end gap-4 text-sm text-muted sm:gap-6" aria-label="Main navigation"><Link href="/courses" className="hover:text-primary">Courses</Link><Link href="/about" className="hidden hover:text-primary sm:inline">About</Link><Link href="/trainers" className="hidden hover:text-primary sm:inline">Trainers</Link><Link href="/gallery" className="hidden hover:text-primary sm:inline">Gallery</Link><Link href="/contact" className="hidden hover:text-primary sm:inline">Contact</Link><Link href="/login" className="hidden hover:text-primary sm:inline">Student login</Link><Link href="/enquiry" className="rounded-full bg-primary px-4 py-2.5 font-semibold text-white sm:px-5">Talk to admissions</Link></nav></header>;
}
export function PublicFooter({ settings }: { settings: Settings }) {
  const phone = settings.mobile.replace(/[^\d+]/g, "");
  const socials = [
    ["Instagram", settings.instagram_url],
    ["Facebook", settings.facebook_url],
    ["YouTube", settings.youtube_url],
  ].filter((item): item is [string, string] => Boolean(item[1]));
  return <footer className="border-t border-line bg-card">
    <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1.2fr] lg:px-10 lg:py-16">
      <div>
        <Link href="/" aria-label={`${settings.academy_name} home`}><Wordmark name={settings.academy_name} logo={settings.logo} caption="Beauty Academy" /></Link>
        <p className="mt-4 max-w-sm text-sm leading-6 text-muted">{settings.tagline}</p>
        {socials.length > 0 && <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium text-primary">{socials.map(([name, url]) => <a key={name} href={url} target="_blank" rel="noreferrer" className="hover:underline">{name} ↗</a>)}</div>}
      </div>
      <div><h2 className="text-xs font-bold tracking-[.16em] text-secondary">EXPLORE</h2><ul className="mt-4 space-y-3 text-sm text-muted"><li><Link className="hover:text-primary" href="/courses">Courses</Link></li><li><Link className="hover:text-primary" href="/trainers">Our trainers</Link></li><li><Link className="hover:text-primary" href="/gallery">Student work</Link></li><li><Link className="hover:text-primary" href="/about">About the academy</Link></li>{settings.feature_parlour && <li><Link className="hover:text-primary" href="/services">Beauty services</Link></li>}</ul></div>
      <div><h2 className="text-xs font-bold tracking-[.16em] text-secondary">QUICK LINKS</h2><ul className="mt-4 space-y-3 text-sm text-muted"><li><Link className="hover:text-primary" href="/enquiry">Course enquiry</Link></li><li><Link className="hover:text-primary" href="/login">Student login</Link></li><li><Link className="hover:text-primary" href="/contact">Contact us</Link></li><li><Link className="hover:text-primary" href="/policies/privacy">Privacy notice</Link></li><li><Link className="hover:text-primary" href="/policies/terms">Terms of use</Link></li><li><Link className="hover:text-primary" href="/policies/refunds">Refund information</Link></li></ul></div>
      <div><h2 className="text-xs font-bold tracking-[.16em] text-secondary">COME SAY HELLO</h2><address className="mt-4 space-y-3 text-sm not-italic leading-6 text-muted"><p>{settings.address}</p>{settings.mobile && <p><a className="hover:text-primary" href={`tel:${phone}`}>{settings.mobile}</a></p>}<p><a className="hover:text-primary" href={`mailto:${settings.email}`}>{settings.email}</a></p><p>{settings.hours}</p></address><Link href="/enquiry" className="mt-5 inline-flex rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white transition hover:-translate-y-0.5">Talk to admissions</Link></div>
    </div>
    <div className="border-t border-line"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs text-muted lg:px-10"><span>© {new Date().getFullYear()} {settings.academy_name}. All rights reserved.</span><Link className="hover:text-primary" href="/policies/data-deletion">Data and privacy requests</Link></div></div>
  </footer>;
}

export function PublicCta() { return <Link href="/enquiry" className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3.5 text-sm font-semibold text-white">Start a conversation <ArrowRightIcon className="h-4 w-4" /></Link>; }
export function TextCard({ title, children }: { title: string; children: React.ReactNode }) { return <article className="border border-line bg-card p-6 sm:p-8"><h2 className="font-[family-name:var(--font-cormorant)] text-3xl text-secondary">{title}</h2><div className="mt-3 text-sm leading-7 text-muted">{children}</div></article>; }
export function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) { return <a href={href} className="inline-flex items-center gap-2 font-semibold text-primary hover:underline">{children}<ArrowUpRightIcon className="h-4 w-4" /></a>; }
