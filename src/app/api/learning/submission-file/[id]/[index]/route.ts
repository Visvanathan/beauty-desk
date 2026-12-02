import { db } from "@/lib/db";
import { currentStaff, readSession } from "@/lib/auth/session";
import { can } from "@/modules/team/access";
import { privateFileResponse } from "@/modules/students/service";

/** One file of an assignment submission: for the student who sent it, or staff with Online learning access. */
export async function GET(_req: Request, ctx: RouteContext<"/api/learning/submission-file/[id]/[index]">) {
  const { id, index } = await ctx.params;
  const sub = await db.assignmentSubmission.findUnique({ where: { id: Number(id) || 0 }, select: { files: true, enrolment: { select: { studentId: true } } } });
  if (!sub) return new Response("Not found", { status: 404 });
  const staff = await currentStaff();
  if (!(staff && can(staff, "learning.view"))) {
    const session = await readSession("STUDENT");
    if (!session?.studentId || session.studentId !== sub.enrolment.studentId) return new Response("Not found", { status: 404 });
  }
  const files = Array.isArray(sub.files) ? (sub.files as { url?: string; name?: string }[]) : [];
  const file = files[Number(index)];
  return privateFileResponse(file?.url, file?.name);
}
