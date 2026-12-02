/**
 * Every staff permission, grouped by admin section. A permission is "{section}.{ability}",
 * e.g. "fees.edit". Owner roles are never stored against permissions: they pass every check.
 * Plan: docs/ARCHITECTURE.md § Roles and permissions.
 */

export const ABILITIES = { view: "View", edit: "Edit", delete: "Delete" } as const;
export type Ability = keyof typeof ABILITIES;

type Section = {
  label: string;
  help: string;
  /** ability → small caption under its checkbox (null = just the column heading) */
  abilities: Partial<Record<Ability, string | null>>;
};

export const SECTIONS = {
  dashboard: {
    label: "Dashboard money",
    help: "Revenue, collections and profit tiles on the dashboard",
    abilities: { view: "See money figures" },
  },
  enquiries: {
    label: "Enquiries",
    help: "Leads, pipeline, follow-ups and enquiry posters",
    abilities: { view: "Own leads", edit: "Add & edit", delete: null },
  },
  admissions: {
    label: "Admissions",
    help: "New admissions, drafts and approvals",
    abilities: { view: null, edit: "Admit students" },
  },
  students: {
    label: "Students",
    help: "Student profiles, documents, ID cards and status",
    abilities: { view: null, edit: "Edit & change status", delete: null },
  },
  courses: {
    label: "Courses",
    help: "Courses, syllabus, fee plans and certificate rules",
    abilities: { view: null, edit: "Add & edit", delete: null },
  },
  batches: {
    label: "Batches & timetable",
    help: "Batches, class sessions, classrooms and holidays",
    abilities: { view: null, edit: "Add, edit & reschedule", delete: null },
  },
  attendance: {
    label: "Attendance",
    help: "Registers, class QR, leave requests and staff check-in",
    abilities: { view: null, edit: "Mark & close registers" },
  },
  fees: {
    label: "Fees",
    help: "Fee collection, receipts, dues, refunds and discounts",
    abilities: { view: null, edit: "Collect fees & payment links", delete: "Void, refund, waive & confirm cash" },
  },
  certificates: {
    label: "Certificates & assessments",
    help: "Marks, grades, certificate templates and issue",
    abilities: { view: null, edit: "Enter marks & issue", delete: "Revoke" },
  },
  learning: {
    label: "Online learning",
    help: "Online course content, grading, quizzes, reviews and sales",
    abilities: { view: null, edit: "Add & edit", delete: null },
  },
  parlour: {
    label: "Parlour",
    help: "Calendar, bookings, clients, billing, packages and stylists",
    abilities: { view: null, edit: "Book & bill", delete: "Credit notes" },
  },
  inventory: {
    label: "Inventory & purchases",
    help: "Items, kits, stock, issue, suppliers and purchases",
    abilities: { view: null, edit: "Issue, receive & adjust", delete: null },
  },
  expenses: {
    label: "Expenses",
    help: "Expenses, recurring costs and payouts",
    abilities: { view: null, edit: "Add & edit", delete: null },
  },
  reports: {
    label: "Reports",
    help: "All reports and exports",
    abilities: { view: null },
  },
  instagram: {
    label: "Instagram & Facebook",
    help: "Inbox, comments, contacts and automations",
    abilities: { view: "See & reply", edit: "Automations", delete: "Hide / delete comments" },
  },
  whatsapp: {
    label: "WhatsApp",
    help: "Inbox, broadcasts, templates and contacts",
    abilities: { view: "See & reply", edit: "Broadcasts & contacts", delete: null },
  },
  settings: {
    label: "Settings",
    help: "Academy details, branches, sign-in & QR, fees, notifications",
    abilities: { view: null, edit: "Change" },
  },
  ai: {
    label: "AI assistant",
    help: "Ask Claude or ChatGPT about admissions, fees and stock (read-only)",
    abilities: { view: "Use" },
  },
  team: {
    label: "Team",
    help: "Staff and roles. Only Owners can make Owners.",
    abilities: { view: null, edit: "Add & edit", delete: null },
  },
} satisfies Record<string, Section>;

export type SectionKey = keyof typeof SECTIONS;
export type Permission = `${SectionKey}.${Ability}`;

export function permissionsForSection(section: SectionKey): Permission[] {
  return (Object.keys(SECTIONS[section].abilities) as Ability[]).map((a) => `${section}.${a}` as Permission);
}

export const ALL_PERMISSIONS: Permission[] = (Object.keys(SECTIONS) as SectionKey[]).flatMap(permissionsForSection);

export function isPermission(value: string): value is Permission {
  return (ALL_PERMISSIONS as string[]).includes(value);
}

export const OWNER_ROLE = "Owner";

const all = (...sections: SectionKey[]) => sections.flatMap(permissionsForSection);

type RoleSeed = { permissions: Permission[]; maxDiscountPercent: number; allBranches?: boolean; ownRecordsOnly?: boolean };

/** Starting roles (docs/ARCHITECTURE.md § Built-in roles). The academy can change them in Team → Roles. */
export const DEFAULT_ROLES: Record<string, RoleSeed> = {
  Manager: {
    permissions: [
      ...all("dashboard", "enquiries", "admissions", "students", "courses", "batches", "attendance", "fees", "certificates", "learning", "parlour", "inventory", "expenses", "reports", "instagram", "whatsapp"),
      "settings.view",
      "team.view",
    ],
    maxDiscountPercent: 25,
    allBranches: true,
  },
  Counsellor: {
    permissions: ["enquiries.view", "enquiries.edit", "admissions.view", "admissions.edit", "students.view", "courses.view", "batches.view", "fees.view", "fees.edit", "instagram.view", "whatsapp.view"],
    maxDiscountPercent: 10,
    ownRecordsOnly: true,
  },
  "Front desk": {
    permissions: [
      "enquiries.view", "enquiries.edit", "admissions.view", "admissions.edit", "students.view", "students.edit",
      "courses.view", "batches.view", "attendance.view", "attendance.edit", "fees.view", "fees.edit",
      "inventory.view", "inventory.edit", "whatsapp.view",
    ],
    maxDiscountPercent: 5,
  },
  Accountant: {
    permissions: ["dashboard.view", "students.view", "fees.view", "fees.edit", "fees.delete", "expenses.view", "expenses.edit", "expenses.delete", "inventory.view", "reports.view"],
    maxDiscountPercent: 0,
    allBranches: true,
  },
  Trainer: {
    permissions: ["students.view", "courses.view", "batches.view", "attendance.view", "attendance.edit", "certificates.view", "certificates.edit", "learning.view"],
    maxDiscountPercent: 0,
    ownRecordsOnly: true,
  },
  "Store keeper": {
    permissions: ["students.view", "inventory.view", "inventory.edit"],
    maxDiscountPercent: 0,
  },
  Receptionist: {
    permissions: ["enquiries.view", "enquiries.edit", "parlour.view", "parlour.edit", "inventory.view", "whatsapp.view"],
    maxDiscountPercent: 5,
  },
  Stylist: {
    permissions: ["parlour.view"],
    maxDiscountPercent: 0,
    ownRecordsOnly: true,
  },
};
