/**
 * The demo staff the demo seed creates (prisma/seed/index.ts), one per built-in role.
 * The sign-in page lists them when demo mode is on (src/lib/demo.ts).
 */
export const DEMO_PASSWORD = "demo12345";

/** The demo client (prisma/seed/demo-parlour.ts); every demo client gets DEMO_PASSWORD. */
export const DEMO_CLIENT = { phone: "9000000101", password: DEMO_PASSWORD };

export type DemoStaff = { name: string; email: string; role: string; sees: string };

export const DEMO_STAFF: DemoStaff[] = [
  { name: "Meena Manager", email: "manager@example.com", role: "Manager", sees: "Everything except team and settings changes" },
  { name: "Kavya Counsellor", email: "counsellor@example.com", role: "Counsellor", sees: "Own enquiries, admissions, fee collection" },
  { name: "Divya Desk", email: "desk@example.com", role: "Front desk", sees: "Admissions, students, attendance, fees, kit issue" },
  { name: "Arun Accounts", email: "accounts@example.com", role: "Accountant", sees: "Fees, refunds, expenses, finance reports" },
  { name: "Priya Trainer", email: "trainer@example.com", role: "Trainer", sees: "Own batches, attendance, marks, grading" },
  { name: "Nisha Reception", email: "reception@example.com", role: "Receptionist", sees: "Parlour bookings, clients, billing" },
  { name: "Sana Stylist", email: "stylist@example.com", role: "Stylist", sees: "Own parlour appointments and sales" },
];
