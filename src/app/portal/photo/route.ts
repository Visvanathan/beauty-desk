import { db } from "@/lib/db";
import { readSession } from "@/lib/auth/session";
import { privateFileResponse } from "@/modules/students/service";

/** The signed-in student's own photo, for the ID card in the portal. */
export async function GET() {
  const session = await readSession("STUDENT");
  if (!session?.studentId) return new Response("Not found", { status: 404 });
  const student = await db.student.findUnique({ where: { id: session.studentId }, select: { photo: true } });
  return privateFileResponse(student?.photo);
}
