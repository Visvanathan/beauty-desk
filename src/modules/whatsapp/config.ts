import "server-only";

/**
 * WhatsApp Cloud API settings, from .env (never the database). WhatsApp is optional: with these
 * blank nothing is sent and the CRM works as before.
 *
 *   WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN   the number and a permanent System User token
 *                                                      (whatsapp_business_messaging)
 *   WHATSAPP_APP_SECRET                                signs webhooks (X-Hub-Signature-256)
 *   META_WEBHOOK_VERIFY_TOKEN                          any long random text, also typed into the Meta app
 *   WHATSAPP_OTP_TEMPLATE                              authentication template for phone codes (default "otp")
 *   Webhook: {APP_URL}/api/webhooks/meta/whatsapp, field: messages.
 *
 * The full module (accounts, template sync, broadcasts, two-way inbox) is copied from the
 * E-Commerce project in Phase 11; this is the part the enquiry automations need.
 */

export function waCredentials(): { phoneNumberId: string; token: string } | null {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  return phoneNumberId && token ? { phoneNumberId, token } : null;
}

export const waConnected = () => waCredentials() !== null;
export const appSecret = () => process.env.WHATSAPP_APP_SECRET?.trim() || "";
export const verifyToken = () => process.env.META_WEBHOOK_VERIFY_TOKEN?.trim() || "";
export const otpTemplate = () => process.env.WHATSAPP_OTP_TEMPLATE?.trim() || "otp";
export const graphUrl = (path: string) => `https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_VERSION || "v24.0"}/${path.replace(/^\/+/, "")}`;
export const webhookUrl = () => `${(process.env.APP_URL || "").replace(/\/+$/, "")}/api/webhooks/meta/whatsapp`;
