import type { NextRequest } from "next/server";
import { verifyToken } from "@/modules/whatsapp/config";
import { processWhatsAppWebhook, validSignature } from "@/modules/whatsapp/webhook";

/** Meta checks the webhook URL once: echo the challenge when the verify token matches. */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const token = verifyToken();
  if (token && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === token) return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  return new Response("Forbidden", { status: 403 });
}

/** Messages and delivery receipts. Signed with WHATSAPP_APP_SECRET; always answered quickly with 200 so Meta doesn't retry. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get("x-hub-signature-256"))) {
    console.warn("[whatsapp] webhook signature invalid or WHATSAPP_APP_SECRET not set");
    return new Response("Invalid signature", { status: 401 });
  }
  try {
    await processWhatsAppWebhook(JSON.parse(raw));
  } catch (e) {
    console.error("[whatsapp] webhook failed", e);
  }
  return new Response("OK", { status: 200 });
}
