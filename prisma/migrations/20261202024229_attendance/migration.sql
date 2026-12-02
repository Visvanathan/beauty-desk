-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'LATE', 'ABSENT', 'LEAVE', 'EXCUSED');

-- CreateEnum
CREATE TYPE "AttendanceMethod" AS ENUM ('CLASS_QR', 'ID_CARD', 'KIOSK', 'MANUAL', 'ONLINE_LIVE', 'AUTO');

-- AlterTable
ALTER TABLE "class_sessions" ADD COLUMN     "registerClosedAt" TIMESTAMP(3),
ADD COLUMN     "registerClosedById" INTEGER,
ADD COLUMN     "registerOpenedAt" TIMESTAMP(3),
ADD COLUMN     "registerOpenedById" INTEGER;

-- CreateTable
CREATE TABLE "attendance" (
    "id" SERIAL NOT NULL,
    "classSessionId" INTEGER NOT NULL,
    "enrolmentId" INTEGER NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "method" "AttendanceMethod" NOT NULL,
    "markedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "markedById" INTEGER,
    "deviceId" VARCHAR(40),
    "kioskId" INTEGER,
    "lat" DECIMAL(9,6),
    "lng" DECIMAL(9,6),
    "changedReason" VARCHAR(300),
    "changedById" INTEGER,
    "changedAt" TIMESTAMP(3),
    "alertSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_requests" (
    "id" SERIAL NOT NULL,
    "studentId" INTEGER NOT NULL,
    "enrolmentId" INTEGER,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "file" VARCHAR(255),
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" INTEGER,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" VARCHAR(300),
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_alerts" (
    "id" SERIAL NOT NULL,
    "enrolmentId" INTEGER NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "dedupeKey" VARCHAR(80) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kiosk_devices" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "branchId" INTEGER NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "modes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastSeenAt" TIMESTAMP(3),
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kiosk_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_check_ins" (
    "id" SERIAL NOT NULL,
    "staffId" INTEGER NOT NULL,
    "branchId" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "checkInAt" TIMESTAMP(3) NOT NULL,
    "checkOutAt" TIMESTAMP(3),
    "method" VARCHAR(10) NOT NULL,
    "lateMinutes" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_check_ins_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "attendance_enrolmentId_status_idx" ON "attendance"("enrolmentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_classSessionId_enrolmentId_key" ON "attendance"("classSessionId", "enrolmentId");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_classSessionId_deviceId_key" ON "attendance"("classSessionId", "deviceId");

-- CreateIndex
CREATE INDEX "leave_requests_studentId_status_idx" ON "leave_requests"("studentId", "status");

-- CreateIndex
CREATE INDEX "leave_requests_status_fromDate_idx" ON "leave_requests"("status", "fromDate");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_alerts_dedupeKey_key" ON "attendance_alerts"("dedupeKey");

-- CreateIndex
CREATE INDEX "attendance_alerts_enrolmentId_idx" ON "attendance_alerts"("enrolmentId");

-- CreateIndex
CREATE UNIQUE INDEX "kiosk_devices_tokenHash_key" ON "kiosk_devices"("tokenHash");

-- CreateIndex
CREATE INDEX "kiosk_devices_branchId_idx" ON "kiosk_devices"("branchId");

-- CreateIndex
CREATE INDEX "staff_check_ins_branchId_date_idx" ON "staff_check_ins"("branchId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "staff_check_ins_staffId_date_key" ON "staff_check_ins"("staffId", "date");

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_classSessionId_fkey" FOREIGN KEY ("classSessionId") REFERENCES "class_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_alerts" ADD CONSTRAINT "attendance_alerts_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kiosk_devices" ADD CONSTRAINT "kiosk_devices_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_check_ins" ADD CONSTRAINT "staff_check_ins_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_check_ins" ADD CONSTRAINT "staff_check_ins_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
