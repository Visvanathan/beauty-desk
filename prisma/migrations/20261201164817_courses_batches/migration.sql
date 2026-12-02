-- CreateEnum
CREATE TYPE "CourseMode" AS ENUM ('OFFLINE', 'ONLINE', 'HYBRID');

-- CreateEnum
CREATE TYPE "CourseLevel" AS ENUM ('BEGINNER', 'ADVANCED', 'PROFESSIONAL', 'MASTERCLASS');

-- CreateEnum
CREATE TYPE "DurationUnit" AS ENUM ('DAYS', 'WEEKS', 'MONTHS');

-- CreateEnum
CREATE TYPE "CourseStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'HIDDEN', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "FeePlanKind" AS ENUM ('FULL', 'INSTALMENTS', 'MONTHLY');

-- CreateEnum
CREATE TYPE "TrainerPayType" AS ENUM ('SALARY', 'PER_SESSION', 'PER_HOUR', 'PER_BATCH', 'PERCENT');

-- CreateEnum
CREATE TYPE "BatchStatus" AS ENUM ('PLANNED', 'OPEN', 'RUNNING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BatchTrainerRole" AS ENUM ('LEAD', 'ASSISTANT');

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('SCHEDULED', 'CANCELLED', 'DONE');

-- AlterTable
ALTER TABLE "roles" ADD COLUMN     "ownRecordsOnly" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "course_categories" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "translations" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "course_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "courses" (
    "id" SERIAL NOT NULL,
    "categoryId" INTEGER NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "slug" VARCHAR(180) NOT NULL,
    "code" VARCHAR(10) NOT NULL,
    "mode" "CourseMode" NOT NULL DEFAULT 'OFFLINE',
    "level" "CourseLevel" NOT NULL DEFAULT 'BEGINNER',
    "durationValue" INTEGER NOT NULL DEFAULT 1,
    "durationUnit" "DurationUnit" NOT NULL DEFAULT 'MONTHS',
    "totalHours" INTEGER,
    "summary" VARCHAR(300),
    "description" TEXT,
    "highlights" JSONB,
    "image" VARCHAR(255),
    "fee" DECIMAL(10,2) NOT NULL,
    "kitFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "registrationFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "gstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "gstInclusive" BOOLEAN NOT NULL DEFAULT true,
    "certificateRules" JSONB,
    "status" "CourseStatus" NOT NULL DEFAULT 'DRAFT',
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "translations" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "courses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "course_branches" (
    "courseId" INTEGER NOT NULL,
    "branchId" INTEGER NOT NULL,

    CONSTRAINT "course_branches_pkey" PRIMARY KEY ("courseId","branchId")
);

-- CreateTable
CREATE TABLE "syllabus_modules" (
    "id" SERIAL NOT NULL,
    "courseId" INTEGER NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "syllabus_modules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "syllabus_topics" (
    "id" SERIAL NOT NULL,
    "moduleId" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "plannedHours" DECIMAL(5,1) NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "syllabus_topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_plan_templates" (
    "id" SERIAL NOT NULL,
    "courseId" INTEGER NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "kind" "FeePlanKind" NOT NULL DEFAULT 'FULL',
    "parts" JSONB NOT NULL,
    "fullPaymentDiscount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "fee_plan_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trainers" (
    "id" SERIAL NOT NULL,
    "staffId" INTEGER NOT NULL,
    "bio" TEXT,
    "specialisations" VARCHAR(300),
    "experienceYears" INTEGER,
    "instagram" VARCHAR(120),
    "showOnSite" BOOLEAN NOT NULL DEFAULT true,
    "payType" "TrainerPayType" NOT NULL DEFAULT 'PER_SESSION',
    "payAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trainers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trainer_courses" (
    "trainerId" INTEGER NOT NULL,
    "courseId" INTEGER NOT NULL,

    CONSTRAINT "trainer_courses_pkey" PRIMARY KEY ("trainerId","courseId")
);

-- CreateTable
CREATE TABLE "classrooms" (
    "id" SERIAL NOT NULL,
    "branchId" INTEGER NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "seats" INTEGER NOT NULL DEFAULT 10,
    "notes" VARCHAR(300),
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "classrooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "holidays" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "branchId" INTEGER,

    CONSTRAINT "holidays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "batches" (
    "id" SERIAL NOT NULL,
    "courseId" INTEGER NOT NULL,
    "branchId" INTEGER NOT NULL,
    "classroomId" INTEGER,
    "name" VARCHAR(160) NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "capacity" INTEGER NOT NULL DEFAULT 12,
    "status" "BatchStatus" NOT NULL DEFAULT 'PLANNED',
    "liveLink" VARCHAR(255),
    "notes" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "batch_trainers" (
    "batchId" INTEGER NOT NULL,
    "trainerId" INTEGER NOT NULL,
    "role" "BatchTrainerRole" NOT NULL DEFAULT 'LEAD',

    CONSTRAINT "batch_trainers_pkey" PRIMARY KEY ("batchId","trainerId")
);

-- CreateTable
CREATE TABLE "batch_slots" (
    "id" SERIAL NOT NULL,
    "batchId" INTEGER NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startTime" VARCHAR(5) NOT NULL,
    "endTime" VARCHAR(5) NOT NULL,

    CONSTRAINT "batch_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_sessions" (
    "id" SERIAL NOT NULL,
    "batchId" INTEGER NOT NULL,
    "slotId" INTEGER,
    "slotDate" DATE,
    "date" DATE NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "classroomId" INTEGER,
    "trainerId" INTEGER,
    "topicId" INTEGER,
    "topicCovered" VARCHAR(300),
    "status" "SessionStatus" NOT NULL DEFAULT 'SCHEDULED',
    "rescheduled" BOOLEAN NOT NULL DEFAULT false,
    "originalStartAt" TIMESTAMP(3),
    "cancelReason" VARCHAR(300),
    "isExtra" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "class_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "course_categories_slug_key" ON "course_categories"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "courses_slug_key" ON "courses"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "courses_code_key" ON "courses"("code");

-- CreateIndex
CREATE INDEX "courses_categoryId_idx" ON "courses"("categoryId");

-- CreateIndex
CREATE INDEX "courses_status_idx" ON "courses"("status");

-- CreateIndex
CREATE INDEX "course_branches_branchId_idx" ON "course_branches"("branchId");

-- CreateIndex
CREATE INDEX "syllabus_modules_courseId_idx" ON "syllabus_modules"("courseId");

-- CreateIndex
CREATE INDEX "syllabus_topics_moduleId_idx" ON "syllabus_topics"("moduleId");

-- CreateIndex
CREATE INDEX "fee_plan_templates_courseId_idx" ON "fee_plan_templates"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "trainers_staffId_key" ON "trainers"("staffId");

-- CreateIndex
CREATE INDEX "trainer_courses_courseId_idx" ON "trainer_courses"("courseId");

-- CreateIndex
CREATE INDEX "classrooms_branchId_idx" ON "classrooms"("branchId");

-- CreateIndex
CREATE INDEX "holidays_date_idx" ON "holidays"("date");

-- CreateIndex
CREATE INDEX "batches_courseId_idx" ON "batches"("courseId");

-- CreateIndex
CREATE INDEX "batches_branchId_idx" ON "batches"("branchId");

-- CreateIndex
CREATE INDEX "batches_status_idx" ON "batches"("status");

-- CreateIndex
CREATE INDEX "batch_trainers_trainerId_idx" ON "batch_trainers"("trainerId");

-- CreateIndex
CREATE INDEX "batch_slots_batchId_idx" ON "batch_slots"("batchId");

-- CreateIndex
CREATE INDEX "class_sessions_date_idx" ON "class_sessions"("date");

-- CreateIndex
CREATE INDEX "class_sessions_trainerId_startAt_idx" ON "class_sessions"("trainerId", "startAt");

-- CreateIndex
CREATE INDEX "class_sessions_classroomId_startAt_idx" ON "class_sessions"("classroomId", "startAt");

-- CreateIndex
CREATE UNIQUE INDEX "class_sessions_batchId_slotId_slotDate_key" ON "class_sessions"("batchId", "slotId", "slotDate");

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "courses_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "course_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_branches" ADD CONSTRAINT "course_branches_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_branches" ADD CONSTRAINT "course_branches_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_modules" ADD CONSTRAINT "syllabus_modules_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_topics" ADD CONSTRAINT "syllabus_topics_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "syllabus_modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_plan_templates" ADD CONSTRAINT "fee_plan_templates_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainers" ADD CONSTRAINT "trainers_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_courses" ADD CONSTRAINT "trainer_courses_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_courses" ADD CONSTRAINT "trainer_courses_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "classrooms" ADD CONSTRAINT "classrooms_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batches" ADD CONSTRAINT "batches_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batches" ADD CONSTRAINT "batches_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batches" ADD CONSTRAINT "batches_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_trainers" ADD CONSTRAINT "batch_trainers_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_trainers" ADD CONSTRAINT "batch_trainers_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_slots" ADD CONSTRAINT "batch_slots_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "batch_slots"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "syllabus_topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;
