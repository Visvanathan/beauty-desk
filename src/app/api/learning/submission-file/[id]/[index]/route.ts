import { db } from "@/lib/db";
import { currentStaff, readSession } from "@/lib/auth/session";
import { can } from "@/modules/team/access";
import { privateFileResponse } from "@/modules/students/service";

/** One file of an assignment submission (or the trainer's mark-up of it): for the student who sent it, or staff with Online learning access. */
export async function GET(req: Request, ctx: RouteContext<"/api/learning/submission-file/[id]/[index]">) {
  const { id, index } = await ctx.params;
  const sub = await db.assignmentSubmission.findUnique({ where: { id: Number(id) || 0 }, select: { files: true, markups: true, enrolment: { select: { studentId: true } } } });
  if (!sub) return new Response("Not found", { status: 404 });
  const staff = await currentStaff();
  if (!(staff && can(staff, "learning.view"))) {
    const session = await readSession("STUDENT");
    if (!session?.studentId || session.studentId !== sub.enrolment.studentId) return new Response("Not found", { status: 404 });
  }
  // ?markup=1: the trainer's marked-up copy of this photo
  if (new URL(req.url).searchParams.get("markup")) {
    const m = ((sub.markups ?? {}) as Record<string, { url?: string; name?: string }>)[String(Number(index))];
    return privateFileResponse(m?.url, m?.name);
  }
  const files = Array.isArray(sub.files) ? (sub.files as { url?: string; name?: string }[]) : [];
  const file = files[Number(index)];
  return privateFileResponse(file?.url, file?.name);
}
