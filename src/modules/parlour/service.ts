import "server-only";
import { db } from "@/lib/db";
import { can } from "@/modules/team/access";

/** Active staff who can work in the parlour (have the Parlour permission). */
export async function parlourStylists() {
  const staff = await db.staff.findMany({ where: { isActive: true }, include: { role: true }, orderBy: { name: "asc" } });
  return staff.filter((s) => can(s, "parlour.view")).map((s) => ({ id: s.id, name: s.name }));
}
