/**
 * Everything the academy can change in Admin → Settings, with its default.
 * Defaults are neutral demo values. API keys and secrets live in .env, never here.
 * Groups grow phase by phase (docs/ARCHITECTURE.md § Feature switches and settings).
 */
export const SETTING_DEFAULTS = {
  // ── Academy ──
  academy_name: "BeautyDesk",
  tagline: "Professional makeup, hair, nail and skin courses.",
  logo: null as string | null,
  favicon: null as string | null,
  /** blank = the theme colours in src/app/theme.css */
  brand_color: "",
  accent_color: "",
  /** dark colour for the website top bar, footer and headings */
  secondary_color: "",
  /** one typeface for the public website and portal */
  store_font: "mukta",
  since: null as number | null,
  owner_name: "",
  mobile: "+91 90000 00000",
  office_phone: "",
  whatsapp: "919000000000",
  email: "hello@example.com",
  gstin: "",
  address: "12, Main Road, Demo City, Tamil Nadu 600001",
  map_url: "",
  map_embed: "",
  hours: "Mon–Sat 9:30 AM – 7:30 PM",
  instagram_url: "",
  facebook_url: "",
  youtube_url: "",
  currency: "INR",
  timezone: "Asia/Kolkata",

  // ── Languages ──
  second_language_enabled: false,
  second_language_code: "ta",
  second_language_label: "தமிழ்",

  // ── Enquiries ──
  /** manual | round_robin | branch (round robin among the counsellors of the lead's branch) */
  enquiry_assignment: "round_robin",
  /** flag open leads with no activity for this many days (0 = off) */
  enquiry_stale_days: 7,
  /** flag new leads nobody has called within this many minutes (0 = off) */
  enquiry_response_minutes: 30,
  /** one per line */
  enquiry_lost_reasons: "Fees too high\nJoined another academy\nTiming doesn't suit\nLocation too far\nNot reachable\nJust asking\nOther",
  enquiry_form_title: "Enquire about a course",
  enquiry_form_intro: "Tell us what you'd like to learn. A counsellor will call you with fees, batch dates and a free demo.",
  enquiry_thank_you: "Thank you! Our counsellor will call you shortly.",
  enquiry_brochure_url: "",
  enquiry_ask_timing: true,
  /** ask for a one-time code sent to the phone before the form is accepted (optional; needs an OTP channel in .env) */
  enquiry_otp: false,
  /** bell notification to each counsellor with today's follow-ups and visits (needs the schedule, see README) */
  crm_morning_digest: true,
  /** hour of the day (academy time) for the digest and the visit reminders */
  crm_digest_hour: 9,

  // ── Admissions and students ──
  /** papers to collect at admission, one per line (uploaded or marked "to collect") */
  admission_documents: "Passport-size photo\nID proof\nEducation certificate",
  /** terms and refund policy shown in full on the admission form */
  admission_terms: [
    "1. Fees once paid are not refundable after the first class, except as written in the refund policy.",
    "2. Instalments must be paid by their due date. Late payment may pause class access.",
    "3. A minimum of 80% attendance is needed for the certificate.",
    "4. Kits issued are the student's property and are not taken back.",
    "5. The academy may change the batch timing with notice. A transfer to another batch of the same course is free.",
    "6. Students follow the academy's code of conduct and hygiene rules in class.",
  ].join("\n"),
  /** change this when the terms change, so each admission records which terms were agreed */
  admission_terms_version: "2026-12",
  /** ID card validity when no batch end date is known (months) */
  id_card_months: 12,

  // ── Fees (docs/modules/01-academy-management.md § 8) ──
  /** the academy's state for GST: same state as the student → CGST + SGST, another state → IGST */
  gst_state: "Tamil Nadu",
  /** modes the desk can take (Razorpay appears by itself once its keys are in .env) */
  payment_modes: ["CASH", "UPI", "CARD", "BANK", "CHEQUE"] as string[],
  /** offered on the admission form, one per line */
  discount_reasons: "Early bird\nReferral\nSibling\nAlumni\nFestival offer\nScholarship\nStaff",
  /** shown to staff when they record a refund */
  refund_policy: [
    "Before the first class: full refund less the registration fee.",
    "Within the first week: 50% of the course fee paid. Kit fees are not refunded once the kit is issued.",
    "After the first week: no refund. A transfer to a later batch of the same course is allowed once.",
  ].join("\n"),
  receipt_footer: "This is a computer-generated receipt. Fees are subject to the academy's refund policy.",
  /** none | once (fixed amount once, after the grace days) | per_day (per day after the grace days, up to the cap) */
  late_fee_rule: "none",
  late_fee_amount: 100,
  late_fee_after_days: 5,
  /** per-day rule only: the most one instalment can carry (0 = no cap) */
  late_fee_cap: 1000,
  /** WhatsApp fee reminders with a payment link (needs WhatsApp in .env and the schedule) */
  fee_reminders: false,
  /** days from the due date; negative = before */
  fee_reminder_days: "-3, 0, 3, 7, 15",
  fee_reminder_template: "fee_reminder",
  /** WhatsApp the receipt after every payment */
  fee_receipt_whatsapp: false,
  fee_receipt_template: "fee_receipt",
  /** email the receipt when the student has an email */
  fee_receipt_email: true,
  /** how long a payment link stays open (days) */
  payment_link_days: 7,

  // ── WhatsApp automations for enquiries (each optional, off until switched on; needs WhatsApp in .env) ──
  /** a WhatsApp message from an unknown number becomes a lead */
  wa_create_leads: true,
  /** reply to a new WhatsApp enquiry with a welcome and the course menu */
  wa_auto_reply: false,
  wa_auto_reply_text: "Hi {name}! Thanks for messaging {academy}. Which course would you like to know about? Pick one below and a counsellor will call you with fees and batch dates.",
  /** template after the website or poster form */
  wa_form_thanks: false,
  wa_form_thanks_template: "enquiry_thanks",
  /** template to the lead the day before a visit / demo or bridal trial */
  wa_visit_reminder: false,
  wa_visit_reminder_template: "visit_reminder",
  /** template after this many missed calls in a row */
  wa_missed_calls: false,
  wa_missed_calls_after: 3,
  wa_missed_calls_template: "missed_call",
  /** language code of the templates in WhatsApp Manager, e.g. en, en_US, ta */
  wa_template_language: "en",

  // ── Sign-in & QR (docs/QR-LOGIN.md § 15) ──
  /** sign in on a computer by scanning a QR with a signed-in phone */
  qr_login_staff: true,
  qr_login_student: true,
  qr_login_client: true,
  /** staff pick the 2-digit number shown on the computer before approving */
  qr_number_match: true,
  /** staff QR sign-in only from these IP addresses or IPv4 ranges (blank = anywhere) */
  qr_staff_ips: "",
  /** email + password sign-in for staff; Owners always keep it so the academy can't lock itself out */
  staff_password_login: true,
  /** staff sessions started by QR (hours, up to 168) */
  staff_session_hours: 12,
  /** student and client sessions (days) */
  student_session_days: 30,

  // ── Attendance (docs/modules/01-academy-management.md § 7, docs/QR-LOGIN.md § 7–9) ──
  /** a mark after this many minutes from the start is LATE */
  attendance_grace_minutes: 10,
  /** the class QR and kiosk accept marks from this many minutes before the start */
  attendance_open_before_minutes: 15,
  /** open each register by itself at the start time (otherwise the trainer taps Start attendance) */
  attendance_auto_open: false,
  /** the schedule closes open registers this many minutes after the class ends */
  attendance_auto_close_minutes: 30,
  /** class QR marks only within the branch's set distance (map pin and radius in Settings → Branches) */
  attendance_location_check: false,
  /** approved leave is left out of the % (otherwise it counts as absent) */
  attendance_leave_excused: false,
  /** warn the student and counsellor below this % */
  attendance_low_percent: 75,
  /** absences in a row that make a call task for the counsellor (0 = off) */
  attendance_absent_streak: 3,
  /** WhatsApp the student when the register closes without them */
  attendance_absent_alert: false,
  attendance_absent_template: "class_absent",
  /** WhatsApp the student when their attendance drops below the % */
  attendance_low_alert: false,
  attendance_low_template: "attendance_low",
  /** staff arriving after this time (plus the grace minutes) are late */
  staff_shift_start: "09:30",
  staff_late_grace_minutes: 10,

  // ── Features (switch whole areas on or off) ──
  feature_academy: true,
  feature_online_learning: true,
  feature_parlour: true,
  feature_inventory: true,
  feature_instagram: true,
  feature_whatsapp: true,
  feature_ai_assistant: false,
  feature_kiosks: true,
  feature_multi_branch: false,
};

export type Settings = typeof SETTING_DEFAULTS;
export type SettingKey = keyof Settings;
