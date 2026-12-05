import { db } from "@/lib/db";
import { currentStaff } from "@/lib/auth/session";
import { branchScope, can } from "@/modules/team/access";
import { privateFileResponse } from "@/modules/students/service";

/** An expense's bill photo or PDF, for staff who can see expenses (and that branch). */
export async function GET(_req: Request, ctx: RouteContext<"/admin/expenses/[id]/bill">) {
  const staff = await currentStaff();
  if (!staff || !can(staff, "expenses.view")) return new Response("Not found", { status: 404 });
  const id = Number((await ctx.params).id);
  const e = Number.isSafeInteger(id) ? await db.expense.findUnique({ where: { id }, select: { file: true, branchId: true, billNo: true } }) : null;
  const scope = branchScope(staff);
  if (!e || (scope && (!e.branchId || !scope.includes(e.branchId)))) return new Response("Not found", { status: 404 });
  return privateFileResponse(e.file, e.billNo ? `bill-${e.billNo}` : null);
}
