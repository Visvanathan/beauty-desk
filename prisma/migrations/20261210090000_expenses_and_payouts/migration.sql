-- Phase 12: expenses, recurring expenses and trainer payouts

-- CreateEnum
CREATE TYPE "ExpenseSource" AS ENUM ('MANUAL', 'RECURRING', 'PAYOUT');

-- CreateEnum
CREATE TYPE "ExpenseStatus" AS ENUM ('TO_CONFIRM', 'CONFIRMED');

-- CreateTable
CREATE TABLE "expense_categories" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "branchId" INTEGER,
    "categoryId" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "gst" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "paidVia" VARCHAR(10),
    "paidTo" VARCHAR(120),
    "billNo" VARCHAR(60),
    "file" VARCHAR(255),
    "notes" VARCHAR(500),
    "source" "ExpenseSource" NOT NULL DEFAULT 'MANUAL',
    "status" "ExpenseStatus" NOT NULL DEFAULT 'CONFIRMED',
    "recurringId" INTEGER,
    "month" VARCHAR(7),
    "payoutId" INTEGER,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_expenses" (
    "id" SERIAL NOT NULL,
    "categoryId" INTEGER NOT NULL,
    "branchId" INTEGER,
    "amount" DECIMAL(12,2) NOT NULL,
    "dayOfMonth" INTEGER NOT NULL,
    "paidTo" VARCHAR(120),
    "notes" VARCHAR(300),
    "startMonth" VARCHAR(7) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recurring_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trainer_payouts" (
    "id" SERIAL NOT NULL,
    "trainerId" INTEGER NOT NULL,
    "month" VARCHAR(7) NOT NULL,
    "payType" "TrainerPayType" NOT NULL,
    "rate" DECIMAL(10,2) NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "note" VARCHAR(300),
    "approvedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trainer_payouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "expense_categories_name_key" ON "expense_categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_payoutId_key" ON "expenses"("payoutId");

-- CreateIndex
CREATE INDEX "expenses_date_idx" ON "expenses"("date");

-- CreateIndex
CREATE INDEX "expenses_categoryId_idx" ON "expenses"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_recurringId_month_key" ON "expenses"("recurringId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "trainer_payouts_trainerId_month_key" ON "trainer_payouts"("trainerId", "month");

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_recurringId_fkey" FOREIGN KEY ("recurringId") REFERENCES "recurring_expenses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "trainer_payouts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_payouts" ADD CONSTRAINT "trainer_payouts_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- starting categories (editable in Expenses → Categories); "Trainer payouts" is written to by approved payouts
INSERT INTO "expense_categories" ("name", "isSystem", "sortOrder") VALUES
  ('Rent', false, 1), ('Salaries', false, 2), ('Trainer payouts', true, 3), ('Marketing and ads', false, 4),
  ('Kits', false, 5), ('Consumables', false, 6), ('Utilities', false, 7), ('Internet and software', false, 8),
  ('Repairs', false, 9), ('Events', false, 10), ('Travel', false, 11), ('Professional fees', false, 12),
  ('Taxes', false, 13), ('Other', false, 14)
ON CONFLICT ("name") DO NOTHING;
