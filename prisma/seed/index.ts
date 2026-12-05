/**
 * Seed the database.
 *   npx prisma db seed              → roles, first Owner, one branch (empty academy)
 *   npx prisma db seed -- --demo    → also demo staff (and later phases: courses, students, parlour…)
 * Safe to run again: existing roles, staff and branches are kept.
 */
import "dotenv/config";
import { PrismaClient } from "../../src/generated/prisma/client";
import { databaseAdapter } from "../../src/lib/db-config";
import { hashPassword, randomPassword } from "../../src/lib/auth/tokens";
import { DEFAULT_ROLES, OWNER_ROLE } from "../../src/modules/team/permissions";
import { DEMO_PASSWORD, DEMO_STAFF } from "../../src/lib/demo-accounts";
import { seedDemoAcademy } from "./demo-academy";
import { seedCrmBasics, seedDemoCrm } from "./demo-crm";
import { seedDemoStudents } from "./demo-students";
import { seedDemoFees } from "./demo-fees";
import { seedDemoCertificates } from "./demo-certificates";
import { seedDemoLearning } from "./demo-learning";
import { seedDemoClientPasswords, seedDemoParlour, seedDemoParlourPlans } from "./demo-parlour";
import { seedDemoPhotos } from "./demo-photos";

const db = new PrismaClient({ adapter: databaseAdapter() });
const withDemo = process.argv.includes("--demo");

async function seedRoles() {
  await db.role.upsert({
    where: { name: OWNER_ROLE },
    update: { isOwner: true, allBranches: true },
    create: { name: OWNER_ROLE, isOwner: true, allBranches: true, permissions: [], maxDiscountPercent: 100 },
  });
  for (const [name, role] of Object.entries(DEFAULT_ROLES)) {
    await db.role.upsert({
      where: { name },
      update: {},
      create: {
        name,
        permissions: role.permissions,
        maxDiscountPercent: role.maxDiscountPercent,
        allBranches: role.allBranches ?? false,
        ownRecordsOnly: role.ownRecordsOnly ?? false,
      },
    });
  }
}

async function seedBranch() {
  if ((await db.branch.count()) > 0) return;
  await db.branch.create({
    data: { name: "Main branch", code: "MAIN", address: "12, Main Road, Demo City, Tamil Nadu 600001", hasAcademy: true, hasParlour: true },
  });
  console.log("• Branch “Main branch” (MAIN) created. Rename it in Settings → Branches.");
}

async function seedOwner() {
  if ((await db.staff.count()) > 0) {
    console.log("• Staff already exist, keeping them.");
    return;
  }
  const owner = await db.role.findUniqueOrThrow({ where: { name: OWNER_ROLE } });
  const branch = await db.branch.findFirstOrThrow({ orderBy: { id: "asc" } });
  const email = (process.env.ADMIN_EMAIL || "admin@example.com").toLowerCase();
  const password = process.env.ADMIN_PASSWORD || randomPassword();
  await db.staff.create({
    data: { name: "Academy Owner", email, passwordHash: await hashPassword(password), roleId: owner.id, branches: { create: { branchId: branch.id } } },
  });

  console.log("\n  First Owner created");
  console.log(`  Email:    ${email}`);
  if (!process.env.ADMIN_PASSWORD) console.log(`  Password: ${password}`);
  console.log("  → Sign in at /admin and change the password in Profile.\n");
}

/** One demo account per built-in role, all with the same password, so each role's view can be tried. */
async function seedDemoStaff() {
  const branch = await db.branch.findFirstOrThrow({ orderBy: { id: "asc" } });
  const hash = await hashPassword(DEMO_PASSWORD);
  let made = 0;
  for (const { name, email, role: roleName } of DEMO_STAFF) {
    if (await db.staff.findUnique({ where: { email } })) continue;
    const role = await db.role.findUniqueOrThrow({ where: { name: roleName } });
    await db.staff.create({ data: { name, email, passwordHash: hash, roleId: role.id, branches: { create: { branchId: branch.id } } } });
    made++;
  }
  if (made) console.log(`• ${made} demo staff created (one per role), password “${DEMO_PASSWORD}”: ${DEMO_STAFF.map((p) => p.email).join(", ")}`);
}

async function main() {
  await seedRoles();
  await seedBranch();
  await seedOwner();
  await seedCrmBasics(db);
  if (withDemo) {
    await seedDemoStaff();
    await seedDemoAcademy(db);
    await seedDemoCrm(db);
    await seedDemoStudents(db);
    await seedDemoFees(db);
    await seedDemoCertificates(db);
    await seedDemoLearning(db);
    await seedDemoParlour(db);
    await seedDemoParlourPlans(db);
    await seedDemoClientPasswords(db);
    await seedDemoPhotos(db);
  }
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
