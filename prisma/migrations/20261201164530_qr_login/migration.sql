-- CreateEnum
CREATE TYPE "QrLoginStatus" AS ENUM ('PENDING', 'SCANNED', 'APPROVED', 'DENIED', 'CONSUMED', 'EXPIRED');

-- CreateTable
CREATE TABLE "qr_login_requests" (
    "id" SERIAL NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "browserSecretHash" CHAR(64) NOT NULL,
    "audience" "SessionKind" NOT NULL,
    "status" "QrLoginStatus" NOT NULL DEFAULT 'PENDING',
    "matchNumber" INTEGER,
    "requesterIp" VARCHAR(45),
    "requesterAgent" VARCHAR(500),
    "requesterDevice" VARCHAR(120),
    "scannedSessionId" INTEGER,
    "staffId" INTEGER,
    "studentId" INTEGER,
    "clientId" INTEGER,
    "scannedByName" VARCHAR(120),
    "createdSessionId" INTEGER,
    "scannedAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "qr_login_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "qr_login_requests_codeHash_key" ON "qr_login_requests"("codeHash");

-- CreateIndex
CREATE INDEX "qr_login_requests_expiresAt_idx" ON "qr_login_requests"("expiresAt");

-- CreateIndex
CREATE INDEX "qr_login_requests_browserSecretHash_idx" ON "qr_login_requests"("browserSecretHash");
