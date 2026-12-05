import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { createSession } from "@/lib/auth/session";
import { CHECKOUT_COOKIE, checkoutTokenOk } from "@/modules/learning/checkout";
import { audit } from "@/modules/audit/log";

/**
 * "Start learning" on the thank-you page. Signs the buyer in only in the browser that started the
 * checkout (after the phone code), and only for a few hours after paying. Anyone else signs in with
 * a phone code as usual.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/checkout/done/[reference]/start">) {
  const { reference } = await ctx.params;
  const order = await db.onlineOrder.findUnique({ where: { reference }, select: { status: true, paidAt: true, studentId: true, enrolmentId: true, enrolmentIds: true, giftFromPhone: true } });
  const jar = await cookies();
  const fresh = order?.paidAt && Date.now() - order.paidAt.getTime() < 6 * 3_600_000;
  const target = order?.enrolmentId && order.enrolmentIds.length <= 1 ? `/portal/learn/${order.enrolmentId}` : "/portal/learn";
  // a gift is never signed in from the payer's browser
  if (order?.status === "PAID" && order.studentId && !order.giftFromPhone && fresh && checkoutTokenOk(jar.get(CHECKOUT_COOKIE)?.value, reference)) {
    const student = await db.student.findUnique({ where: { id: order.studentId }, select: { status: true, archivedAt: true } });
    if (student && !student.archivedAt && student.status !== "DROPPED" && student.status !== "ON_HOLD") {
      await createSession("STUDENT", order.studentId, { method: "OTP" });
      jar.delete(CHECKOUT_COOKIE);
      await audit({ studentId: order.studentId, action: "student.signin", entity: "student", entityId: order.studentId, changes: { method: "checkout" } });
      return NextResponse.redirect(new URL(target, req.url));
    }
  }
  return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(target)}`, req.url));
}
