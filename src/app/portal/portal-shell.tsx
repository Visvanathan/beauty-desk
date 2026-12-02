import Link from "next/link";
import { ArrowRightStartOnRectangleIcon } from "@heroicons/react/24/outline";
import type { Settings } from "@/modules/settings/defaults";
import { BrandStyle } from "@/components/brand-style";
import { Wordmark } from "@/components/wordmark";

/** Header and page frame shared by the student and client portal pages. */
export function PortalShell({
  settings,
  caption,
  logout,
  nav = [],
  active,
  children,
}: {
  settings: Settings;
  caption: string;
  logout: () => Promise<void>;
  nav?: { href: string; label: string }[];
  active?: string;
  children: React.ReactNode;
}) {
  return (
    <main className="min-h-screen bg-surface text-ink" style={{ fontFamily: "var(--font-store, inherit)" }}>
      <BrandStyle settings={settings} />
      <header className="sticky top-0 z-30 border-b border-line bg-card/90 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-6xl items-center gap-8 px-5">
          <Link href="/portal" className="shrink-0"><Wordmark name={settings.academy_name} logo={settings.logo} caption={caption} /></Link>
          {nav.length > 0 && (
            <nav className="flex gap-1 overflow-x-auto text-sm font-semibold" aria-label="Portal">
              {nav.map((n) => (
                <Link key={n.href} href={n.href} aria-current={active === n.href ? "page" : undefined} className={active === n.href ? "rounded-full bg-accent px-4 py-2 text-primary" : "rounded-full px-4 py-2 text-muted hover:text-secondary"}>
                  {n.label}
                </Link>
              ))}
            </nav>
          )}
          <form action={logout} className="ml-auto">
            <button className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-muted transition hover:bg-surface hover:text-primary">
              <ArrowRightStartOnRectangleIcon className="size-5" /> <span className="hidden sm:inline">Log out</span>
            </button>
          </form>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-5 py-10 lg:py-12">{children}</div>
    </main>
  );
}

export const PORTAL_NAV = [
  { href: "/portal", label: "Home" },
  { href: "/portal/learn", label: "My courses" },
  { href: "/portal/fees", label: "Fees" },
  { href: "/portal/certificates", label: "Certificates" },
];
