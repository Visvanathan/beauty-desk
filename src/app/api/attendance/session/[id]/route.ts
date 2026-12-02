import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { currentStaff } from "@/lib/auth/session";
import { formatTime } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { can } from "@/modules/team/access";
import { batchWhere } from "@/modules/batches/service";
import { siteUrl, qrSvg } from "@/modules/crm/poster-qr";
import { signedCode, CODE_SECONDS, windowOf } from "@/modules/attendance/codes";
import { registerState } from "@/modules/attendance/rules";
import { expectedEnrolments, registerConfig } from "@/modules/attendance/service";

/**
 * The trainer's class screen polls this every few seconds (docs/QR-LOGIN.md § 8.1):
 * the register state, the class QR for this 15-second window (only while open), and the names filling in.
 */
const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/attendance/session/[id]">) {
  const staff = await currentStaff();
  if (!staff || !can(staff, "attendance.view")) return Response.json({ error: "Sign in again." }, { status: 401, headers: NO_STORE });
  const id = Number((await ctx.params).id);
  const session = Number.isSafeInteger(id) && id > 0 ? await db.classSession.findFirst({ where: { id, batch: batchWhere(staff) } }) : null;
  if (!session) return Response.json({ error: "Not found." }, { status: 404, headers: NO_STORE });

  const settings = await getSettings();
  const now = new Date();
  const state = registerState(session, registerConfig(settings), now);
  const [expected, marks] = await Promise.all([
    expectedEnrolments(session),
    db.attendance.findMany({ where: { classSessionId: id }, orderBy: { markedAt: "desc" }, select: { enrolmentId: true, status: true, method: true, markedAt: true, enrolment: { select: { student: { select: { name: true } } } } } }),
  ]);
  const here = marks.filter((m) => m.status === "PRESENT" || m.status === "LATE");
  let code: { svg: string; link: string; nextIn: number } | null = null;
  if (state === "open") {
    const link = `${await siteUrl()}/q/${signedCode("C", id, now)}`;
    const nextIn = (windowOf(now) + 1) * CODE_SECONDS * 1000 - now.getTime();
    code = { svg: await qrSvg(link), link, nextIn };
  }
  return Response.json(
    {
      state,
      expected: expected.length,
      present: here.length,
      code,
      recent: here.slice(0, 40).map((m) => ({ name: m.enrolment.student.name, status: m.status, at: formatTime(m.markedAt, settings.timezone), method: m.method })),
    },
    { headers: NO_STORE },
  );
}
