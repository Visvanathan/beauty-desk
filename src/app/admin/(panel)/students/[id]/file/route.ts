import { db } from "@/lib/db";
import { currentStaff } from "@/lib/auth/session";
import { branchScope, can } from "@/modules/team/access";
import { privateFileResponse } from "@/modules/students/service";

/**
 * A student's private files, for staff who can see the student:
 *   ?doc=<documentId>  an uploaded document
 *   ?photo             the photo
 *   ?signature=<admissionId>  the consent signature
 * Reading an ID proof is logged.
 */
export async function GET(request: Request, ctx: RouteContext<"/admin/students/[id]/file">) {
  const staff = await currentStaff();
  if (!staff || !can(staff, "students.view")) return new Response("Not found", { status: 404 });
  const id = Number((await ctx.params).id);
  const scope = branchScope(staff);
  const student = Number.isSafeInteger(id) ? await db.student.findFirst({ where: { id, ...(scope && { branchId: { in: scope } }) }, select: { id: true, photo: true } }) : null;
  if (!student) return new Response("Not found", { status: 404 });

  const q = new URL(request.url).searchParams;
  if (q.has("photo")) return privateFileResponse(student.photo);
  if (q.has("signature")) {
    const admission = await db.admission.findFirst({ where: { id: Number(q.get("signature")) || 0, studentId: student.id }, select: { consentSignature: true } });
    return privateFileResponse(admission?.consentSignature, "signature.png");
  }
  if (q.has("leave")) {
    const leave = await db.leaveRequest.findFirst({ where: { id: Number(q.get("leave")) || 0, studentId: student.id }, select: { file: true } });
    return privateFileResponse(leave?.file);
  }
  const doc = await db.studentDocument.findFirst({ where: { id: Number(q.get("doc")) || 0, studentId: student.id } });
  if (!doc) return new Response("Not found", { status: 404 });
  if (/id proof|aadhaar|pan|passport|licen/i.test(doc.kind)) {
    await db.auditLog.create({ data: { actorKind: "STAFF", staffId: staff.id, action: "student.document.viewed", entity: "student", entityId: student.id, changes: { kind: doc.kind } } }).catch(() => {});
  }
  return privateFileResponse(doc.file, doc.fileName);
}
