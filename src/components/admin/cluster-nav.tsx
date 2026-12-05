"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  BookOpenIcon,
  CalendarDaysIcon,
  ClockIcon,
  HomeModernIcon,
  SunIcon,
  ChatBubbleBottomCenterTextIcon,
  CubeIcon,
  DevicePhoneMobileIcon,
  EnvelopeIcon,
  ShieldCheckIcon,
  SparklesIcon,
  SwatchIcon,
  TagIcon,
  UserGroupIcon,
  BuildingStorefrontIcon,
  HomeIcon,
  PhotoIcon,
  InboxIcon,
  ChatBubbleOvalLeftEllipsisIcon,
  UsersIcon,
  Squares2X2Icon,
  ChatBubbleLeftRightIcon,
  Bars3BottomLeftIcon,
  MegaphoneIcon,
  DocumentTextIcon,
  RectangleStackIcon,
  ClipboardDocumentListIcon,
  ChevronUpIcon,
  PaperAirplaneIcon,
  RectangleGroupIcon,
  ChartBarIcon,
  ArrowUpTrayIcon,
  BanknotesIcon,
  CurrencyRupeeIcon,
  ListBulletIcon,
  ArrowUturnLeftIcon,
  CheckBadgeIcon,
  CalculatorIcon,
  PlayCircleIcon,
  QuestionMarkCircleIcon,
  StarIcon,
  ReceiptPercentIcon,
  TicketIcon,
  AcademicCapIcon,
} from "@heroicons/react/24/outline";
import { useState } from "react";
import { cx, type Icon } from "@/components/ui";

const ICONS: Record<string, Icon> = {
  tag: TagIcon,
  cube: CubeIcon,
  swatch: SwatchIcon,
  store: BuildingStorefrontIcon,
  envelope: EnvelopeIcon,
  phone: DevicePhoneMobileIcon,
  sparkles: SparklesIcon,
  users: UserGroupIcon,
  shield: ShieldCheckIcon,
  chat: ChatBubbleBottomCenterTextIcon,
  home: HomeIcon,
  photo: PhotoIcon,
  inbox: InboxIcon,
  comment: ChatBubbleOvalLeftEllipsisIcon,
  contacts: UsersIcon,
  squares: Squares2X2Icon,
  dm: ChatBubbleLeftRightIcon,
  menu: Bars3BottomLeftIcon,
  megaphone: MegaphoneIcon,
  document: DocumentTextIcon,
  stack: RectangleStackIcon,
  log: ClipboardDocumentListIcon,
  plane: PaperAirplaneIcon,
  group: RectangleGroupIcon,
  book: BookOpenIcon,
  calendar: CalendarDaysIcon,
  clock: ClockIcon,
  room: HomeModernIcon,
  sun: SunIcon,
  chart: ChartBarIcon,
  upload: ArrowUpTrayIcon,
  cash: BanknotesIcon,
  rupee: CurrencyRupeeIcon,
  list: ListBulletIcon,
  refund: ArrowUturnLeftIcon,
  approve: CheckBadgeIcon,
  calculator: CalculatorIcon,
  play: PlayCircleIcon,
  question: QuestionMarkCircleIcon,
  star: StarIcon,
  receipt: ReceiptPercentIcon,
  ticket: TicketIcon,
  cap: AcademicCapIcon,
};

export type ClusterIcon = keyof typeof ICONS;

export type ClusterItem = {
  label: string;
  href: string;
  icon: keyof typeof ICONS;
  /** a collapsible group heading this item sits under (e.g. "Reports") */
  group?: string;
  /** active when the path starts with any of these (defaults to href) */
  match?: string[];
  /** small counter on the right, e.g. unread messages */
  badge?: number;
};

/**
 * A cluster (Catalog, Settings, Team): a sub-navigation list on the left and the
 * page content on the right, like Filament's sub-navigation at "start".
 */
export function ClusterLayout({ items, children }: { items: ClusterItem[]; children: ReactNode }) {
  const pathname = usePathname();
  const [closed, setClosed] = useState<string[]>([]);
  // the item whose path matches most specifically wins, so /admin/courses/categories doesn't also light up "Courses"
  const score = (item: ClusterItem) => Math.max(0, ...(item.match ?? [item.href]).map((m) => (pathname === m || pathname.startsWith(`${m}/`) ? m.length : 0)));
  const best = Math.max(0, ...items.map(score));
  const isActive = (item: ClusterItem) => best > 0 && score(item) === best;
  const groups: { label?: string; items: ClusterItem[] }[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last.label === item.group) last.items.push(item);
    else groups.push({ label: item.group, items: [item] });
  }

  const link = (item: ClusterItem) => {
    const active = isActive(item);
    const IconCmp = ICONS[item.icon];
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          className={cx(
            "flex items-center gap-x-3 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition duration-75",
            active ? "bg-gray-100 text-primary-600" : "text-gray-700 hover:bg-gray-100",
          )}
        >
          <IconCmp className={cx("size-6", active ? "text-primary-600" : "text-gray-400")} aria-hidden />
          <span className="flex-1">{item.label}</span>
          {item.badge ? <span className="rounded-md bg-primary-50 px-1.5 py-0.5 text-xs font-semibold text-primary-700 ring-1 ring-primary-600/10">{item.badge}</span> : null}
        </Link>
      </li>
    );
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[18rem_minmax(0,1fr)] print:block">
      <nav aria-label="Section" className="flex gap-6 overflow-x-auto lg:flex-col lg:gap-7 print:hidden">
        {groups.map((g, i) => (
          <div key={g.label ?? i}>
            {g.label && (
              <button
                type="button"
                onClick={() => setClosed((c) => (c.includes(g.label!) ? c.filter((x) => x !== g.label) : [...c, g.label!]))}
                className="mb-2 hidden w-full items-center justify-between px-2 text-sm font-medium text-gray-500 lg:flex"
              >
                {g.label}
                <ChevronUpIcon className={cx("size-5 text-gray-400 transition", closed.includes(g.label) && "rotate-180")} />
              </button>
            )}
            {!(g.label && closed.includes(g.label)) && <ul className="flex gap-1 lg:flex-col">{g.items.map(link)}</ul>}
          </div>
        ))}
      </nav>
      <div className="min-w-0 space-y-6">{children}</div>
    </div>
  );
}

export const SETTINGS_NAV: ClusterItem[] = [
  { label: "General", href: "/admin/settings/general", icon: "store" },
  { label: "Branches", href: "/admin/settings/branches", icon: "store" },
  { label: "Admissions", href: "/admin/settings/admissions", icon: "inbox" },
  { label: "Fees", href: "/admin/settings/fees", icon: "rupee" },
  { label: "Attendance", href: "/admin/settings/attendance", icon: "calendar" },
  { label: "Certificates", href: "/admin/settings/certificates", icon: "approve" },
  { label: "Online learning", href: "/admin/settings/learning", icon: "play" },
  { label: "Bookings", href: "/admin/settings/appointments", icon: "calendar" },
  { label: "Sign-in", href: "/admin/settings/signin", icon: "contacts" },
  { label: "AI assistant", href: "/admin/settings/ai-assistant", icon: "sparkles" },
  { label: "Enquiries", href: "/admin/settings/enquiries", icon: "inbox", group: "Enquiries" },
  { label: "Pipeline & sources", href: "/admin/settings/enquiries/pipeline", icon: "squares", group: "Enquiries" },
];

export const COURSES_NAV: ClusterItem[] = [
  { label: "Courses", href: "/admin/courses", icon: "book" },
  { label: "Categories", href: "/admin/courses/categories", icon: "tag" },
];

export const BATCHES_NAV: ClusterItem[] = [
  { label: "Batches", href: "/admin/batches", icon: "calendar" },
  { label: "Classrooms", href: "/admin/batches/classrooms", icon: "room" },
  { label: "Holidays", href: "/admin/batches/holidays", icon: "sun" },
];

export const TEAM_NAV: ClusterItem[] = [
  { label: "Staff", href: "/admin/team/users", icon: "users" },
  { label: "Roles", href: "/admin/team/roles", icon: "shield" },
];

