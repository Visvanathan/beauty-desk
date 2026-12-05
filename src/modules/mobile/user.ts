import "server-only";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import type { StaffWithRole } from "@/modules/team/access";
import { ALL_PERMISSIONS } from "@/modules/team/permissions";

/** The signed-in staff member as the app sees it: what it may show (Owners get every permission), branches and the academy. */
export async function userPayload(me: Pick<StaffWithRole, "id" | "name" | "phone" | "email" | "photo" | "role" | "branches">, origin: string) {
  const [settings, branches] = await Promise.all([
    getSettings(),
    db.branch.findMany({ where: { isActive: true, ...(!me.role.isOwner && !me.role.allBranches && { id: { in: me.branches.map((b) => b.branchId) } }) }, select: { id: true, name: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  const abs = (url: string | null | undefined) => (url ? (/^https?:\/\//.test(url) ? url : origin + url) : null);
  return {
    id: me.id,
    name: me.name,
    phone: me.phone,
    email: me.email,
    photo: abs(me.photo),
    role: me.role.name,
    own_records_only: me.role.ownRecordsOnly,
    permissions: me.role.isOwner ? ALL_PERMISSIONS : Array.isArray(me.role.permissions) ? (me.role.permissions as string[]) : [],
    branches,
    academy: { name: settings.academy_name, logo: abs(settings.logo), website: origin, timezone: settings.timezone },
    features: { academy: settings.feature_academy, online_learning: settings.feature_online_learning, bookings: settings.feature_parlour },
  };
}
