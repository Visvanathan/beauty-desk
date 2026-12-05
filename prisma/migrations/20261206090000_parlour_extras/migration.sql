-- AlterTable
ALTER TABLE "parlour_bills" ADD COLUMN     "gst" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "gstInclusive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "gstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "memberDiscount" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "voucherId" INTEGER,
ADD COLUMN     "voucherUsed" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "parlour_bill_lines" ADD COLUMN     "kind" VARCHAR(12) NOT NULL DEFAULT 'SERVICE';

-- CreateTable
CREATE TABLE "parlour_plans" (
    "id" SERIAL NOT NULL,
    "kind" VARCHAR(12) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "validDays" INTEGER NOT NULL,
    "serviceId" INTEGER,
    "sessions" INTEGER,
    "discountPercent" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parlour_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_plans" (
    "id" SERIAL NOT NULL,
    "clientId" INTEGER NOT NULL,
    "planId" INTEGER NOT NULL,
    "kind" VARCHAR(12) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "serviceId" INTEGER,
    "sessions" INTEGER,
    "sessionsUsed" INTEGER NOT NULL DEFAULT 0,
    "discountPercent" INTEGER,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "billId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parlour_vouchers" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(12) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "balance" DECIMAL(10,2) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "clientId" INTEGER NOT NULL,
    "billId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parlour_vouchers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "client_plans_clientId_endsAt_idx" ON "client_plans"("clientId", "endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "parlour_vouchers_code_key" ON "parlour_vouchers"("code");

-- CreateIndex
CREATE INDEX "parlour_vouchers_clientId_idx" ON "parlour_vouchers"("clientId");

-- AddForeignKey
ALTER TABLE "parlour_bills" ADD CONSTRAINT "parlour_bills_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "parlour_vouchers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parlour_plans" ADD CONSTRAINT "parlour_plans_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "parlour_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_plans" ADD CONSTRAINT "client_plans_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_plans" ADD CONSTRAINT "client_plans_planId_fkey" FOREIGN KEY ("planId") REFERENCES "parlour_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_plans" ADD CONSTRAINT "client_plans_billId_fkey" FOREIGN KEY ("billId") REFERENCES "parlour_bills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parlour_vouchers" ADD CONSTRAINT "parlour_vouchers_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parlour_vouchers" ADD CONSTRAINT "parlour_vouchers_billId_fkey" FOREIGN KEY ("billId") REFERENCES "parlour_bills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

