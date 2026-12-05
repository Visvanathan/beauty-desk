"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bars3Icon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { ArrowLeftStartOnRectangleIcon, UserCircleIcon } from "@heroicons/react/20/solid";
import { cx } from "@/components/ui";
import { Toaster } from "@/components/admin/action-modal";
import { NotificationsBell } from "@/components/admin/notifications-bell";
import { ADMIN_NAV } from "./nav";

type Props = {
  initialCollapsed: boolean;
  visible: string[];
  /** items whose build phase isn't done yet: shown with a "Soon" tag */
  soon?: string[];
  badges: Record<string, number>;
  unreadNotifications: number;
  admin: { name: string; email: string; role: string };
  wordmark: ReactNode;
  logout: () => Promise<void>;
  children: ReactNode;
};

/** Remembered in a cookie so the server renders the sidebar in the right state (no flicker). */
const COOKIE = "admin_sidebar";

export function AdminShell({ initialCollapsed, visible, soon = [], badges, unreadNotifications, admin, wordmark, logout, children }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => menuRef.current && !menuRef.current.contains(e.target as Node) && setMenuOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  const toggleCollapsed = () => {
    const next = !collapsed;
    document.cookie = `${COOKIE}=${next ? "collapsed" : "open"}; path=/admin; max-age=31536000; samesite=lax`;
    setCollapsed(next);
  };

  const show = new Set(visible);
  const groups = ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => show.has(i.key)) })).filter((g) => g.items.length);
  const isActive = (href: string, match?: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(match ?? href));
  const initials = admin.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  const narrow = collapsed && !mobileOpen;

  const nav = (
    <nav className={cx("flex flex-col gap-y-7 px-4 py-8", narrow && "items-center px-3")}>
      {groups.map((group, gi) => {
        const closed = group.label ? closedGroups.includes(group.label) : false;
        return (
          <div key={group.label ?? gi} className="w-full">
            {group.label && !narrow && (
              <button
                type="button"
                className="mb-2 flex w-full items-center justify-between px-2 text-sm font-medium text-gray-500"
                onClick={() => setClosedGroups((c) => (closed ? c.filter((x) => x !== group.label) : [...c, group.label!]))}
                aria-expanded={!closed}
              >
                {group.label}
                <ChevronUpIcon className={cx("size-5 text-gray-400 transition", closed && "rotate-180")} />
              </button>
            )}
            {!closed && (
              <ul className="flex flex-col gap-y-1">
                {group.items.map((item) => {
                  const active = !item.external && isActive(item.href, item.match);
                  const badge = badges[item.key];
                  const isSoon = soon.includes(item.key);
                  const IconCmp = item.icon;
                  return (
                    <li key={item.key}>
                      {isSoon ? (
                        <span
                          title={narrow ? `${item.label} (coming soon)` : "Coming in a later build phase"}
                          className={cx("relative flex cursor-default items-center gap-x-3 rounded-lg px-2 py-2 text-sm font-medium text-gray-400", narrow && "justify-center")}
                        >
                          <IconCmp className="size-6 shrink-0 text-gray-300" aria-hidden />
                          {!narrow && <span className="flex-1 truncate">{item.label}</span>}
                          {!narrow && <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gray-400">Soon</span>}
                        </span>
                      ) : (
                      <Link
                        href={item.href}
                        target={item.external ? "_blank" : undefined}
                        onClick={() => setMobileOpen(false)}
                        title={narrow ? item.label : undefined}
                        className={cx(
                          "relative flex items-center gap-x-3 rounded-lg px-2 py-2 text-sm font-medium outline-none transition duration-75",
                          active ? "bg-gray-100 text-primary-600" : "text-gray-700 hover:bg-gray-100 focus-visible:bg-gray-100",
                          narrow && "justify-center",
                        )}
                      >
                        <IconCmp className={cx("size-6 shrink-0", active ? "text-primary-600" : "text-gray-400")} aria-hidden />
                        {!narrow && <span className="flex-1 truncate">{item.label}</span>}
                        {!narrow && badge ? (
                          <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-600 ring-1 ring-inset ring-red-600/10">{badge}</span>
                        ) : null}
                        {narrow && badge ? <span className="absolute right-1 top-1 size-2 rounded-full bg-red-500" /> : null}
                      </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      {/* ───── Topbar ───── */}
      <header className="sticky top-0 z-30 flex h-16 print:hidden items-center gap-x-4 border-b border-gray-950/5 bg-white px-4 md:px-6">
        <button type="button" onClick={() => setMobileOpen(true)} className="-m-1.5 rounded-lg p-1.5 text-gray-400 hover:text-gray-500 lg:hidden" aria-label="Open sidebar">
          <Bars3Icon className="size-6" />
        </button>
        <button
          type="button"
          onClick={toggleCollapsed}
          className="-m-1.5 hidden rounded-lg p-1.5 text-gray-400 hover:text-gray-500 lg:block"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRightIcon className="size-6" /> : <ChevronLeftIcon className="size-6" />}
        </button>
        <Link href="/admin" className="flex h-10 items-center">{wordmark}</Link>

        <div className="ms-auto flex items-center gap-x-4">
          <form
            role="search"
            className="hidden sm:block"
            onSubmit={(e) => {
              e.preventDefault();
              const q = new FormData(e.currentTarget).get("q");
              router.push(`/admin/students?q=${encodeURIComponent(String(q ?? ""))}`);
            }}
          >
            <label className="flex w-60 items-center gap-2 rounded-lg bg-white px-3 py-1.5 shadow-sm ring-1 ring-gray-950/10 focus-within:ring-2 focus-within:ring-primary-600">
              <MagnifyingGlassIcon className="size-5 text-gray-400" aria-hidden />
              <input name="q" placeholder="Search students, phone…" className="w-full border-0 bg-transparent p-0 text-sm placeholder:text-gray-400 focus:ring-0 focus:outline-none" aria-label="Search students" />
            </label>
          </form>
          <NotificationsBell initialUnread={unreadNotifications} />
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="grid size-8 place-items-center rounded-full bg-gray-950 text-xs font-semibold text-white"
              aria-label="Account menu"
              aria-expanded={menuOpen}
            >
              {initials || "A"}
            </button>
            {menuOpen && (
              <div className="absolute right-0 mt-2 w-60 overflow-hidden rounded-lg bg-white shadow-lg ring-1 ring-gray-950/5">
                <div className="border-b border-gray-100 px-4 py-3">
                  <p className="truncate text-sm font-medium text-gray-950">{admin.name}</p>
                  <p className="truncate text-xs text-gray-500">{admin.email} · {admin.role}</p>
                </div>
                <Link href="/admin/profile" className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50" onClick={() => setMenuOpen(false)}>
                  <UserCircleIcon className="size-5 text-gray-400" /> Profile
                </Link>
                <form action={logout}>
                  <button type="submit" className="flex w-full items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
                    <ArrowLeftStartOnRectangleIcon className="size-5 text-gray-400" /> Sign out
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="flex">
        {/* ───── Sidebar (desktop) ───── */}
        <aside
          className={cx(
            "sticky top-16 hidden h-[calc(100vh-4rem)] shrink-0 overflow-y-auto lg:block print:hidden",
            collapsed ? "w-20" : "w-72",
          )}
        >
          {nav}
        </aside>

        {/* ───── Sidebar (mobile drawer) ───── */}
        {mobileOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-gray-950/50" onClick={() => setMobileOpen(false)} />
            <aside className="relative h-full w-80 max-w-[85vw] overflow-y-auto bg-white shadow-xl">
              <div className="flex h-16 items-center justify-between border-b border-gray-950/5 px-4">
                {wordmark}
                <button type="button" onClick={() => setMobileOpen(false)} className="rounded-lg p-1.5 text-gray-400" aria-label="Close sidebar">
                  <XMarkIcon className="size-6" />
                </button>
              </div>
              {nav}
            </aside>
          </div>
        )}

        <main className="min-w-0 flex-1 px-4 py-8 md:px-6 lg:px-8 print:p-0">{children}</main>
        <Toaster />
      </div>
    </div>
  );
}
