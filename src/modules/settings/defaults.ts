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
  mobile: "+91 73587 20104",
  office_phone: "",
  whatsapp: "919000000000",
  email: "info@branzia.app",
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
  /** hour of the day (academy time) for the morning list */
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

  // ── WhatsApp (outgoing templates only: phone codes, fee reminders, receipts, attendance alerts) ──
  /** language code of the templates in WhatsApp Manager, e.g. en, en_US, ta */
  wa_template_language: "en",

  // ── Sign-in ──
  /** web dashboard session (hours, up to 168) */
  staff_session_hours: 12,
  /** student and client sessions (days) */
  student_session_days: 30,

  // ── Attendance (docs/modules/01-academy-management.md § 7) ──
  /** a mark after this many minutes from the start is LATE */
  attendance_grace_minutes: 10,
  /** registers may open from this many minutes before the start */
  attendance_open_before_minutes: 15,
  /** open each register by itself at the start time (otherwise the trainer taps Start attendance) */
  attendance_auto_open: false,
  /** the schedule closes open registers this many minutes after the class ends */
  attendance_auto_close_minutes: 30,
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

  // ── Assessments and certificates (docs/modules/01-academy-management.md § 9–10) ──
  /** one per line: grade name, then the lowest weighted % for it */
  grade_bands: "A+ 90\nA 75\nB 60\nPass 50",
  /** email the certificate link when the student has an email */
  certificate_email: true,
  /** WhatsApp the certificate link */
  certificate_whatsapp: false,
  certificate_template: "certificate_issued",

  // ── Online learning (docs/modules/02-online-learning.md) ──
  /** signed-in devices per student; signing in on one more signs out the least recently used (0 = no limit) */
  learning_device_limit: 2,
  /** flag a student for the admin when this many different IP addresses use the account in a day (0 = off) */
  learning_unusual_ips: 6,
  /** online purchases can be refunded within this many days (0 = no refunds) */
  learning_refund_days: 7,
  /** ...and only while the student has completed no more than this % of the course */
  learning_refund_max_percent: 20,
  /** WhatsApp "continue where you left off" after this many days without learning (0 = off) */
  learning_inactive_days: 7,
  learning_nudges: false,
  learning_nudge_template: "continue_learning",
  learning_expiry_template: "access_ending",
  /** WhatsApp the buyer their receipt and "Start learning" link */
  learning_welcome_whatsapp: false,
  learning_welcome_template: "course_purchased",
  /** WhatsApp the student when an assignment is graded */
  learning_graded_whatsapp: false,
  learning_graded_template: "assignment_graded",
  /** largest photo or video a student can submit for an assignment (MB) */
  learning_submission_mb: 25,
  /** the buyer must confirm their phone with a code at checkout (needs an OTP channel in .env) */
  learning_checkout_otp: true,
  /** pause a classroom / hybrid student's online lessons while a fee is overdue by more than this many days (0 = never) */
  learning_pause_overdue_days: 0,

  // ── Appointments (bills, vouchers, client marketing) ──
  /** GST % on appointment bills (0 = no GST) */
  parlour_gst_rate: 0,
  /** service prices already include GST */
  parlour_gst_inclusive: true,
  /** gift vouchers sold on a bill can be used for this many days */
  parlour_voucher_days: 365,
  /** the message offered on the Marketing page; {name} becomes the client's first name */
  /** online booking calendar: first and last start time, slot length (minutes), weekdays closed (0 = Sunday), how far ahead */
  book_open_time: "10:00",
  book_last_time: "19:00",
  book_slot_minutes: "30",
  book_closed_days: [] as string[],
  book_days_ahead: 60,
  parlour_marketing_message: "Hi {name}, we miss you at the salon! Come back this month and get 15% off any service. Reply to book.",

  // ── Features (switch whole areas on or off) ──
  feature_academy: true,
  feature_online_learning: true,
  feature_parlour: true,
  feature_whatsapp: true,
  feature_ai_assistant: false,
  feature_multi_branch: false,
};

export type Settings = typeof SETTING_DEFAULTS;
export type SettingKey = keyof Settings;
