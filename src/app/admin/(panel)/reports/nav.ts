import type { ClusterItem } from "@/components/admin/cluster-nav";
import { can, type StaffWithRole } from "@/modules/team/access";
import type { Permission } from "@/modules/team/permissions";

/**
 * Reports sub-navigation: the finance reports built here, then the reports that live with their
 * own section (shown when the staff member can open that section).
 */
export function reportsNav(me: StaffWithRole, features: { academy: boolean; online: boolean; bookings: boolean }): ClusterItem[] {
  const other: { item: ClusterItem; permission: Permission; on: boolean }[] = [
    { item: { label: "Enquiries", href: "/admin/enquiries/reports", icon: "chart", group: "In their section" }, permission: "enquiries.view", on: true },
    { item: { label: "Payments", href: "/admin/fees/payments", icon: "list", group: "In their section" }, permission: "fees.view", on: features.academy },
    { item: { label: "Dues list", href: "/admin/fees/dues", icon: "clock", group: "In their section" }, permission: "fees.view", on: features.academy },
    { item: { label: "Cash book", href: "/admin/fees/cash-book", icon: "calculator", group: "In their section" }, permission: "fees.view", on: features.academy },
    { item: { label: "Online learning", href: "/admin/learning/analytics", icon: "play", group: "In their section" }, permission: "learning.view", on: features.online },
    { item: { label: "Bookings bills", href: "/admin/bookings/bills", icon: "receipt", group: "In their section" }, permission: "parlour.view", on: features.bookings },
  ];
  return [
    { label: "Revenue", href: "/admin/reports/revenue", icon: "rupee" },
    { label: "Expenses and profit", href: "/admin/reports/profit", icon: "chart" },
    ...(features.academy
      ? ([
          { label: "Course performance", href: "/admin/reports/courses", icon: "book" },
          { label: "Pending fees", href: "/admin/reports/dues", icon: "clock" },
        ] as ClusterItem[])
      : []),
    { label: "GST summary", href: "/admin/reports/gst", icon: "receipt" },
    ...other.filter((o) => o.on && can(me, o.permission)).map((o) => o.item),
  ];
}
