import "server-only";
import { forbidden, redirect } from "next/navigation";
import { currentStaff } from "@/lib/auth/session";
import type { Permission } from "./permissions";

export type StaffWithRole = NonNullable<Awaited<ReturnType<typeof currentStaff>>>;

/** Does this staff member have the permission? Owner roles have every permission. */
export function can(staff: Pick<StaffWithRole, "role"> | null | undefined, permission: Permission): boolean {
  if (!staff) return false;
  if (staff.role.isOwner) return true;
  const list = Array.isArray(staff.role.permissions) ? (staff.role.permissions as string[]) : [];
  return list.includes(permission);
}

/**
 * Use at the top of every admin page and Server Action.
 * Redirects to the sign-in page when signed out, and shows 403 when the permission is missing.
 */
export async function requireStaff(permission?: Permission): Promise<StaffWithRole> {
  const staff = await currentStaff();
  if (!staff) redirect("/admin/login");
  if (permission && !can(staff, permission)) forbidden();
  return staff;
}

/** Branch ids this staff member may see; null = every branch (Owners and "All branches" roles). */
export function branchScope(staff: Pick<StaffWithRole, "role" | "branches">): number[] | null {
  return staff.role.isOwner || staff.role.allBranches ? null : staff.branches.map((b) => b.branchId);
}
