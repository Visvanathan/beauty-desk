import "server-only";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { WhatsAppApiError, describeError, waApi } from "./api";
import { waCredentials } from "./config";

type Json = Record<string, unknown>;

/** Only approved templates: with no incoming messages there is never an open 24-hour window for free text. */
export type WhatsAppContent = { template: { name: string; params: string[]; extra?: Json[] } };

export type SendOptions = WhatsAppContent & {
  phone: string;
  /** otp | fee_reminder | fee_receipt | class_absent | attendance_low … */
  kind: string;
  leadId?: number;
  summary?: string;
  dedupeKey?: string;
};

export type SendResult = { status: "sent" | "failed" | "skipped" | "off"; error?: string };

/**
 * Send one WhatsApp message.
 * - WhatsApp switched off in Settings → Features: nothing happens ("off").
 * - Not connected in .env: nothing happens ("skipped").
 * Never throws: a WhatsApp problem must not break the action that triggered it.
 */
export async function sendWhatsApp(o: SendOptions): Promise<SendResult> {
  try {
    if (o.dedupeKey) {
      const existing = await db.whatsAppMessage.findUnique({ where: { dedupeKey: o.dedupeKey }, select: { status: true } });
      if (existing) return { status: existing.status === "sent" ? "sent" : "skipped", error: "Already sent" };
    }
    const settings = await getSettings();
    if (!settings.feature_whatsapp) return { status: "off" };
    const creds = waCredentials();
    if (!creds) return { status: "skipped", error: "WhatsApp isn't connected (add it in .env)" };

    try {
      const lang = settings.wa_template_language || "en";
      const waMessageId = await waApi.sendTemplate(creds.phoneNumberId, creds.token, o.phone, o.template.name, lang, o.template.params, o.template.extra);
      await db.whatsAppMessage.create({
        data: {
          leadId: o.leadId ?? null,
          phone: o.phone,
          direction: "OUT",
          kind: o.kind,
          body: o.summary ?? null,
          templateName: o.template.name,
          waMessageId,
          status: "sent",
          dedupeKey: o.dedupeKey ?? null,
        },
      });
      return { status: "sent" };
    } catch (e) {
      const error = e instanceof WhatsAppApiError ? e.friendly : describeError(0);
      console.warn(`[whatsapp] ${o.kind} to ${o.phone} failed:`, (e as Error)?.message);
      return { status: "failed", error };
    }
  } catch (e) {
    console.error("[whatsapp] could not send", o.kind, e);
    return { status: "failed", error: "Something went wrong while sending" };
  }
}
