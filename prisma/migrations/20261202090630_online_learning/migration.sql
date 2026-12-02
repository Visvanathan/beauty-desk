-- CreateEnum
CREATE TYPE "LessonKind" AS ENUM ('VIDEO', 'PDF', 'TEXT', 'QUIZ', 'ASSIGNMENT', 'LIVE');

-- CreateEnum
CREATE TYPE "VideoStatus" AS ENUM ('UPLOADING', 'PROCESSING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "QuestionKind" AS ENUM ('SINGLE', 'MULTIPLE', 'TRUE_FALSE', 'IMAGE');

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REDO');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'PAID', 'CANCELLED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "CouponKind" AS ENUM ('PERCENT', 'AMOUNT');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'HIDDEN');

-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "accessDays" INTEGER,
ADD COLUMN     "introVideoUrl" VARCHAR(255),
ADD COLUMN     "lessonsInOrder" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mrp" DECIMAL(10,2),
ADD COLUMN     "onlineForOffline" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "enrolments" ADD COLUMN     "accessEndsAt" TIMESTAMP(3),
ADD COLUMN     "accessRevokedAt" TIMESTAMP(3),
ADD COLUMN     "lastActiveAt" TIMESTAMP(3),
ADD COLUMN     "lastLessonId" INTEGER,
ADD COLUMN     "nudges" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "students" ADD COLUMN     "playingAt" TIMESTAMP(3),
ADD COLUMN     "playingSessionId" INTEGER,
ADD COLUMN     "unusualUseAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "content_sections" (
    "id" SERIAL NOT NULL,
    "courseId" INTEGER NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "unlockDays" INTEGER,
    "unlockOn" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "content_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lessons" (
    "id" SERIAL NOT NULL,
    "sectionId" INTEGER NOT NULL,
    "kind" "LessonKind" NOT NULL DEFAULT 'VIDEO',
    "title" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "body" TEXT,
    "videoId" INTEGER,
    "file" VARCHAR(255),
    "fileName" VARCHAR(200),
    "allowDownload" BOOLEAN NOT NULL DEFAULT false,
    "liveUrl" VARCHAR(500),
    "liveAt" TIMESTAMP(3),
    "durationSec" INTEGER NOT NULL DEFAULT 0,
    "isPreview" BOOLEAN NOT NULL DEFAULT false,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "unlockDays" INTEGER,
    "unlockOn" DATE,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "quiz" JSONB,
    "assignment" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lessons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "videos" (
    "id" SERIAL NOT NULL,
    "provider" VARCHAR(20) NOT NULL,
    "providerId" VARCHAR(255),
    "title" VARCHAR(200) NOT NULL,
    "status" "VideoStatus" NOT NULL DEFAULT 'UPLOADING',
    "durationSec" INTEGER NOT NULL DEFAULT 0,
    "thumbnail" VARCHAR(500),
    "sizeBytes" BIGINT NOT NULL DEFAULT 0,
    "receivedBytes" BIGINT NOT NULL DEFAULT 0,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "videos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_progress" (
    "id" SERIAL NOT NULL,
    "enrolmentId" INTEGER NOT NULL,
    "lessonId" INTEGER NOT NULL,
    "watchedPercent" INTEGER NOT NULL DEFAULT 0,
    "lastPositionSec" INTEGER NOT NULL DEFAULT 0,
    "watchedSec" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lesson_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_questions" (
    "id" SERIAL NOT NULL,
    "courseId" INTEGER NOT NULL,
    "kind" "QuestionKind" NOT NULL DEFAULT 'SINGLE',
    "text" VARCHAR(1000) NOT NULL,
    "image" VARCHAR(255),
    "options" JSONB NOT NULL,
    "correct" INTEGER[],
    "explanation" VARCHAR(1000),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quiz_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_attempts" (
    "id" SERIAL NOT NULL,
    "lessonId" INTEGER NOT NULL,
    "enrolmentId" INTEGER NOT NULL,
    "questionIds" INTEGER[],
    "answers" JSONB,
    "score" DECIMAL(5,2),
    "passed" BOOLEAN NOT NULL DEFAULT false,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" TIMESTAMP(3),

    CONSTRAINT "quiz_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_submissions" (
    "id" SERIAL NOT NULL,
    "lessonId" INTEGER NOT NULL,
    "enrolmentId" INTEGER NOT NULL,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "files" JSONB NOT NULL,
    "note" VARCHAR(1000),
    "status" "SubmissionStatus" NOT NULL DEFAULT 'SUBMITTED',
    "scores" JSONB,
    "score" DECIMAL(6,2),
    "feedback" VARCHAR(2000),
    "gradedById" INTEGER,
    "gradedAt" TIMESTAMP(3),
    "galleryOk" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "online_orders" (
    "id" SERIAL NOT NULL,
    "reference" VARCHAR(40) NOT NULL,
    "courseId" INTEGER NOT NULL,
    "studentId" INTEGER,
    "name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(16) NOT NULL,
    "email" VARCHAR(191),
    "state" VARCHAR(80),
    "subtotal" DECIMAL(10,2) NOT NULL,
    "discount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "gst" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(10,2) NOT NULL,
    "couponId" INTEGER,
    "razorpayLinkId" VARCHAR(60),
    "shortUrl" VARCHAR(255),
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING',
    "enrolmentId" INTEGER,
    "receiptId" INTEGER,
    "paymentId" VARCHAR(60),
    "paidAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "online_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coupons" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "kind" "CouponKind" NOT NULL DEFAULT 'PERCENT',
    "value" DECIMAL(10,2) NOT NULL,
    "maxDiscount" DECIMAL(10,2),
    "minAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "courseIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "firstPurchaseOnly" BOOLEAN NOT NULL DEFAULT false,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "usageLimit" INTEGER,
    "perPhoneLimit" INTEGER NOT NULL DEFAULT 1,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coupon_uses" (
    "id" SERIAL NOT NULL,
    "couponId" INTEGER NOT NULL,
    "orderId" INTEGER NOT NULL,
    "phone" VARCHAR(16) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coupon_uses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "id" SERIAL NOT NULL,
    "courseId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "enrolmentId" INTEGER NOT NULL,
    "rating" INTEGER NOT NULL,
    "body" VARCHAR(2000),
    "status" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reply" VARCHAR(2000),
    "repliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "content_sections_courseId_sortOrder_idx" ON "content_sections"("courseId", "sortOrder");

-- CreateIndex
CREATE INDEX "lessons_sectionId_sortOrder_idx" ON "lessons"("sectionId", "sortOrder");

-- CreateIndex
CREATE INDEX "videos_provider_providerId_idx" ON "videos"("provider", "providerId");

-- CreateIndex
CREATE INDEX "lesson_progress_lessonId_idx" ON "lesson_progress"("lessonId");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_progress_enrolmentId_lessonId_key" ON "lesson_progress"("enrolmentId", "lessonId");

-- CreateIndex
CREATE INDEX "quiz_questions_courseId_idx" ON "quiz_questions"("courseId");

-- CreateIndex
CREATE INDEX "quiz_attempts_lessonId_enrolmentId_idx" ON "quiz_attempts"("lessonId", "enrolmentId");

-- CreateIndex
CREATE INDEX "assignment_submissions_status_createdAt_idx" ON "assignment_submissions"("status", "createdAt");

-- CreateIndex
CREATE INDEX "assignment_submissions_lessonId_enrolmentId_idx" ON "assignment_submissions"("lessonId", "enrolmentId");

-- CreateIndex
CREATE UNIQUE INDEX "online_orders_reference_key" ON "online_orders"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "online_orders_razorpayLinkId_key" ON "online_orders"("razorpayLinkId");

-- CreateIndex
CREATE UNIQUE INDEX "online_orders_enrolmentId_key" ON "online_orders"("enrolmentId");

-- CreateIndex
CREATE UNIQUE INDEX "online_orders_paymentId_key" ON "online_orders"("paymentId");

-- CreateIndex
CREATE INDEX "online_orders_status_createdAt_idx" ON "online_orders"("status", "createdAt");

-- CreateIndex
CREATE INDEX "online_orders_phone_idx" ON "online_orders"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "coupons_code_key" ON "coupons"("code");

-- CreateIndex
CREATE UNIQUE INDEX "coupon_uses_orderId_key" ON "coupon_uses"("orderId");

-- CreateIndex
CREATE INDEX "coupon_uses_couponId_phone_idx" ON "coupon_uses"("couponId", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_enrolmentId_key" ON "reviews"("enrolmentId");

-- CreateIndex
CREATE INDEX "reviews_courseId_status_idx" ON "reviews"("courseId", "status");

-- AddForeignKey
ALTER TABLE "content_sections" ADD CONSTRAINT "content_sections_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "content_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_orders" ADD CONSTRAINT "online_orders_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_orders" ADD CONSTRAINT "online_orders_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "coupons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_orders" ADD CONSTRAINT "online_orders_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_uses" ADD CONSTRAINT "coupon_uses_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "coupons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_uses" ADD CONSTRAINT "coupon_uses_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "online_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
