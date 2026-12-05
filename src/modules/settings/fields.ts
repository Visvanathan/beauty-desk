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

/** "06:00" … "22:30" for the booking time pickers */
const HOURS = Array.from({ length: 33 }, (_, i) => {
  const m = 360 + i * 30;
  const v = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const h = Math.floor(m / 60) % 12 || 12;
  return { value: v, label: `${h}:${String(m % 60).padStart(2, "0")} ${m < 720 ? "AM" : "PM"}` };
});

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
          { key: "map_url", label: "Google Maps link", type: "url", half: true, help: "Used for “Get directions”. Leave empty to search the main address." },
          { key: "map_embed", label: "Map embed URL", type: "url", help: "Google Maps → Share → Embed a map → copy the src link. Leave empty to show the main address on the map." },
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
          { key: "feature_parlour", label: "Bookings", type: "bool" },
          { key: "feature_multi_branch", label: "More than one branch", type: "bool", help: "Shows branch pickers and branch filters." },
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
        description: "The public form at /enquiry.",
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
          { key: "crm_digest_hour", label: "Send at (hour, 0–23)", type: "number", help: "Academy time." },
        ],
      },
    ],
  },
  // Appointments: GST on bills, gift vouchers, the marketing message
  {
    id: "appointments",
    title: "Bookings",
    href: "/admin/settings/appointments",
    sections: [
      {
        title: "GST on bills",
        description: "Leave the rate at 0 if the salon doesn't charge GST. Bills show CGST and SGST, half each. Fill in the GSTIN in General.",
        icon: "rupee",
        fields: [
          { key: "parlour_gst_rate", label: "GST rate (%)", type: "number", half: true, help: "Salon services are usually 18." },
          { key: "parlour_gst_inclusive", label: "Service prices already include GST", type: "bool", help: "Off: GST is added on top of the price." },
        ],
      },
      {
        title: "Online booking",
        description: "The times clients can pick on the website's Book page. Staff still confirm each request.",
        icon: "calendar",
        fields: [
          { key: "book_open_time", label: "First time", type: "select", half: true, options: HOURS },
          { key: "book_last_time", label: "Last time", type: "select", half: true, options: HOURS },
          { key: "book_slot_minutes", label: "Times every", type: "select", half: true, options: [{ value: "15", label: "15 minutes" }, { value: "30", label: "30 minutes" }, { value: "60", label: "1 hour" }] },
          { key: "book_days_ahead", label: "Bookable up to (days ahead)", type: "number", half: true },
          { key: "book_closed_days", label: "Closed on", type: "multi", options: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((label, i) => ({ value: String(i), label })) },
        ],
      },
      {
        title: "Gift vouchers",
        icon: "gift",
        column: "aside",
        fields: [{ key: "parlour_voucher_days", label: "Valid for (days)", type: "number", help: "From the day it is sold." }],
      },
      {
        title: "Client marketing",
        icon: "chat",
        fields: [{ key: "parlour_marketing_message", label: "Default message", type: "textarea", help: "Offered on Bookings → Marketing. {name} becomes the client's first name." }],
      },
    ],
  },
  // Sign-in
  {
    id: "signin",
    title: "Sign-in",
    href: "/admin/settings/signin",
    sections: [
      {
        title: "Staff",
        icon: "lock",
        fields: [{ key: "staff_session_hours", label: "Staff session length (hours)", type: "number", half: true, help: "How long an email + password sign-in on the web dashboard lasts, 1 to 168." }],
      },
      {
        title: "Students and clients",
        icon: "user",
        column: "aside",
        fields: [{ key: "student_session_days", label: "Session length (days)", type: "number", help: "How long a phone or computer stays signed in, 1 to 90." }],
      },
    ],
  },
  // Attendance: register window, late marks, %, alerts (docs/modules/01-academy-management.md § 7)
  {
    id: "attendance",
    title: "Attendance",
    href: "/admin/settings/attendance",
    sections: [
      {
        title: "Registers",
        description: "The trainer starts attendance on the class screen. Closing the register marks everyone left as absent, or on leave when it was approved.",
        icon: "calendar",
        fields: [
          { key: "attendance_grace_minutes", label: "Late after (minutes from the start)", type: "number", half: true },
          { key: "attendance_open_before_minutes", label: "Registers may open from (minutes before the start)", type: "number", half: true },
          { key: "attendance_auto_open", label: "Open each register by itself at the start time", type: "bool", help: "Otherwise the trainer taps Start attendance." },
          { key: "attendance_auto_close_minutes", label: "Close open registers (minutes after the end)", type: "number", half: true, help: "Done by the schedule (README → Schedule)." },
        ],
      },
      {
        title: "Attendance %",
        description: "(Present + late) ÷ classes held since the student joined. Cancelled classes and excused marks don't count.",
        icon: "bell",
        fields: [
          { key: "attendance_leave_excused", label: "Leave out approved leave from the %", type: "bool", help: "When off, leave counts as absent." },
          { key: "attendance_low_percent", label: "Low attendance below (%)", type: "number", half: true },
          { key: "attendance_absent_streak", label: "Call task after this many absences in a row", type: "number", half: true, help: "For the student's counsellor. 0 = off." },
        ],
      },
      {
        title: "Messages to students",
        description: "WhatsApp templates, off until switched on. Needs WhatsApp in .env and the schedule.",
        icon: "chat",
        column: "aside",
        fields: [
          { key: "attendance_absent_alert", label: "Absent message after the register closes", type: "bool" },
          { key: "attendance_absent_template", label: "Absent template", type: "text", help: "Variables: {{1}} first name, {{2}} class, {{3}} date." },
          { key: "attendance_low_alert", label: "Low attendance warning", type: "bool", help: "The counsellor always gets a bell notification." },
          { key: "attendance_low_template", label: "Low attendance template", type: "text", help: "Variables: {{1}} first name, {{2}} course, {{3}} attendance %." },
        ],
      },
    ],
  },
  // Certificates: grade bands and sending (docs/modules/01-academy-management.md § 9–10)
  {
    id: "certificates",
    title: "Certificates",
    href: "/admin/settings/certificates",
    sections: [
      {
        title: "Grades",
        description: "The grade comes from the weighted % of a student's assessments. Each course sets its assessments and certificate rules.",
        icon: "store",
        fields: [{ key: "grade_bands", label: "Grade bands", type: "textarea", help: "One per line: the grade, then the lowest %. e.g. A+ 90. Below the lowest band the student has not passed." }],
      },
      {
        title: "Sending",
        description: "When a certificate is issued, the student gets its link. They can also open it from the portal.",
        icon: "chat",
        column: "aside",
        fields: [
          { key: "certificate_email", label: "Email the certificate link", type: "bool" },
          { key: "certificate_whatsapp", label: "WhatsApp the certificate link", type: "bool", help: "Needs WhatsApp in .env and an approved template." },
          { key: "certificate_template", label: "Template name", type: "text", help: "Variables: {{1}} first name, {{2}} course, {{3}} certificate number, {{4}} link." },
        ],
      },
    ],
  },
  // Online learning: access, refunds and messages (docs/modules/02-online-learning.md)
  {
    id: "learning",
    title: "Online learning",
    href: "/admin/settings/learning",
    sections: [
      {
        title: "Access and account sharing",
        description: "Each course sets its own access period and drip in its content builder. Screen recording can't be fully stopped on the web; the moving watermark with the student's name and phone is the deterrent.",
        icon: "lock",
        fields: [
          { key: "learning_device_limit", label: "Signed-in devices per student", type: "number", half: true, help: "Signing in on one more device signs out the least recently used. 0 = no limit." },
          { key: "learning_unusual_ips", label: "Flag after this many IP addresses in a day", type: "number", half: true, help: "Shown on the student for you to check. 0 = off." },
          { key: "learning_checkout_otp", label: "Confirm the buyer's phone with a code at checkout", type: "bool", help: "Only when a phone-code channel (OTP_DRIVER) is set up in .env." },
          { key: "learning_submission_mb", label: "Largest assignment upload (MB)", type: "number", half: true },
          { key: "learning_pause_overdue_days", label: "Pause online lessons when fees are overdue by (days)", type: "number", half: true, help: "Classroom and hybrid students only; lessons open again once the fee is paid. 0 = never." },
        ],
      },
      {
        title: "Refunds",
        description: "Refund an online purchase from Online learning → Sales. With Razorpay keys set, the money goes back through Razorpay at the same time; otherwise refund in the Razorpay dashboard and record it here.",
        icon: "rupee",
        fields: [
          { key: "learning_refund_days", label: "Refund window (days)", type: "number", half: true, help: "0 = no refunds." },
          { key: "learning_refund_max_percent", label: "Only while under this % complete", type: "number", half: true },
        ],
      },
      {
        title: "Messages",
        description: "WhatsApp templates (needs WhatsApp in .env, approved templates and the schedule).",
        icon: "chat",
        column: "aside",
        fields: [
          { key: "learning_welcome_whatsapp", label: "Send the receipt and Start learning link after a purchase", type: "bool" },
          { key: "learning_welcome_template", label: "Purchase template", type: "text", help: "{{1}} first name, {{2}} course, {{3}} link." },
          { key: "learning_graded_whatsapp", label: "Tell the student when an assignment is graded", type: "bool" },
          { key: "learning_graded_template", label: "Graded template", type: "text", help: "{{1}} first name, {{2}} assignment, {{3}} Approved / Redo, {{4}} link." },
          { key: "learning_nudges", label: "Nudge inactive students and expiring access", type: "bool" },
          { key: "learning_inactive_days", label: "Inactive for (days)", type: "number", help: "0 = no inactivity nudge." },
          { key: "learning_nudge_template", label: "Continue learning template", type: "text", help: "{{1}} first name, {{2}} course, {{3}} link." },
          { key: "learning_expiry_template", label: "Access ending template", type: "text", help: "{{1}} first name, {{2}} course, {{3}} end date." },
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
