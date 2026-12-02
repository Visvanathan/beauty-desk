import "server-only";
import { graphUrl } from "./config";

/**
 * WhatsApp Cloud API calls (copied from the E-Commerce project, trimmed to sending).
 * The demo token ("demo-token") never leaves the server: it answers with a made-up message id.
 */

export const DEMO_TOKEN = "demo-token";

export class WhatsAppApiError extends Error {
  constructor(
    message: string,
    public readonly code = 0,
    public readonly httpStatus = 0,
  ) {
    super(message);
  }
  get friendly() {
    return describeError(this.code);
  }
}

/** Plain-language reason for the admin screens (no raw API text). */
export function describeError(code: number | string | null | undefined): string {
  const map: Record<number, string> = {
    131026: "Not on WhatsApp or can’t receive messages",
    131047: "Needs a template message (24-hour window closed)",
    131050: "Turned off marketing messages from you",
    131049: "WhatsApp limited marketing messages to this person",
    131056: "Too many messages to this person",
    130429: "Sending too fast",
    80007: "Sending too fast",
    131048: "Paused by WhatsApp: too many messages marked as spam",
    131042: "There is a payment problem on the WhatsApp account",
    131031: "The WhatsApp account is locked",
    190: "The WhatsApp connection expired: renew WHATSAPP_ACCESS_TOKEN",
    10: "The WhatsApp connection is missing a permission",
    200: "The WhatsApp connection is missing a permission",
    132000: "The template's variables don't match (check the number of {{ }} in it)",
    132001: "No approved template with this name and language",
    132005: "The message is too long after filling in the variables",
    132015: "The template was paused by WhatsApp",
    132016: "The template was disabled by WhatsApp",
    131008: "A message variable is missing",
    131009: "A message variable is not valid",
    100: "WhatsApp rejected the message details",
    0: "Couldn’t reach WhatsApp",
  };
  const n = Number(code);
  return Number.isFinite(n) && map[n] ? map[n] : "WhatsApp couldn’t deliver this message";
}

type Json = Record<string, unknown>;

async function post(phoneNumberId: string, token: string, body: Json): Promise<string> {
  if (token === DEMO_TOKEN) return `wamid.demo.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  let res: Response;
  try {
    res = await fetch(graphUrl(`${phoneNumberId}/messages`), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...body }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    throw new WhatsAppApiError(String((e as Error)?.message ?? e));
  }
  const json = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok) {
    const err = (json.error ?? {}) as { message?: string; code?: number };
    throw new WhatsAppApiError(err.message || `WhatsApp API error ${res.status}`, Number(err.code ?? 0), res.status);
  }
  const id = ((json.messages as Json[] | undefined)?.[0]?.id as string) ?? "";
  return id;
}

const to = (phone: string) => phone.replace(/\D/g, "");

export const waApi = {
  /** a template message; params fill {{1}}, {{2}}… of the body in order */
  sendTemplate(phoneNumberId: string, token: string, phone: string, name: string, language: string, params: string[], extra: Json[] = []) {
    const components = [...(params.length ? [{ type: "body", parameters: params.map((text) => ({ type: "text", text: text.slice(0, 1000) })) }] : []), ...extra];
    return post(phoneNumberId, token, { to: to(phone), type: "template", template: { name, language: { code: language }, ...(components.length && { components }) } });
  },

  /** free text: only inside the 24 hours after the person last wrote to us */
  sendText(phoneNumberId: string, token: string, phone: string, text: string) {
    return post(phoneNumberId, token, { to: to(phone), type: "text", text: { body: text.slice(0, 4096), preview_url: false } });
  },

  /** a list or button message: also only inside the 24-hour window */
  sendInteractive(phoneNumberId: string, token: string, phone: string, interactive: Json) {
    return post(phoneNumberId, token, { to: to(phone), type: "interactive", interactive });
  },
};
