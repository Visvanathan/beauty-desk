-- CreateEnum
CREATE TYPE "LeadSourceKind" AS ENUM ('WEBSITE', 'POSTER', 'PHONE', 'WALK_IN', 'REFERRAL', 'INSTAGRAM', 'FACEBOOK', 'WHATSAPP', 'LEAD_ADS', 'EVENT', 'ADS', 'OTHER');

-- CreateEnum
CREATE TYPE "LeadType" AS ENUM ('ACADEMY', 'PARLOUR');

-- CreateEnum
CREATE TYPE "LeadTemperature" AS ENUM ('HOT', 'WARM', 'COLD');

-- CreateEnum
CREATE TYPE "LeadActivityKind" AS ENUM ('NOTE', 'CALL', 'STAGE', 'MESSAGE', 'VISIT', 'TASK', 'SYSTEM');

-- CreateEnum
CREATE TYPE "CallOutcome" AS ENUM ('CONNECTED', 'NO_ANSWER', 'BUSY', 'SWITCHED_OFF', 'WRONG_NUMBER');

-- AlterTable
ALTER TABLE "staff" ADD COLUMN     "leadsPausedUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "lead_sources" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "kind" "LeadSourceKind" NOT NULL DEFAULT 'OTHER',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "lead_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_stages" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "color" VARCHAR(20) NOT NULL DEFAULT 'gray',
    "isWon" BOOLEAN NOT NULL DEFAULT false,
    "isLost" BOOLEAN NOT NULL DEFAULT false,
    "asksVisit" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "lead_stages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leads" (
    "id" SERIAL NOT NULL,
    "type" "LeadType" NOT NULL DEFAULT 'ACADEMY',
    "name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(16),
    "altPhone" VARCHAR(16),
    "email" VARCHAR(191),
    "city" VARCHAR(80),
    "sourceId" INTEGER NOT NULL,
    "subSource" VARCHAR(120),
    "utm" JSONB,
    "landingPage" VARCHAR(255),
    "referrerName" VARCHAR(120),
    "posterId" INTEGER,
    "branchId" INTEGER,
    "stageId" INTEGER NOT NULL,
    "ownerId" INTEGER,
    "temperature" "LeadTemperature",
    "nextFollowUpAt" TIMESTAMP(3),
    "preferredMode" "CourseMode",
    "preferredTiming" VARCHAR(40),
    "budget" DECIMAL(10,2),
    "startWhen" VARCHAR(60),
    "message" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "visitAt" TIMESTAMP(3),
    "lostReason" VARCHAR(80),
    "lostNote" VARCHAR(300),
    "studentId" INTEGER,
    "firstContactedAt" TIMESTAMP(3),
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stageChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_courses" (
    "leadId" INTEGER NOT NULL,
    "courseId" INTEGER NOT NULL,

    CONSTRAINT "lead_courses_pkey" PRIMARY KEY ("leadId","courseId")
);

-- CreateTable
CREATE TABLE "lead_activities" (
    "id" SERIAL NOT NULL,
    "leadId" INTEGER NOT NULL,
    "kind" "LeadActivityKind" NOT NULL,
    "outcome" "CallOutcome",
    "body" TEXT,
    "meta" JSONB,
    "staffId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_tasks" (
    "id" SERIAL NOT NULL,
    "leadId" INTEGER NOT NULL,
    "title" VARCHAR(191) NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "assignedToId" INTEGER,
    "doneAt" TIMESTAMP(3),
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enquiry_posters" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "slug" VARCHAR(60) NOT NULL,
    "headline" VARCHAR(120),
    "sourceId" INTEGER NOT NULL,
    "subSource" VARCHAR(120),
    "courseId" INTEGER,
    "branchId" INTEGER,
    "scans" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "enquiry_posters_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lead_sources_name_key" ON "lead_sources"("name");

-- CreateIndex
CREATE INDEX "leads_ownerId_nextFollowUpAt_idx" ON "leads"("ownerId", "nextFollowUpAt");

-- CreateIndex
CREATE INDEX "leads_stageId_idx" ON "leads"("stageId");

-- CreateIndex
CREATE INDEX "leads_sourceId_idx" ON "leads"("sourceId");

-- CreateIndex
CREATE INDEX "leads_posterId_idx" ON "leads"("posterId");

-- CreateIndex
CREATE INDEX "leads_createdAt_idx" ON "leads"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "leads_type_phone_key" ON "leads"("type", "phone");

-- CreateIndex
CREATE INDEX "lead_courses_courseId_idx" ON "lead_courses"("courseId");

-- CreateIndex
CREATE INDEX "lead_activities_leadId_createdAt_idx" ON "lead_activities"("leadId", "createdAt");

-- CreateIndex
CREATE INDEX "lead_activities_staffId_createdAt_idx" ON "lead_activities"("staffId", "createdAt");

-- CreateIndex
CREATE INDEX "lead_tasks_leadId_idx" ON "lead_tasks"("leadId");

-- CreateIndex
CREATE INDEX "lead_tasks_assignedToId_doneAt_dueAt_idx" ON "lead_tasks"("assignedToId", "doneAt", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "enquiry_posters_slug_key" ON "enquiry_posters"("slug");

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "lead_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_posterId_fkey" FOREIGN KEY ("posterId") REFERENCES "enquiry_posters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "lead_stages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_courses" ADD CONSTRAINT "lead_courses_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_courses" ADD CONSTRAINT "lead_courses_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_activities" ADD CONSTRAINT "lead_activities_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_activities" ADD CONSTRAINT "lead_activities_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_tasks" ADD CONSTRAINT "lead_tasks_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_tasks" ADD CONSTRAINT "lead_tasks_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquiry_posters" ADD CONSTRAINT "enquiry_posters_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "lead_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquiry_posters" ADD CONSTRAINT "enquiry_posters_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquiry_posters" ADD CONSTRAINT "enquiry_posters_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
