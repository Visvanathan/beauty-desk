import type { ClusterItem } from "@/components/admin/cluster-nav";

/** Bookings sub-navigation. */
export const PARLOUR_NAV: ClusterItem[] = [
  { label: "Bookings", href: "/admin/bookings", icon: "calendar", match: ["/admin/bookings"] },
  { label: "Bills", href: "/admin/bookings/bills", icon: "receipt" },
  { label: "Clients", href: "/admin/bookings/clients", icon: "contacts" },
  { label: "Services", href: "/admin/bookings/services", icon: "sparkles" },
  { label: "Packages", href: "/admin/bookings/packages", icon: "ticket" },
  { label: "Marketing", href: "/admin/bookings/marketing", icon: "megaphone" },
];

/** Stylists ("own records only") see just their own appointments. */
export const parlourNav = (me: { role: { ownRecordsOnly: boolean } }) => (me.role.ownRecordsOnly ? PARLOUR_NAV.slice(0, 1) : PARLOUR_NAV);
