import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { currentStaff } from "@/lib/auth/session";
import { branchScope, can } from "@/modules/team/access";
import { siteUrl, qrSvg } from "@/modules/crm/poster-qr";
import { CODE_SECONDS, signedCode, windowOf } from "@/modules/attendance/codes";
import { currentKiosk } from "@/modules/attendance/service";

/**
 * The rotating staff check-in QR (docs/QR-LOGIN.md § 9) for a kiosk in Staff check-in mode, or for
 * staff with attendance access showing it on a screen (?branch=<id>).
 */
const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

export async function GET(req: NextRequest) {
  let branchId: number | null = null;
  const kiosk = await currentKiosk();
  if (kiosk?.modes.includes("STAFF")) branchId = kiosk.branchId;
  else {
    const staff = await currentStaff();
    const wanted = Number(req.nextUrl.searchParams.get("branch"));
    const scope = staff ? branchScope(staff) : [];
    if (staff && can(staff, "attendance.edit") && Number.isSafeInteger(wanted) && (!scope || scope.includes(wanted))) branchId = wanted;
  }
  if (!branchId || !(await db.branch.findFirst({ where: { id: branchId, isActive: true }, select: { id: true } }))) return Response.json({ error: "Not allowed." }, { status: 403, headers: NO_STORE });
  const now = new Date();
  const link = `${await siteUrl()}/q/${signedCode("S", branchId, now)}`;
  return Response.json({ svg: await qrSvg(link), link, nextIn: (windowOf(now) + 1) * CODE_SECONDS * 1000 - now.getTime() }, { headers: NO_STORE });
}
