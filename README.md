# BeautyDesk

**Your beauty academy and parlour, run from one desk.** Ready-made management software for beauty, makeup, hair and nail academies and parlours. Sign in, mark attendance and issue kits with one QR scan.

One system for enquiries, admissions, students, courses, batches, trainers, attendance, fees, certificates, online course sales, makeup kits and stock, and a founder dashboard. Each academy gets its own installation. Name, logo, colours, courses, fees and rules are all changed from the admin panel, with no code changes.

**Core feature: QR login.** Students, trainers and staff sign in by scanning a QR code. No passwords to remember, no shared logins on the lab computer, and the same QR system marks attendance, issues kits and verifies certificates. See **[docs/QR-LOGIN.md](docs/QR-LOGIN.md)**.

> **Status:** planning. Nothing is built yet. This README is the feature list and the build plan. It is built on the same stack and the same patterns as **the E-Commerce project** (`../E-Commerce`), and large parts are copied from it (sign-in, roles, settings, Razorpay, Instagram, WhatsApp, worker, mobile app API, AI assistant). The database is seeded with **dummy data for a general beauty academy**, not one particular business.

---

## Documents

| File | What it covers |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Tech stack, project structure, what is reused from the E-Commerce project, sign-in model, roles and permissions, background jobs, integrations, environment variables |
| [docs/QR-LOGIN.md](docs/QR-LOGIN.md) | **Core feature.** Every QR flow: web sign-in by phone, student onboarding QR, app pairing, kiosk login, class attendance, ID cards, kit issue, certificate verification. Security rules and tables. |
| [docs/modules/01-academy-management.md](docs/modules/01-academy-management.md) | Branches, courses, batches, trainers, admissions, students, attendance, fees, certificates |
| [docs/modules/02-online-learning.md](docs/modules/02-online-learning.md) | Course catalogue, online payments, recorded lessons, student portal, quizzes, practical assignments, completion certificates |
| [docs/modules/03-enquiries-crm.md](docs/modules/03-enquiries-crm.md) | Instagram, WhatsApp and website enquiries, lead pipeline, follow-ups, counsellors, conversion to admission |
| [docs/modules/04-inventory-operations.md](docs/modules/04-inventory-operations.md) | Makeup kits, products, consumables, stock, suppliers, purchases, distribution to students and classes |
| [docs/modules/05-founder-dashboard.md](docs/modules/05-founder-dashboard.md) | Admissions, revenue, pending fees, course performance, expenses, reports, daily summary |
| [docs/modules/06-parlour-salon.md](docs/modules/06-parlour-salon.md) | Parlour side: services, clients, appointments, billing, packages and memberships, stylist commissions, bridal bookings, student clinic |
| [docs/DATABASE.md](docs/DATABASE.md) | Every table, grouped by area, with key fields and rules |
| [docs/API.md](docs/API.md) | Routes: public pages, student portal, admin panel, mobile app API, QR endpoints, webhooks |

---

## Tech stack

Same as the E-Commerce project.

| Part | Tool |
|---|---|
| Framework | **Next.js 16** (App Router) + **React 19** + **TypeScript** |
| Styling and UI | Tailwind CSS 4 with our own small component set (`src/components/ui.tsx`) |
| Database | **PostgreSQL 17** with **Prisma 7** (`@prisma/adapter-pg` driver; models, migrations, seeding) |
| Sign-in | Own database sessions: httpOnly cookies, only token hashes stored. **QR login** for everyone, plus phone OTP for students and email + password for staff as fallbacks. |
| QR codes | `qrcode` (make) and `@zxing/browser` (scan in the browser camera, with the native `BarcodeDetector` when the browser has it) |
| Validation | Zod |
| Payments | Razorpay (online course sales, fee instalments, payment links), plus cash, UPI, card on POS and bank transfer recorded at the desk |
| Recorded lessons | Video provider interface. Default driver: **Bunny Stream** (HLS, signed URLs, cheap in India). A `local` driver for small academies and the demo. |
| Emails | Nodemailer (any SMTP server) with branded HTML templates |
| WhatsApp and Instagram | WhatsApp Cloud API and Meta Graph API (copied from the E-Commerce project) |
| PDFs | `@react-pdf/renderer`: fee receipts, certificates, ID cards, reports |
| Background jobs and schedules | BullMQ + Redis, run by a separate worker process |
| Phone alerts | Firebase Cloud Messaging (FCM) |
| Charts | Recharts |
| AI assistant | MCP server (`@modelcontextprotocol/sdk`), read-only |
| File storage | Local disk (`storage/uploads`), private files served only after a permission check |
| Tests | Vitest (unit) and Playwright (browser) |
| Hosting | VPS with PM2 (website + worker), nginx and HTTPS. Vercel only for a public demo. |

**Architecture:** a modular monolith, like the E-Commerce project. One Next.js app, each business area in its own module under `src/modules`, and a background worker as the only second process.

---

## Features

The platform has six areas, plus the QR system that runs through all of them. Areas 1–5 run the academy; area 6 runs the parlour.

### Two ways to learn

The academy sells two learning models. A course is **Online**, **Direct (offline)**, or **Hybrid** (both).

| **Online Learning:** students buy a course online and learn remotely | **Direct Course (offline training):** students attend physical classes at the academy |
|---|---|
| Recorded video lessons | Student admissions |
| Student login and dashboard | Course and batch management |
| Online payments | Trainer allocation |
| Course progress tracking | Attendance tracking |
| Quizzes and assignments | Practical training assessments |
| Online certificates | Fee and instalment management |
| | Course completion certificates |
| Spec: [02-online-learning.md](docs/modules/02-online-learning.md) | Spec: [01-academy-management.md](docs/modules/01-academy-management.md) |

Both kinds of student use the same QR login, the same student portal and the same certificate verification.

### 0. QR login and QR system (core)
- **Sign in on a computer by scanning with your phone.** The sign-in page shows a QR code that changes every 30 seconds. Scan it with the phone where you are already signed in, check the device details, tap **Approve**, and the computer signs in. Works with the phone's normal camera; no app needed.
- **Number match** for staff: the computer shows a 2-digit number and the phone asks you to pick it, so a QR forwarded by a scammer can't be approved by mistake.
- **Welcome QR for new students:** printed on the admission slip. The student scans it, confirms their phone with an OTP, and their account is ready. No email needed.
- **Mobile app pairing:** staff scan a QR from Settings → Mobile app to sign in to the academy app (same as the E-Commerce project).
- **Kiosk and lab login:** shared computers in the academy sign students in with their ID-card QR plus a 4-digit PIN, and sign them out automatically after a set time.
- **Class attendance by QR:** the trainer's screen shows a class QR that changes every 15 seconds. Students scan it with their phone to mark themselves present. Or the trainer scans each student's ID card.
- **Staff check-in:** trainers and staff scan the branch QR at the door to record their own attendance.
- **Student ID card** with photo and QR (PDF, ready to print).
- **Kit issue by QR:** scan the student's ID card to issue their kit and log it against stock.
- **Certificate verification:** every certificate carries a QR that opens a public verify page.
- **Enquiry QR:** posters and event standees carry a QR to the enquiry form, tagged with its source so the founder sees which poster brought leads.
- Signed-in devices list for every user, with **sign out this device** and **sign out everywhere**. Online students can be limited to 2 devices so logins aren't shared.

### 1. Academy management (Direct Course, offline training)
- **Branches** (one or more), each with its own classrooms, stock, receipts series and staff
- **Courses:** offline, online or hybrid. Category, level, duration, syllabus (modules and topics), fee, GST, kit included, certificate template, attendance and assessment rules for the certificate.
- **Batches:** course, branch, classroom, trainers, days and times, start and end date, capacity. Class sessions are made automatically from the timetable, skipping holidays. Reschedule or cancel one session.
- **Trainers:** profile, specialisations, courses they can teach, timetable, attendance, pay type (salary, per session or per batch) and a payout report
- **Admissions:** from an enquiry in one click or as a walk-in. Personal details, photo, ID proof, guardian and emergency contact, course and batch, fee plan, discount, kit, documents and signed consent. Admission number, receipt, welcome QR and ID card at the end.
- **Students:** profile, documents, batches, attendance, fees, kit issued, assessments, certificates, notes and a full timeline. Status: active, on hold, completed, dropped, alumni. Batch transfer and course upgrade.
- **Attendance:** QR class code, ID-card scan, kiosk or a manual register. Present, late, absent, leave. Leave requests. Attendance % per student. Absent alert on WhatsApp.
- **Fees:** fee plans (full or instalments), discounts and scholarships with approval, due dates, payments by cash, UPI, card, bank or Razorpay link, numbered receipts (PDF), refunds, optional late fee, GST. Automatic WhatsApp reminders before and after due dates.
- **Assessments:** practical and theory marks per module, grade, trainer remarks and before/after photos of the student's work
- **Certificates:** template designer (background image and field positions), automatic numbering, rules (attendance %, assessment pass, fees cleared), bulk generate for a batch, PDF with verify QR, send on WhatsApp and email

### 2. Online Learning and course sales
- **Public website:** home, course catalogue, course pages (curriculum, trainer, preview lessons, reviews, FAQ), about, contact, gallery of student work, policies. SEO and schema for courses.
- **Buy a course online** with Razorpay, coupons and GST invoice. Free courses and lead-magnet mini-courses.
- **Student portal** (works as an installable phone app, PWA): my courses, lessons, progress, notes, quizzes, assignments, certificates, fees and receipts, timetable, attendance
- **Recorded lessons:** video (protected streaming, watermark with the student's name and phone), PDF notes, product lists. Drip release by day. Resume where you left off.
- **Quizzes:** multiple choice, pass mark, attempts limit
- **Practical assignments:** student uploads photos or a short video of a look; the trainer grades it with comments
- **Live classes:** Zoom or Google Meet link on the timetable, with attendance
- **Completion certificate** issued automatically when the rules are met
- **Access rules:** lifetime or a set number of days, device limit, offline students get the recorded course for revision
- **Reviews and ratings** after completion

### 3. Enquiry and customer management (CRM)
- **One list of every enquiry**, from Instagram DMs and comments, WhatsApp messages, the website form, Facebook lead ads, the enquiry QR, phone calls, walk-ins and referrals
- **Duplicate check** by phone number: a returning person joins their existing lead
- **Pipeline:** New → Contacted → Interested → Visit / demo booked → Visited → Negotiating → Admitted or Lost (with a reason). Board and list views.
- **Counsellors:** assign by hand or round robin; each sees their own leads
- **Follow-ups:** next follow-up date on every lead, today's list, overdue alerts, call outcome logging, reminders on the phone
- **Conversations in one place:** the Instagram inbox (from the E-Commerce project) and a new **two-way WhatsApp inbox**, linked to the lead
- **Quick replies and brochures:** course details, fees, batch dates and the brochure PDF in one tap
- **Convert to admission** with the form pre-filled
- **Automations:** auto-reply to new Instagram and WhatsApp enquiries, ask for the course they want, create the lead, and assign it
- **WhatsApp broadcasts** to leads and students (from the E-Commerce project): new batch, offers, workshops
- **Reports:** leads by source, conversion by source and counsellor, lost reasons, response time

### 4. Inventory and operations
- **Items:** makeup kit items, beauty products, consumables (cotton, wipes, disposable applicators), tools and equipment. Brand, SKU, unit, cost, selling price, reorder level, expiry tracking.
- **Kits:** a kit is a list of items. Each course says which kit it includes.
- **Stock per branch:** stock in, stock out, transfers between branches, adjustments with a reason, stock count
- **Suppliers and purchases:** purchase orders, receiving goods (full or part), supplier bills, payments to suppliers
- **Distribution:** kit issue to students by QR (part issue and pending items tracked), consumables used per class or batch, sale of products to students at the desk
- **Alerts:** low stock, items nearing expiry, kits not yet issued for a running batch
- **Reports:** stock value, movement history, kit cost per student, consumables cost per batch

### 5. Founder dashboard
- **Today and this month:** enquiries, admissions, fees collected, online sales, pending and overdue fees, classes running, attendance %
- **Admissions:** trend, by course, by source, by counsellor; enquiry-to-admission rate
- **Revenue:** collected vs expected, by course and branch, online vs offline, GST
- **Pending fees:** who owes what, ageing (0–30, 31–60, 60+ days), one-tap reminder
- **Course performance:** fill rate per batch, completion rate, drop-outs, average assessment score, revenue and margin per course
- **Expenses:** rent, salaries, trainer payouts, marketing, kit purchases, utilities. Profit for the month.
- **Trainers:** classes taken, student attendance and scores, payout due
- **Reports** with filters and CSV / PDF export, and a **daily summary on WhatsApp** to the founder at night
- **AI assistant:** ask Claude or ChatGPT "how many admissions this month?" or "who has fees overdue?" (read-only)
- **Parlour numbers** sit next to the academy's: service revenue, stylist sales, client retention, package liability

### 6. Parlour (salon)
For academies that also run a parlour, or parlours on their own. Switch it off if not needed.
- **Services menu:** categories, duration, price by stylist level or hair length, GST, combos, consumables used per service (taken from stock automatically), patch test rules, rebook-after days
- **Clients:** phone-first profile, skin and hair type, allergies (red flag on every booking), patch tests, before/after photos, full visit history and spend
- **Appointments:** calendar by stylist or station, desk and phone booking, **online booking page**, WhatsApp and Instagram booking, walk-in queue, free-slot finder, WhatsApp reminders with confirm / reschedule, deposits, no-show tracking
- **Billing (POS):** services, products, packages and vouchers on one bill; discounts with role limits; split payment; **UPI QR with the exact amount**; tips; GST invoice on WhatsApp or a thermal printer; credit notes
- **Packages, memberships, prepaid wallet, gift vouchers and loyalty points,** with the amount owed to clients tracked
- **Stylists and commissions:** levels, skills, shifts, commission rules by service and level, target slabs, product commission, monthly payout statements
- **Bridal and event bookings:** quote PDF, trial, advance by Razorpay, event days on the calendar, on-location travel, checklist and kit check-out
- **Student clinic:** students do real services under a trainer at a lower clinic price; it counts towards their practical assessments and hours
- **QR in the parlour:** client check-in, UPI pay QR, feedback QR on mirrors, loyalty card, gift voucher redeem, booking posters
- **Client marketing:** rebooking reminders, birthday and anniversary offers, win-back of lapsed clients, feedback after every visit with Google review link for happy clients

### Common
- **Roles and permissions:** Owner, Manager, Counsellor, Front desk, Accountant, Trainer, Store keeper, Stylist, Receptionist, plus custom roles. A grid of sections × abilities, as in the E-Commerce project.
- **Emails, WhatsApp messages and phone alerts** for every key event, each switchable in Settings
- **Mobile app API** (`/api/app/*`) for an Expo app for staff and trainers
- **Feature switches:** hide online learning, inventory, the parlour, Instagram, WhatsApp or the AI assistant for a business that doesn't use them. A parlour with no academy can switch off the academy areas.
- **Two languages:** English plus one optional second language (for example Tamil or Hindi) on the public site and student portal
- **Audit log** of sensitive actions: fee edits, discounts, refunds, deletions, permission changes

---

## How it differs from the E-Commerce project

| E-Commerce project | BeautyDesk |
|---|---|
| Customers buy products | Students join courses and batches, and pay fees over time |
| Customers sign in with email and password | Students sign in by **QR** or **phone OTP**. Staff by QR, with email and password as a fallback. |
| QR only pairs the owner's mobile app | QR for web sign-in, onboarding, kiosk, attendance, ID cards, kit issue, certificates and enquiry posters |
| Orders, delivery, courier | Admissions, timetable, attendance, certificates (no courier) |
| Catalog of products for sale | Course catalogue for sale, plus a separate stock list for kits and consumables |
| Quote requests | Enquiries with a full pipeline and follow-ups |
| WhatsApp broadcasts only | Broadcasts plus a two-way WhatsApp inbox that feeds the CRM |
| One kind of sale | Course fees, online sales, parlour services, packages, memberships and product sales, each its own revenue stream |

---

## Project structure (planned)
```
src/
├── app/
│   ├── (site)/             public website: home, courses, course page, checkout, enquiry, gallery, about, contact, policies
│   ├── verify/             public certificate verification
│   ├── q/                  QR landing: every QR code opens /q/<code> on the phone
│   ├── portal/             student portal (PWA): courses, lessons, attendance, fees, certificates
│   ├── book/               parlour online booking and manage booking
│   ├── login/              student sign-in: QR, phone OTP
│   ├── kiosk/              shared-computer sign-in and attendance kiosk
│   ├── admin/              admin panel (staff and trainers)
│   ├── api/
│   │   ├── qr/             QR sign-in status (polling / server-sent events)
│   │   ├── app/            mobile app API
│   │   └── webhooks/       razorpay, meta (instagram, facebook, whatsapp), video provider
│   └── mcp/                AI assistant endpoint
├── modules/                business logic, one folder per area
│   ├── qr/  auth/  team/  settings/  branches/
│   ├── courses/  batches/  trainers/  timetable/  admissions/  students/
│   ├── attendance/  fees/  payments/  assessments/  certificates/
│   ├── learning/  video/  quizzes/  assignments/  storefront/  coupons/
│   ├── crm/  social/  whatsapp/
│   ├── inventory/  purchases/  expenses/
│   ├── parlour/  clients/  packages/  commissions/
│   ├── insights/  reports/  notifications/  mobile/  ai/  audit/
├── components/             shared UI, QR display and QR scanner
├── lib/                    db (prisma), auth, storage, money, dates, i18n
└── worker/                 BullMQ worker and schedules
prisma/
├── schema.prisma
├── migrations/
└── seed/                   dummy academy data
tests/
├── unit/                   Vitest: business rules
└── e2e/                    Playwright: QR sign-in, admission, fee payment, course purchase
docs/                       these documents
ecosystem.config.cjs        PM2: website + worker
```

---

## Build plan

Each phase ends with working screens, seeded demo data and tests for its business rules.

- [x] **Phase 1, foundation:** new Next.js 16 app with the E-Commerce project setup (Prisma 7, Tailwind 4, Zod, ESLint, Vitest). Copy and adapt `lib/auth`, `lib/db`, `lib/storage`, `lib/mail`, `lib/rate-limit`, `lib/crypto`, settings, team (staff, roles, permissions grid), admin layout and navigation, profile, audit log. Branches and the academy settings page. Seed: Owner admin, roles, one branch.
- [x] **Phase 2, QR login (core):** QR sign-in for **staff** (`/admin/login`), **students** and **parlour clients** (`/login`, `/login?as=client`): a code that changes every 30 seconds and pauses after 5 minutes, scan with a signed-in phone, approve on `/q/L…` with the device, IP and time shown, **number match** for staff, "This wasn't me" (logged, Owners alerted, sign out all other devices), browser binding by the `bd_qr` cookie, only trusted sessions (password, phone code, welcome QR) may approve, staff network allow-list, every change a conditional update. **My devices** in Admin → Profile and the portal (sign out one or everywhere else). Settings → **Sign-in & QR** (QR per login, number match, password sign-in for staff with Owners always kept, IP list, session lengths). Parlour **clients** table (early) with phone-code sign-in and a client home in the portal. Rate limits, `noindex` / `no-store` / `no-referrer`, audit events, clean-up in the 15-minute schedule. Unit tests for every QR state change and expiry (`tests/unit/qr-login.test.ts`). *Moved to their phases:* staff phone OTP and per-role password switch (when asked for), kiosk PIN sign-in (Phase 7), mobile app pairing (Phase 14), IP → city (`GEOIP_DB_PATH`).
- [x] **Phase 3, courses and timetable:** course categories, courses (syllabus, fee, GST, kit link, certificate rules), trainers, classrooms, holidays, batches with timetable and automatic class sessions, reschedule and cancel. Seed: 8 demo courses (bridal makeup, HD makeup, hairstyling, nail art, skin care, saree draping, self-makeup, pro makeup artist diploma) with batches.
- [x] **Phase 4, enquiries (CRM, manual part):** leads, website enquiry form (`/enquiry`), enquiry QR posters with source tags (`/e/<slug>`, print-ready A4 / A5 / standee page), pipeline board and list, counsellor assignment (round robin, by branch or manual; away dates), follow-ups with today's list, tasks, notes and call log, duplicate check and merge, lost reasons with a "try again on" date. Settings → Enquiries for stages, sources, lost reasons and the form text. Seed: 120 demo leads, 3 posters, a second counsellor. Then completed: **CSV import** (column mapping, skip or update duplicates, up to 2,000 rows a file), **convert to admission**, **CRM reports** (funnel, by source / counsellor / course / poster, lost reasons, first-response time, CSV export), the **bridal & events pipeline** (its own stages, event date, venue, quote and advance; public form at `/enquiry/bridal`), and two **optional** extras that stay off until switched on: a **phone code on the enquiry form** (WhatsApp, MSG91 or console) and **WhatsApp automations** (new number → lead, course-menu auto-reply, thank-you after the form, visit reminder the day before, "we tried calling you" after missed calls), plus the counsellors' morning list. Seed: 12 demo bridal enquiries.
- [x] **Phase 5, admissions and students:** admission form (from a lead or walk-in) with fee plan, kit and a discount within the role's limit, admission number per branch and financial year; **photo and ID proof** (only the last 4 kept, shown masked); **documents checklist** from Settings → Admissions (uploaded or "to collect", verify, private files for staff only); **consent** (terms and refund policy in full, signature on screen or on paper, terms version recorded); students list with status and "documents to collect" filters; **student profile** with Overview, Documents, Timeline and Portal & ID card tabs; **status changes** (on hold with return date, completed, dropped with reason, alumni; enrolments follow, sessions end); **batch transfer** within the same course; **admission slip** (A4 / A5, with timetable, fee due dates and the welcome QR); **welcome QR** (`/q/W…`, 7 days, one use, code to the phone on record); **ID card** (credit-card size, front and back, `/q/I…` shows staff the profile and others only the first name, reissue revokes the old card); student **portal sign-in by phone + code** (password kept as a fallback), ID card in the portal, sign out. Seed: 16 demo students from the admitted enquiries. *Moved to later phases:* receipt and first payment (Phase 6), upgrade with fee difference and make-up classes (Phase 6 / 7), kiosk PIN (Phase 2), bulk ID card printing and the remaining list filters (fee status, attendance) once fees and attendance exist, draft admissions.
- [x] **Phase 6, fees and payments:** a **fee plan with instalments** per enrolment, made from the frozen fee terms at admission (existing enrolments were backfilled by the migration); **first payment at admission** with its receipt; **discounts above the role's limit wait for approval** (the admission is a draft that takes no seat; the approver can give the amount asked, less, or none); **collect fee** screen (search or scan the ID card), allocation to the oldest instalment first or chosen by hand, **overpayment kept as credit** and usable as a payment mode; **receipts** numbered per branch and financial year (`MAIN/R/26-27/00042`) with the GST break-up (CGST + SGST, or IGST for another state), balance left, next due date and a **verify QR** (`/verify/receipt/<code>`); **void** with a reason (number kept, marked VOID); **refunds** with their own numbered note, from fees paid or from credit, with the refund policy shown; **late fee** (none / once / per day with a cap, never for students on hold, waivable with a reason); **dues list** with ageing and a WhatsApp reminder per row; **payments list** with totals per mode and CSV export; **cash book and day close** (the desk counts, the accountant confirms, differences logged); **Razorpay payment links** from the fee page, the portal's **Pay now** and reminders, recorded by the return URL or the **webhook** (`/api/webhooks/razorpay`); **WhatsApp fee reminders** (-3, 0, 3, 7, 15 days, off until switched on) and receipts by email / WhatsApp; **course upgrade** with the fee difference as a new instalment; transfers and upgrades recorded in `enrolment_changes`; **fee page in the student portal**; Fees tab on the student profile, fee column and "fees overdue" filter on the students list. Settings → Fees. Seed: fee plans and 10 demo payments. Like the slip and ID card, receipts and refund notes are print pages (print or save as PDF), not generated PDF files. *Moved to later phases:* custom plans typed by the desk, referral rewards, Razorpay refunds through the API (refund in the Razorpay dashboard, then record it), bulk reminders from the dues list, the dashboard's fee widgets (Phase 12).
- [x] **Phase 7, attendance:** trainer's class screen with rotating class QR, student scan with checks (signed in, enrolled, within time window, optional location), trainer scans ID cards, manual register, kiosk mode (Settings → Kiosks, `/kiosk`), leave requests (approve/decline, desk recording), staff check-in QR and check-in log, attendance % and absent / low-attendance alerts from `/api/cron/attendance`. Unit tests for the rules in `tests/unit/attendance.test.ts`.
- [ ] **Phase 8, assessments and certificates:** assessment marks and photos, certificate template designer, eligibility rules, bulk generate, numbered PDF with verify QR, public `/verify` page, send by WhatsApp and email.
- [ ] **Phase 9, online learning:** public course catalogue and course pages, online checkout with Razorpay and coupons, video provider interface (Bunny Stream and local drivers), lesson player with watermark and progress, drip release, notes, quizzes, practical assignments with trainer grading, completion certificates, access expiry, device limit, reviews.
- [ ] **Phase 10, inventory and operations:** items, kits, stock per branch, stock movements, transfers, stock count, suppliers, purchase orders, receiving, supplier bills and payments, kit issue by QR, consumables per batch, desk sales, low stock and expiry alerts.
- [ ] **Phase 11, Instagram and WhatsApp:** copy the social and WhatsApp modules from the E-Commerce project. New: every Instagram DM / comment enquiry and every WhatsApp message from an unknown number becomes a lead; two-way WhatsApp inbox linked to leads and students; auto-reply with course menu; fee, class and absent reminders as WhatsApp templates; broadcasts to leads and students.
- [ ] **Phase 12, founder dashboard and reports:** expenses with categories and bills, trainer payouts, dashboard widgets, every report in [05-founder-dashboard.md](docs/modules/05-founder-dashboard.md), CSV / PDF export, daily WhatsApp summary.
- [ ] **Phase 13, parlour:** services menu, clients and beauty profiles, stylists and shifts, appointment calendar with the free-slot finder, online booking page, walk-in queue, POS billing with UPI QR and thermal print, consumables from stock, packages, memberships, wallet, gift vouchers, loyalty, commissions and payouts, bridal pipeline and event bookings, student clinic, rebooking / birthday / win-back messages, feedback, parlour reports and dashboard widgets. Spec: [06-parlour-salon.md](docs/modules/06-parlour-salon.md).
- [ ] **Phase 14, mobile app API and AI assistant:** `/api/app/*` for staff, trainers and stylists (dashboard, today's classes and appointments, attendance, leads and follow-ups, fee collection, billing, kit issue, push alerts). AI assistant at `/mcp/academy`, copied from the E-Commerce project with academy tools.
- [ ] **Phase 15, tests and deployment:** Playwright tests (QR sign-in on two browser contexts, admission to receipt, online purchase to first lesson, attendance by QR, online booking to paid bill), GitHub Actions, PM2 config and `docs/DEPLOYMENT.md` adapted from the E-Commerce project.

---

## Setup (once Phase 1 is built)

**You need:** Node.js 22 and PostgreSQL 17. Redis is only needed if you set `UPSTASH_REDIS_*` for shared rate-limit counters; otherwise the counters stay in memory.

```bash
npm install
cp .env.example .env          # fill in DATABASE_URL and the other values
npm run db:deploy             # create the tables
npm run db:seed:demo          # first Owner admin + demo academy (npm run db:seed = empty academy)
npm run dev                   # website: http://localhost:3000, admin: /admin, student portal: /portal
```

**Deploying:** `npm run build` builds without touching the database; run `npm run db:deploy` once (or on every release) before starting. `npm run build:deploy` does both in one step. Uploaded files live on local disk unless `UPLOAD_DIR` points at a mounted volume — a serverless host such as Vercel loses them between deploys, so use a persistent volume or object storage for a real academy. Behind a proxy set `TRUSTED_PROXY_HOPS` to the number of proxies you run.

Background work (reminders, late fees, closing registers) runs from the `/api/cron/*` routes below — point the server's crontab at them. A separate BullMQ worker is planned for a later phase.

### Schedule

Reminders and the counsellors' morning list run from `/api/cron/crm`. Set `CRON_SECRET` in `.env` and call it every 15 minutes, for example from the server's crontab:

```bash
*/15 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-academy.example/api/cron/crm > /dev/null
```

It is safe to call more often or from two servers: each reminder goes once and the morning list once a day. The BullMQ worker takes this over in a later phase.

Fees run from `/api/cron/fees` once a day (late fees, WhatsApp fee reminders, expired payment links). 10 am suits reminders:

```bash
0 10 * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-academy.example/api/cron/fees > /dev/null
```

Attendance runs from `/api/cron/attendance` every 10 minutes. It closes registers that are due, sends the absent message, and raises the low-attendance and absence-run alerts:

```bash
*/10 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-academy.example/api/cron/attendance > /dev/null
```

### Online fee payments (Razorpay)

Put `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `.env` (test keys first). Payment links then appear on the student's Fees tab and the portal shows **Pay now**. In the Razorpay dashboard add the webhook `{APP_URL}/api/webhooks/razorpay` with the events `payment_link.paid`, `payment_link.cancelled` and `payment_link.expired`, and put its secret in `RAZORPAY_WEBHOOK_SECRET`. The student's return from Razorpay records the payment too, so the webhook is the safety net for a closed tab.

### Demo mode

With `DEMO_MODE=true` in `.env` (after `npm run db:seed:demo`), the staff sign-in page shows a clearly marked **Demo version** panel listing one account per role with a one-click **Sign in**, and the admin panel shows a **Demo version** bar with **Switch role**. Demo accounts are locked: their email, password and access can't be changed. In production demo mode is refused unless `ALLOW_DEMO=true` as well, so a stray `DEMO_MODE` can't expose a live academy.

| Role | Email | Password |
|---|---|---|
| Owner | `DEMO_ADMIN_EMAIL` (only shown when set) | `DEMO_ADMIN_PASSWORD` from `.env` |
| Manager, Counsellor, Front desk, Accountant, Trainer, Store keeper, Receptionist, Stylist | `manager@`, `counsellor@`, `desk@`, `accounts@`, `trainer@`, `stores@`, `reception@`, `stylist@example.com` | `demo12345` |

**Leave `DEMO_MODE` and `ALLOW_DEMO` blank for a real academy.** Nothing about the demo is shown then, and the demo seed should not be run. The demo Owner uses only `DEMO_ADMIN_*`, never the real `ADMIN_*` credentials.

To test QR login on your phone during development, the phone must reach the dev server: run `npm run dev -- -H 0.0.0.0` and set `APP_URL` to your computer's LAN address (for example `http://192.168.1.20:3000`), or use a tunnel. The phone camera opens the URL in the QR, so `localhost` won't work. See [docs/QR-LOGIN.md § Development](docs/QR-LOGIN.md#development-and-testing).

---

## Open decisions

These change the design. The docs assume the **default** in brackets until decided.

1. ~~**Logins:**~~ **Decided: three logins**: Staff (admin panel, one login with roles), Student (portal) and Client (parlour customers, portal). Parents don't sign in; they get WhatsApp alerts.
2. **Multiple branches:** how many on day one? (Built for many, seeded with one.)
3. **Native app for students,** or the installable web portal only? (Web portal only. The Expo app is for staff and trainers.)
4. **Video hosting:** Bunny Stream account, or self-hosted? (Bunny Stream.)
5. **GST:** is the academy GST-registered, and do all courses carry 18%? (Configurable per course; off by default.)
6. **OTP channel:** WhatsApp authentication template, SMS (MSG91), or both? (WhatsApp first, SMS fallback.)
7. **Placement and alumni:** job board, salon tie-ups? (Not in this plan; alumni is only a student status. Alumni can be hired as parlour stylists.)
8. **Parlour:** does each academy branch have a parlour, and does the parlour need its own client app? (Parlour is a per-branch switch; clients use the same web portal as students.)
