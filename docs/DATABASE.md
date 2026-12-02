# Database

PostgreSQL 17 with Prisma 7, in the same style as the E-Commerce project's `prisma/schema.prisma`:
- `generator client { provider = "prisma-client", output = "../src/generated/prisma" }`, `@prisma/adapter-pg`
- `Int` autoincrement ids; `@@map("snake_case_plural")` table names
- Money `Decimal(10,2)` in rupees; quantities `Decimal(12,3)` for stock (ml, g)
- `createdAt` / `updatedAt` on every table
- Second-language text in a `translations` JSON column: `{ "<locale>": { "name": "...", "description": "..." } }`
- Only hashes of tokens and codes; bcrypt for passwords and PINs
- Soft delete (`archivedAt`) for records that money or history points to (courses, batches, students, items); hard delete only for drafts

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

## Sign-in and QR

Full Prisma for these is in [QR-LOGIN.md § Tables](QR-LOGIN.md#16-tables).

| Table | Key fields |
|---|---|
| `sessions` ✳ (extended) | tokenHash, kind (STAFF / STUDENT / CLIENT), staffId?, studentId?, clientId?, method, trusted, approvedBySessionId, kioskId, deviceLabel, ip, userAgent, lastSeenAt, expiresAt |
| `qr_login_requests` ✓ | codeHash, browserSecretHash, audience (STAFF / STUDENT / CLIENT), status, matchNumber, requester ip / agent / device, scannedSessionId, staffId?, studentId?, clientId?, scannedByName, createdSessionId, scannedAt, decidedAt, consumedAt, expiresAt |
| `welcome_codes` ✓ | studentId, codeHash, nonce, otpTries, issuedById, expiresAt, usedAt, revokedAt |
| `id_cards` ✓ | studentId, codeHash, nonce, validUntil, issuedById, revokedAt |
| `kiosk_devices` | name, branchId, tokenHash, modes (JSON), isActive, lastSeenAt |
| `otp_codes` ✳ | phone, purpose, codeHash, tries, expiresAt, usedAt |
| `password_reset_tokens` ✳ | kind, email, tokenHash, expiresAt |
| `api_tokens` ✳ | staffId, name, tokenHash, lastUsedAt, expiresAt |
| `mobile_pairing_codes` ✳ | staffId, code, expiresAt, consumedAt |
| `device_tokens` ✳ | staffId, token (FCM), platform |
| `staff_check_ins` | staffId, branchId, date, checkInAt, checkOutAt, method, lateMinutes |

## Branches

| Table | Key fields |
|---|---|
| `branches` | name, code, address, lat, lng, attendanceRadiusM, phone, whatsapp, email, gstin, hours (JSON), isActive |
| `classrooms` | branchId, name, seats, isActive |
| `holidays` | date, name, branchId? (null = all) |

## Courses and timetable

| Table | Key fields | Notes |
|---|---|---|
| `course_categories` | name, slug, sortOrder, translations | |
| `courses` | categoryId, name, slug, code, mode (ONLINE / OFFLINE / HYBRID), level, durationDays, totalHours, description fields, images, fee, kitFee, registrationFee, gstRate, gstInclusive, kitId?, certificateTemplateId?, certificateRules (JSON), onlineContentId?, includeOnlineForOffline, accessDays?, status, featured, sortOrder, translations | |
| `course_branches` | courseId, branchId | Where it runs |
| `syllabus_modules` | courseId, title, sortOrder | |
| `syllabus_topics` | moduleId, title, plannedHours, sortOrder | |
| `fee_plan_templates` | courseId, name, kind (FULL / INSTALMENTS / MONTHLY), parts (JSON: percent or amount, due rule), fullPaymentDiscount | |
| `trainers` | staffId (unique), bio, specialisations, experienceYears, instagram, showOnSite | Profile for a staff member |
| `trainer_courses` | trainerId, courseId | Can teach |
| `trainer_pay_rules` | trainerId, courseId?, kind (SALARY / PER_SESSION / PER_HOUR / PER_BATCH / PERCENT), amount | |
| `trainer_payouts` | trainerId, month, lines (JSON), total, status (DRAFT / APPROVED / PAID), approvedById, expenseId? | |
| `batches` | courseId, branchId, classroomId, name, startDate, endDate, capacity, status, liveLink | |
| `batch_trainers` | batchId, trainerId, role (LEAD / ASSISTANT) | |
| `batch_slots` | batchId, weekday, startTime, endTime | Timetable |
| `class_sessions` | batchId, date, startAt, endAt, classroomId, trainerId, topicId?, topicCovered, status (SCHEDULED / RESCHEDULED / CANCELLED / DONE), cancelReason, registerOpenedAt, registerClosedAt | Made by the worker |

## CRM

| Table | Key fields |
|---|---|
| `lead_sources` ✓ | name (unique), kind (WEBSITE / POSTER / PHONE / WALK_IN / REFERRAL / INSTAGRAM / FACEBOOK / WHATSAPP / LEAD_ADS / EVENT / ADS / OTHER), isActive, sortOrder. Automatic captures find their source by kind. |
| `lead_stages` ✓ | pipeline (ACADEMY / PARLOUR = bridal & events), name, sortOrder, color (badge tone), isWon (one per pipeline; academy: set only by admission, bridal: by hand), isLost (one per pipeline, needs a reason), asksVisit (visit / demo, bridal trial) |
| `leads` bridal fields ✓ | eventDate, eventType, eventPlace, peopleCount, quoteAmount, advanceAmount; phoneVerifiedAt (code confirmed on the form) |
| `whatsapp_messages` ✓ (early) | leadId?, phone, direction (IN / OUT), kind (inbound, auto_reply, form_thanks, visit_reminder, no_answer, otp), body, templateName, waMessageId, status, error, dedupeKey (unique: a reminder never goes twice). Phase 11 adds conversations on top. |
| `leads` ✓ | type (ACADEMY / PARLOUR), name, phone (normalised `+91…`, unique per type), altPhone, email, city, sourceId, subSource, utm (JSON), landingPage, referrerName, posterId?, branchId?, stageId, ownerId (staff), temperature, nextFollowUpAt (on a lost lead: the "try again on" moment), preferredMode, preferredTiming, budget, startWhen, message, tags[], visitAt, lostReason, lostNote, studentId? (Phase 5), firstContactedAt, lastActivityAt, stageChangedAt, createdById. Later: socialContactId? (Phase 11), referrerStudentId? (Phase 5) |
| `lead_courses` ✓ | leadId, courseId |
| `lead_activities` ✓ | leadId, kind (NOTE / CALL / STAGE / MESSAGE / VISIT / TASK / SYSTEM), outcome (CONNECTED / NO_ANSWER / BUSY / SWITCHED_OFF / WRONG_NUMBER), body, meta (JSON: from / to stage, lost reason, visit time), staffId, createdAt |
| `lead_tasks` ✓ | leadId, title, dueAt, assignedToId, doneAt, createdById |
| `enquiry_posters` ✓ | name, slug (QR opens `/e/<slug>`), headline, sourceId, subSource, courseId?, branchId?, scans, isActive |
| `staff.leadsPausedUntil` ✓ | counsellor away until (round robin skips them); the round-robin position is the `crm:round_robin` row in `counters` |
| `quick_replies` | title, body (with variables), attachments |
| `ad_spend` | month, sourceId, amount |

Copied from the E-Commerce project for Instagram / Facebook ✳: `social_channels`, `social_contacts`, `social_conversations`, `social_messages`, `social_posts`, `social_automations`, `automation_rules`, `automation_runs`, `comment_protection`, and the rest of that module unchanged.

Copied for WhatsApp ✳: `whatsapp_accounts`, `whatsapp_contacts`, `whatsapp_groups`, `whatsapp_templates`, `whatsapp_campaigns`, `whatsapp_campaign_recipients`, `whatsapp_activity_logs`, spend tables. **New:** `whatsapp_conversations` (contactId, leadId?, studentId?, assignedToId, lastInboundAt for the 24-hour window, unread, status) and `whatsapp_messages` (conversationId, direction, type, body, mediaPath, templateName, waMessageId, status, sentById).

## Students, admissions and attendance

Built early for "Convert to admission" (✓ = in the schema now, with the core fields): `students` ✓, `enrolments` ✓ (feeSnapshot holds the frozen fee terms until Phase 6 builds fee_plans), `admissions` ✓ (leadId, counsellorId, heardFrom). `otp_codes` ✓ is in place for the enquiry form's phone check.

Phase 5 added: `students` photo, idProofType, idProofLast4, holdUntil, statusReason, statusChangedAt, passwordHash (optional portal password); `admissions` consentSignature, consentMethod (screen / paper), termsVersion, consentAt; `student_documents` ✓ (unique per student and kind; files are private, served only to staff); `welcome_codes` ✓ and `id_cards` ✓ (see Sign-in and QR). Transfers and status changes are recorded in `audit_logs` and shown on the student's timeline.

Phase 6 added: `enrolments.status` PENDING (a draft admission waiting for a discount approval: no seat, no payment) and `enrolment_changes` ✓ (TRANSFER and UPGRADE are written; the other kinds stay in `audit_logs`).

| Table | Key fields | Notes |
|---|---|---|
| `students` | admissionNo, type (OFFLINE / ONLINE / HYBRID), name, phone (unique, normalised), altPhone, email, dob, gender, photo, address fields, idProofType, idProofLast4, idProofFile, education, occupation, experience, goals, guardian fields, guardianAlerts, emergency contact, sourceLeadId?, branchId, status, holdUntil, tags, pinHash, pinFailedCount, pinLockedUntil, photoConsent, whatsappConsent, archivedAt | Aadhaar: last 4 only |
| `admissions` | studentId, enrolmentId, counsellorId, status (DRAFT / CONFIRMED / CANCELLED), consentSignature (file), termsVersion, createdById | The admission event and its paperwork |
| `student_documents` | studentId, kind, file, status (UPLOADED / TO_COLLECT / VERIFIED), verifiedById | |
| `enrolments` | studentId, courseId, batchId?, mode, startDate, endDate, status (ACTIVE / ON_HOLD / COMPLETED / DROPPED / TRANSFERRED), feeSnapshot (JSON: prices and rules at admission), kitMode (INCLUDED / SEPARATE / OWN), kitVersionId?, accessFrom, accessUntil, dropReason, completedAt | One per course taken |
| `enrolment_changes` | enrolmentId, kind (TRANSFER / UPGRADE / HOLD / RESUME / DROP), fromBatchId, toBatchId, feeDifference, reason, staffId | |
| `makeup_classes` | enrolmentId, classSessionId, approvedById | Guest in another batch's session |
| `attendance` | classSessionId, enrolmentId, status (PRESENT / LATE / ABSENT / LEAVE / EXCUSED), method (CLASS_QR / ID_CARD / KIOSK / MANUAL / ONLINE_LIVE), markedAt, markedById?, deviceId?, lat?, lng?, changedReason | Unique (classSessionId, enrolmentId); unique (classSessionId, deviceId) for QR marks |
| `leave_requests` | enrolmentId, fromDate, toDate, reason, file, status, decidedById | |
| `referrals` | referrerStudentId, leadId, studentId?, rewardKind, rewardAmount, status | |

## Fees and payments

All ✓ in Phase 6. Differences from the first plan: `student_credits` is a ledger (positive rows add credit, negative rows use or refund it; balance = sum) instead of a usedAmount column; receipts keep `nonce` + `codeHash` for the verify QR (like ID cards) and no PDF path, since receipts are print pages; `fee_instalments` also keep `dueRule` / `dueDays` (so a later start date moves the instalments counted from it) and `remindersSent`; `payment_links` keep our `reference` and the paid `paymentId`; `discount_approvals` keep `approvedAmount` (the approver may give less).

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

| Table | Key fields |
|---|---|
| `online_courses` | title, settings (drip, order lock, device limit override), certificateRules (JSON). Content container linked from `courses.onlineContentId`. |
| `content_sections` | onlineCourseId, title, sortOrder, unlockRule (JSON) |
| `lessons` | sectionId, kind (VIDEO / PDF / TEXT / QUIZ / ASSIGNMENT / LIVE), title, body, videoId?, file?, durationSec, isPreview, isRequired, unlockRule (JSON), sortOrder |
| `videos` | provider, providerId, status (UPLOADING / PROCESSING / READY / FAILED), durationSec, thumbnail, sizeBytes |
| `lesson_progress` | enrolmentId, lessonId, watchedPercent, lastPositionSec, completedAt, updatedAt |
| `quiz_questions` | onlineCourseId, kind, text, image, options (JSON), correct (JSON), explanation |
| `quizzes` | lessonId, questionIds or randomCount, passPercent, timeLimitSec, attemptsAllowed, showAnswers, countMode (BEST / LAST) |
| `quiz_attempts` | quizId, enrolmentId, answers (JSON), score, passed, startedAt, submittedAt |
| `assignments` | lessonId, brief, referenceImages, checklist (JSON), rubric (JSON), dueDays |
| `assignment_submissions` | assignmentId, enrolmentId, files (JSON), note, status (SUBMITTED / APPROVED / REDO), scores (JSON), feedback, gradedById, gradedAt, attempt |
| `online_orders` | studentId, items (JSON), subtotal, discount, gst, total, couponId?, razorpayOrderId, status (PENDING / PAID / CANCELLED / REFUNDED), invoiceId, paidAt |
| `invoices` | number, studentId, orderId? / deskSaleId?, gst break-up, pdfPath |
| `coupons` ✳ (adapted) | code, kind, value, rules (courses, first purchase, limits, dates) |
| `coupon_uses` ✳ | couponId, studentId, orderId |
| `bundles` | name, courseIds, price |
| `reviews` | courseId, studentId, rating, body, status, reply |
| `announcements` | audience (course / batch / all), title, body, publishedAt |

## Assessments and certificates

| Table | Key fields |
|---|---|
| `assessment_plans` | courseId, moduleId?, name, kind (THEORY / PRACTICAL), maxMarks, rubric (JSON), weight, passMarks |
| `assessment_results` | planId, enrolmentId, marks, rubricScores (JSON), remarks, photos (JSON), assessedById, assessedAt |
| `grade_bands` | name, minPercent (Settings could hold this instead) |
| `certificate_templates` | name, background, size, orientation, fields (JSON: position, font, size, colour), translations |
| `certificates` | number, enrolmentId, templateId, grade, issuedAt, issuedById, overrideReason, pdfPath, verifyCodeHash, revokedAt, revokeReason, replacesId?, printedAt, handedOverAt |

## Inventory and purchases

| Table | Key fields |
|---|---|
| `item_categories` | name |
| `items` | name, brand, variant, sku, barcode, type (KIT_ITEM / PRODUCT / CONSUMABLE / TOOL), categoryId, unit, packSize, avgCost, lastCost, sellPrice, gstRate, hsn, trackExpiry, photo, isActive |
| `item_branch_settings` | itemId, branchId, reorderLevel, reorderQty |
| `stock_levels` | itemId, branchId, quantity, value (kept in sync with movements) |
| `stock_lots` | itemId, branchId, lotNo, expiryDate, quantity |
| `stock_movements` | itemId, branchId, lotId?, quantity (+/−), unitCost, type (PURCHASE / KIT_ISSUE / SALE / CLASS_USE / TRANSFER_OUT / TRANSFER_IN / ADJUSTMENT / RETURN / WRITE_OFF), refType, refId, reason, staffId, createdAt |
| `kits` | name, isActive |
| `kit_versions` | kitId, validFrom, lines (JSON: itemId or choice of itemIds, quantity) |
| `kit_issues` | enrolmentId, kitVersionId, lines (JSON), issuedById, issuedAt, slipPath, studentConfirmedAt |
| `consumable_defaults` | courseId, itemId, qtyPerStudentPerSession |
| `class_consumption` | classSessionId, itemId, quantity, staffId |
| `stock_transfers` | fromBranchId, toBranchId, lines (JSON), status (SENT / PART_RECEIVED / RECEIVED), sentById, receivedById |
| `stock_counts` | branchId, categories, status, lines (JSON: system, counted), confirmedById |
| `equipment` | itemId, serialNo, purchaseDate, classroomId?, condition, serviceDueAt, checkedOutTo? |
| `desk_sales` | branchId, studentId?, customerName, lines (JSON), total, gst, paymentMode, invoiceId, soldById |
| `suppliers` | name, contact, phone, whatsapp, email, gstin, address, paymentTermsDays, bank (JSON) |
| `purchase_orders` | number, supplierId, branchId, lines (JSON), status, expectedAt, pdfPath |
| `goods_receipts` | purchaseOrderId?, supplierId, branchId, lines (JSON with lot / expiry), receivedById |
| `supplier_bills` | supplierId, billNo, billDate, amount, gst, file, dueDate, paidAmount, status, goodsReceiptIds |
| `supplier_payments` | supplierId, billIds / allocations, amount, mode, reference, paidAt |

## Parlour

| Table | Key fields |
|---|---|
| `stations` | branchId, name, type (CHAIR / BED / PEDICURE / ROOM), isActive |
| `service_categories` | name, sortOrder, translations |
| `services` | categoryId, name, description, photo, durationMin, processingMin, priceMode (FIXED / BY_LEVEL / BY_LENGTH), prices (JSON), clinicPrice, gstRate, gstInclusive, stationType, rebookAfterDays, patchTestNeeded, onlineBooking, depositAmount, isActive, translations |
| `service_consumables` | serviceId, itemId, quantity |
| `service_combos` | name, serviceIds, price |
| `stylists` | staffId (unique), level (JUNIOR / SENIOR / EXPERT), photo, showOnBooking |
| `stylist_skills` | stylistId, serviceId |
| `stylist_shifts` | stylistId, branchId, weekday, startTime, endTime, breaks (JSON) |
| `clients` ✓ (early: name, phone, email, studentId?, blockedAt, lastSeenAt; made for client sign-in, the rest in Phase 13) | name, phone (unique, normalised), gender, dob, anniversary, email, photo, sourceId, tags, skinType, hairType, allergies, preferredStylistId, notes, studentId?, leadId?, photoConsent, whatsappConsent, noShowCount, firstVisitAt, lastVisitAt, lifetimeSpend |
| `patch_tests` | clientId, product, result, testedAt, validUntil, staffId |
| `client_photos` | clientId, appointmentId?, kind (BEFORE / AFTER), file |
| `appointments` | branchId, clientId, startAt, endAt, status (BOOKED / CONFIRMED / CHECKED_IN / IN_SERVICE / DONE / CANCELLED / NO_SHOW), channel (DESK / PHONE / ONLINE / WHATSAPP / INSTAGRAM / WALK_IN), isClinic, supervisorId?, depositPaymentId?, billId?, notes, cancelReason |
| `appointment_services` | appointmentId, serviceId, stylistId?, studentEnrolmentId?, stationId, startAt, endAt, price |
| `walk_in_queue` | branchId, clientId?, name, phone, services, joinedAt, calledAt, status |
| `parlour_bills` | number, branchId, clientId?, appointmentId?, status (OPEN / PAID / VOID), subtotal, discount, discountReason, gst break-up, total, tip, invoicePdf, closedById, closedAt |
| `bill_lines` | billId, kind (SERVICE / PRODUCT / PACKAGE / MEMBERSHIP / VOUCHER), refId, stylistId?, qty, price, discount, gst, total |
| `bill_payments` | billId, mode (CASH / UPI / CARD / RAZORPAY / WALLET / VOUCHER / PACKAGE / POINTS), amount, reference |
| `credit_notes` | number, billId, amount, reason, approvedById |
| `packages` | name, kind (PACKAGE / MEMBERSHIP / WALLET), price, contents (JSON: services and sessions, or discount % by category, or wallet value + bonus), validityDays, transferable, isActive |
| `client_packages` | clientId, packageId, billLineId, balance (JSON: sessions left / wallet left), startsAt, expiresAt, status |
| `package_redemptions` | clientPackageId, billId, serviceId?, amount, sessions |
| `gift_vouchers` | codeHash, kind (AMOUNT / SERVICE), value, balance, soldBillId, expiresAt, redeemedAt |
| `loyalty_ledger` | clientId, billId?, points (+/−), reason, expiresAt |
| `commission_rules` | stylistId?, level?, serviceId?, categoryId?, kind (PERCENT / FIXED), value, onDiscounted, productPercent, priority |
| `commission_slabs` | stylistId?, level?, fromAmount, percent |
| `commissions` | stylistId, billLineId, amount, month |
| `stylist_payouts` | stylistId, month, lines (JSON), total, status, approvedById, expenseId? |
| `bridal_quotes` | leadId, clientId?, events (JSON: event, date, people, services, artists, place, travel), total, advanceDue, status, pdfPath |
| `bridal_events` | quoteId, date, startAt, endAt, place, artistIds, checklist (JSON), kitCheckoutId? |
| `clinic_days` | branchId, date, startAt, endAt, supervisorIds, courseIds |
| `parlour_feedback` | appointmentId / billId, clientId, stylistId, rating, comment, followedUpById, followedUpAt |

## Expenses and reports

| Table | Key fields |
|---|---|
| `expense_categories` | name, isSystem |
| `expenses` | date, branchId, categoryId, amount, gst, paidVia, paidTo, billNo, file, notes, source (MANUAL / RECURRING / PAYOUT / SUPPLIER_BILL / AD_SPEND), sourceId, status (TO_CONFIRM / CONFIRMED), createdById |
| `recurring_expenses` | categoryId, branchId, amount, dayOfMonth, paidTo, isActive |
| `saved_reports` | staffId, report, filters (JSON), schedule (WEEKLY / MONTHLY / null), recipients |

## AI assistant ✳

`oauth_clients`, `oauth_codes`, `oauth_tokens` copied from the E-Commerce project.

---

## Indexes worth noting

- `leads(phone)`, `students(phone)` unique-normalised; `leads(ownerId, nextFollowUpAt)` for today's list
- `class_sessions(date, branchId)`, `class_sessions(batchId, date)`
- `attendance(classSessionId, enrolmentId)` unique; partial unique `(classSessionId, deviceId) where method = 'CLASS_QR'`
- `fee_instalments(dueDate, status)` for reminders and dues
- `stock_levels(itemId, branchId)` unique
- `qr_login_requests(expiresAt)`, `sessions(expiresAt)` for clean-up
- Hash columns `@unique` (`codeHash`, `tokenHash`, `verifyCodeHash`)

## Seed (dummy data)

`npm run db:seed` = Owner, built-in roles, one branch, settings defaults, lead stages and sources, expense categories.
`npm run db:seed:demo` adds: 2 branches, 6 classrooms, 6 trainers, 8 courses (with syllabus, fee plans, kits, certificate templates), 10 batches (past, running, upcoming) with sessions and attendance, 120 leads across all sources and stages, 60 students with fees in every state, online course content with sample videos (local driver), quizzes and graded assignments, 80 items with stock and a few expiring, suppliers and purchases, 6 months of expenses, a demo parlour (5 stylists, 40 services in 8 categories, 200 clients, 3 months of appointments and bills, packages, memberships, vouchers, a bridal pipeline and two clinic days), demo Instagram and WhatsApp channels (`demo-token`, as the E-Commerce project). It prints the Owner password, a demo trainer, a demo stylist and a demo student phone (OTP printed to the console).
