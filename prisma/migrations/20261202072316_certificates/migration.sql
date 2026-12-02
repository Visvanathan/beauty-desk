-- CreateEnum
CREATE TYPE "AssessmentKind" AS ENUM ('THEORY', 'PRACTICAL');

-- CreateEnum
CREATE TYPE "CertificateOrientation" AS ENUM ('LANDSCAPE', 'PORTRAIT');

-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "certificateTemplateId" INTEGER;

-- AlterTable
ALTER TABLE "trainers" ADD COLUMN     "signature" VARCHAR(255);

-- CreateTable
CREATE TABLE "assessment_plans" (
    "id" SERIAL NOT NULL,
    "courseId" INTEGER NOT NULL,
    "moduleId" INTEGER,
    "name" VARCHAR(120) NOT NULL,
    "kind" "AssessmentKind" NOT NULL DEFAULT 'THEORY',
    "maxMarks" INTEGER NOT NULL DEFAULT 100,
    "rubric" JSONB,
    "weight" DECIMAL(5,2) NOT NULL DEFAULT 1,
    "passMarks" INTEGER NOT NULL DEFAULT 40,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assessment_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_results" (
    "id" SERIAL NOT NULL,
    "planId" INTEGER NOT NULL,
    "enrolmentId" INTEGER NOT NULL,
    "marks" DECIMAL(6,2),
    "rubricScores" JSONB,
    "remarks" VARCHAR(500),
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "assessedById" INTEGER,
    "assessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assessment_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certificate_templates" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "background" VARCHAR(255),
    "orientation" "CertificateOrientation" NOT NULL DEFAULT 'LANDSCAPE',
    "fields" JSONB NOT NULL,
    "founderSignature" VARCHAR(255),
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "certificate_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certificates" (
    "id" SERIAL NOT NULL,
    "number" VARCHAR(40) NOT NULL,
    "enrolmentId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "branchId" INTEGER NOT NULL,
    "templateId" INTEGER,
    "snapshot" JSONB NOT NULL,
    "grade" VARCHAR(20),
    "percent" DECIMAL(5,2),
    "nonce" VARCHAR(40) NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedById" INTEGER,
    "overrideReason" VARCHAR(300),
    "revokedAt" TIMESTAMP(3),
    "revokeReason" VARCHAR(300),
    "revokedById" INTEGER,
    "replacesId" INTEGER,
    "sentAt" TIMESTAMP(3),
    "printedAt" TIMESTAMP(3),
    "handedOverAt" TIMESTAMP(3),
    "handedOverTo" VARCHAR(120),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assessment_plans_courseId_idx" ON "assessment_plans"("courseId");

-- CreateIndex
CREATE INDEX "assessment_results_enrolmentId_idx" ON "assessment_results"("enrolmentId");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_results_planId_enrolmentId_key" ON "assessment_results"("planId", "enrolmentId");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_number_key" ON "certificates"("number");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_codeHash_key" ON "certificates"("codeHash");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_replacesId_key" ON "certificates"("replacesId");

-- CreateIndex
CREATE INDEX "certificates_enrolmentId_idx" ON "certificates"("enrolmentId");

-- CreateIndex
CREATE INDEX "certificates_studentId_idx" ON "certificates"("studentId");

-- CreateIndex
CREATE INDEX "certificates_branchId_issuedAt_idx" ON "certificates"("branchId", "issuedAt");

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "courses_certificateTemplateId_fkey" FOREIGN KEY ("certificateTemplateId") REFERENCES "certificate_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_plans" ADD CONSTRAINT "assessment_plans_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_plans" ADD CONSTRAINT "assessment_plans_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "syllabus_modules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_results" ADD CONSTRAINT "assessment_results_planId_fkey" FOREIGN KEY ("planId") REFERENCES "assessment_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_results" ADD CONSTRAINT "assessment_results_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "certificate_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_replacesId_fkey" FOREIGN KEY ("replacesId") REFERENCES "certificates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
