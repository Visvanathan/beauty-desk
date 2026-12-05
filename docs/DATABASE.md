# Database

PostgreSQL 17 with Prisma 7, in the same style as the E-Commerce project's `prisma/schema.prisma`:
- `generator client { provider = "prisma-client", output = "../src/generated/prisma" }`, `@prisma/adapter-pg`
- `Int` autoincrement ids; `@@map("snake_case_plural")` table names
- Money `Decimal(10,2)` in rupees
- `createdAt` / `updatedAt` on every table
- Second-language text in a `translations` JSON column: `{ "<locale>": { "name": "...", "description": "..." } }`
- Only hashes of tokens and codes; bcrypt for passwords and PINs
- Soft delete (`archivedAt`) for records that money or history points to (courses, batches, students); hard delete only for drafts

✳ = copied from the E-Commerce project (renamed `Admin` → `Staff`, `Customer` → `Student` where needed).

---

## Team and settings

| Table | Key fields | Notes |
|---|---|---|
| `roles` ✳ | name, isOwner, permissions (JSON), maxDiscountPercent, allBranches | |
| `staff` ✳ (was `admins`) | name, email, phone, passwordHash, isActive, roleId, photo, lastLoginAt | |
| `staff_branches` | staffId, branchId | Many-to-many |
| `settings` ✳ | key, value (JSON) | |
| `counters` | key (series + branch + FY), value | Number series, incremented in transactions |
| `audit_logs` | actorKind, staffId?, studentId?, action, entity, entityId, changes (JSON), ip, createdAt | |
| `staff_notifications` ✳ (was `admin_notifications`) | staffId, kind, title, link, readAt | The bell |

## Sign-in

Sign-in is email + password for staff, phone OTP or password for students, and phone OTP for parlour clients.

| Table | Key fields |
|---|---|
| `sessions` ✳ (extended) | tokenHash, kind (STAFF / STUDENT / CLIENT), staffId?, studentId?, clientId?, method (OTP / PASSWORD / APP), deviceLabel, ip, userAgent, lastSeenAt, expiresAt |
| `id_cards` | studentId, validUntil, issuedById, revokedAt (printed card; reissue revokes the old row) |
| `otp_codes` ✳ | phone, purpose, codeHash, tries, expiresAt, usedAt |
| `password_reset_tokens` ✳ | kind, email, tokenHash, expiresAt |
| `api_tokens` ✳ | staffId, name, tokenHash, lastUsedAt, expiresAt |
| `mobile_pairing_codes` ✳ | staffId, code, expiresAt, consumedAt |
| `device_tokens` ✳ | staffId, token (FCM), platform |

## Branches

| Table | Key fields |
|---|---|
| `branches` | name, code, address, phone, whatsapp, email, gstin, hasAcademy, hasParlour, isActive |
| `classrooms` | branchId, name, seats, isActive |
| `holidays` | date, name, branchId? (null = all) |

## Courses and timetable

| Table | Key fields | Notes |
|---|---|---|
| `course_categories` | name, slug, sortOrder, translations | |
| `courses` | categoryId, name, slug, code, mode (ONLINE / OFFLINE / HYBRID), level, durationDays, totalHours, description fields, images, fee, kitFee, registrationFee, gstRate, gstInclusive, certificateTemplateId?, certificateRules (JSON), onlineContentId?, includeOnlineForOffline, accessDays?, status, featured, sortOrder, translations | |
| `course_branches` | courseId, branchId | Where it runs |
| `syllabus_modules` | courseId, title, sortOrder | |
| `syllabus_topics` | moduleId, title, plannedHours, sortOrder | |
| `fee_plan_templates` | courseId, name, kind (FULL / INSTALMENTS / MONTHLY), parts (JSON: percent or amount, due rule), fullPaymentDiscount | |
| `trainers` | staffId (unique), bio, specialisations, experienceYears, instagram, showOnSite | Profile for a staff member |
| `trainer_courses` | trainerId, courseId | Can teach |
| `trainer_pay_rules` | trainerId, courseId?, kind (SALARY / PER_SESSION / PER_HOUR / PER_BATCH / PERCENT), amount | Not built: one pay type and amount on `trainers` is used |
| `trainer_payouts` | see Expenses and reports below | ✓ |
| `batches` | courseId, branchId, classroomId, name, startDate, endDate, capacity, status, liveLink | |
| `batch_trainers` | batchId, trainerId, role (LEAD / ASSISTANT) | |
| `batch_slots` | batchId, weekday, startTime, endTime | Timetable |
| `class_sessions` | batchId, date, startAt, endAt, classroomId, trainerId, topicId?, topicCovered, status (SCHEDULED / RESCHEDULED / CANCELLED / DONE), cancelReason, registerOpenedAt, registerClosedAt | Made from the timetable |

## CRM

| Table | Key fields |
|---|---|
| `lead_sources` ✓ | name (unique), kind (WEBSITE / PHONE / WALK_IN / REFERRAL / INSTAGRAM / FACEBOOK / WHATSAPP / EVENT / ADS / OTHER), isActive, sortOrder. The website form finds its source by kind; the rest are picked by hand. |
| `lead_stages` ✓ | pipeline (ACADEMY / PARLOUR = bridal & events), name, sortOrder, color (badge tone), isWon (one per pipeline; academy: set only by admission, bridal: by hand), isLost (one per pipeline, needs a reason), asksVisit (visit / demo, bridal trial) |
| `leads` bridal fields ✓ | eventDate, eventType, eventPlace, peopleCount, quoteAmount, advanceAmount; phoneVerifiedAt (code confirmed on the form) |
| `whatsapp_messages` ✓ | leadId?, phone, direction (OUT; IN only on old rows), kind (otp, fee_reminder, fee_receipt, class_absent, attendance_low…), body, templateName, waMessageId, status, error, dedupeKey (unique: a reminder never goes twice). A log of templates sent; nothing is received. |
| `leads` ✓ | type (ACADEMY / PARLOUR), name, phone (normalised `+91…`, unique per type), altPhone, email, city, sourceId, subSource, utm (JSON), landingPage, referrerName, branchId?, stageId, ownerId (staff), temperature, nextFollowUpAt (on a lost lead: the "try again on" moment), preferredMode, preferredTiming, budget, startWhen, message, tags[], visitAt, lostReason, lostNote, studentId? (Phase 5), firstContactedAt, lastActivityAt, stageChangedAt, createdById. Later: referrerStudentId? |
| `lead_courses` ✓ | leadId, courseId |
| `lead_activities` ✓ | leadId, kind (NOTE / CALL / STAGE / MESSAGE / VISIT / TASK / SYSTEM), outcome (CONNECTED / NO_ANSWER / BUSY / SWITCHED_OFF / WRONG_NUMBER), body, meta (JSON: from / to stage, lost reason, visit time), staffId, createdAt |
| `lead_tasks` ✓ | leadId, title, dueAt, assignedToId, doneAt, createdById |
| `staff.leadsPausedUntil` ✓ | counsellor away until (round robin skips them); the round-robin position is the `crm:round_robin` row in `counters` |
| `ad_spend` | month, sourceId, amount |


## Students, admissions and attendance

Built early for "Convert to admission" (✓ = in the schema now, with the core fields): `students` ✓, `enrolments` ✓ (feeSnapshot holds the frozen fee terms until Phase 6 builds fee_plans), `admissions` ✓ (leadId, counsellorId, heardFrom). `otp_codes` ✓ is in place for the enquiry form's phone check.

Phase 5 added: `students` photo, idProofType, idProofLast4, holdUntil, statusReason, statusChangedAt, passwordHash (optional portal password); `admissions` consentSignature, consentMethod (screen / paper), termsVersion, consentAt; `student_documents` ✓ (unique per student and kind; files are private, served only to staff); `id_cards` ✓ for printed cards. Transfers and status changes are recorded in `audit_logs` and shown on the student's timeline.

Phase 6 added: `enrolments.status` PENDING (a draft admission waiting for a discount approval: no seat, no payment) and `enrolment_changes` ✓ (TRANSFER and UPGRADE are written; the other kinds stay in `audit_logs`).

| Table | Key fields | Notes |
|---|---|---|
| `students` | admissionNo, type (OFFLINE / ONLINE / HYBRID), name, phone (unique, normalised), altPhone, email, dob, gender, photo, address fields, idProofType, idProofLast4, idProofFile, education, occupation, experience, goals, guardian fields, guardianAlerts, emergency contact, sourceLeadId?, branchId, status, holdUntil, tags, photoConsent, whatsappConsent, archivedAt | Aadhaar: last 4 only |
| `admissions` | studentId, enrolmentId, counsellorId, status (DRAFT / CONFIRMED / CANCELLED), consentSignature (file), termsVersion, createdById | The admission event and its paperwork |
| `student_documents` | studentId, kind, file, status (UPLOADED / TO_COLLECT / VERIFIED), verifiedById | |
| `enrolments` | studentId, courseId, batchId?, mode, startDate, endDate, status (ACTIVE / ON_HOLD / COMPLETED / DROPPED / TRANSFERRED), feeSnapshot (JSON: prices and rules at admission), kitMode (INCLUDED / SEPARATE / OWN), accessFrom, accessUntil, dropReason, completedAt | One per course taken |
| `enrolment_changes` | enrolmentId, kind (TRANSFER / UPGRADE / HOLD / RESUME / DROP), fromBatchId, toBatchId, feeDifference, reason, staffId | |
| `makeup_classes` | enrolmentId, classSessionId, approvedById | Guest in another batch's session |
| `attendance` | classSessionId, enrolmentId, status (PRESENT / LATE / ABSENT / LEAVE / EXCUSED), method (MANUAL / ONLINE_LIVE / AUTO), markedAt, markedById?, changedReason, changedById, changedAt, alertSentAt | Unique (classSessionId, enrolmentId) |
| `leave_requests` | enrolmentId, fromDate, toDate, reason, file, status, decidedById | |
| `referrals` | referrerStudentId, leadId, studentId?, rewardKind, rewardAmount, status | |

## Fees and payments

All ✓ in Phase 6. Differences from the first plan: `student_credits` is a ledger (positive rows add credit, negative rows use or refund it; balance = sum) instead of a usedAmount column; receipts keep `nonce` + `codeHash` for the verification link and no PDF path, since receipts are print pages; `fee_instalments` also keep `dueRule` / `dueDays` (so a later start date moves the instalments counted from it) and `remindersSent`; `payment_links` keep our `reference` and the paid `paymentId`; `discount_approvals` keep `approvedAmount` (the approver may give less).

| Table | Key fields | Notes |
|---|---|---|
| `fee_plans` | enrolmentId, templateName, courseFee, kitFee, registrationFee, discountAmount, discountReason, discountApprovedById, gstRate, gstInclusive, taxableAmount, gstAmount, total, status (PENDING_APPROVAL / ACTIVE / CLOSED) | Frozen at admission |
| `fee_instalments` | feePlanId, sequence, label, dueDate, amount, paidAmount, lateFee, lateFeeWaived, status (DUE / PART_PAID / PAID / CANCELLED) | |
| `payments` | studentId, branchId, amount, mode (CASH / UPI / CARD / BANK / CHEQUE / RAZORPAY / CREDIT), reference, razorpayPaymentId?, receivedById, receivedAt, receiptId | |
| `payment_allocations` | paymentId, instalmentId, amount | How a payment was split |
| `receipts` | number, branchId, studentId, paymentId, pdfPath, verifyCodeHash, gst break-up, voidedAt, voidReason, voidedById | Never edited |
| `refunds` | number, studentId, enrolmentId?, amount, mode, reason, razorpayRefundId?, approvedById, paidAt | |
| `discount_approvals` | admissionId / feePlanId, requestedById, amount, percent, reason, status, decidedById | |
| `payment_links` | studentId, instalmentIds, amount, razorpayLinkId, shortUrl, status, expiresAt | |
| `cash_day_closes` | branchId, staffId, date, expected, counted, difference, confirmedById | |
| `student_credits` | studentId, amount, source (OVERPAYMENT / REFERRAL / REFUND), usedAmount | |

## Online learning and sales

All ✓ in Phase 9. Differences from the first plan: there is no separate `online_courses` container, so sections, questions and settings (`accessDays`, `lessonsInOrder`, `onlineForOffline`, `mrp`, `introVideoUrl`) live on `courses`; quiz and assignment settings are a JSON column on the lesson (no `quizzes` / `assignments` tables); drip is `unlockDays` / `unlockOn` on sections and lessons; an order is for one course or one bundle, with its lines frozen in `items` and an enrolment per course in `enrolmentIds`; the tax invoice has its own `invoices` table (INV series) for online orders only (nothing else is sold). `enrolments` gained `accessEndsAt`, `accessRevokedAt`, `lastLessonId`, `lastActiveAt` and `nudges`; `students` gained `playingSessionId`, `playingAt` (one video at a time) and `unusualUseAt`.

| Table | Key fields |
|---|---|
| `content_sections` | courseId, title, sortOrder, unlockDays?, unlockOn? |
| `lessons` | sectionId, kind (VIDEO / PDF / TEXT / QUIZ / ASSIGNMENT / LIVE), title, description, videoId?, file, fileName, allowDownload, liveUrl, liveAt, durationSec, isPreview, isRequired, unlockDays?, unlockOn?, sortOrder, quiz (JSON), assignment (JSON) |
| `videos` | provider (local / bunny), providerId, title, status (UPLOADING / PROCESSING / READY / FAILED), durationSec, thumbnail, sizeBytes, receivedBytes, createdById |
| `lesson_progress` | enrolmentId, lessonId, watchedPercent, lastPositionSec, watchedSec, completedAt — unique (enrolmentId, lessonId) |
| `quiz_questions` | courseId, kind, text, image, options (JSON), correct (Int[]), explanation, sortOrder, isActive |
| `quiz_attempts` | lessonId, enrolmentId, questionIds, answers (JSON), score, passed, startedAt, submittedAt |
| `assignment_submissions` | lessonId, enrolmentId, attempt, files (JSON), note, status (SUBMITTED / APPROVED / REDO), scores (JSON), score, feedback, gradedById, gradedAt, galleryOk, markups (JSON: the trainer's marked-up copy per photo) |
| `online_orders` | reference (`OL…`), courseId (the first course), bundleId?, items (JSON), enrolmentIds, studentId?, name, phone, email, state (the learner), giftFromName, giftFromPhone, giftMessage, subtotal, discount, gst, total, couponId?, razorpayLinkId, shortUrl, status (PENDING / PAID / CANCELLED / REFUNDED), enrolmentId?, receiptId?, paymentId, paidAt, refundedAt, expiresAt |
| `invoices` | number (`MAIN/INV/26-27/00001`), branchId, studentId, orderId (unique), billName, billPhone, billEmail, billState, seller (JSON), items (JSON: per course price, discount, taxable, GST rate, CGST / SGST / IGST, total), subtotal, discount, taxable, cgst, sgst, igst, total, issuedAt — never edited |
| `lesson_notes` | enrolmentId, lessonId, atSec? (the moment of the video), body |
| `coupons` ✳ (adapted) | code, kind (PERCENT / AMOUNT), value, maxDiscount, minAmount, courseIds, firstPurchaseOnly, startsAt, endsAt, usageLimit, perPhoneLimit, usedCount, isActive |
| `coupon_uses` ✳ | couponId, orderId, phone |
| `reviews` | courseId, studentId, enrolmentId, rating, body, status (PENDING / APPROVED / HIDDEN), reply, repliedAt |
| `bundles` | name, slug, description, image, courseIds, price, mrp, gstRate, gstInclusive, isActive, sortOrder |
| `announcements` | courseId? / batchId? (neither = everyone), title, body, publishedAt (null = draft), endsAt, createdById |

## Assessments and certificates

| Table | Key fields |
|---|---|
| `assessment_plans` | courseId, moduleId?, name, kind (THEORY / PRACTICAL), maxMarks, rubric (JSON), weight, passMarks |
| `assessment_results` | planId, enrolmentId, marks, rubricScores (JSON), remarks, photos (JSON), assessedById, assessedAt |
| `grade_bands` | name, minPercent (Settings could hold this instead) |
| `certificate_templates` | name, background, size, orientation, fields (JSON: position, font, size, colour), translations |
| `certificates` | number, enrolmentId, templateId, grade, issuedAt, issuedById, overrideReason, pdfPath, verifyCodeHash, revokedAt, revokeReason, replacesId?, printedAt, handedOverAt |

## Parlour

Built (lean Phase 13): `parlour_services`, `parlour_appointments`, `parlour_bills` (with memberDiscount, gstRate, gstInclusive, gst, voucherId, voucherUsed), `parlour_bill_lines` (kind: SERVICE / PACKAGE / MEMBERSHIP / PACKAGE_USE / VOUCHER), `parlour_plans` (packages and memberships), `client_plans` (what each client bought, with sessions used and end date) and `parlour_vouchers` (code, amount, balance, expiry). The table below is the first, fuller plan.

| Table | Key fields |
|---|---|
| `stations` | branchId, name, type (CHAIR / BED / PEDICURE / ROOM), isActive |
| `service_categories` | name, sortOrder, translations |
| `services` | categoryId, name, description, photo, durationMin, processingMin, priceMode (FIXED / BY_LEVEL / BY_LENGTH), prices (JSON), clinicPrice, gstRate, gstInclusive, stationType, rebookAfterDays, patchTestNeeded, onlineBooking, depositAmount, isActive, translations |
| `service_combos` | name, serviceIds, price |
| `stylists` | staffId (unique), level (JUNIOR / SENIOR / EXPERT), photo, showOnBooking |
| `stylist_skills` | stylistId, serviceId |
| `clients` ✓ (early: name, phone, email, studentId?, blockedAt, lastSeenAt; made for client sign-in, the rest in Phase 13) | name, phone (unique, normalised), gender, dob, anniversary, email, photo, sourceId, tags, skinType, hairType, allergies, preferredStylistId, notes, studentId?, leadId?, photoConsent, whatsappConsent, noShowCount, firstVisitAt, lastVisitAt, lifetimeSpend |
| `patch_tests` | clientId, product, result, testedAt, validUntil, staffId |
| `client_photos` | clientId, appointmentId?, kind (BEFORE / AFTER), file |
| `appointments` | branchId, clientId, startAt, endAt, status (REQUESTED from the website Book form / BOOKED / CONFIRMED / CHECKED_IN / IN_SERVICE / DONE / CANCELLED / NO_SHOW), channel (DESK / PHONE / ONLINE / WALK_IN), isClinic, supervisorId?, depositPaymentId?, billId?, notes, cancelReason |
| `appointment_services` | appointmentId, serviceId, stylistId?, studentEnrolmentId?, stationId, startAt, endAt, price |
| `parlour_bills` | number, branchId, clientId?, appointmentId?, status (OPEN / PAID / VOID), subtotal, discount, discountReason, gst break-up, total, tip, invoicePdf, closedById, closedAt |
| `bill_lines` | billId, kind (SERVICE / PACKAGE / MEMBERSHIP / VOUCHER), refId, stylistId?, qty, price, discount, gst, total |
| `bill_payments` | billId, mode (CASH / UPI / CARD / RAZORPAY / WALLET / VOUCHER / PACKAGE / POINTS), amount, reference |
| `credit_notes` | number, billId, amount, reason, approvedById |
| `packages` | name, kind (PACKAGE / MEMBERSHIP / WALLET), price, contents (JSON: services and sessions, or discount % by category, or wallet value + bonus), validityDays, transferable, isActive |
| `client_packages` | clientId, packageId, billLineId, balance (JSON: sessions left / wallet left), startsAt, expiresAt, status |
| `package_redemptions` | clientPackageId, billId, serviceId?, amount, sessions |
| `gift_vouchers` | codeHash, kind (AMOUNT / SERVICE), value, balance, soldBillId, expiresAt, redeemedAt |
| `bridal_quotes` | leadId, clientId?, events (JSON: event, date, people, services, artists, place, travel), total, advanceDue, status, pdfPath |
| `bridal_events` | quoteId, date, startAt, endAt, place, artistIds, checklist (JSON) |
| `parlour_feedback` | appointmentId / billId, clientId, stylistId, rating, comment, followedUpById, followedUpAt |

## Expenses and reports

| Table | Key fields |
|---|---|
| `expense_categories` ✓ | name, isSystem (Trainer payouts), isActive, sortOrder |
| `expenses` ✓ | date, branchId? (blank = whole academy), categoryId, amount (GST included), gst, paidVia, paidTo, billNo, file (private), notes, source (MANUAL / RECURRING / PAYOUT), status (TO_CONFIRM / CONFIRMED), recurringId + month (unique: one entry a month), payoutId, createdById |
| `recurring_expenses` ✓ | categoryId, branchId?, amount, dayOfMonth (1–28), paidTo, notes, startMonth, isActive |
| `trainer_payouts` ✓ | trainerId, month (unique per trainer), payType, rate, quantity, amount, note, approvedById; its expense links back |
| `saved_reports` | staffId, report, filters (JSON), schedule (WEEKLY / MONTHLY / null), recipients |

## AI assistant ✳

`oauth_clients`, `oauth_codes`, `oauth_tokens` copied from the E-Commerce project.

---

## Indexes worth noting

- `leads(phone)`, `students(phone)` unique-normalised; `leads(ownerId, nextFollowUpAt)` for today's list
- `class_sessions(date, branchId)`, `class_sessions(batchId, date)`
- `attendance(classSessionId, enrolmentId)` unique
- `fee_instalments(dueDate, status)` for reminders and dues
- `sessions(expiresAt)` for clean-up
- Hash columns `@unique` (`codeHash`, `tokenHash`, `verifyCodeHash`)

## Seed (dummy data)

`npm run db:seed` = Owner, built-in roles, one branch, settings defaults, lead stages and sources, expense categories.
`npm run db:seed:demo` adds: 2 branches, 6 classrooms, 6 trainers, 8 courses (with syllabus, fee plans, certificate templates), 10 batches (past, running, upcoming) with sessions and attendance, 120 leads across all sources and stages, 60 students with fees in every state, online course content with sample videos (local driver), quizzes and graded assignments, 6 months of expenses, a demo parlour (5 stylists, 40 services in 8 categories, 200 clients, 3 months of appointments and bills, packages, memberships, vouchers, booking requests from the website waiting to be confirmed, and photos from `public/images/demo/`). It prints the Owner password, a demo trainer, a demo stylist and a demo student phone (OTP printed to the console).
