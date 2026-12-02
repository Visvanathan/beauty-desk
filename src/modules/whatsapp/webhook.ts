import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { captureLead, notify, sourceForKind } from "@/modules/crm/service";
import { normalisePhone } from "@/modules/crm/rules";
import { courseFromReply, courseMenu, fillVars, firstName } from "@/modules/crm/automation-rules";
import { appSecret } from "./config";
import { applyStatus, sendWhatsApp } from "./send";

type Json = Record<string, unknown>;

export function validSignature(raw: string, header: string | null, secret = appSecret()): boolean {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  const given = Buffer.from(header.slice(7), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** WhatsApp Cloud API webhook (field "messages"): delivery receipts and messages from people. */
export async function processWhatsAppWebhook(payload: Json) {
  for (const entry of (payload.entry as Json[]) ?? []) {
    for (const change of (entry.changes as Json[]) ?? []) {
      if (change.field !== "messages") continue;
      const value = (change.value ?? {}) as Json;
      for (const s of (value.statuses as Json[]) ?? []) {
        const err = ((s.errors as Json[] | undefined)?.[0] ?? {}) as Json;
        await applyStatus(String(s.id ?? ""), String(s.status ?? ""), (err.code as number) ?? null);
      }
      const names = new Map(((value.contacts as Json[]) ?? []).map((c) => [String(c.wa_id ?? ""), ((c.profile as Json)?.name as string) ?? null]));
      for (const m of (value.messages as Json[]) ?? []) {
        await inbound(m, names.get(String(m.from ?? "")) ?? null).catch((e) => console.error("[whatsapp] inbound failed", e));
      }
    }
  }
}

function readText(m: Json): { text: string; replyId: string | null } {
  const type = String(m.type ?? "text");
  const part = (m[type] ?? {}) as Json;
  const interactive = (m.interactive ?? {}) as Json;
  const list = interactive.list_reply as Json | undefined;
  const button = interactive.button_reply as Json | undefined;
  if (type === "text") return { text: String(part.body ?? ""), replyId: null };
  if (type === "interactive") return { text: String(list?.title ?? button?.title ?? ""), replyId: String(list?.id ?? button?.id ?? "") || null };
  if (type === "button") return { text: String(part.text ?? ""), replyId: String(part.payload ?? "") || null };
  return { text: String(part.caption ?? `[${type}]`), replyId: null };
}

/**
 * One message from a person. Known lead: it goes on the lead's timeline and the counsellor is told.
 * A course picked from the menu is saved on the lead. Unknown number (not a lead, not a student):
 * a new lead with source WhatsApp, and the course menu if the auto-reply is on.
 */
async function inbound(m: Json, profileName: string | null) {
  const phone = normalisePhone(`+${String(m.from ?? "").replace(/\D/g, "")}`);
  const waMessageId = String(m.id ?? "");
  if (!phone || !waMessageId || m.type === "reaction") return;
  if (await db.whatsAppMessage.findUnique({ where: { waMessageId } })) return; // WhatsApp retries webhooks

  const s = await getSettings();
  const { text, replyId } = readText(m);
  const lead = await db.lead.findFirst({ where: { phone, type: "ACADEMY" }, select: { id: true, name: true, ownerId: true, courses: { select: { courseId: true } } } });
  await db.whatsAppMessage.create({ data: { leadId: lead?.id ?? null, phone, direction: "IN", kind: "inbound", body: text.slice(0, 4000), waMessageId, status: "received" } });

  if (lead) {
    const courseId = courseFromReply(replyId);
    const course = courseId && !lead.courses.some((c) => c.courseId === courseId) ? await db.course.findUnique({ where: { id: courseId }, select: { id: true, name: true } }) : null;
    await db.lead.update({
      where: { id: lead.id },
      data: {
        lastActivityAt: new Date(),
        ...(course && { courses: { create: { courseId: course.id } } }),
        activities: { create: { kind: "MESSAGE", body: course ? `Picked “${course.name}” from the WhatsApp menu.` : `WhatsApp: ${text}`.slice(0, 4000), meta: { channel: "whatsapp" } } },
      },
    });
    await notify(lead.ownerId, { title: `WhatsApp from ${lead.name}`, body: text.slice(0, 200), url: `/admin/enquiries/${lead.id}` });
    return;
  }

  if (!s.feature_whatsapp || !s.wa_create_leads) return;
  if (await db.student.findUnique({ where: { phone }, select: { id: true } })) return; // students' messages go to the inbox (Phase 11)

  // click-to-WhatsApp ads say which ad the person came from
  const referral = (m.referral ?? {}) as Json;
  const source = await sourceForKind("WHATSAPP");
  const { leadId, result } = await captureLead({
    name: profileName?.trim() || "WhatsApp enquiry",
    phone,
    sourceId: source.id,
    subSource: (referral.headline as string)?.slice(0, 120) || (referral.source_id ? `Ad ${String(referral.source_id).slice(0, 40)}` : null),
    message: text || null,
    via: "WhatsApp",
  });
  await db.whatsAppMessage.updateMany({ where: { waMessageId }, data: { leadId } });

  if (result === "created" && s.wa_auto_reply) {
    const courses = await db.course.findMany({ where: { status: "PUBLISHED" }, orderBy: [{ featured: "desc" }, { sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, summary: true }, take: 20 });
    const body = fillVars(s.wa_auto_reply_text, { name: firstName(profileName), academy: s.academy_name });
    // the person just wrote to us, so the 24-hour window is open and a list message is allowed
    await sendWhatsApp({ phone, leadId, kind: "auto_reply", summary: `Auto-reply with the course menu: ${body}`, dedupeKey: `autoreply:${leadId}`, interactive: courseMenu(courses, body, s.academy_name) });
  }
}
