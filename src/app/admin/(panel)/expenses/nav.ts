import type { ClusterItem } from "@/components/admin/cluster-nav";

/** Expenses sub-navigation. */
export const EXPENSES_NAV: ClusterItem[] = [
  { label: "Expenses", href: "/admin/expenses", icon: "rupee" },
  { label: "Recurring", href: "/admin/expenses/recurring", icon: "calendar" },
  { label: "Trainer payouts", href: "/admin/expenses/payouts", icon: "cash" },
  { label: "Categories", href: "/admin/expenses/categories", icon: "tag" },
];
