-- CreateEnum
CREATE TYPE "WhatsAppDirection" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "StudentStatus" AS ENUM ('ACTIVE', 'ON_HOLD', 'COMPLETED', 'DROPPED', 'ALUMNI');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('FEMALE', 'MALE', 'OTHER');

-- CreateEnum
CREATE TYPE "EnrolmentStatus" AS ENUM ('ACTIVE', 'ON_HOLD', 'COMPLETED', 'DROPPED', 'TRANSFERRED');

-- CreateEnum
CREATE TYPE "KitMode" AS ENUM ('INCLUDED', 'SEPARATE', 'OWN');

-- CreateEnum
CREATE TYPE "AdmissionStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'CANCELLED');

-- AlterTable
ALTER TABLE "lead_stages" ADD COLUMN     "pipeline" "LeadType" NOT NULL DEFAULT 'ACADEMY';

-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "advanceAmount" DECIMAL(10,2),
ADD COLUMN     "eventDate" DATE,
ADD COLUMN     "eventPlace" VARCHAR(200),
ADD COLUMN     "eventType" VARCHAR(60),
ADD COLUMN     "peopleCount" INTEGER,
ADD COLUMN     "phoneVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "quoteAmount" DECIMAL(10,2);

-- CreateTable
CREATE TABLE "otp_codes" (
    "id" SERIAL NOT NULL,
    "phone" VARCHAR(16) NOT NULL,
    "purpose" VARCHAR(30) NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "tries" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "otp_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whatsapp_messages" (
    "id" SERIAL NOT NULL,
    "leadId" INTEGER,
    "phone" VARCHAR(16) NOT NULL,
    "direction" "WhatsAppDirection" NOT NULL,
    "kind" VARCHAR(30) NOT NULL,
    "body" TEXT,
    "templateName" VARCHAR(120),
    "waMessageId" VARCHAR(128),
    "status" VARCHAR(20) NOT NULL DEFAULT 'sent',
    "error" VARCHAR(300),
    "dedupeKey" VARCHAR(120),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whatsapp_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "students" (
    "id" SERIAL NOT NULL,
    "admissionNo" VARCHAR(30) NOT NULL,
    "type" "CourseMode" NOT NULL DEFAULT 'OFFLINE',
    "name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(16) NOT NULL,
    "altPhone" VARCHAR(16),
    "email" VARCHAR(191),
    "dob" DATE,
    "gender" "Gender",
    "address" VARCHAR(500),
    "city" VARCHAR(80),
    "state" VARCHAR(80),
    "pincode" VARCHAR(10),
    "education" VARCHAR(120),
    "occupation" VARCHAR(120),
    "experience" VARCHAR(300),
    "goals" VARCHAR(300),
    "guardianName" VARCHAR(120),
    "guardianRelation" VARCHAR(40),
    "guardianPhone" VARCHAR(16),
    "branchId" INTEGER NOT NULL,
    "sourceLeadId" INTEGER,
    "status" "StudentStatus" NOT NULL DEFAULT 'ACTIVE',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "photoConsent" BOOLEAN NOT NULL DEFAULT false,
    "whatsappConsent" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enrolments" (
    "id" SERIAL NOT NULL,
    "studentId" INTEGER NOT NULL,
    "courseId" INTEGER NOT NULL,
    "batchId" INTEGER,
    "mode" "CourseMode" NOT NULL DEFAULT 'OFFLINE',
    "startDate" DATE,
    "status" "EnrolmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "feeSnapshot" JSONB NOT NULL,
    "kitMode" "KitMode" NOT NULL DEFAULT 'INCLUDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "enrolments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admissions" (
    "id" SERIAL NOT NULL,
    "studentId" INTEGER NOT NULL,
    "enrolmentId" INTEGER NOT NULL,
    "leadId" INTEGER,
    "counsellorId" INTEGER,
    "status" "AdmissionStatus" NOT NULL DEFAULT 'CONFIRMED',
    "heardFrom" VARCHAR(120),
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "otp_codes_phone_purpose_createdAt_idx" ON "otp_codes"("phone", "purpose", "createdAt");

-- CreateIndex
CREATE INDEX "otp_codes_expiresAt_idx" ON "otp_codes"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_messages_waMessageId_key" ON "whatsapp_messages"("waMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_messages_dedupeKey_key" ON "whatsapp_messages"("dedupeKey");

-- CreateIndex
CREATE INDEX "whatsapp_messages_leadId_createdAt_idx" ON "whatsapp_messages"("leadId", "createdAt");

-- CreateIndex
CREATE INDEX "whatsapp_messages_phone_createdAt_idx" ON "whatsapp_messages"("phone", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "students_admissionNo_key" ON "students"("admissionNo");

-- CreateIndex
CREATE UNIQUE INDEX "students_phone_key" ON "students"("phone");

-- CreateIndex
CREATE INDEX "students_branchId_idx" ON "students"("branchId");

-- CreateIndex
CREATE INDEX "students_status_idx" ON "students"("status");

-- CreateIndex
CREATE INDEX "enrolments_studentId_idx" ON "enrolments"("studentId");

-- CreateIndex
CREATE INDEX "enrolments_courseId_idx" ON "enrolments"("courseId");

-- CreateIndex
CREATE INDEX "enrolments_batchId_status_idx" ON "enrolments"("batchId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "admissions_enrolmentId_key" ON "admissions"("enrolmentId");

-- CreateIndex
CREATE INDEX "admissions_counsellorId_createdAt_idx" ON "admissions"("counsellorId", "createdAt");

-- CreateIndex
CREATE INDEX "admissions_createdAt_idx" ON "admissions"("createdAt");

-- CreateIndex
CREATE INDEX "lead_stages_pipeline_sortOrder_idx" ON "lead_stages"("pipeline", "sortOrder");

-- CreateIndex
CREATE INDEX "leads_studentId_idx" ON "leads"("studentId");

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "students" ADD CONSTRAINT "students_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_counsellorId_fkey" FOREIGN KEY ("counsellorId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Default bridal and events pipeline (docs/modules/06-parlour-salon.md § 8), editable in Settings → Pipeline.
INSERT INTO "lead_stages" ("pipeline", "name", "sortOrder", "color", "isWon", "isLost", "asksVisit")
SELECT 'PARLOUR', v.name, v.sort, v.color, v.won, v.lost, v.visit
FROM (VALUES
  ('New', 10, 'gray', false, false, false),
  ('Quote sent', 20, 'blue', false, false, false),
  ('Trial booked', 30, 'violet', false, false, true),
  ('Advance paid', 40, 'amber', false, false, false),
  ('Confirmed', 50, 'brand', false, false, false),
  ('Done', 60, 'green', true, false, false),
  ('Lost', 70, 'red', false, true, false)
) AS v(name, sort, color, won, lost, visit)
WHERE NOT EXISTS (SELECT 1 FROM "lead_stages" WHERE "pipeline" = 'PARLOUR');
