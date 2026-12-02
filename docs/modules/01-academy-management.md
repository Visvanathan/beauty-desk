# 1. Academy management

The daily running of the academy: branches, courses, trainers, batches, admissions, students, attendance, fees, certificates and assessments.

This is where the **Direct Course (offline training)** model lives: students attend physical classes at the academy. The other model, **Online Learning**, is in [02-online-learning.md](02-online-learning.md).

| Direct Course feature | Section |
|---|---|
| Student admissions | [5. Admissions](#5-admissions), [6. Students](#6-students) |
| Course and batch management | [2. Courses](#2-courses), [4. Batches and timetable](#4-batches-and-timetable) |
| Trainer allocation | [3. Trainers](#3-trainers), [4. Batches and timetable](#4-batches-and-timetable) (lead and assistant trainers per batch, per session changes, clash check) |
| Attendance tracking | [7. Attendance](#7-attendance) (QR flows: [QR-LOGIN.md § Flow E](../QR-LOGIN.md#8-flow-e-class-attendance-by-qr)) |
| Practical training assessments | [10. Assessments](#10-assessments) |
| Fee and instalment management | [8. Fees](#8-fees) |
| Course completion certificates | [9. Certificates](#9-certificates) |

Modules: `branches`, `courses`, `trainers`, `batches`, `admissions`, `students`, `attendance`, `fees`, `payments`, `certificates`, `assessments`.

**Contents**
1. [Branches and classrooms](#1-branches-and-classrooms)
2. [Courses](#2-courses)
3. [Trainers](#3-trainers)
4. [Batches and timetable](#4-batches-and-timetable)
5. [Admissions](#5-admissions)
6. [Students](#6-students)
7. [Attendance](#7-attendance)
8. [Fees](#8-fees)
9. [Certificates](#9-certificates)
10. [Assessments](#10-assessments)
11. [Admin screens](#11-admin-screens)
12. [Business rules to unit test](#12-business-rules-to-unit-test)

---

## 1. Branches and classrooms

**Branch:** name, short code (used in numbers, for example `CHN`), address, map pin (latitude, longitude, used for the attendance location check), phone, WhatsApp, email, GSTIN (if different), working hours, active switch.

**Classroom:** branch, name ("Studio 1", "Hair Lab"), seats, equipment notes, active switch. Used to avoid double booking.

**Holidays:** date, name, branch (or all branches). Classes on a holiday are skipped when sessions are made.

---

## 2. Courses

### Fields
| Field | Notes |
|---|---|
| Name, slug, short code | Code used in certificate numbers (`BMK`) |
| Category | Makeup, Hair, Nails, Skin, Draping, Mehendi, Business… (editable list) |
| Mode | **Offline**, **Online**, **Hybrid** (classroom + recorded lessons) |
| Level | Beginner, Advanced, Professional, Master class |
| Duration | Days or weeks, and total hours |
| Description, highlights, who it's for, what you'll learn, FAQ | Public course page (both languages) |
| Cover image, gallery, intro video | Public course page |
| **Syllabus** | Modules → topics, each with planned hours. Used for the trainer's class plan, assessments and online lessons. |
| **Fee** | Course fee, and optional separate kit fee and registration fee |
| GST | Off, or rate with "inclusive / plus GST" |
| **Fee plans** | Which plans are allowed (see [Fees](#8-fees)) |
| Kit | Which kit is included ([inventory](04-inventory-operations.md#3-kits)), or "student brings own" |
| Certificate | Template and rules ([Certificates](#9-certificates)) |
| Online content | Link to the online course content ([02-online-learning.md](02-online-learning.md)) for online and hybrid courses |
| Branches | Where it runs |
| Status | Draft, published, hidden, archived |
| Sort order, featured | Public site |

A course never changes for students already admitted: fee and rules are copied onto the enrolment at admission.

---

## 3. Trainers

A trainer is a staff member with a trainer profile.

- **Profile:** photo, bio, specialisations, years of experience, certifications, Instagram handle, shown on public course pages (switch)
- **Can teach:** list of courses
- **Branches** they work at
- **Availability:** weekly hours; leave days
- **Pay rule:** monthly salary, per session, per hour, per batch, or a % of batch fees. More than one rule per course is allowed (for example ₹1,500 per session for Bridal, salary for everything else).
- **Their view:** today's classes, timetable, their batches and students, attendance, assessments, assignments to grade, their own payout statements
- **Payout report:** per month: sessions taken (from attendance registers actually run), rate, total, adjustments, approved by Owner or Manager → creates an expense entry with category "Trainer payout"
- **Trainer attendance** from staff check-in ([QR-LOGIN.md](../QR-LOGIN.md#9-flow-f-staff-check-in))
- **Performance:** classes taken vs scheduled, student attendance %, average assessment score, student feedback rating

---

## 4. Batches and timetable

### Batch
| Field | Notes |
|---|---|
| Course, branch, classroom | |
| Name | Made automatically ("Bridal Makeup · Jan 2027 · Weekend"), editable |
| Trainers | Lead trainer and assistants |
| Start date, end date | End date can be worked out from the timetable and course hours |
| **Timetable** | Days of week and times (for example Sat & Sun 10:00–14:00). More than one slot allowed. |
| Capacity | Seats. Admissions above capacity need a manager. |
| Status | Planned, open for admission, running, completed, cancelled |
| Online live link | Zoom / Meet for online-live batches |

### Class sessions
- Made automatically from the timetable for the next 30 days (worker job), skipping branch holidays. Each has date, start, end, classroom, trainer and the syllabus topic planned.
- **Reschedule** one session (new date / time / trainer / room) or **cancel** it (with reason). Students get a WhatsApp message. Setting: add a make-up session at the end automatically.
- **Clash check** on save: same classroom or same trainer at the same time shows a warning.
- **Topic covered** recorded by the trainer after class (planned topic is pre-filled).
- Calendar views: by branch, classroom, trainer or batch; day, week and month.

### Changing students between batches
- **Transfer:** move a student to another batch of the same course. Attendance so far stays. Remaining sessions follow the new batch.
- **Make-up class:** a student who missed a topic can be added to one session of another batch (shows on that trainer's register as a guest).
- **Upgrade:** move to a bigger course (Basic → Professional). Fee difference is added to the fee plan.

---

## 5. Admissions

### Ways in
1. **From an enquiry** (most common): "Convert to admission" on the lead pre-fills name, phone, course interest, source and counsellor ([03-enquiries-crm.md](03-enquiries-crm.md#7-conversion-to-admission)).
2. **Walk-in** at the desk.
3. **Online purchase** of an online course creates the student and enrolment automatically ([02-online-learning.md](02-online-learning.md#3-buying-a-course-online)).
4. **Online admission form** for offline courses (public form; the desk reviews, then confirms when the first payment arrives).

### Admission form
| Step | Fields |
|---|---|
| **Personal** | Full name, phone (WhatsApp), alternate phone, email (optional), date of birth, gender, photo (take with webcam or upload), address, city, state, pincode |
| **ID proof** | Type (Aadhaar, PAN, Voter ID, Passport, Driving licence), number, file. **Aadhaar: only the last 4 digits are stored and shown** (masked), and the file is private. |
| **Background** | Education, occupation, prior beauty experience, goals (job, own salon, freelance, personal) |
| **Guardian / emergency contact** | Name, relation, phone. Guardian alerts on or off. |
| **Course** | Course, batch, start date, fee plan, discount (amount or %, reason, approval if above limit), kit (included / buy separately / own) |
| **Documents** | Checklist from Settings (photo, ID proof, education certificate…), uploaded now or marked "to collect" |
| **Consent** | Terms and refund policy (shown in full), **photo/video consent for marketing as a separate tick** (students' looks are often posted on Instagram), WhatsApp messages consent. Student signs on screen (finger or mouse) or on the printed form. |
| **First payment** | Amount and mode, or "pay later" (Razorpay link sent) |
| **Source** | How did you hear about us (pre-filled from the lead) |

### At the end
- Admission number (series per branch)
- Student and enrolment created, lead marked **Admitted**
- **Receipt** for the first payment
- **Welcome QR** ([QR-LOGIN.md § Flow B](../QR-LOGIN.md#5-flow-b-welcome-qr-for-new-students)) on screen and on the printed **admission slip** (one A4 or A5 page: student, course, batch, timetable, fee plan with due dates, kit, welcome QR)
- **ID card** PDF ready to print
- WhatsApp welcome message with the portal link, timetable and first class reminder

### Draft admissions
An admission can be saved as draft (for example waiting for documents or the first payment). Drafts don't take a seat. Drafts older than 14 days show in a clean-up list.

---

## 6. Students

### Profile page
Header: photo, name, admission number, phone (tap to call or WhatsApp), status, branch, tags. Tabs:

| Tab | Shows |
|---|---|
| **Overview** | Current enrolments, next class, attendance %, fee balance, kit status, certificate status |
| **Courses** | Every enrolment (course, batch, dates, status), transfer, upgrade, make-up classes |
| **Attendance** | Calendar and list, % per enrolment, leave requests |
| **Fees** | Fee plan, instalments, payments, receipts, discounts, refunds, balance, send reminder / payment link |
| **Kit** | Items issued and pending, products bought at the desk |
| **Assessments** | Marks, grades, trainer remarks, work photos |
| **Online** | Online course access, progress, quiz scores, assignments |
| **Certificates** | Issued, eligible, missing rules |
| **Documents** | Uploaded files, missing list, consent record |
| **Messages** | WhatsApp and Instagram conversation (linked from CRM) |
| **Timeline** | Everything in order: enquiry, admission, payments, attendance changes, notes, status changes, sign-ins |
| **Devices** | Signed-in devices, ID card (reissue), welcome QR (reissue), reset PIN |

### Status
`ACTIVE` → `ON_HOLD` (break, with a return date) → `ACTIVE`; `COMPLETED` (all enrolments completed); `DROPPED` (with a reason; seat released; fee rule from refund policy); `ALUMNI` (completed and certificate issued). Status per enrolment and overall.

### Students list
Filters: branch, course, batch, status, fee status (paid, due, overdue), attendance below %, kit pending, certificate eligible, source, admission date. Bulk: WhatsApp message, add tag, export CSV (needs `students.export`, logged), print ID cards.

---

## 7. Attendance

How marks are made is in [QR-LOGIN.md § Flow E](../QR-LOGIN.md#8-flow-e-class-attendance-by-qr). This section is the rules.

- **Marks:** `PRESENT`, `LATE`, `ABSENT`, `LEAVE` (approved), `EXCUSED` (academy reason). Each with method, who marked it, time, and device for QR marks.
- **Register:** opened by the trainer (or automatically at start time if set), closed by the trainer or automatically 30 minutes after the end. Closing marks everyone left as absent (or leave). Changes after closing need `attendance.override` and a reason.
- **Leave requests:** the student asks from the portal (dates, reason, optional photo of a note). The trainer or desk approves or declines. Approved leave turns absent into leave.
- **Attendance %** per enrolment = (present + late) ÷ (sessions held since the student joined − excused). Leave counts as absent for % by default (setting: count leave as excused). Cancelled sessions don't count.
- **Alerts:** absent message after the register closes; "attendance below 75%" warning to the student and counsellor (threshold in Settings); 3 absences in a row → call task for the counsellor.
- **Online live classes:** the student taps **Join** in the portal; joining within the window marks present (`ONLINE_LIVE`).
- **Reports:** register per session, batch attendance grid (students × dates), low attendance list, trainer-wise, branch-wise.

---

## 8. Fees

### Fee plan per enrolment
Made at admission from the course fee and the chosen plan template, then frozen.

```
Course fee              ₹45,000
Kit fee                 ₹12,000   (if charged separately)
Registration fee         ₹1,000
Discount               − ₹5,000   (Early bird · approved by Owner)
GST 18%                  included  / added
────────────────────────────────
Total                   ₹53,000
```

**Plan templates** (per course, editable in Settings):
- **Full payment** (optional discount for paying in full)
- **Instalments:** a list of parts, each a % or amount, due on admission, on a date, or N days after the start (for example 40% at admission, 30% after 30 days, 30% after 60 days)
- **Monthly** for long diplomas
- **Custom** (needs `fees.discount`): the desk types the parts

### Discounts and scholarships
- Reasons list in Settings (early bird, referral, sibling, alumni, festival offer, scholarship, staff)
- Each role has a maximum discount %. Above it → approval request to the Owner or Manager (push + bell). The admission stays draft until approved.
- **Referral:** a discount for the new student and an optional reward for the referring student (credit or cash, tracked).
- Coupons also work for online sales ([02-online-learning.md](02-online-learning.md#3-buying-a-course-online)).

### Payments
- **Modes:** cash, UPI (with reference), card on POS machine, bank transfer, cheque, Razorpay (online / payment link), adjustment (credit from a refund or referral)
- A payment is allocated to the **oldest unpaid instalment first** (or chosen by hand). Overpayment stays as credit.
- **Razorpay payment link:** made from the fee page and sent on WhatsApp; paid links update the plan by webhook (signature checked, as the E-Commerce project).
- **Cash book:** cash payments per staff member per day, with a **day close**: the desk counts cash and the accountant confirms. Differences are logged.

### Receipts
- Numbered per branch and financial year; PDF with logo, student, course, the payment, balance left, next due date, GST break-up if applicable, and a verify QR
- Sent on WhatsApp and email automatically; reprint any time
- **Void** instead of edit (needs `fees.void`, reason, logged); the number is kept and marked VOID

### Refunds
- From the fee page: amount, reason, mode, approval (needs `fees.refund`). Refund policy text from Settings is shown to the staff member.
- A refund note PDF with its own number.

### Late fee (optional)
Rule in Settings: none, fixed amount once after N days, or per day capped at a maximum. Added by the worker. Can be waived (reason, logged).

### Reminders
WhatsApp (and email): 3 days before, on the due date, and 3, 7 and 15 days after, each with the Razorpay link. Schedule and text in Settings. Stops as soon as the instalment is paid. Students on hold are skipped.

### Fee screens
- **Collect fee** (quick screen for the desk: scan ID card or search, see dues, take payment, print receipt)
- **Dues list:** due today, this week, overdue, with ageing, filters and bulk reminder
- **Payments list** and **cash book / day close**
- **Refunds** and **discount approvals**

---

## 9. Certificates

### Templates
- **Designer:** upload a background image (A4 landscape or portrait), then place fields by dragging: student name, course, duration, dates, grade, certificate number, issue date, trainer name and signature image, founder signature image, student photo, verify QR. Font, size, colour and alignment per field. Preview with sample data.
- One template per course or a shared one. Second-language version optional.

### Rules (per course)
| Rule | Default |
|---|---|
| Minimum attendance % | 75% |
| All assessments passed / final grade at least | Pass |
| Fees fully paid | On |
| Online lessons completed (hybrid / online) | 100% of required lessons |
| Practical assignments approved (online) | All required |

The student's **Certificates** tab shows each rule with a tick or what is missing.

### Issue
- **One student** or **bulk for a batch** (only eligible students are included; the rest listed with reasons). Owner or Manager can issue despite a missing rule with a reason (logged).
- Number from the series; PDF made by the worker; sent on WhatsApp and email; downloadable from the portal.
- **Revoke** (with reason) → the verify page shows **Revoked**. Reissue makes a new number and links the old one.
- **Public verify page** `/verify/<code>` ([QR-LOGIN.md § 11](../QR-LOGIN.md#11-other-qr-uses)).
- Optional **printed certificate tracking:** printed, handed over (date, to whom).

---

## 10. Assessments

- **Plan per course:** assessments linked to syllabus modules, each theory (marks) or practical (marks with a rubric: for example base, blending, eye makeup, finishing, hygiene, time), weightage and pass mark
- **Recording:** the trainer enters marks per student on a batch grid (phone-friendly), adds remarks and **before/after photos** of the student's work (marketing use only if the student gave photo consent)
- **Grade** worked out from the weighted total and the grade bands in Settings (for example A+ 90+, A 75+, B 60+, Pass 50+)
- Students see their marks, remarks and photos in the portal
- Online quiz scores and assignment grades can count towards the final grade (setting per course)

---

## 11. Admin screens

| Menu | Screens |
|---|---|
| **Today** | Classes now and next, registers open, fees due today, follow-ups due, kits to issue |
| **Admissions** | New admission, drafts, approvals waiting |
| **Students** | List, profile, ID cards, bulk actions |
| **Courses** | List, editor (details, syllabus, fees and plans, certificate rules, online content link), categories |
| **Batches** | List, batch page (students, timetable, sessions, attendance grid, assessments, kit status, fees summary), new batch |
| **Timetable** | Calendar by branch / room / trainer, reschedule, holidays |
| **Attendance** | Today's registers, leave requests, low attendance, staff check-ins |
| **Fees** | Collect fee, dues, payments, cash book, refunds, discount approvals |
| **Certificates** | Eligible, issued, templates |
| **Trainers** | List, profile, payouts |

Every list: search, filters in the URL, paging, CSV export where the role allows.

---

## 12. Business rules to unit test

- Session making from timetables: weekly slots, holidays skipped, end date extension, no duplicates on re-run
- Clash check for classrooms and trainers
- Fee plan building: percentages and amounts, rounding so parts add up exactly to the total, GST inclusive vs added, CGST/SGST vs IGST
- Payment allocation to oldest instalment, overpayment credit, partial payments
- Late fee: once vs per day with cap, waived, not on hold
- Discount approval needed above the role's limit
- Attendance % with leave counted or excused, cancelled sessions ignored, joined mid-batch
- Certificate eligibility for each rule and the override
- Transfer and upgrade fee differences
- Number series: formats, financial year roll-over, branch codes, no gaps under concurrent use
