-- AlterTable
ALTER TABLE "staff" ADD COLUMN     "showOnSite" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "siteBio" VARCHAR(300);
