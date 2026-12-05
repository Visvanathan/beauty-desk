import type { ClusterItem } from "@/components/admin/cluster-nav";

/** Appointments sub-navigation. */
export const PARLOUR_NAV: ClusterItem[] = [
  { label: "Appointments", href: "/admin/parlour", icon: "calendar", match: ["/admin/parlour"] },
  { label: "Bills", href: "/admin/parlour/bills", icon: "receipt" },
  { label: "Clients", href: "/admin/parlour/clients", icon: "contacts" },
  { label: "Services", href: "/admin/parlour/services", icon: "sparkles" },
  { label: "Packages", href: "/admin/parlour/packages", icon: "ticket" },
  { label: "Marketing", href: "/admin/parlour/marketing", icon: "megaphone" },
];

/** Stylists ("own records only") see just their own appointments. */
export const parlourNav = (me: { role: { ownRecordsOnly: boolean } }) => (me.role.ownRecordsOnly ? PARLOUR_NAV.slice(0, 1) : PARLOUR_NAV);
