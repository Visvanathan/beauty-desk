-- Retire the QR sign-in, kiosk, staff check-in, enquiry poster and WhatsApp / Instagram automation features.

-- Data first, so the enum changes below never meet a removed value.
-- Sessions made by QR, welcome link or kiosk PIN end; those people sign in again with a code or password.
DELETE FROM "sessions" WHERE "method"::text IN ('QR', 'WELCOME', 'KIOSK_PIN');
-- Scanned attendance marks stay, recorded as manual.
UPDATE "attendance" SET "method" = 'MANUAL' WHERE "method"::text IN ('CLASS_QR', 'ID_CARD', 'KIOSK');
-- Poster and lead-ad sources become plain hand-picked sources.
UPDATE "lead_sources" SET "kind" = 'OTHER' WHERE "kind"::text IN ('POSTER', 'LEAD_ADS');
-- The Instagram and WhatsApp inbox permissions no longer exist.
UPDATE "roles" SET "permissions" = COALESCE(
  (SELECT jsonb_agg(p) FROM jsonb_array_elements("permissions"::jsonb) AS p
   WHERE p #>> '{}' NOT LIKE 'instagram.%' AND p #>> '{}' NOT LIKE 'whatsapp.%'),
  '[]'::jsonb)
WHERE jsonb_typeof("permissions"::jsonb) = 'array';
-- Settings of the removed automations and the Instagram switch.
DELETE FROM "settings" WHERE "key" IN ('wa_create_leads', 'wa_auto_reply', 'wa_auto_reply_text', 'wa_form_thanks', 'wa_form_thanks_template',
  'wa_visit_reminder', 'wa_visit_reminder_template', 'wa_missed_calls', 'wa_missed_calls_after', 'wa_missed_calls_template', 'feature_instagram');

-- AlterEnum
BEGIN;
CREATE TYPE "AttendanceMethod_new" AS ENUM ('MANUAL', 'ONLINE_LIVE', 'AUTO');
ALTER TABLE "attendance" ALTER COLUMN "method" TYPE "AttendanceMethod_new" USING ("method"::text::"AttendanceMethod_new");
ALTER TYPE "AttendanceMethod" RENAME TO "AttendanceMethod_old";
ALTER TYPE "AttendanceMethod_new" RENAME TO "AttendanceMethod";
DROP TYPE "public"."AttendanceMethod_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "LeadSourceKind_new" AS ENUM ('WEBSITE', 'PHONE', 'WALK_IN', 'REFERRAL', 'INSTAGRAM', 'FACEBOOK', 'WHATSAPP', 'EVENT', 'ADS', 'OTHER');
ALTER TABLE "public"."lead_sources" ALTER COLUMN "kind" DROP DEFAULT;
ALTER TABLE "lead_sources" ALTER COLUMN "kind" TYPE "LeadSourceKind_new" USING ("kind"::text::"LeadSourceKind_new");
ALTER TYPE "LeadSourceKind" RENAME TO "LeadSourceKind_old";
ALTER TYPE "LeadSourceKind_new" RENAME TO "LeadSourceKind";
DROP TYPE "public"."LeadSourceKind_old";
ALTER TABLE "lead_sources" ALTER COLUMN "kind" SET DEFAULT 'OTHER';
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "SignInMethod_new" AS ENUM ('OTP', 'PASSWORD', 'APP');
ALTER TABLE "public"."sessions" ALTER COLUMN "method" DROP DEFAULT;
ALTER TABLE "sessions" ALTER COLUMN "method" TYPE "SignInMethod_new" USING ("method"::text::"SignInMethod_new");
ALTER TYPE "SignInMethod" RENAME TO "SignInMethod_old";
ALTER TYPE "SignInMethod_new" RENAME TO "SignInMethod";
DROP TYPE "public"."SignInMethod_old";
ALTER TABLE "sessions" ALTER COLUMN "method" SET DEFAULT 'PASSWORD';
COMMIT;

-- DropForeignKey
ALTER TABLE "enquiry_posters" DROP CONSTRAINT "enquiry_posters_branchId_fkey";

-- DropForeignKey
ALTER TABLE "enquiry_posters" DROP CONSTRAINT "enquiry_posters_courseId_fkey";

-- DropForeignKey
ALTER TABLE "enquiry_posters" DROP CONSTRAINT "enquiry_posters_sourceId_fkey";

-- DropForeignKey
ALTER TABLE "kiosk_devices" DROP CONSTRAINT "kiosk_devices_branchId_fkey";

-- DropForeignKey
ALTER TABLE "leads" DROP CONSTRAINT "leads_posterId_fkey";

-- DropForeignKey
ALTER TABLE "staff_check_ins" DROP CONSTRAINT "staff_check_ins_branchId_fkey";

-- DropForeignKey
ALTER TABLE "staff_check_ins" DROP CONSTRAINT "staff_check_ins_staffId_fkey";

-- DropForeignKey
ALTER TABLE "welcome_codes" DROP CONSTRAINT "welcome_codes_studentId_fkey";

-- DropIndex
DROP INDEX "attendance_classSessionId_deviceId_key";

-- DropIndex
DROP INDEX "id_cards_codeHash_key";

-- DropIndex
DROP INDEX "leads_posterId_idx";

-- AlterTable
ALTER TABLE "attendance" DROP COLUMN "deviceId",
DROP COLUMN "kioskId",
DROP COLUMN "lat",
DROP COLUMN "lng";

-- AlterTable
ALTER TABLE "branches" DROP COLUMN "attendanceRadiusM",
DROP COLUMN "lat",
DROP COLUMN "lng";

-- AlterTable
ALTER TABLE "id_cards" DROP COLUMN "codeHash",
DROP COLUMN "nonce";

-- AlterTable
ALTER TABLE "leads" DROP COLUMN "posterId";

-- AlterTable
ALTER TABLE "sessions" DROP COLUMN "approvedBySessionId",
DROP COLUMN "kioskId",
DROP COLUMN "trusted";

-- DropTable
DROP TABLE "enquiry_posters";

-- DropTable
DROP TABLE "kiosk_devices";

-- DropTable
DROP TABLE "qr_login_requests";

-- DropTable
DROP TABLE "staff_check_ins";

-- DropTable
DROP TABLE "welcome_codes";

-- DropEnum
DROP TYPE "QrLoginStatus";

