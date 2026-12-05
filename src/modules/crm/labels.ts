import type { BadgeTone } from "@/components/ui";

/** Labels and starting lists for enquiries. Safe to import in client components. */

export const STAGE_TONES: BadgeTone[] = ["gray", "blue", "indigo", "violet", "amber", "brand", "green", "red"];
export const stageTone = (color: string): BadgeTone => (STAGE_TONES.includes(color as BadgeTone) ? (color as BadgeTone) : "gray");

/** Column header strip colour on the board, per badge tone. */
export const STAGE_STRIPE: Record<BadgeTone, string> = {
  gray: "bg-gray-400",
  blue: "bg-sky-500",
  indigo: "bg-indigo-500",
  violet: "bg-violet-500",
  amber: "bg-amber-500",
  brand: "bg-primary-500",
  green: "bg-green-500",
  red: "bg-red-500",
};

export const TEMPERATURES = {
  HOT: { label: "Hot", tone: "red" as BadgeTone },
  WARM: { label: "Warm", tone: "amber" as BadgeTone },
  COLD: { label: "Cold", tone: "blue" as BadgeTone },
};
export type Temperature = keyof typeof TEMPERATURES;

export const CALL_OUTCOMES = {
  CONNECTED: "Connected",
  NO_ANSWER: "No answer",
  BUSY: "Busy",
  SWITCHED_OFF: "Switched off",
  WRONG_NUMBER: "Wrong number",
} as const;
export type CallOutcomeKey = keyof typeof CALL_OUTCOMES;

export const SOURCE_KINDS = {
  WEBSITE: "Website form",
  PHONE: "Phone call",
  WALK_IN: "Walk-in",
  REFERRAL: "Referral",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  WHATSAPP: "WhatsApp",
  EVENT: "Event / college fest",
  ADS: "Google Ads / other ads",
  OTHER: "Other",
} as const;
export type SourceKind = keyof typeof SOURCE_KINDS;

export const TIMINGS = ["Weekday mornings", "Weekday afternoons", "Weekday evenings", "Weekends", "Any time"] as const;

export const ACTIVITY_LABELS = {
  NOTE: "Note",
  CALL: "Call",
  STAGE: "Stage",
  MESSAGE: "Message",
  VISIT: "Visit",
  TASK: "Task",
  SYSTEM: "Update",
} as const;

/** Starting pipeline (editable in Settings → Enquiries). */
export const DEFAULT_STAGES: { name: string; color: BadgeTone; isWon?: boolean; isLost?: boolean; asksVisit?: boolean }[] = [
  { name: "New", color: "gray" },
  { name: "Contacted", color: "blue" },
  { name: "Interested", color: "indigo" },
  { name: "Visit / demo booked", color: "violet", asksVisit: true },
  { name: "Visited", color: "amber" },
  { name: "Negotiating", color: "brand" },
  { name: "Admitted", color: "green", isWon: true },
  { name: "Lost", color: "red", isLost: true },
];

/** The two pipelines: course enquiries, and bridal and event bookings for the parlour (docs/modules/06 § 8). */
export const PIPELINES = {
  ACADEMY: { label: "Course enquiries", short: "Academy", param: "academy" },
  PARLOUR: { label: "Booking requests", short: "Booking requests", param: "bridal" },
} as const;
export type Pipeline = keyof typeof PIPELINES;
/** Off: Enquiries is for courses only; salon requests come from the website Book form straight into Bookings. */
export const BRIDAL_PIPELINE_ON = false;
/** "?pipeline=bridal" → PARLOUR (only while the bridal pipeline is on); anything else → ACADEMY. */
export const pipelineFromParam = (v: unknown): Pipeline => (BRIDAL_PIPELINE_ON && v === "bridal" ? "PARLOUR" : "ACADEMY");

/** Starting bridal pipeline. Done is the won stage and is set by hand until parlour bookings arrive. */
export const DEFAULT_BRIDAL_STAGES: typeof DEFAULT_STAGES = [
  { name: "New", color: "gray" },
  { name: "Quote sent", color: "blue" },
  { name: "Trial booked", color: "violet", asksVisit: true },
  { name: "Advance paid", color: "amber" },
  { name: "Confirmed", color: "brand" },
  { name: "Done", color: "green", isWon: true },
  { name: "Lost", color: "red", isLost: true },
];

export const EVENT_TYPES = ["Bridal", "Engagement", "Reception", "Mehendi / Haldi", "Party", "Photoshoot", "Other"] as const;

/** Starting sources. The website form uses the WEBSITE one; the rest are picked by hand. */
export const DEFAULT_SOURCES: { name: string; kind: SourceKind }[] = [
  { name: "Instagram", kind: "INSTAGRAM" },
  { name: "WhatsApp", kind: "WHATSAPP" },
  { name: "Website", kind: "WEBSITE" },
  { name: "Facebook", kind: "FACEBOOK" },
  { name: "Phone call", kind: "PHONE" },
  { name: "Walk-in", kind: "WALK_IN" },
  { name: "Referral", kind: "REFERRAL" },
  { name: "Event / college fest", kind: "EVENT" },
  { name: "Google Ads", kind: "ADS" },
];
