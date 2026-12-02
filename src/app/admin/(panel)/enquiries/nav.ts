import type { ClusterItem } from "@/components/admin/cluster-nav";
import type { StaffWithRole } from "@/modules/team/access";

const ENQUIRIES_NAV: ClusterItem[] = [
  { label: "List", href: "/admin/enquiries", icon: "menu" },
  { label: "Board", href: "/admin/enquiries/board", icon: "squares" },
  { label: "Follow-ups", href: "/admin/enquiries/follow-ups", icon: "clock" },
  { label: "Reports", href: "/admin/enquiries/reports", icon: "chart" },
  { label: "QR posters", href: "/admin/enquiries/posters", icon: "qr" },
  { label: "Import", href: "/admin/enquiries/import", icon: "upload" },
  { label: "Counsellors", href: "/admin/enquiries/counsellors", icon: "users" },
];

/** Manager-only pages: counsellors keep to their own leads. */
const MANAGERS_ONLY = ["/posters", "/counsellors", "/import"];

/**
 * The Enquiries sub-navigation. Kept here, not in the client cluster-nav module, so the server can
 * filter it: posters, import and the counsellor list are for managers, not counsellors.
 */
export function enquiriesNav(me: StaffWithRole): ClusterItem[] {
  return me.role.ownRecordsOnly ? ENQUIRIES_NAV.filter((i) => !MANAGERS_ONLY.some((m) => i.href.endsWith(m))) : ENQUIRIES_NAV;
}
