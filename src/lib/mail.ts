import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { channelOn } from "./channels";

/**
 * Send one email through the SMTP server in .env (MAIL_HOST, MAIL_PORT, MAIL_USER,
 * MAIL_PASSWORD, MAIL_FROM). MAIL_ENABLED=false switches email off. Without MAIL_HOST nothing is sent: in development the
 * message is printed to the server console instead, so links (e.g. password reset) can be tested.
 * The branded templates and the per-email on/off switches are in src/modules/notifications.
 */
let transport: Transporter | null = null;

function transporter(): Transporter | null {
  if (!process.env.MAIL_HOST) return null;
  const port = Number(process.env.MAIL_PORT || 587);
  transport ??= nodemailer.createTransport({
    host: process.env.MAIL_HOST,
    port,
    secure: port === 465,
    auth: process.env.MAIL_USER ? { user: process.env.MAIL_USER, pass: process.env.MAIL_PASSWORD } : undefined,
  });
  return transport;
}

export type Mail = {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  fromName?: string;
  replyTo?: string | { name: string; address: string };
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
};

/** Returns false when the mail could not be sent (never throws, so a mail problem doesn't break the page). */
export async function sendMail(mail: Mail): Promise<boolean> {
  if (!channelOn("MAIL_ENABLED")) {
    if (process.env.NODE_ENV !== "production") console.info(`[mail] switched off (MAIL_ENABLED); “${mail.subject}” not sent.`);
    return false;
  }
  const t = transporter();
  if (!t) {
    if (process.env.NODE_ENV !== "production") console.info(`\n[mail] To: ${[mail.to].flat().join(", ")}\nSubject: ${mail.subject}\n\n${mail.text}\n`);
    else console.warn(`[mail] MAIL_HOST is not set; “${mail.subject}” to ${[mail.to].flat().join(", ")} was not sent.`);
    return false;
  }
  const from = process.env.MAIL_FROM || process.env.MAIL_USER || "no-reply@localhost";
  try {
    await t.sendMail({ from: mail.fromName ? { name: mail.fromName, address: from.replace(/^.*<|>.*$/g, "") } : from, to: mail.to, replyTo: mail.replyTo, subject: mail.subject, html: mail.html, text: mail.text, attachments: mail.attachments });
    return true;
  } catch (e) {
    console.error("[mail] send failed:", e);
    return false;
  }
}

/** Escape text for use inside an HTML email. */
export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
