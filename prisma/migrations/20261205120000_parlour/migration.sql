-- CreateEnum
CREATE TYPE "ParlourAppointmentStatus" AS ENUM ('BOOKED', 'DONE', 'CANCELLED', 'NO_SHOW');

-- CreateTable
CREATE TABLE "parlour_services" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "durationMin" INTEGER NOT NULL DEFAULT 30,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parlour_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parlour_appointments" (
    "id" SERIAL NOT NULL,
    "clientId" INTEGER NOT NULL,
    "serviceId" INTEGER NOT NULL,
    "stylistId" INTEGER,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "status" "ParlourAppointmentStatus" NOT NULL DEFAULT 'BOOKED',
    "notes" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parlour_appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parlour_bills" (
    "id" SERIAL NOT NULL,
    "clientId" INTEGER NOT NULL,
    "appointmentId" INTEGER,
    "subtotal" DECIMAL(10,2) NOT NULL,
    "discount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(10,2) NOT NULL,
    "mode" VARCHAR(10) NOT NULL,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parlour_bills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parlour_bill_lines" (
    "id" SERIAL NOT NULL,
    "billId" INTEGER NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "parlour_bill_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "parlour_appointments_startsAt_idx" ON "parlour_appointments"("startsAt");

-- CreateIndex
CREATE INDEX "parlour_appointments_stylistId_startsAt_idx" ON "parlour_appointments"("stylistId", "startsAt");

-- CreateIndex
CREATE INDEX "parlour_appointments_clientId_idx" ON "parlour_appointments"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "parlour_bills_appointmentId_key" ON "parlour_bills"("appointmentId");

-- CreateIndex
CREATE INDEX "parlour_bills_createdAt_idx" ON "parlour_bills"("createdAt");

-- CreateIndex
CREATE INDEX "parlour_bills_clientId_idx" ON "parlour_bills"("clientId");

-- CreateIndex
CREATE INDEX "parlour_bill_lines_billId_idx" ON "parlour_bill_lines"("billId");

-- AddForeignKey
ALTER TABLE "parlour_appointments" ADD CONSTRAINT "parlour_appointments_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parlour_appointments" ADD CONSTRAINT "parlour_appointments_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "parlour_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parlour_appointments" ADD CONSTRAINT "parlour_appointments_stylistId_fkey" FOREIGN KEY ("stylistId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parlour_bills" ADD CONSTRAINT "parlour_bills_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parlour_bills" ADD CONSTRAINT "parlour_bills_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "parlour_appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parlour_bill_lines" ADD CONSTRAINT "parlour_bill_lines_billId_fkey" FOREIGN KEY ("billId") REFERENCES "parlour_bills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

