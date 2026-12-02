-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('TO_COLLECT', 'UPLOADED', 'VERIFIED');

-- AlterTable
ALTER TABLE "admissions" ADD COLUMN     "consentAt" TIMESTAMP(3),
ADD COLUMN     "consentMethod" VARCHAR(10),
ADD COLUMN     "consentSignature" VARCHAR(255),
ADD COLUMN     "termsVersion" VARCHAR(40);

-- AlterTable
ALTER TABLE "students" ADD COLUMN     "holdUntil" DATE,
ADD COLUMN     "idProofLast4" VARCHAR(4),
ADD COLUMN     "idProofType" VARCHAR(20),
ADD COLUMN     "photo" VARCHAR(255),
ADD COLUMN     "statusChangedAt" TIMESTAMP(3),
ADD COLUMN     "statusReason" VARCHAR(300);

-- CreateTable
CREATE TABLE "student_documents" (
    "id" SERIAL NOT NULL,
    "studentId" INTEGER NOT NULL,
    "kind" VARCHAR(80) NOT NULL,
    "file" VARCHAR(255),
    "fileName" VARCHAR(200),
    "status" "DocumentStatus" NOT NULL DEFAULT 'TO_COLLECT',
    "verifiedById" INTEGER,
    "verifiedAt" TIMESTAMP(3),
    "uploadedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "welcome_codes" (
    "id" SERIAL NOT NULL,
    "studentId" INTEGER NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "nonce" VARCHAR(40) NOT NULL,
    "otpTries" INTEGER NOT NULL DEFAULT 0,
    "issuedById" INTEGER,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "welcome_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "id_cards" (
    "id" SERIAL NOT NULL,
    "studentId" INTEGER NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "nonce" VARCHAR(40) NOT NULL,
    "validUntil" DATE,
    "issuedById" INTEGER,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "id_cards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "student_documents_studentId_kind_key" ON "student_documents"("studentId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "welcome_codes_codeHash_key" ON "welcome_codes"("codeHash");

-- CreateIndex
CREATE INDEX "welcome_codes_studentId_idx" ON "welcome_codes"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "id_cards_codeHash_key" ON "id_cards"("codeHash");

-- CreateIndex
CREATE INDEX "id_cards_studentId_idx" ON "id_cards"("studentId");

-- AddForeignKey
ALTER TABLE "student_documents" ADD CONSTRAINT "student_documents_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "welcome_codes" ADD CONSTRAINT "welcome_codes_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "id_cards" ADD CONSTRAINT "id_cards_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
