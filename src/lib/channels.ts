/**
 * On/off switches in .env for the outgoing channels:
 *   MAIL_ENABLED       email (SMTP)
 *   WHATSAPP_ENABLED   WhatsApp Cloud API (receipts, reminders, alerts and WhatsApp phone codes)
 *   SMS_ENABLED        SMS phone codes through MSG91
 * "false", "0", "off" or "no" switches the channel off; anything else (or blank) leaves it on,
 * and it still needs its keys to send.
 */
export type Channel = "MAIL_ENABLED" | "WHATSAPP_ENABLED" | "SMS_ENABLED";

export const channelOn = (name: Channel) => !/^(false|0|off|no)$/i.test((process.env[name] ?? "").trim());
