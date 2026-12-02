import type { ClusterItem } from "@/components/admin/cluster-nav";

export const CERTIFICATES_NAV: ClusterItem[] = [
  { label: "Eligible", href: "/admin/certificates", icon: "approve" },
  { label: "Issued", href: "/admin/certificates/issued", icon: "document" },
  { label: "Templates", href: "/admin/certificates/templates", icon: "swatch" },
];
