import "server-only";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { Prisma } from "@/generated/prisma/client";
import { WhatsAppApiError, describeError, waApi } from "./api";
import { waCredentials } from "./config";

type Json = Record<string, unknown>;

export type WhatsAppContent =
  | { template: { name: string; params: string[]; extra?: Json[] } }
  | { text: string }
  | { interactive: Json };

export type SendOptions = WhatsAppContent & {
  phone: string;
  leadId?: number | null;
  /** auto_reply | form_thanks | visit_reminder | no_answer | otp */
  kind: string;
  /** what the admin screens show for this message (never a code) */
  summary: string;
  /** a message with the same key is never sent twice */
  dedupeKey?: string;
};

export type SendResult = { status: "sent" | "failed" | "skipped" | "duplicate" | "off"; error?: string };

/**
 * Send one WhatsApp message and keep a record of it on the lead.
 * - WhatsApp switched off in Settings → Features: nothing happens ("off").
 * - Not connected in .env: recorded as skipped, so the lead page says why nothing went.
 * - Same dedupeKey as an earlier message: nothing happens ("duplicate").
 * Never throws: a WhatsApp problem must not break the action that triggered it.
 */
export async function sendWhatsApp(o: SendOptions): Promise<SendResult> {
  try {
    const settings = await getSettings();
    if (!settings.feature_whatsapp) return { status: "off" };
    const creds = waCredentials();
    const templateName = "template" in o ? o.template.name : null;

    let row;
    try {
      row = await db.whatsAppMessage.create({
        data: {
          leadId: o.leadId ?? null,
          phone: o.phone,
          direction: "OUT",
          kind: o.kind,
          body: o.summary.slice(0, 4000),
          templateName,
          status: creds ? "sending" : "skipped",
          error: creds ? null : "WhatsApp isn't connected (add it in .env)",
          dedupeKey: o.dedupeKey ?? null,
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { status: "duplicate" };
      throw e;
    }
    if (!creds) return { status: "skipped", error: row.error ?? undefined };

    try {
      const lang = settings.wa_template_language || "en";
      const id =
        "template" in o
          ? await waApi.sendTemplate(creds.phoneNumberId, creds.token, o.phone, o.template.name, lang, o.template.params, o.template.extra)
          : "text" in o
            ? await waApi.sendText(creds.phoneNumberId, creds.token, o.phone, o.text)
            : await waApi.sendInteractive(creds.phoneNumberId, creds.token, o.phone, o.interactive);
      await db.whatsAppMessage.update({ where: { id: row.id }, data: { status: "sent", waMessageId: id || null } });
      return { status: "sent" };
    } catch (e) {
      const error = e instanceof WhatsAppApiError ? e.friendly : describeError(0);
      console.warn(`[whatsapp] ${o.kind} to ${o.phone} failed:`, (e as Error)?.message);
      await db.whatsAppMessage.update({ where: { id: row.id }, data: { status: "failed", error: error.slice(0, 300) } });
      return { status: "failed", error };
    }
  } catch (e) {
    console.error("[whatsapp] could not send", o.kind, e);
    return { status: "failed", error: "Something went wrong while sending" };
  }
}

/** Delivery receipts from the webhook: sent → delivered → read, or failed with the reason. */
export async function applyStatus(waMessageId: string, status: string, errorCode?: string | number | null) {
  const rank: Record<string, number> = { sending: 0, sent: 1, delivered: 2, read: 3 };
  const msg = await db.whatsAppMessage.findUnique({ where: { waMessageId } });
  if (!msg) return;
  if (status === "failed") {
    if ((rank[msg.status] ?? 0) < rank.delivered) await db.whatsAppMessage.update({ where: { id: msg.id }, data: { status: "failed", error: describeError(errorCode).slice(0, 300) } });
  } else if (status in rank && rank[status] > (rank[msg.status] ?? -1)) {
    await db.whatsAppMessage.update({ where: { id: msg.id }, data: { status, error: null } });
  }
}
