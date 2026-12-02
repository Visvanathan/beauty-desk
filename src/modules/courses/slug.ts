/** "Bridal & HD Makeup (Pro)" → "bridal-hd-makeup-pro" */
export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 160);
}

export const COURSE_MODES = { OFFLINE: "Classroom", ONLINE: "Online", HYBRID: "Hybrid" } as const;
export const COURSE_LEVELS = { BEGINNER: "Beginner", ADVANCED: "Advanced", PROFESSIONAL: "Professional", MASTERCLASS: "Master class" } as const;
export const COURSE_STATUSES = { DRAFT: "Draft", PUBLISHED: "Published", HIDDEN: "Hidden", ARCHIVED: "Archived" } as const;
export const DURATION_UNITS = { DAYS: "days", WEEKS: "weeks", MONTHS: "months" } as const;

export function durationText(value: number, unit: keyof typeof DURATION_UNITS): string {
  const word = DURATION_UNITS[unit];
  return `${value} ${value === 1 ? word.replace(/s$/, "") : word}`;
}
