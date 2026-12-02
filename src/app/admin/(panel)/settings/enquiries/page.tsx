import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CheckCircleIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { getSettings } from "@/modules/settings/service";
import { waConnected, webhookUrl } from "@/modules/whatsapp/config";
import { otpDriver } from "@/modules/otp/service";
import { SettingsPageView } from "../settings-page";

export const metadata: Metadata = { title: "Enquiry settings" };

function Line({ ok, children }: { ok: boolean; children: ReactNode }) {
  const Icon = ok ? CheckCircleIcon : ExclamationTriangleIcon;
  return (
    <li className="flex gap-2">
      <Icon className={ok ? "size-5 shrink-0 text-green-600" : "size-5 shrink-0 text-amber-500"} aria-hidden />
      <span>{children}</span>
    </li>
  );
}

/** What is set up in .env for the optional automations, so nobody switches one on and wonders why nothing happens. */
async function WhatsAppStatus() {
  const s = await getSettings();
  const connected = waConnected();
  const otp = otpDriver();
  const cron = !!process.env.CRON_SECRET?.trim();
  return (
    <ul className="space-y-2 rounded-lg bg-gray-50 p-4 text-sm text-gray-700">
      <Line ok={s.feature_whatsapp}>{s.feature_whatsapp ? "WhatsApp is switched on in Settings → General → Features." : "WhatsApp is switched off in Settings → General → Features, so nothing below is sent."}</Line>
      <Line ok={connected}>
        {connected ? (
          <>WhatsApp is connected. Webhook for the Meta app: <code className="break-all text-xs">{webhookUrl()}</code> (field “messages”).</>
        ) : (
          "WhatsApp isn't connected: add WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN, WHATSAPP_APP_SECRET and META_WEBHOOK_VERIFY_TOKEN to .env. Until then messages are only noted on the lead as “Not sent”."
        )}
      </Line>
      <Line ok={!!otp}>{otp ? `Phone codes go by ${otp === "console" ? "the server log (development only)" : otp === "msg91" ? "SMS (MSG91)" : "WhatsApp"}.` : "No channel for phone codes: set OTP_DRIVER (whatsapp, msg91, or console for development). The form check stays off until then."}</Line>
      <Line ok={cron}>{cron ? "The schedule is set up (CRON_SECRET). Reminders and the morning list need it to call /api/cron/crm every 15 minutes." : "Reminders and the morning list need the schedule: set CRON_SECRET in .env and call /api/cron/crm every 15 minutes (README → Schedule)."}</Line>
    </ul>
  );
}

export default function EnquirySettingsPage() {
  return (
    <SettingsPageView
      id="enquiries"
      inCluster
      breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Enquiries" }]}
      slots={{ whatsapp_status: <WhatsAppStatus /> }}
    />
  );
}
