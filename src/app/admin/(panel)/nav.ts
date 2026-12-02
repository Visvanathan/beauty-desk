import {
  AcademicCapIcon,
  BanknotesIcon,
  BookOpenIcon,
  CalendarDaysIcon,
  ChartBarIcon,
  ChatBubbleLeftRightIcon,
  ClipboardDocumentCheckIcon,
  ClockIcon,
  Cog6ToothIcon,
  CubeIcon,
  DocumentCheckIcon,
  FunnelIcon,
  HomeIcon,
  IdentificationIcon,
  MegaphoneIcon,
  PlayCircleIcon,
  PresentationChartLineIcon,
  ReceiptPercentIcon,
  ScissorsIcon,
  UserGroupIcon,
  UserPlusIcon,
} from "@heroicons/react/24/outline";
import type { Icon } from "@/components/ui";
import type { Permission } from "@/modules/team/permissions";
import type { SettingKey } from "@/modules/settings/defaults";

export type NavItem = {
  key: string;
  label: string;
  href: string;
  icon: Icon;
  /** URL prefix that marks the item active (defaults to href) */
  match?: string;
  permission?: Permission;
  /** hidden when this feature switch is off */
  feature?: SettingKey;
  external?: boolean;
  /** shown greyed with "Soon" until its build phase is done */
  soon?: boolean;
};
export type NavGroup = { label?: string; items: NavItem[] };

/**
 * Admin sidebar. Shared by the server layout (which decides what is visible) and the client sidebar
 * (which renders it). Items marked `soon` come in later build phases (README → Build plan).
 */
export const ADMIN_NAV: NavGroup[] = [
  {
    items: [{ key: "dashboard", label: "Dashboard", href: "/admin", icon: HomeIcon }],
  },
  {
    label: "Enquiries",
    items: [
      { key: "enquiries", label: "Enquiries", href: "/admin/enquiries", match: "/admin/enquiries", icon: FunnelIcon, permission: "enquiries.view" },
      { key: "inbox", label: "Inbox", href: "/admin/inbox", icon: ChatBubbleLeftRightIcon, permission: "whatsapp.view", soon: true },
    ],
  },
  {
    label: "Academy",
    items: [
      { key: "admissions", label: "Admissions", href: "/admin/admissions", icon: UserPlusIcon, permission: "admissions.view", feature: "feature_academy" },
      { key: "students", label: "Students", href: "/admin/students", icon: IdentificationIcon, permission: "students.view", feature: "feature_academy" },
      { key: "courses", label: "Courses", href: "/admin/courses", icon: BookOpenIcon, permission: "courses.view", feature: "feature_academy" },
      { key: "batches", label: "Batches", href: "/admin/batches", match: "/admin/batches", icon: CalendarDaysIcon, permission: "batches.view", feature: "feature_academy" },
      { key: "timetable", label: "Timetable", href: "/admin/timetable", icon: ClockIcon, permission: "batches.view", feature: "feature_academy" },
      { key: "trainers", label: "Trainers", href: "/admin/trainers", icon: PresentationChartLineIcon, permission: "batches.view", feature: "feature_academy" },
      { key: "attendance", label: "Attendance", href: "/admin/attendance", icon: ClipboardDocumentCheckIcon, permission: "attendance.view", feature: "feature_academy", soon: true },
      { key: "fees", label: "Fees", href: "/admin/fees/collect", match: "/admin/fees", icon: BanknotesIcon, permission: "fees.view", feature: "feature_academy" },
      { key: "certificates", label: "Certificates", href: "/admin/certificates", icon: DocumentCheckIcon, permission: "certificates.view", feature: "feature_academy", soon: true },
      { key: "learning", label: "Online learning", href: "/admin/learning", icon: PlayCircleIcon, permission: "learning.view", feature: "feature_online_learning", soon: true },
    ],
  },
  {
    label: "Parlour",
    items: [{ key: "parlour", label: "Parlour", href: "/admin/parlour", icon: ScissorsIcon, permission: "parlour.view", feature: "feature_parlour", soon: true }],
  },
  {
    label: "Operations",
    items: [
      { key: "inventory", label: "Inventory", href: "/admin/inventory", icon: CubeIcon, permission: "inventory.view", feature: "feature_inventory", soon: true },
      { key: "expenses", label: "Expenses", href: "/admin/expenses", icon: ReceiptPercentIcon, permission: "expenses.view", soon: true },
      { key: "reports", label: "Reports", href: "/admin/reports", icon: ChartBarIcon, permission: "reports.view", soon: true },
      { key: "whatsapp", label: "WhatsApp broadcasts", href: "/admin/whatsapp", icon: MegaphoneIcon, permission: "whatsapp.view", feature: "feature_whatsapp", soon: true },
    ],
  },
  {
    label: "Account",
    items: [
      { key: "settings", label: "Settings", href: "/admin/settings/general", match: "/admin/settings", icon: Cog6ToothIcon, permission: "settings.view" },
      { key: "team", label: "Team", href: "/admin/team/users", match: "/admin/team", icon: UserGroupIcon, permission: "team.view" },
      { key: "website", label: "View website", href: "/", icon: AcademicCapIcon, external: true },
    ],
  },
];
