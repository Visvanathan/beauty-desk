import "server-only";
import { channelOn } from "@/lib/channels";

/**
 * WhatsApp Cloud API settings, from .env (never the database). Messages only go out (phone codes,
 * fee reminders, receipts, absent alerts); nothing comes in. WhatsApp is optional: with these
 * blank, or WHATSAPP_ENABLED=false, nothing is sent and the rest of the app works as before.
 *
 *   WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN   the number and a permanent System User token
 *                                                      (whatsapp_business_messaging)
 *   WHATSAPP_OTP_TEMPLATE                              authentication template for phone codes (default "otp")
 *
 * Template language is set in Settings → General → WhatsApp.
 */

export function waCredentials(): { phoneNumberId: string; token: string } | null {
  if (!channelOn("WHATSAPP_ENABLED")) return null;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  return phoneNumberId && token ? { phoneNumberId, token } : null;
}

export const waConnected = () => waCredentials() !== null;
export const otpTemplate = () => process.env.WHATSAPP_OTP_TEMPLATE?.trim() || "otp";
export const graphUrl = (path: string) => `https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_VERSION || "v24.0"}/${path.replace(/^\/+/, "")}`;
