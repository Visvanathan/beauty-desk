import { db } from "@/lib/db";
import { verifyWebhookSignature } from "@/modules/payments/razorpay";
import { recordLinkPayment } from "@/modules/fees/service";
import { recordOrderPayment } from "@/modules/learning/checkout";

type Entity = { id?: string; amount?: number; status?: string };
type Event = { event?: string; payload?: { payment_link?: { entity?: Entity }; payment?: { entity?: Entity } } };

/**
 * Razorpay webhook (copied from the E-Commerce project, for payment links). In the Razorpay dashboard
 * add {APP_URL}/api/webhooks/razorpay with the events payment_link.paid, payment_link.cancelled and
 * payment_link.expired, and put its secret in RAZORPAY_WEBHOOK_SECRET.
 * It is the safety net when the student closes the tab before returning from Razorpay.
 */
export async function POST(request: Request) {
  const body = await request.text();
  if (!verifyWebhookSignature(body, request.headers.get("x-razorpay-signature") ?? "")) {
    return new Response("Invalid signature", { status: 400 });
  }
  let event: Event;
  try {
    event = JSON.parse(body);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  const link = event.payload?.payment_link?.entity;
  const payment = event.payload?.payment?.entity;
  try {
    if (event.event === "payment_link.paid" && link?.id && payment?.id) {
      // an online course order, else a fee payment link
      if (await recordOrderPayment(link.id, payment.id)) return new Response("ok");
      await recordLinkPayment(link.id, payment.id, typeof payment.amount === "number" ? payment.amount / 100 : undefined);
    } else if ((event.event === "payment_link.cancelled" || event.event === "payment_link.expired") && link?.id) {
      await db.paymentLink.updateMany({ where: { razorpayLinkId: link.id, status: "CREATED" }, data: { status: event.event === "payment_link.cancelled" ? "CANCELLED" : "EXPIRED" } });
      await db.onlineOrder.updateMany({ where: { razorpayLinkId: link.id, status: "PENDING" }, data: { status: "CANCELLED" } });
    }
  } catch (e) {
    console.error("[razorpay] webhook failed", event.event, e);
    // 500 so Razorpay tries again later
    return new Response("Error", { status: 500 });
  }
  return new Response("ok");
}
