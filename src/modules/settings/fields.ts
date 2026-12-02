import type { SettingKey } from "./defaults";

export type FieldType = "text" | "textarea" | "email" | "emails" | "url" | "number" | "optional-number" | "bool" | "color" | "multi" | "select";

export type SettingField = {
  key: SettingKey;
  label: string;
  type: FieldType;
  help?: string;
  placeholder?: string;
  /** for type "multi" and "select" */
  options?: { value: string; label: string }[];
  /** half-width inside its section */
  half?: boolean;
};

export type SettingSection = {
  title: string;
  description?: string;
  /** heroicon name, resolved in the form */
  icon: string;
  /** main column or the narrow right column */
  column?: "main" | "aside";
  /** extra content rendered by the page above the fields */
  slot?: string;
  fields: SettingField[];
};

export type SettingPage = { id: string; title: string; href: string; sections: SettingSection[] };

/** Every settings page, section and field. The forms and the save action are both driven by this list. */
export const SETTING_PAGES: SettingPage[] = [
  {
    id: "general",
    title: "General",
    href: "/admin/settings/general",
    sections: [
      {
        title: "Academy details",
        description: "Your academy's name, owner and tax details.",
        icon: "store",
        fields: [
          { key: "academy_name", label: "Academy name", type: "text", half: true },
          { key: "tagline", label: "Tagline", type: "text" },
          { key: "owner_name", label: "Founder / proprietor", type: "text", half: true },
          { key: "since", label: "Established (year)", type: "optional-number", half: true, placeholder: "e.g. 2015" },
          { key: "gstin", label: "GSTIN", type: "text", half: true, help: "Leave blank if not GST registered." },
          { key: "hours", label: "Working hours", type: "text", half: true },
        ],
      },
      {
        title: "Contact",
        description: "Shown on the website, receipts, certificates and messages.",
        icon: "phone",
        fields: [
          { key: "mobile", label: "Mobile", type: "text", half: true },
          { key: "office_phone", label: "Office phone", type: "text", half: true },
          { key: "whatsapp", label: "WhatsApp number", type: "text", half: true, help: "With country code, digits only — e.g. 919876543210." },
          { key: "email", label: "Email", type: "email", half: true },
          { key: "address", label: "Main address", type: "textarea", help: "Each branch has its own address in Branches." },
          { key: "map_url", label: "Google Maps link", type: "url", half: true },
          { key: "map_embed", label: "Map embed URL", type: "url" },
        ],
      },
      {
        title: "Storefront colours",
        description: "Set the brand, dark and accent colours used on the public academy website. Admin pages keep their own theme.",
        icon: "swatch",
        fields: [
          { key: "brand_color", label: "Brand colour", type: "color", half: true },
          { key: "accent_color", label: "Accent colour", type: "color", half: true },
          { key: "secondary_color", label: "Dark colour", type: "color", half: true, help: "Used for the storefront top bar, footer and headings." },
        ],
      },
      {
        title: "Social media",
        icon: "share",
        column: "aside",
        fields: [
          { key: "instagram_url", label: "Instagram", type: "url" },
          { key: "facebook_url", label: "Facebook", type: "url" },
          { key: "youtube_url", label: "YouTube channel", type: "url" },
        ],
      },
      {
        title: "Language",
        icon: "language",
        column: "aside",
        fields: [
          { key: "second_language_enabled", label: "Second language on the website and portal", type: "bool" },
          { key: "second_language_code", label: "Language code", type: "text", help: "e.g. ta, hi, ml, te, kn" },
          { key: "second_language_label", label: "Language name", type: "text", help: "As shown, e.g. தமிழ், हिन्दी" },
        ],
      },
      {
        title: "Features",
        description: "Switch off whatever this business doesn't use. Hidden areas keep their data.",
        icon: "puzzle",
        column: "aside",
        fields: [
          { key: "feature_academy", label: "Academy (courses, admissions, attendance, fees)", type: "bool" },
          { key: "feature_online_learning", label: "Online learning", type: "bool" },
          { key: "feature_parlour", label: "Parlour", type: "bool" },
          { key: "feature_inventory", label: "Inventory & kits", type: "bool" },
          { key: "feature_kiosks", label: "Kiosks", type: "bool" },
          { key: "feature_multi_branch", label: "More than one branch", type: "bool", help: "Shows branch pickers and branch filters." },
          { key: "feature_instagram", label: "Instagram & Facebook", type: "bool" },
          { key: "feature_whatsapp", label: "WhatsApp", type: "bool" },
          { key: "feature_ai_assistant", label: "AI assistant", type: "bool" },
        ],
      },
    ],
  },
  // Enquiries: assignment rule, alerts, lost reasons and the public form (docs/modules/03-enquiries-crm.md § 12)
  {
    id: "enquiries",
    title: "Enquiries",
    href: "/admin/settings/enquiries",
    sections: [
      {
        title: "Assignment and alerts",
        description: "Who gets a new enquiry, and when a lead is flagged.",
        icon: "inbox",
        fields: [
          {
            key: "enquiry_assignment",
            label: "New enquiries go to",
            type: "select",
            options: [
              { value: "round_robin", label: "Round robin among counsellors" },
              { value: "branch", label: "Round robin among the counsellors of the enquiry's branch" },
              { value: "manual", label: "Nobody: a manager assigns them" },
            ],
            help: "Counsellors are active staff whose role sees only their own records and can edit enquiries. Counsellors marked away are skipped.",
          },
          { key: "enquiry_response_minutes", label: "First call within (minutes)", type: "number", half: true, help: "New leads not called by then are flagged. 0 = off." },
          { key: "enquiry_stale_days", label: "Stale after (days without activity)", type: "number", half: true, help: "0 = off." },
          { key: "enquiry_lost_reasons", label: "Lost reasons", type: "textarea", help: "One per line. Asked when a lead is moved to Lost." },
        ],
      },
      {
        title: "Enquiry form",
        description: "The public form at /enquiry and on every QR poster.",
        icon: "globe",
        fields: [
          { key: "enquiry_form_title", label: "Heading", type: "text" },
          { key: "enquiry_form_intro", label: "Intro text", type: "textarea" },
          { key: "enquiry_thank_you", label: "Thank-you message", type: "textarea" },
          { key: "enquiry_brochure_url", label: "Brochure link", type: "url", help: "PDF or page shown after the form is sent. Leave blank to hide." },
          { key: "enquiry_ask_timing", label: "Ask for the preferred batch timing", type: "bool" },
          {
            key: "enquiry_otp",
            label: "Confirm the phone number with a one-time code (optional)",
            type: "bool",
            help: "Cuts fake and mistyped numbers. The visitor gets a 6-digit code on WhatsApp or SMS before the form is accepted. Works only once an OTP channel is set up in .env (see the status above); until then the form works without it.",
          },
        ],
      },
      {
        title: "Reminders",
        description: "Sent by the schedule (README → Schedule). Counsellors also see everything due on the Follow-ups page.",
        icon: "bell",
        column: "aside",
        fields: [
          { key: "crm_morning_digest", label: "Morning list to each counsellor", type: "bool", help: "A bell notification with their follow-ups and visits for the day." },
          { key: "crm_digest_hour", label: "Send at (hour, 0–23)", type: "number", help: "Also the earliest hour for visit reminders to leads." },
        ],
      },
      {
        title: "WhatsApp automations",
        description: "Each one is optional and stays off until you switch it on. They need WhatsApp connected in .env and the templates approved in WhatsApp Manager.",
        icon: "chat",
        slot: "whatsapp_status",
        fields: [
          { key: "wa_create_leads", label: "A message from an unknown number becomes a lead", type: "bool", help: "Numbers that are already a lead or a student are not added again; their message goes on the lead's timeline." },
          { key: "wa_auto_reply", label: "Auto-reply to new WhatsApp enquiries with the course menu", type: "bool", help: "The person picks a course from a list and it is saved on the lead." },
          { key: "wa_auto_reply_text", label: "Auto-reply text", type: "textarea", help: "Use {name} and {academy}." },
          { key: "wa_form_thanks", label: "Thank-you message after the website or poster form", type: "bool" },
          { key: "wa_form_thanks_template", label: "Template name", type: "text", half: true, help: "Variables: {{1}} first name, {{2}} course, {{3}} academy name." },
          { key: "wa_visit_reminder", label: "Reminder to the lead the day before a visit, demo or bridal trial", type: "bool" },
          { key: "wa_visit_reminder_template", label: "Template name", type: "text", half: true, help: "Variables: {{1}} first name, {{2}} day and time, {{3}} address." },
          { key: "wa_missed_calls", label: "“We tried calling you” after missed calls", type: "bool" },
          { key: "wa_missed_calls_after", label: "After this many missed calls in a row", type: "number", half: true },
          { key: "wa_missed_calls_template", label: "Template name", type: "text", half: true, help: "Variables: {{1}} first name, {{2}} counsellor's first name, {{3}} academy name." },
          { key: "wa_template_language", label: "Template language code", type: "text", half: true, help: "As in WhatsApp Manager, e.g. en, en_US, ta." },
        ],
      },
    ],
  },
  // Admissions: documents checklist, terms and ID cards (docs/modules/01-academy-management.md § 5–6)
  {
    id: "admissions",
    title: "Admissions",
    href: "/admin/settings/admissions",
    sections: [
      {
        title: "Documents",
        description: "The checklist on the admission form. Each one is uploaded then or marked “to collect”, and missing ones show on the student's profile.",
        icon: "inbox",
        fields: [{ key: "admission_documents", label: "Documents to collect", type: "textarea", help: "One per line, up to 12." }],
      },
      {
        title: "Terms and refund policy",
        description: "Shown in full on the admission form. The student agrees and signs on screen or on the printed form.",
        icon: "globe",
        fields: [
          { key: "admission_terms", label: "Terms", type: "textarea" },
          { key: "admission_terms_version", label: "Version", type: "text", half: true, help: "Change this whenever the terms change. Each admission records the version agreed to." },
        ],
      },
      {
        title: "ID cards",
        icon: "bell",
        column: "aside",
        fields: [{ key: "id_card_months", label: "Valid for (months)", type: "number", help: "Used when the batch has no end date. Otherwise the card is valid until the course ends." }],
      },
    ],
  },
  // Fees: payment modes, GST state, discounts, refunds, late fee, reminders, receipts (docs/modules/01-academy-management.md § 8)
  {
    id: "fees",
    title: "Fees",
    href: "/admin/settings/fees",
    sections: [
      {
        title: "Payments",
        description: "How the desk takes fees. Online payments by Razorpay appear by themselves once its keys are in .env.",
        icon: "cash",
        fields: [
          {
            key: "payment_modes",
            label: "Modes at the desk",
            type: "multi",
            options: [
              { value: "CASH", label: "Cash" },
              { value: "UPI", label: "UPI" },
              { value: "CARD", label: "Card (POS)" },
              { value: "BANK", label: "Bank transfer" },
              { value: "CHEQUE", label: "Cheque" },
            ],
          },
          { key: "payment_link_days", label: "Payment links stay open for (days)", type: "number", half: true },
          { key: "discount_reasons", label: "Discount reasons", type: "textarea", help: "One per line. Offered on the admission form. Discounts above a role's limit wait for a manager's approval." },
        ],
      },
      {
        title: "GST and receipts",
        description: "GST rates are set per course. Receipts show CGST + SGST for students in your state and IGST for others.",
        icon: "rupee",
        fields: [
          { key: "gst_state", label: "Academy's state", type: "text", half: true, help: "As students write it, e.g. Tamil Nadu." },
          { key: "receipt_footer", label: "Receipt footer", type: "textarea" },
          { key: "fee_receipt_email", label: "Email the receipt when the student has an email", type: "bool" },
          { key: "fee_receipt_whatsapp", label: "WhatsApp the receipt after every payment", type: "bool", help: "Needs WhatsApp in .env and an approved template." },
          { key: "fee_receipt_template", label: "Receipt template name", type: "text", half: true, help: "Variables: {{1}} first name, {{2}} amount, {{3}} receipt number, {{4}} receipt link." },
        ],
      },
      {
        title: "Refund policy",
        description: "Shown to staff when they record a refund.",
        icon: "inbox",
        fields: [{ key: "refund_policy", label: "Refund policy", type: "textarea" }],
      },
      {
        title: "Late fee",
        description: "Added each night by the schedule (README → Schedule). Never added for students on hold; staff can waive it with a reason.",
        icon: "bell",
        column: "aside",
        fields: [
          {
            key: "late_fee_rule",
            label: "Rule",
            type: "select",
            options: [
              { value: "none", label: "No late fee" },
              { value: "once", label: "A fixed amount, once" },
              { value: "per_day", label: "An amount per day, up to a cap" },
            ],
          },
          { key: "late_fee_amount", label: "Amount (₹)", type: "number" },
          { key: "late_fee_after_days", label: "Grace days after the due date", type: "number" },
          { key: "late_fee_cap", label: "Cap per instalment (₹, per day rule)", type: "number", help: "0 = no cap." },
        ],
      },
      {
        title: "Fee reminders",
        description: "WhatsApp reminders with a Razorpay payment link. Stop as soon as the instalment is paid; students on hold are skipped.",
        icon: "chat",
        column: "aside",
        fields: [
          { key: "fee_reminders", label: "Send fee reminders", type: "bool", help: "Needs WhatsApp in .env, an approved template and the schedule." },
          { key: "fee_reminder_days", label: "Days from the due date", type: "text", help: "Negative = before. Default: -3, 0, 3, 7, 15." },
          { key: "fee_reminder_template", label: "Template name", type: "text", help: "Variables: {{1}} first name, {{2}} amount, {{3}} due date, {{4}} payment link (or the academy's phone)." },
        ],
      },
    ],
  },
];

export function findSettingPage(id: string) {
  return SETTING_PAGES.find((p) => p.id === id);
}
