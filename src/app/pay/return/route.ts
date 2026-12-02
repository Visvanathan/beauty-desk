import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { verifyLinkCallback } from "@/modules/payments/razorpay";
import { recordLinkPayment } from "@/modules/fees/service";
import { receiptCode, receiptPaidToken } from "@/modules/fees/codes";

/**
 * Where Razorpay sends the student after paying a link. The signature proves the payment, so no
 * sign-in is needed (the link may have come on WhatsApp). The payment is recorded (unless the webhook
 * already did) and the student sees the receipt.
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const linkId = p.get("razorpay_payment_link_id") ?? "";
  const paymentId = p.get("razorpay_payment_id") ?? "";
  const status = p.get("razorpay_payment_link_status") ?? "";
  const ok =
    status === "paid" &&
    verifyLinkCallback({ linkId, reference: p.get("razorpay_payment_link_reference_id") ?? "", status, paymentId, signature: p.get("razorpay_signature") ?? "" });
  if (!ok) return NextResponse.redirect(new URL("/portal/fees?payment=failed", req.url));
  try {
    const receipt = await recordLinkPayment(linkId, paymentId);
    if (receipt) return NextResponse.redirect(new URL(`/verify/receipt/${receiptCode(receipt.nonce)}?paid=${receiptPaidToken(receipt.nonce)}`, req.url));
  } catch (e) {
    console.error("[razorpay] return failed", e);
  }
  // paid, but recorded later by the webhook
  return NextResponse.redirect(new URL("/portal/fees?payment=processing", req.url));
}
