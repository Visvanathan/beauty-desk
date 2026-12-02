-- AlterEnum
ALTER TYPE "SessionKind" ADD VALUE 'CLIENT';

-- AlterTable
ALTER TABLE "audit_logs" ADD COLUMN     "clientId" INTEGER;

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "clientId" INTEGER;

-- CreateIndex
CREATE INDEX "sessions_clientId_idx" ON "sessions"("clientId");
