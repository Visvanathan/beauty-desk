import { db } from "@/lib/db";
import type { ClusterItem } from "@/components/admin/cluster-nav";

const LEARNING_NAV: ClusterItem[] = [
  { label: "Courses & content", href: "/admin/learning", icon: "play", match: ["/admin/learning", "/admin/learning/courses"] },
  { label: "Students", href: "/admin/learning/students", icon: "cap" },
  { label: "Assignments", href: "/admin/learning/assignments", icon: "approve" },
  { label: "Reviews", href: "/admin/learning/reviews", icon: "star" },
  { label: "Announcements", href: "/admin/learning/announcements", icon: "megaphone" },
  { label: "Analytics", href: "/admin/learning/analytics", icon: "chart" },
  { label: "Sales", href: "/admin/learning/orders", icon: "receipt" },
  { label: "Bundles", href: "/admin/learning/bundles", icon: "stack" },
  { label: "Coupons", href: "/admin/learning/coupons", icon: "ticket" },
];

/** The Online learning sub-navigation, with work waiting (assignments to grade, reviews to approve). */
export async function learningNav(): Promise<ClusterItem[]> {
  const [toGrade, toApprove] = await Promise.all([db.assignmentSubmission.count({ where: { status: "SUBMITTED" } }), db.review.count({ where: { status: "PENDING" } })]);
  return LEARNING_NAV.map((i) => (i.href.endsWith("/assignments") && toGrade ? { ...i, badge: toGrade } : i.href.endsWith("/reviews") && toApprove ? { ...i, badge: toApprove } : i));
}
