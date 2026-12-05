/**
 * Sample photos for the demo: staff (stylists, trainers…), students, courses and the bundle.
 * Only fills empty fields, so photos uploaded in the admin panel are never replaced.
 * The images are Unsplash links (like the rest of the public site), so they survive a redeploy.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { IMAGES } from "../../src/content/site";

const face = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&crop=faces&w=600&h=750&q=80`;

const WOMEN = [
  "photo-1494790108377-be9c29b29330",
  "photo-1580489944761-15a19d654956",
  "photo-1573496359142-b8d87734a5a2",
  "photo-1531123897727-8f129e1688ce",
  "photo-1544005313-94ddf0286df2",
  "photo-1438761681033-6461ffad8d80",
  "photo-1534528741775-53994a69daeb",
  "photo-1508214751196-bcfd4ca60f91",
  "photo-1529626455594-4ff0802cfb7e",
  "photo-1567532939604-b6b5b0db2604",
  "photo-1611432579699-484f7990b127",
  "photo-1619895862022-09114b41f16f",
  "photo-1607746882042-944635dfe10e",
  "photo-1554151228-14d9def656e4",
  "photo-1524504388940-b1c1722653e1",
  "photo-1488426862026-3ee34a7d66df",
].map(face);
const MEN = ["photo-1507003211169-0a1dd7228f2d", "photo-1500648767791-00dcc994a43e", "photo-1599566150163-29194dcaad36"].map(face);
const MALE_NAMES = /^(arun|rahul|karthik|arjun)\b/i;

const COURSE_IMAGES: Record<string, string> = {
  BMK: IMAGES.makeup,
  HDA: IMAGES.brushes,
  SMW: IMAGES.products,
  MBO: IMAGES.studio,
  HSE: IMAGES.hair,
  NAE: IMAGES.nails,
  SCF: IMAGES.skin,
  SDM: IMAGES.salon,
};

export async function seedDemoPhotos(db: PrismaClient) {
  let w = 0;
  let m = 0;
  const photoFor = (name: string) => (MALE_NAMES.test(name) ? MEN[m++ % MEN.length] : WOMEN[w++ % WOMEN.length]);

  const staff = await db.staff.findMany({ where: { photo: null }, orderBy: { id: "asc" }, select: { id: true, name: true } });
  for (const s of staff) await db.staff.update({ where: { id: s.id }, data: { photo: photoFor(s.name) } });

  const students = await db.student.findMany({ where: { photo: null }, orderBy: { id: "asc" }, select: { id: true, name: true } });
  for (const s of students) await db.student.update({ where: { id: s.id }, data: { photo: photoFor(s.name) } });

  const courses = await db.course.findMany({ where: { image: null }, select: { id: true, code: true, name: true } });
  for (const c of courses) {
    const image = COURSE_IMAGES[c.code ?? ""] ?? (/makeup/i.test(c.name) ? IMAGES.makeup : IMAGES.products);
    await db.course.update({ where: { id: c.id }, data: { image } });
  }

  const bundles = await db.bundle.updateMany({ where: { image: null }, data: { image: IMAGES.products } });

  console.log(`• Sample photos: ${staff.length} staff, ${students.length} students, ${courses.length} courses, ${bundles.count} bundles.`);
}
