/**
 * Appointments (Phase 13, lean): a service menu, regular clients, the last week's appointments
 * (most billed, a few cancelled or no-show) and the next few days' bookings. The demo stylist and
 * receptionist are shown on the website's Services page. Skipped when any service already exists.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { hashPassword } from "../../src/lib/auth/tokens";
import { DEMO_PASSWORD } from "../../src/lib/demo-accounts";
import { addDays, todayIso, zonedToUtc } from "../../src/lib/dates";
import { billTotals, servicePrice } from "../../src/modules/parlour/rules";

const TZ = "Asia/Kolkata";

const SERVICES: { name: string; price: number; offerPrice?: number; durationMin: number }[] = [
  { name: "Haircut & blow-dry", price: 600, durationMin: 45 },
  { name: "Hair spa", price: 1200, offerPrice: 999, durationMin: 60 },
  { name: "Global hair colour", price: 2800, durationMin: 120 },
  { name: "Classic facial", price: 1000, offerPrice: 850, durationMin: 60 },
  { name: "Cleanup", price: 500, durationMin: 30 },
  { name: "Eyebrow threading", price: 80, durationMin: 10 },
  { name: "Full-arm waxing", price: 400, durationMin: 30 },
  { name: "Manicure", price: 500, durationMin: 40 },
  { name: "Gel nail extensions", price: 1800, durationMin: 90 },
  { name: "Party makeup", price: 3000, durationMin: 75 },
  { name: "Saree draping", price: 500, durationMin: 20 },
];

const CLIENTS: { name: string; phone: string }[] = [
  { name: "Anitha Raman", phone: "+919000000101" },
  { name: "Deepa Krishnan", phone: "+919000000102" },
  { name: "Fathima Begum", phone: "+919000000103" },
  { name: "Lakshmi Iyer", phone: "+919000000104" },
  { name: "Revathi Sundar", phone: "+919000000105" },
  { name: "Swathi Menon", phone: "+919000000106" },
  { name: "Harini Prakash", phone: "+919000000107" },
  { name: "Gayathri Mohan", phone: "+919000000108" },
];

const TIMES = ["10:00", "11:30", "13:00", "15:00", "16:30", "18:00"];
const MODES = ["CASH", "UPI", "UPI", "CARD"];

/** Demo clients sign in at /login → Client with their phone and the demo password. Runs on every seed, for databases seeded before client passwords existed. */
export async function seedDemoClientPasswords(db: PrismaClient) {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  await db.client.updateMany({ where: { phone: { in: CLIENTS.map((c) => c.phone) }, passwordHash: null }, data: { passwordHash } });
}

export async function seedDemoParlour(db: PrismaClient) {
  if ((await db.parlourService.count()) > 0) return;

  const services = [];
  for (const s of SERVICES) services.push(await db.parlourService.create({ data: s }));

  const clients = [];
  for (const c of CLIENTS) clients.push(await db.client.upsert({ where: { phone: c.phone }, update: {}, create: c }));

  const stylist = await db.staff.findUnique({ where: { email: "stylist@example.com" } });
  const reception = await db.staff.findUnique({ where: { email: "reception@example.com" } });
  if (stylist) await db.staff.update({ where: { id: stylist.id }, data: { showOnSite: true, siteBio: "Hair colour, cuts and bridal hair. Seven years in salons across Chennai." } });
  if (reception) await db.staff.update({ where: { id: reception.id }, data: { showOnSite: true, siteBio: "Skin care and facials. Will help you pick the right treatment." } });
  const staffIds = [stylist?.id ?? null, reception?.id ?? null];

  const today = todayIso(TZ);
  let n = 0;
  // the last 7 days and the next 4: two or three appointments a day
  for (let day = -7; day <= 4; day++) {
    const date = addDays(today, day);
    const count = 2 + (Math.abs(day) % 2);
    for (let i = 0; i < count; i++, n++) {
      const service = services[(n * 3) % services.length];
      const client = clients[n % clients.length];
      const startsAt = zonedToUtc(date, TIMES[(i * 2 + Math.abs(day)) % TIMES.length], TZ);
      const endsAt = new Date(startsAt.getTime() + service.durationMin * 60_000);
      const past = day < 0;
      const status = !past ? "BOOKED" : n % 9 === 4 ? "CANCELLED" : n % 11 === 6 ? "NO_SHOW" : "DONE";
      const a = await db.parlourAppointment.create({
        data: { clientId: client.id, serviceId: service.id, stylistId: staffIds[i % 2], startsAt, endsAt, status, createdAt: past ? startsAt : new Date() },
      });
      if (status !== "DONE") continue;

      // the bill: the booked service, sometimes threading added, sometimes a small discount
      const lines = [{ name: service.name, price: servicePrice(service).price, qty: 1 }];
      if (n % 3 === 0) lines.push({ name: "Eyebrow threading", price: 80, qty: 1 });
      const t = billTotals(lines, n % 4 === 0 ? 50 : 0);
      await db.parlourBill.create({
        data: { clientId: client.id, appointmentId: a.id, subtotal: t.subtotal, discount: t.discount, total: t.total, mode: MODES[n % MODES.length], createdById: reception?.id ?? null, createdAt: endsAt, lines: { create: lines } },
      });
    }
  }
}

/** A few requests from the website Book form waiting in Bookings → "Requests from the website". Skipped when any exist. */
export async function seedDemoBookingRequests(db: PrismaClient) {
  if ((await db.parlourAppointment.count({ where: { status: "REQUESTED" } })) > 0) return;
  const services = await db.parlourService.findMany({ where: { name: { in: ["Hair spa", "Party makeup", "Classic facial"] } } });
  if (!services.length) return;
  const today = todayIso(TZ);
  const guests = [{ name: "Keerthana Reddy", phone: "+919710063876" }, { name: "Nisha Varghese", phone: "+919710063877" }, { name: "Priya Shankar", phone: "+919710063878" }];
  for (const [i, g] of guests.entries()) {
    const client = await db.client.upsert({ where: { phone: g.phone }, update: {}, create: g });
    const service = services[i % services.length];
    const startsAt = zonedToUtc(addDays(today, i + 1), TIMES[i + 1], TZ);
    await db.parlourAppointment.create({ data: { clientId: client.id, serviceId: service.id, startsAt, endsAt: new Date(startsAt.getTime() + service.durationMin * 60_000), status: "REQUESTED", notes: "Website" } });
  }
}

/** Two packages and a membership to sell on a bill. Skipped when any exist. */
export async function seedDemoParlourPlans(db: PrismaClient) {
  if ((await db.parlourPlan.count()) > 0) return;
  const facial = await db.parlourService.findFirst({ where: { name: "Classic facial" } });
  const spa = await db.parlourService.findFirst({ where: { name: "Hair spa" } });
  if (facial) await db.parlourPlan.create({ data: { kind: "PACKAGE", name: "6 facials", serviceId: facial.id, sessions: 6, price: 4500, validDays: 180 } });
  if (spa) await db.parlourPlan.create({ data: { kind: "PACKAGE", name: "5 hair spas", serviceId: spa.id, sessions: 5, price: 4000, validDays: 150 } });
  await db.parlourPlan.create({ data: { kind: "MEMBERSHIP", name: "Gold membership", discountPercent: 15, price: 2000, validDays: 365 } });
}
