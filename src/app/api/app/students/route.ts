import { db } from "@/lib/db";
import { like } from "@/lib/search";
import type { Prisma } from "@/generated/prisma/client";
import { formatPhone } from "@/modules/crm/rules";
import { branchScope } from "@/modules/team/access";
import { appRoute, meta, paging } from "@/modules/mobile/api";

const PER_PAGE = 30;

/** Search students in the staff member's branches: ?q= name, phone or admission number; ?page=. */
export const GET = appRoute("students.view", async ({ me, url }) => {
  const q = url.searchParams.get("q")?.trim().slice(0, 60) ?? "";
  const digits = q.replace(/\D/g, "");
  const scope = branchScope(me);
  const where: Prisma.StudentWhereInput = {
    archivedAt: null,
    ...(scope && { branchId: { in: scope } }),
    ...(q && { OR: [{ name: like(q) }, { admissionNo: like(q) }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : [])] }),
  };
  const { page, skip, take } = paging(url, PER_PAGE);
  const [rows, total] = await Promise.all([
    db.student.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      select: { id: true, name: true, phone: true, admissionNo: true, status: true, photo: true, enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } }, select: { course: { select: { name: true } }, batch: { select: { name: true } } } } },
    }),
    db.student.count({ where }),
  ]);
  return {
    data: rows.map((s) => ({ id: s.id, name: s.name, phone: s.phone, phone_display: formatPhone(s.phone), admission_no: s.admissionNo, status: s.status, photo: s.photo, courses: s.enrolments.map((e) => ({ course: e.course.name, batch: e.batch?.name ?? null })) })),
    meta: meta(page, PER_PAGE, total),
  };
});
