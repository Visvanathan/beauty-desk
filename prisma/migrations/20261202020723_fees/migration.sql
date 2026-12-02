-- CreateEnum
CREATE TYPE "EnrolmentChangeKind" AS ENUM ('TRANSFER', 'UPGRADE', 'HOLD', 'RESUME', 'DROP');

-- CreateEnum
CREATE TYPE "FeePlanStatus" AS ENUM ('PENDING_APPROVAL', 'ACTIVE', 'CLOSED');

-- CreateEnum
CREATE TYPE "InstalmentStatus" AS ENUM ('DUE', 'PART_PAID', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PaymentMode" AS ENUM ('CASH', 'UPI', 'CARD', 'BANK', 'CHEQUE', 'RAZORPAY', 'CREDIT');

-- CreateEnum
CREATE TYPE "CreditSource" AS ENUM ('OVERPAYMENT', 'REFERRAL', 'ADJUSTMENT', 'USED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');

-- CreateEnum
CREATE TYPE "PaymentLinkStatus" AS ENUM ('CREATED', 'PAID', 'CANCELLED', 'EXPIRED');

-- AlterEnum
ALTER TYPE "EnrolmentStatus" ADD VALUE 'PENDING';

-- CreateTable
CREATE TABLE "enrolment_changes" (
    "id" SERIAL NOT NULL,
    "enrolmentId" INTEGER NOT NULL,
    "kind" "EnrolmentChangeKind" NOT NULL,
    "fromBatchId" INTEGER,
    "toBatchId" INTEGER,
    "fromCourseId" INTEGER,
    "toCourseId" INTEGER,
    "feeDifference" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "reason" VARCHAR(300),
    "staffId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "enrolment_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_plans" (
    "id" SERIAL NOT NULL,
    "enrolmentId" INTEGER NOT NULL,
    "templateName" VARCHAR(80) NOT NULL,
    "kind" VARCHAR(20) NOT NULL DEFAULT 'FULL',
    "courseFee" DECIMAL(10,2) NOT NULL,
    "kitFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "registrationFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "planDiscount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "discountAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "discountReason" VARCHAR(200),
    "discountApprovedById" INTEGER,
    "gstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "gstInclusive" BOOLEAN NOT NULL DEFAULT true,
    "taxableAmount" DECIMAL(10,2) NOT NULL,
    "gstAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(10,2) NOT NULL,
    "status" "FeePlanStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fee_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_instalments" (
    "id" SERIAL NOT NULL,
    "feePlanId" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "dueRule" VARCHAR(20) NOT NULL DEFAULT 'ADMISSION',
    "dueDays" INTEGER NOT NULL DEFAULT 0,
    "dueDate" DATE NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "paidAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "lateFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "lateFeeWaived" BOOLEAN NOT NULL DEFAULT false,
    "waiveReason" VARCHAR(200),
    "status" "InstalmentStatus" NOT NULL DEFAULT 'DUE',
    "remindersSent" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fee_instalments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" SERIAL NOT NULL,
    "studentId" INTEGER NOT NULL,
    "branchId" INTEGER NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "mode" "PaymentMode" NOT NULL,
    "reference" VARCHAR(120),
    "note" VARCHAR(300),
    "razorpayPaymentId" VARCHAR(60),
    "paymentLinkId" INTEGER,
    "receivedById" INTEGER,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocations" (
    "id" SERIAL NOT NULL,
    "paymentId" INTEGER NOT NULL,
    "instalmentId" INTEGER NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receipts" (
    "id" SERIAL NOT NULL,
    "number" VARCHAR(40) NOT NULL,
    "branchId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "paymentId" INTEGER NOT NULL,
    "nonce" VARCHAR(40) NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "taxable" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "cgst" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "sgst" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "igst" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "balanceAfter" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "nextDueDate" DATE,
    "sentAt" TIMESTAMP(3),
    "voidedAt" TIMESTAMP(3),
    "voidReason" VARCHAR(300),
    "voidedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" SERIAL NOT NULL,
    "number" VARCHAR(40) NOT NULL,
    "branchId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "enrolmentId" INTEGER,
    "amount" DECIMAL(10,2) NOT NULL,
    "mode" "PaymentMode" NOT NULL,
    "reference" VARCHAR(120),
    "reason" VARCHAR(300) NOT NULL,
    "fromCredit" BOOLEAN NOT NULL DEFAULT false,
    "razorpayRefundId" VARCHAR(60),
    "approvedById" INTEGER,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_credits" (
    "id" SERIAL NOT NULL,
    "studentId" INTEGER NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "source" "CreditSource" NOT NULL,
    "paymentId" INTEGER,
    "refundId" INTEGER,
    "note" VARCHAR(200),
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_credits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discount_approvals" (
    "id" SERIAL NOT NULL,
    "admissionId" INTEGER NOT NULL,
    "feePlanId" INTEGER NOT NULL,
    "requestedById" INTEGER,
    "amount" DECIMAL(10,2) NOT NULL,
    "percent" DECIMAL(5,2) NOT NULL,
    "reason" VARCHAR(200) NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "approvedAmount" DECIMAL(10,2),
    "decidedById" INTEGER,
    "decidedAt" TIMESTAMP(3),
    "note" VARCHAR(300),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discount_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_links" (
    "id" SERIAL NOT NULL,
    "studentId" INTEGER NOT NULL,
    "instalmentIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "amount" DECIMAL(10,2) NOT NULL,
    "reference" VARCHAR(40) NOT NULL,
    "razorpayLinkId" VARCHAR(60),
    "shortUrl" VARCHAR(255),
    "status" "PaymentLinkStatus" NOT NULL DEFAULT 'CREATED',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdById" INTEGER,
    "paymentId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_day_closes" (
    "id" SERIAL NOT NULL,
    "branchId" INTEGER NOT NULL,
    "staffId" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "expected" DECIMAL(10,2) NOT NULL,
    "counted" DECIMAL(10,2) NOT NULL,
    "difference" DECIMAL(10,2) NOT NULL,
    "note" VARCHAR(300),
    "confirmedById" INTEGER,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cash_day_closes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "enrolment_changes_enrolmentId_idx" ON "enrolment_changes"("enrolmentId");

-- CreateIndex
CREATE UNIQUE INDEX "fee_plans_enrolmentId_key" ON "fee_plans"("enrolmentId");

-- CreateIndex
CREATE INDEX "fee_plans_status_idx" ON "fee_plans"("status");

-- CreateIndex
CREATE INDEX "fee_instalments_feePlanId_sequence_idx" ON "fee_instalments"("feePlanId", "sequence");

-- CreateIndex
CREATE INDEX "fee_instalments_status_dueDate_idx" ON "fee_instalments"("status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "payments_razorpayPaymentId_key" ON "payments"("razorpayPaymentId");

-- CreateIndex
CREATE INDEX "payments_studentId_idx" ON "payments"("studentId");

-- CreateIndex
CREATE INDEX "payments_branchId_receivedAt_idx" ON "payments"("branchId", "receivedAt");

-- CreateIndex
CREATE INDEX "payments_receivedById_receivedAt_idx" ON "payments"("receivedById", "receivedAt");

-- CreateIndex
CREATE INDEX "payment_allocations_paymentId_idx" ON "payment_allocations"("paymentId");

-- CreateIndex
CREATE INDEX "payment_allocations_instalmentId_idx" ON "payment_allocations"("instalmentId");

-- CreateIndex
CREATE UNIQUE INDEX "receipts_number_key" ON "receipts"("number");

-- CreateIndex
CREATE UNIQUE INDEX "receipts_paymentId_key" ON "receipts"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "receipts_codeHash_key" ON "receipts"("codeHash");

-- CreateIndex
CREATE INDEX "receipts_studentId_idx" ON "receipts"("studentId");

-- CreateIndex
CREATE INDEX "receipts_branchId_createdAt_idx" ON "receipts"("branchId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_number_key" ON "refunds"("number");

-- CreateIndex
CREATE INDEX "refunds_studentId_idx" ON "refunds"("studentId");

-- CreateIndex
CREATE INDEX "refunds_branchId_paidAt_idx" ON "refunds"("branchId", "paidAt");

-- CreateIndex
CREATE INDEX "student_credits_studentId_idx" ON "student_credits"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "discount_approvals_admissionId_key" ON "discount_approvals"("admissionId");

-- CreateIndex
CREATE INDEX "discount_approvals_status_idx" ON "discount_approvals"("status");

-- CreateIndex
CREATE UNIQUE INDEX "payment_links_reference_key" ON "payment_links"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "payment_links_razorpayLinkId_key" ON "payment_links"("razorpayLinkId");

-- CreateIndex
CREATE INDEX "payment_links_studentId_status_idx" ON "payment_links"("studentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "cash_day_closes_branchId_staffId_date_key" ON "cash_day_closes"("branchId", "staffId", "date");

-- AddForeignKey
ALTER TABLE "enrolment_changes" ADD CONSTRAINT "enrolment_changes_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_plans" ADD CONSTRAINT "fee_plans_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_instalments" ADD CONSTRAINT "fee_instalments_feePlanId_fkey" FOREIGN KEY ("feePlanId") REFERENCES "fee_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_instalmentId_fkey" FOREIGN KEY ("instalmentId") REFERENCES "fee_instalments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_credits" ADD CONSTRAINT "student_credits_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_credits" ADD CONSTRAINT "student_credits_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_credits" ADD CONSTRAINT "student_credits_refundId_fkey" FOREIGN KEY ("refundId") REFERENCES "refunds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discount_approvals" ADD CONSTRAINT "discount_approvals_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "admissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discount_approvals" ADD CONSTRAINT "discount_approvals_feePlanId_fkey" FOREIGN KEY ("feePlanId") REFERENCES "fee_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_links" ADD CONSTRAINT "payment_links_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_day_closes" ADD CONSTRAINT "cash_day_closes_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ───────────── Backfill: a fee plan and instalments for every enrolment admitted before Phase 6 ─────────────
-- Built from the fee terms frozen in enrolments."feeSnapshot". Due dates: at admission, N days after
-- admission, or N days after the course start (admission date when the start isn't known).
-- Dropped enrolments get a closed plan with cancelled instalments.
INSERT INTO "fee_plans" ("enrolmentId", "templateName", "kind", "courseFee", "kitFee", "registrationFee", "planDiscount",
  "discountAmount", "discountReason", "gstRate", "gstInclusive", "taxableAmount", "gstAmount", "total", "status", "createdAt", "updatedAt")
SELECT e."id",
  LEFT(COALESCE(e."feeSnapshot"->>'plan', 'Full payment'), 80),
  LEFT(COALESCE(e."feeSnapshot"->>'kind', 'FULL'), 20),
  COALESCE((e."feeSnapshot"->>'courseFee')::numeric, 0),
  COALESCE((e."feeSnapshot"->>'kitFee')::numeric, 0),
  COALESCE((e."feeSnapshot"->>'registrationFee')::numeric, 0),
  COALESCE((e."feeSnapshot"->>'planDiscount')::numeric, 0),
  COALESCE((e."feeSnapshot"->>'discount')::numeric, 0),
  LEFT(e."feeSnapshot"->>'discountReason', 200),
  COALESCE((e."feeSnapshot"->>'gstRate')::numeric, 0),
  COALESCE((e."feeSnapshot"->>'gstInclusive')::boolean, true),
  COALESCE((e."feeSnapshot"->>'taxable')::numeric, (e."feeSnapshot"->>'total')::numeric, 0),
  COALESCE((e."feeSnapshot"->>'gst')::numeric, 0),
  COALESCE((e."feeSnapshot"->>'total')::numeric, 0),
  CASE WHEN e."status" = 'DROPPED' THEN 'CLOSED'::"FeePlanStatus" ELSE 'ACTIVE'::"FeePlanStatus" END,
  e."createdAt", CURRENT_TIMESTAMP
FROM "enrolments" e
WHERE NOT EXISTS (SELECT 1 FROM "fee_plans" p WHERE p."enrolmentId" = e."id");

INSERT INTO "fee_instalments" ("feePlanId", "sequence", "label", "dueRule", "dueDays", "dueDate", "amount", "status", "createdAt", "updatedAt")
SELECT p."id", parts.ord::int,
  LEFT(COALESCE(parts.part->>'label', 'Fee'), 80),
  COALESCE(parts.part->>'due', 'ADMISSION'),
  COALESCE((parts.part->>'days')::int, 0),
  CASE COALESCE(parts.part->>'due', 'ADMISSION')
    WHEN 'AFTER_ADMISSION' THEN base.admitted + COALESCE((parts.part->>'days')::int, 0)
    WHEN 'AFTER_START' THEN COALESCE(e."startDate", base.admitted) + COALESCE((parts.part->>'days')::int, 0)
    ELSE base.admitted
  END,
  COALESCE((parts.part->>'amount')::numeric, 0),
  CASE WHEN e."status" = 'DROPPED' THEN 'CANCELLED'::"InstalmentStatus" ELSE 'DUE'::"InstalmentStatus" END,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "fee_plans" p
JOIN "enrolments" e ON e."id" = p."enrolmentId"
CROSS JOIN LATERAL (
  SELECT ((COALESCE(a."createdAt", e."createdAt") AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata')::date AS admitted
  FROM (SELECT 1) one LEFT JOIN "admissions" a ON a."enrolmentId" = e."id"
) base
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(e."feeSnapshot"->'parts') = 'array' AND jsonb_array_length(e."feeSnapshot"->'parts') > 0
    THEN e."feeSnapshot"->'parts'
    ELSE jsonb_build_array(jsonb_build_object('label', 'Full fee', 'due', 'ADMISSION', 'days', 0, 'amount', COALESCE((e."feeSnapshot"->>'total')::numeric, 0)))
  END
) WITH ORDINALITY AS parts(part, ord)
WHERE NOT EXISTS (SELECT 1 FROM "fee_instalments" i WHERE i."feePlanId" = p."id");
