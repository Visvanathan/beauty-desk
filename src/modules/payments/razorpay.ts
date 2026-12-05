import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Razorpay with the academy's own keys (.env), adapted from the E-Commerce project.
 * Fees use Payment Links: made from the student's fee page or the portal's Pay now, paid on
 * Razorpay's page, then recorded by the callback (the student returns) or the webhook
 * (payment_link.paid), whichever comes first. The payment id is unique, so it is never recorded twice.
 */
const API = "https://api.razorpay.com/v1";

export class RazorpayError extends Error {}

export function razorpayConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim());
}

function authHeader() {
  return `Basic ${Buffer.from(`${process.env.RAZORPAY_KEY_ID?.trim()}:${process.env.RAZORPAY_KEY_SECRET?.trim()}`).toString("base64")}`;
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method: "POST",
      headers: { Authorization: authHeader(), "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch (e) {
    console.error(`[razorpay] ${path} failed`, e);
    throw new RazorpayError("Razorpay could not be reached. Try again in a minute.");
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.error(`[razorpay] ${path} failed`, res.status, text.slice(0, 500));
    let message = "";
    try {
      message = (JSON.parse(text) as { error?: { description?: string } }).error?.description ?? "";
    } catch {}
    throw new RazorpayError(res.status === 401 ? "Razorpay rejected the keys in .env." : message || `Razorpay said no (${res.status}).`);
  }
  return (await res.json()) as T;
}

/** A payment link for an amount in rupees. Expiry must be at least 15 minutes away (Razorpay's rule). */
export async function createPaymentLink(input: {
  amount: number;
  reference: string;
  description: string;
  customer: { name: string; contact: string; email?: string | null };
  expiresAt: Date;
  callbackUrl: string;
  notes?: Record<string, string>;
}): Promise<{ id: string; shortUrl: string }> {
  const data = await call<{ id?: string; short_url?: string }>("/payment_links", {
    amount: Math.round(input.amount * 100),
    currency: "INR",
    accept_partial: false,
    reference_id: input.reference,
    description: input.description.slice(0, 2048),
    customer: { name: input.customer.name.slice(0, 100), contact: input.customer.contact, ...(input.customer.email && { email: input.customer.email }) },
    notify: { sms: false, email: false },
    reminder_enable: false,
    expire_by: Math.floor(input.expiresAt.getTime() / 1000),
    callback_url: input.callbackUrl,
    callback_method: "get",
    notes: input.notes ?? {},
  });
  if (!data.id || !data.short_url) throw new RazorpayError("Razorpay didn't return a link.");
  return { id: data.id, shortUrl: data.short_url };
}

/** Cancel a link that is no longer needed (paid another way). Errors are logged, not thrown. */
export async function cancelPaymentLink(id: string): Promise<void> {
  try {
    await call(`/payment_links/${encodeURIComponent(id)}/cancel`);
  } catch (e) {
    console.warn("[razorpay] cancel link", id, (e as Error).message);
  }
}

/**
 * Refund a payment (all or part of it) through Razorpay. The money goes back to the payer's card,
 * UPI or bank in Razorpay's usual 5–7 working days. Returns Razorpay's refund id.
 */
export async function refundPayment(paymentId: string, amount: number, notes: Record<string, string> = {}): Promise<{ id: string; status: string }> {
  const r = await call<{ id?: string; status?: string }>(`/payments/${encodeURIComponent(paymentId)}/refund`, { amount: Math.round(amount * 100), speed: "normal", notes });
  if (!r.id) throw new RazorpayError("Razorpay didn't return a refund id.");
  return { id: r.id, status: r.status ?? "pending" };
}

/**
 * The signature Razorpay adds to the callback URL of a paid link:
 * HMAC-SHA256(key secret, "link_id|reference_id|status|payment_id").
 */
export function verifyLinkCallback(p: { linkId: string; reference: string; status: string; paymentId: string; signature: string }): boolean {
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!secret || !p.signature) return false;
  const expected = createHmac("sha256", secret).update(`${p.linkId}|${p.reference}|${p.status}|${p.paymentId}`).digest("hex");
  return safeEqual(expected, p.signature);
}

/** Webhook signature: HMAC-SHA256 of the raw body with the webhook secret. */
export function verifyWebhookSignature(body: string, signature: string): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret || !signature) return false;
  return safeEqual(createHmac("sha256", secret).update(body).digest("hex"), signature);
}
