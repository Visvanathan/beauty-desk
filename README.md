# BeautyDesk

**Your beauty academy and parlour, run from one desk.** Ready-made management software for beauty, makeup, hair and nail academies and parlours.

One system for enquiries, admissions, students, courses, batches, trainers, attendance, fees, certificates, online course sales, a parlour, and a founder dashboard. Each academy gets its own installation. Name, logo, colours, courses, fees and rules are all changed from the admin panel, with no code changes.

**Sign-in:** staff use the web dashboard with their academy email and password. Students sign in to their portal with a phone code or password. Regular clients sign in with their phone number and a password given at the front desk (or a phone code, once SMS or WhatsApp is set up) to see their appointments and bills. Nothing on the site is signed in to by scanning a code.

> **Status:** Phases 1–9, a lean Phase 12 (founder dashboard and reports), a lean Phase 13 (bookings), Phase 14 (staff app API and AI assistant) and Phase 15 (tests and deployment) are built (see the [build plan](#build-plan)). This README is the feature list and the build plan. It is built on the same stack and the same patterns as **the E-Commerce project** (`../E-Commerce`), and large parts are copied from it (sign-in, roles, settings, Razorpay, WhatsApp sending, mobile app API, AI assistant). The database is seeded with **dummy data for a general beauty academy**, not one particular business.

---

## Documents

| File | What it covers |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Tech stack, project structure, what is reused from the E-Commerce project, sign-in model, roles and permissions, background jobs, integrations, environment variables |
| [docs/modules/01-academy-management.md](docs/modules/01-academy-management.md) | Branches, courses, batches, trainers, admissions, students, attendance, fees, certificates |
| [docs/modules/02-online-learning.md](docs/modules/02-online-learning.md) | Course catalogue, online payments, recorded lessons, student portal, quizzes, practical assignments, completion certificates |
| [docs/modules/03-enquiries-crm.md](docs/modules/03-enquiries-crm.md) | Website, phone and walk-in enquiries, lead pipeline, follow-ups, counsellors, conversion to admission |
| [docs/modules/05-founder-dashboard.md](docs/modules/05-founder-dashboard.md) | Admissions, revenue, pending fees, course performance, expenses, reports, daily summary |
| [docs/modules/06-parlour-salon.md](docs/modules/06-parlour-salon.md) | Bookings: services, clients, appointments, website booking, billing with GST, packages, memberships, gift vouchers, client marketing |
| [docs/DATABASE.md](docs/DATABASE.md) | Every table, grouped by area, with key fields and rules |
| [docs/API.md](docs/API.md) | Routes: public pages, student portal, admin panel, mobile app API, webhooks |

---

## Tech stack

Same as the E-Commerce project.

| Part | Tool |
|---|---|
| Framework | **Next.js 16** (App Router) + **React 19** + **TypeScript** |
| Styling and UI | Tailwind CSS 4 with our own small component set (`src/components/ui.tsx`) |
| Database | **PostgreSQL 17** with **Prisma 7** (`@prisma/adapter-pg` driver; models, migrations, seeding) |
| Sign-in | Own database sessions: httpOnly cookies, only token hashes stored. Phone OTP or password for students, email + password for staff. |
| Validation | Zod |
| Payments | Razorpay (online course sales, fee instalments, payment links), plus cash, UPI, card on POS and bank transfer recorded at the desk |
| Recorded lessons | Video provider interface. Default driver: **Bunny Stream** (HLS, signed URLs, cheap in India). A `local` driver for small academies and the demo. |
| Emails | Nodemailer (any SMTP server) with branded HTML templates |
| WhatsApp | WhatsApp Cloud API, outgoing templates only: phone codes, receipts, attendance alerts (copied from the E-Commerce project) |
| PDFs | `@react-pdf/renderer`: fee receipts, certificates, ID cards, reports |
| Background work | None: no cron, queue, Redis or second process. Work happens when someone acts (README → No background tasks). |
| Phone alerts | Firebase Cloud Messaging (FCM) |
| Charts | Recharts |
| AI assistant | MCP server (`@modelcontextprotocol/sdk`), read-only |
| File storage | Local disk (`storage/uploads`), private files served only after a permission check |
| Tests | Vitest (unit) and Playwright (browser) |
| Hosting | VPS with PM2 (website), nginx and HTTPS. Vercel only for a public demo. |

**Architecture:** a modular monolith, like the E-Commerce project. One Next.js app, each business area in its own module under `src/modules`. There are no background or scheduled tasks.

---

## Features

The platform has six areas. Areas 1–5 run the academy; area 6 runs the parlour.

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

Both kinds of student use the same student portal and the same certificate verification.

### 0. Sign-in and devices
- **The web dashboard is the primary screen.** Staff sign in to the admin panel with their academy email and password. The dashboard is not a mobile-first app and is never opened from a phone.
- **Students** sign in with a one-time code sent to their phone, or with a student password. **Booking clients** sign in with their phone number and the password staff set on their client profile, or a phone code when SMS or WhatsApp is set up. No second device is needed.
- **Mobile app pairing (planned):** after signing in to the web dashboard, a staff member pairs the separate staff app from the dashboard. The app is for daily staff work (classes, attendance, follow-ups); it does not open the admin dashboard.
- **Signed-in devices list** for every user, with **sign out this device** and **sign out everywhere**. Online students can be limited to 2 devices so logins aren't shared.
- **ID cards** carry a photo and validity dates (PDF, ready to print).
- **Certificate and receipt verification** use a public link printed on the document.

### 1. Academy management (Direct Course, offline training)
- **Branches** (one or more), each with its own classrooms, receipts series and staff
- **Courses:** offline, online or hybrid. Category, level, duration, syllabus (modules and topics), fee, GST, kit included, certificate template, attendance and assessment rules for the certificate.
- **Batches:** course, branch, classroom, trainers, days and times, start and end date, capacity. Class sessions are made automatically from the timetable, skipping holidays. Reschedule or cancel one session.
- **Trainers:** profile, specialisations, courses they can teach, timetable, attendance, pay type (salary, per session or per batch) and a payout report
- **Admissions:** from an enquiry in one click or as a walk-in. Personal details, photo, ID proof, guardian and emergency contact, course and batch, fee plan, discount, kit, documents and signed consent. Admission number, receipt and ID card at the end.
- **Students:** profile, documents, batches, attendance, fees, kit issued, assessments, certificates, notes and a full timeline. Status: active, on hold, completed, dropped, alumni. Batch transfer and course upgrade.
- **Attendance:** a manual register for each class session. Present, late, absent, leave. Leave requests. Attendance % per student. Absent alert on WhatsApp.
- **Fees:** fee plans (full or instalments), discounts and scholarships with approval, due dates, payments by cash, UPI, card, bank or Razorpay link, numbered receipts (PDF), refunds, GST. WhatsApp reminder with a payment link from the dues list.
- **Assessments:** practical and theory marks per module, grade, trainer remarks and before/after photos of the student's work
- **Certificates:** template designer (background image and field positions), automatic numbering, rules (attendance %, assessment pass, fees cleared), bulk generate for a batch, PDF with a verification link, send on WhatsApp and email

### 2. Online Learning and course sales
- **Public website:** home (with upcoming batches), course catalogue, course pages (curriculum, trainer, preview lessons, reviews, FAQ), trainers, about, contact (with a Google map), policies. When Bookings is on, a **Services** page (each service card books that service) and a services half in the gallery. SEO and schema for courses.
- **Photos:** brand photos (home hero, studio, about story, login panel) are files in `public/images/site/`; swap one by replacing the file with one of the same name. Every other photo (courses, services, packages, trainers, service staff) is uploaded in the admin panel, and the **gallery** is built from those uploads.
- **Buy a course online** with Razorpay, coupons and GST invoice. Free courses and lead-magnet mini-courses.
- **Student portal** (works as an installable phone app, PWA): my courses, lessons, progress, notes, quizzes, assignments, certificates, fees and receipts, timetable, attendance
- **Recorded lessons:** video (protected streaming, watermark with the student's name and phone), PDF notes. Drip release by day. Resume where you left off.
- **Quizzes:** multiple choice, pass mark, attempts limit
- **Practical assignments:** student uploads photos or a short video of a look; the trainer grades it with comments
- **Live classes:** Zoom or Google Meet link on the timetable, with attendance
- **Completion certificate** issued automatically when the rules are met
- **Access rules:** lifetime or a set number of days, device limit, offline students get the recorded course for revision
- **Reviews and ratings** after completion

### 3. Enquiry and customer management (CRM)
Enquiries are for **courses only**. Booking requests from the website go straight into Bookings (area 6), not into Enquiries.
- **One list of every enquiry**, from the website form (`/enquiry`), phone calls, walk-ins, referrals and CSV import
- **Duplicate check** by phone number: a returning person joins their existing lead
- **Pipeline:** New → Contacted → Interested → Visit / demo booked → Visited → Negotiating → Admitted or Lost (with a reason). Board and list views.
- **Counsellors:** assign by hand or round robin; each sees their own leads
- **Follow-ups:** next follow-up date on every lead, today's list, overdue alerts, call outcome logging, reminders on the phone
- **Convert to admission** with the form pre-filled
- **Reports:** leads by source, conversion by source and counsellor, lost reasons, response time

### 4. Products and stock: not included
The academy and parlour don't sell beauty products, so there is no inventory, stock, suppliers, purchases or desk sales. A course can still carry a kit fee as one line of its fee.

### 5. Founder dashboard
- **Today and this month:** enquiries, admissions, fees collected, online sales, pending and overdue fees, classes running, attendance %
- **Admissions:** trend, by course, by source, by counsellor; enquiry-to-admission rate
- **Revenue:** collected vs expected, by course and branch, online vs offline, GST
- **Pending fees:** who owes what, ageing (0–30, 31–60, 60+ days), one-tap reminder
- **Course performance:** fill rate per batch, completion rate, drop-outs, average assessment score, revenue and margin per course
- **Expenses:** rent, salaries, trainer payouts, marketing, utilities. Profit for the month.
- **Trainers:** classes taken, student attendance and scores, payout due
- **Reports** with filters and CSV / PDF export
- **AI assistant:** ask Claude or ChatGPT "how many admissions this month?" or "who has fees overdue?" (read-only)
- **Parlour numbers** sit next to the academy's: service revenue, stylist sales, client retention, package liability

### 6. Bookings
For academies that also offer beauty services to clients, or service businesses on their own. Switch it off if not needed (Settings → Features). In the admin panel it is called **Bookings** (`/admin/bookings`; old `/admin/parlour` links redirect there), and the people who do the work are **Staff**.
- **Services:** name, price, offer price, duration (the duration sets the appointment's end time) and a photo
- **Bookings:** **requests from the website** at the top, each with **Confirm** or **Decline**; then one day's list: book by phone (new clients are added on the spot), pick a staff member or "Any", double bookings of the same staff refused, cancel, no-show
- **Bills:** from an appointment or a walk-in, extra services, a discount within the role's limit, paid by cash, UPI or card; print in **A5 or 80 mm** (thermal). **GST** is optional (Settings → Bookings: rate, and whether prices include it); a bill with GST prints as a tax invoice with CGST and SGST.
- **Clients:** list and profile with visit and bill history; staff can set a **password** for a regular client's website login
- **Stylist login:** a Stylist sees only their own appointments, with no billing or client details
- **Website booking** at `/book` (or from a service card on `/services`): the client picks a service, a day on the calendar and one of the times offered. Times come from Settings → Bookings → **Online booking** (first and last time, every 15 / 30 / 60 minutes, closed weekdays, how many days ahead); today's past times are hidden. Guests type their name and phone (a new client is made by phone); signed-in clients don't. The request waits in Bookings as **Requested** until staff confirm it. **Regular-client login** (`/login?as=client`) shows My appointments and My bills.
- **Meet our team:** staff ticked "Show on the website" appear on the Services page, with a photo and short bio.
- **Packages and memberships:** a package is a number of sessions of one service (e.g. 6 facials for ₹4,500); a membership gives a % off every service (e.g. ₹2,000 a year for 15% off). Both are sold on a bill and valid for a set number of days. On the client's next bill the membership discount is taken automatically and "Use 1 session" takes a package session at ₹0.
- **Gift vouchers:** sold on a bill for any amount; the code is printed on the bill. Anyone with the code can pay with it until the balance or the date runs out.
- **Client marketing:** pick a group (not seen for 30–180 days, membership ending soon, package sessions left, everyone) and a message; each client's row opens WhatsApp with the message ready to send. Nothing is sent automatically.

### Common
- **Roles and permissions:** Owner, Manager, Counsellor, Front desk, Accountant, Trainer, Stylist, Receptionist, plus custom roles. A grid of sections × abilities, as in the E-Commerce project.
- **Emails, WhatsApp messages and phone alerts** for every key event, each switchable in Settings
- **Mobile app API** (`/api/app/*`) for the staff app (Expo, its own project in `../staff-app`: pairing, today, register, enquiries, fee collection, bookings and bills)
- **Feature switches:** hide online learning, Bookings, WhatsApp or the AI assistant for a business that doesn't use them. A business with no academy can switch off the academy areas.
- **Channel switches** in `.env`: `MAIL_ENABLED`, `WHATSAPP_ENABLED` and `SMS_ENABLED` (`false` switches that channel off everywhere, even with its keys filled in)
- **Two languages:** English plus one optional second language (for example Tamil or Hindi) on the public site and student portal
- **Audit log** of sensitive actions: fee edits, discounts, refunds, deletions, permission changes

---

## How it differs from the E-Commerce project

| E-Commerce project | BeautyDesk |
|---|---|
| Customers buy products | Students join courses and batches, and pay fees over time |
| Customers sign in with email and password | Staff sign in to the **web dashboard** by email and password. Students sign in by **phone OTP** or password. |
| Mobile app only pairs the owner's account | A separate staff app will be paired from the web dashboard; there is no code-based sign-in anywhere on the site |
| Orders, delivery, courier | Admissions, timetable, attendance, certificates (no courier) |
| Catalog of products for sale | Course catalogue for sale (no products are sold) |
| Quote requests | Enquiries with a full pipeline and follow-ups |
| One kind of sale | Course fees, online sales, parlour services, packages and memberships, each its own revenue stream |

---

## Project structure (planned)
```
src/
├── app/
│   ├── (site)/             public website: home, courses, course page, checkout, enquiry, gallery, about, contact, policies
│   ├── verify/             public certificate and receipt verification
│   ├── portal/             student portal (PWA): courses, lessons, attendance, fees, certificates
│   ├── services/  book/    services page and online booking
│   ├── login/              student sign-in: phone OTP, password
│   ├── admin/              admin panel (staff and trainers)
│   ├── api/
│   │   ├── app/            mobile app API
│   │   └── webhooks/       razorpay, video provider
│   └── mcp/                AI assistant endpoint
├── modules/                business logic, one folder per area
│   ├── auth/  team/  settings/  branches/
│   ├── courses/  batches/  trainers/  timetable/  admissions/  students/
│   ├── attendance/  fees/  payments/  assessments/  certificates/
│   ├── learning/  video/  quizzes/  assignments/  storefront/  coupons/
│   ├── crm/  whatsapp/
│   ├── expenses/
│   ├── parlour/  clients/  bookings, bills, packages; booking clients
│   ├── insights/  reports/  notifications/  mobile/  ai/  audit/
├── components/             shared UI
├── content/                site text and static brand photo paths (site.ts)
├── lib/                    db (prisma), auth, storage, money, dates, mail, channel switches, i18n
public/images/
├── site/                   brand photos (replace a file to change it)
└── demo/                   photos for the demo courses, services and staff
prisma/
├── schema.prisma
├── migrations/             includes *_demo_photos (fills only empty photo fields on demo records)
└── seed/                   dummy academy data
tests/
├── unit/                   Vitest: business rules
└── e2e/                    Playwright: sign-in, admission, fee payment, course purchase
docs/                       these documents
ecosystem.config.cjs        PM2: website
```

---

## Build plan

Each phase ends with working screens, seeded demo data and tests for its business rules.

- [x] **Phase 1, foundation:** new Next.js 16 app with the E-Commerce project setup (Prisma 7, Tailwind 4, Zod, ESLint, Vitest). Copy and adapt `lib/auth`, `lib/db`, `lib/storage`, `lib/mail`, `lib/rate-limit`, `lib/crypto`, settings, team (staff, roles, permissions grid), admin layout and navigation, profile, audit log. Branches and the academy settings page. Seed: Owner admin, roles, one branch.
- [x] **Phase 2, sign-in and sessions:** email + password sign-in for **staff** on the web dashboard; phone OTP and password sign-in for **students**; phone-code sign-in for **parlour clients** (`/login`, `/login?as=client`). **My devices** in Admin → Profile and the portal (sign out one or everywhere else). Settings → **Sign-in** (student sign-in options, session length). Parlour **clients** table (early) with phone-code sign-in and a client home in the portal. Rate limits, audit events, clean-up in the 15-minute schedule. **The admin panel is never opened from the mobile app**; a separate staff app is paired from the dashboard later (Phase 14). *Moved to their phases:* staff phone OTP (when asked for), mobile app pairing (Phase 14), IP → city (`GEOIP_DB_PATH`).
- [x] **Phase 3, courses and timetable:** course categories, courses (syllabus, fee, GST, kit link, certificate rules), trainers, classrooms, holidays, batches with timetable and automatic class sessions, reschedule and cancel. Seed: 8 demo courses (bridal makeup, HD makeup, hairstyling, nail art, skin care, saree draping, self-makeup, pro makeup artist diploma) with batches.
- [x] **Phase 4, enquiries (CRM, manual part):** leads, website enquiry form (`/enquiry`), pipeline board and list, counsellor assignment (round robin, by branch or manual; away dates), follow-ups with today's list, tasks, notes and call log, duplicate check and merge, lost reasons with a "try again on" date. Settings → Enquiries for stages, sources, lost reasons and the form text. Seed: 120 demo leads, a second counsellor. Then completed: **CSV import** (column mapping, skip or update duplicates, up to 2,000 rows a file), **convert to admission**, **CRM reports** (funnel, by source / counsellor / course, lost reasons, first-response time, CSV export), the **bridal & events pipeline** (its own stages, event date, venue, quote and advance; public form at `/enquiry/bridal`), an **optional phone code on the enquiry form** (WhatsApp, MSG91 or console; off until switched on). *Later switched off:* the bridal & events pipeline and `/enquiry/bridal` are gone from the site; Enquiries is for courses only and booking requests come in through `/book` into Bookings (the pipeline code stays behind `BRIDAL_PIPELINE_ON` in `src/modules/crm/labels.ts`, off). The demo bridal enquiries are no longer seeded.
- [x] **Phase 5, admissions and students:** admission form (from a lead or walk-in) with fee plan, kit and a discount within the role's limit, admission number per branch and financial year; **photo and ID proof** (only the last 4 kept, shown masked); **documents checklist** from Settings → Admissions (uploaded or "to collect", verify, private files for staff only); **consent** (terms and refund policy in full, signature on screen or on paper, terms version recorded); students list with status and "documents to collect" filters; **student profile** with Overview, Documents, Timeline and Portal & ID card tabs; **status changes** (on hold with return date, completed, dropped with reason, alumni; enrolments follow, sessions end); **batch transfer** within the same course; **admission slip** (A4 / A5, with timetable and fee due dates); **ID card** (credit-card size, front and back, reissue revokes the old card); student **portal sign-in by phone + code** (password kept as a fallback), ID card in the portal, sign out. Seed: 16 demo students from the admitted enquiries. *Moved to later phases:* receipt and first payment (Phase 6), upgrade with fee difference and make-up classes (Phase 6 / 7), bulk ID card printing and the remaining list filters (fee status, attendance) once fees and attendance exist, draft admissions.
- [x] **Phase 6, fees and payments:** a **fee plan with instalments** per enrolment, made from the frozen fee terms at admission (existing enrolments were backfilled by the migration); **first payment at admission** with its receipt; **discounts above the role's limit wait for approval** (the admission is a draft that takes no seat; the approver can give the amount asked, less, or none); **collect fee** screen (search by name, phone or admission number), allocation to the oldest instalment first or chosen by hand, **overpayment kept as credit** and usable as a payment mode; **receipts** numbered per branch and financial year (`MAIN/R/26-27/00042`) with the GST break-up (CGST + SGST, or IGST for another state), balance left, next due date and a **verification link** (`/verify/receipt/<code>`); **void** with a reason (number kept, marked VOID); **refunds** with their own numbered note, from fees paid or from credit, with the refund policy shown; **late fee** (none / once / per day with a cap, never for students on hold, waivable with a reason); **dues list** with ageing and a WhatsApp reminder per row; **payments list** with totals per mode and CSV export; **cash book and day close** (the desk counts, the accountant confirms, differences logged); **Razorpay payment links** from the fee page, the portal's **Pay now** and reminders, recorded by the return URL or the **webhook** (`/api/webhooks/razorpay`); receipts by email / WhatsApp; **course upgrade** with the fee difference as a new instalment; transfers and upgrades recorded in `enrolment_changes`; **fee page in the student portal**; Fees tab on the student profile, fee column and "fees overdue" filter on the students list. Settings → Fees. Seed: fee plans and 10 demo payments. Like the slip and ID card, receipts and refund notes are print pages (print or save as PDF), not generated PDF files. *Moved to later phases:* custom plans typed by the desk, referral rewards, Razorpay refunds through the API (refund in the Razorpay dashboard, then record it), bulk reminders from the dues list, the dashboard's fee widgets (Phase 12).
- [x] **Phase 7, attendance:** a register screen for each class session, manual marks with checks (enrolled, within the class window), leave requests (approve/decline, desk recording), attendance % and absent / low-attendance alerts when the register is closed. Unit tests for the rules in `tests/unit/attendance.test.ts`.
- [x] **Phase 8, assessments and certificates:** **assessment plan per course** (theory marks, or practical scored on a rubric; module, max, pass mark, weight) in the course editor; **marks grid per batch** (`/admin/batches/<id>/assessments`, phone friendly, absent, remarks, before/after photos) with the weighted % and **grade from the bands** in Settings → Certificates; **template designer** (A4 background, drag fields, font / size / colour / alignment, founder signature; trainer signature on the trainer profile); **eligibility** per course rule (attendance %, assessments passed, fees paid; online lessons once Phase 9 exists) shown with ticks on the batch list, the student's Certificates tab and the portal; **issue one or bulk for a batch** (eligible only; Owner / Manager can override with a reason, logged); numbered per branch and financial year (`MAIN/BMK/26-27/00012`) with the student, course and trainer frozen; **revoke** and **reissue** (new number linked to the old); printed / handed-over tracking; public **`/verify/<code>`** page (genuine, revoked or replaced) where the student views and saves the certificate; link sent by email / WhatsApp. Certificates are print pages (print or save as PDF), like receipts. Unit tests in `tests/unit/certificates.test.ts`.
- [x] **Phase 9, online learning:** **content builder** per course (sections and lessons: video, PDF, text, quiz, assignment, live class; free previews; drip by days after start or a fixed date; lessons in order or free); **video provider interface** (`VIDEO_PROVIDER`: **local** chunked uploads streamed by signed, session-bound range URLs, or **Bunny Stream** with tus upload from the browser, signed embeds and a status webhook); **course pages** with the curriculum, free preview lessons, rating and approved reviews, online price / MRP / GST / access period and Course JSON-LD; **online checkout** (`/checkout/<slug>`) with a phone code, **coupons** (percent or amount, limits, dates, per-phone use), GST inclusive or added (CGST + SGST or IGST), Razorpay payment link, and a free order fulfilled at once; payment creates the student, enrolment, fee plan and receipt (the receipt is the tax invoice) and moves a matching enquiry to Admitted, recorded by the return URL or the webhook, once only; **student portal → My courses** with the **lesson player** (moving watermark with name and phone, speed, keyboard keys, resume, 90% watched = complete, one video at a time), PDF and text lessons, live class join; **quizzes** (question bank, random draw, shuffle, time limit, attempts, pass mark, answers shown after); **practical assignments** (photo / video upload, rubric grading by the trainer, approve or redo, optional WhatsApp); **online certificates** issued by themselves when every required lesson is done (and the fee rule met), once only; **access expiry** (days or lifetime, extend, revoke), **device limit** (oldest sessions signed out), unusual-use flag; **reviews** at 50% with moderation; **orders** list with refunds inside the policy (days and % watched; Owner can override); WhatsApp welcome message. Settings → Online learning. Then completed: **timestamped notes** beside each lesson (tap the time to jump back), **announcements** to everyone, a course or a batch on the portal home and My courses, a **Continue learning** card on the portal home, **bundles** (several courses at one price, `/checkout/bundle/<slug>`, an enrolment, fee plan and certificate per course), **gift purchases** (the payer confirms their phone, the course goes to the learner's phone; the payer's browser is never signed in), **free mini-courses** as lead magnets (a ₹0 course shows Enrol free; signing up makes an enquiry at the first stage), a **tax invoice** per paid order in its own series (`MAIN/INV/26-27/00001`, CGST + SGST or IGST per line; print page for staff and in the portal), **refunds through the Razorpay API** from Online learning → Sales, **learning analytics** (sales by course with bundles shared out, completion funnel, the lesson where students stop, average watch % and time watched), **mark-up on submitted photos** (the trainer draws on the photo; the student sees it with the feedback), and **pausing online lessons while a classroom / hybrid student's fees are overdue** (Settings → Online learning, off by default). An online payment now pays only its own order's fee plans, never older dues of the same student. Seed: lessons and quizzes for the two online / hybrid demo courses, coupons `WELCOME10` and `DEMO100` (100% off, to try checkout without Razorpay), the free mini-course `/courses/free-everyday-makeup`, the bundle `/checkout/bundle/makeup-skin-starter` and a welcome announcement. Unit tests in `tests/unit/learning.test.ts`.
- ~~**Phase 10, inventory and operations**~~ **removed:** no beauty products are sold, so there are no items, stock, suppliers, purchases or desk sales. Phase numbers below are kept so references stay valid.
- ~~**Phase 11, Instagram and WhatsApp**~~ **removed:** no Instagram or Facebook, no WhatsApp inbox and no automations. WhatsApp only sends templates (phone codes, receipts, attendance alerts), already built in Phases 2, 6 and 7. Phase numbers below are kept so references stay valid.
- [x] **Phase 12, founder dashboard and reports (lean):** **expenses** (date, branch or whole academy, category, amount with the GST in it, paid by, paid to, bill number, bill photo or PDF kept private, notes; CSV export with GST columns), editable **categories**, **recurring expenses** (rent, salaries, software: an entry "to confirm" appears on the Expenses page from its day each month, made when the page opens, never twice; delete skips that month), **trainer payouts** per month worked out from each trainer's pay type (salary, per class, per hour, per batch ended, % of fees collected in their batches), approved with an optional change and note, written to expenses under "Trainer payouts" and undoable. **Founder dashboard** for roles with "Dashboard money": period (today, this week, this month, last month, this financial year, custom) and branch filters, tiles compared with the previous period (enquiries, admissions, conversion, fees collected, online sales, bookings sales, pending and overdue fees, expenses, profit), money collected chart by stream, overdue fees by age (0–30, 31–60, 61–90, 90+ days), batches starting in 30 days with seats filled, the most overdue students with a WhatsApp reminder. **Reports** (Business → Reports): revenue (by stream, payment mode, month; refunds), expenses and profit (by month, category and branch), course performance (admissions, average fee, discounts, revenue, trainer cost by pay rule, margin, seats filled), pending fees (ageing, coming due, 3-month forecast, students overdue) and GST summary (output and input); each with **CSV export** (logged in the audit log) and **Print / PDF**; links to the reports that live in their sections (enquiries, payments, dues, cash book, online learning, bookings bills). Seed: 3 recurring expenses and 6 months of everyday expenses. Unit tests in `tests/unit/insights.test.ts`. *Left out for now:* course mode filter, saved filter presets, accrual profit, ad spend per source, per-trainer and per-counsellor scorecards, attendance / completion / rating columns in course performance, sign-in and audit log reports.
- [x] **Phase 13, bookings (lean):** **services** (price, offer price, duration, photo), **appointments** by day with staff, clash check, cancel and no-show; **bills** from an appointment or walk-in with a discount within the role's limit, cash / UPI / card, printed in A5 or 80 mm (bill number `P-<id>`); **clients** with their history and an optional login password; the **Stylist** role sees only their own appointments; **regular-client login** with My appointments and My bills; staff shown on the website (**Meet our team** on `/services`, photo and bio from Team → Staff). Then added: **GST on bills** (optional), **packages**, **memberships**, **gift vouchers** and **client marketing** (Bookings → Packages and → Marketing; Settings → Bookings). Then changed: the admin area is renamed **Bookings** (`/admin/bookings`, old `/admin/parlour` links redirect); **website booking** at `/book` now has a calendar with set times (Settings → Bookings → Online booking) and saves a **Requested** appointment straight into Bookings, where staff confirm or decline it (it no longer goes through Enquiries). Seed: 11 services, 8 clients, a week of billed appointments, the next few days' bookings, 3 website requests waiting, and demo photos for courses, services, plans, the bundle and staff (`public/images/demo/`). Unit tests in `tests/unit/parlour.test.ts`.
- [x] **Phase 14, staff app API and AI assistant:** **staff app pairing** from Admin → Profile → Staff app (one-time code for 2 minutes; the app gets its own staff session, listed in My devices, signed in for 60 days after last use; the admin panel itself never opens in the app). **`/api/app/*`** for staff, trainers and stylists: me, today (classes, my follow-ups, appointments), founder dashboard numbers, class register (start, mark, all present, close), enquiries (list, quick add, details, stage, call with next follow-up, note), students (search, card with attendance and fee balance), **fee collection** with receipt, appointments (day view, website requests, book, confirm / decline / cancel / no-show), **bills** for an appointment or walk-in, and the notification bell; every call goes through the dashboard's own actions and role, branch and "own records" rules. **AI assistant** at `/mcp/academy` (copied from the E-Commerce project): OAuth 2.1 with PKCE and dynamic client registration for Claude and ChatGPT, approve on `/admin/oauth/authorize`, only roles with "AI assistant"; read-only tools (business summary, find enquiries, find students, student details, overdue fees, classes on a day, upcoming batches, appointments on a day); **Settings → AI assistant** with the connect guide and connected apps (disconnect). Unit tests in `tests/unit/staff-app.test.ts`. *Left out:* push notifications (no background service; the app polls the bell), marks grid and assignment grading in the app, selling packages and memberships in the app.
- [x] **Phase 15, tests and deployment:** **Playwright browser tests** (`npm run test:e2e`, `tests/e2e/`): staff sign-in (wrong and right password, signed-out redirect) and client sign-in, walk-in admission with the first payment to a printed receipt, online purchase with a 100% coupon to the first lesson in the portal, the attendance register (start, mark, mark the rest present, close), and a website booking confirmed by staff and billed. They run on their own database (`beautydesk_e2e`, reset and seeded with the demo academy each run; any database without "e2e" or "test" in its name is refused) and build into `.next-e2e` on port 3100. **GitHub Actions** runs the type check, lint and unit tests, then the browser tests against PostgreSQL 17, uploading the report when they fail. **PM2** config (`ecosystem.config.cjs`, one process, no worker) and **`docs/DEPLOYMENT.md`**: VPS setup (Node, PostgreSQL, nginx, HTTPS, PM2), releasing updates, Vercel for the demo, webhooks and connected apps, backups and a go-live checklist.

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

**Deploying:** see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). In short, `npm run build` builds without touching the database; run `npm run db:deploy` once (or on every release) before starting. `npm run build:deploy` does both in one step. Uploaded files live on local disk unless `UPLOAD_DIR` points at a mounted volume — a serverless host such as Vercel loses them between deploys, so use a persistent volume or object storage for a real academy. Behind a proxy set `TRUSTED_PROXY_HOPS` to the number of proxies you run.

**Switching channels off:** set `MAIL_ENABLED=false`, `WHATSAPP_ENABLED=false` or `SMS_ENABLED=false` in `.env` to stop that channel completely (blank or `true` leaves it on; it still needs its keys to send). Everything else keeps working.

### No background tasks

The app runs **no background or scheduled tasks**: no cron, no queue, no worker. Nothing needs to be added to the server's crontab. Everything happens at the moment someone acts:

- Closing a register marks the absent, sends the absent message and raises the low-attendance and absence-run alerts.
- Making a new phone code deletes codes older than a day.
- Starting an online checkout cancels unpaid checkouts older than an hour.
- A student sign-in checks for many IP addresses in a day and flags the account.
- Razorpay's webhook marks paid, cancelled and expired payment links; Bunny's webhook (and opening the lesson) updates video status.

Not done, because they would need a timer: automatic late fees, scheduled fee reminders (send one from the dues list), learning nudges, the counsellors' morning list (the Follow-ups page shows what's due), registers closing by themselves, and the daily WhatsApp summary.

### Online fee payments (Razorpay)

Put `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `.env` (test keys first). Payment links then appear on the student's Fees tab and the portal shows **Pay now**. In the Razorpay dashboard add the webhook `{APP_URL}/api/webhooks/razorpay` with the events `payment_link.paid`, `payment_link.cancelled` and `payment_link.expired`, and put its secret in `RAZORPAY_WEBHOOK_SECRET`. The student's return from Razorpay records the payment too, so the webhook is the safety net for a closed tab.

### Demo mode

With `DEMO_MODE=true` in `.env` (after `npm run db:seed:demo`), the staff sign-in page shows a clearly marked **Demo version** panel listing one account per role with a one-click **Sign in**, and the admin panel shows a **Demo version** bar with **Switch role**. Demo accounts are locked: their email, password and access can't be changed. In production demo mode is refused unless `ALLOW_DEMO=true` as well, so a stray `DEMO_MODE` can't expose a live academy.

| Role | Email | Password |
|---|---|---|
| Owner | `DEMO_ADMIN_EMAIL` (only shown when set) | `DEMO_ADMIN_PASSWORD` from `.env` |
| Manager, Counsellor, Front desk, Accountant, Trainer, Receptionist, Stylist | `manager@`, `counsellor@`, `desk@`, `accounts@`, `trainer@`, `reception@`, `stylist@example.com` | `demo12345` |
| Booking client (website, `/login?as=client`) | phone `9000000101` (shown on the login page in demo mode) | `demo12345` |

**Leave `DEMO_MODE` and `ALLOW_DEMO` blank for a real academy.** Nothing about the demo is shown then, and the demo seed should not be run. The demo Owner uses only `DEMO_ADMIN_*`, never the real `ADMIN_*` credentials.

---

## Open decisions

These change the design. The docs assume the **default** in brackets until decided.

1. ~~**Logins:**~~ **Decided: three logins**: Staff (admin panel, one login with roles), Student (portal) and Client (parlour customers, portal). Parents don't sign in; they get WhatsApp alerts.
2. **Multiple branches:** how many on day one? (Built for many, seeded with one.)
3. **Native app for students,** or the installable web portal only? (Web portal only. The Expo app is for staff and trainers.)
4. **Video hosting:** Bunny Stream account, or self-hosted? (Bunny Stream.)
5. **GST:** is the academy GST-registered, and do all courses carry 18%? (Configurable per course; off by default.)
6. **OTP channel:** WhatsApp authentication template, SMS (MSG91), or both? (WhatsApp first, SMS fallback.)
7. **Placement and alumni:** job board, beauty business tie-ups? (Not in this plan; alumni is only a student status. Alumni can be hired as parlour stylists.)
8. **Bookings:** does each academy branch take bookings, and do booking clients need their own app? (A per-branch "Takes bookings" switch; clients use the same web portal as students.)
