import { db } from "@/lib/db";
import type { ClusterItem } from "@/components/admin/cluster-nav";
import { branchScope, type StaffWithRole } from "@/modules/team/access";

const FEES_NAV: ClusterItem[] = [
  { label: "Collect fee", href: "/admin/fees/collect", icon: "cash" },
  { label: "Dues", href: "/admin/fees/dues", icon: "clock" },
  { label: "Payments", href: "/admin/fees/payments", icon: "list" },
  { label: "Cash book", href: "/admin/fees/cash-book", icon: "calculator" },
  { label: "Refunds", href: "/admin/fees/refunds", icon: "refund" },
  { label: "Discount approvals", href: "/admin/fees/approvals", icon: "approve" },
];

/**
 * The Fees sub-navigation, with the number of discount approvals waiting. Kept here, not in the
 * client cluster-nav module, so the server can add the counter.
 */
export async function feesNav(me: StaffWithRole): Promise<ClusterItem[]> {
  const scope = branchScope(me);
  const waiting = await db.discountApproval.count({ where: { status: "PENDING", ...(scope && { admission: { student: { branchId: { in: scope } } } }) } });
  return FEES_NAV.map((i) => (i.href.endsWith("/approvals") && waiting ? { ...i, badge: waiting } : i));
}
