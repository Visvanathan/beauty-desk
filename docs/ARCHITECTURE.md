# Architecture

How BeautyDesk is built. It follows **the E-Commerce project** (`../E-Commerce`) closely: same stack, same folder layout, same patterns. When in doubt, do it the way the E-Commerce project does it.

**Contents**
1. [Tech stack](#1-tech-stack)
2. [Principles](#2-principles)
3. [Project structure](#3-project-structure)
4. [What is reused from the E-Commerce project](#4-what-is-reused-from-the-e-commerce-project)
5. [Users and sign-in](#5-users-and-sign-in)
6. [Roles and permissions](#6-roles-and-permissions)
7. [Branches](#7-branches)
8. [Money, numbering and GST](#8-money-numbering-and-gst)
9. [Files and storage](#9-files-and-storage)
10. [Notifications](#10-notifications)
11. [Background jobs](#11-background-jobs)
12. [Integrations](#12-integrations)
13. [Feature switches and settings](#13-feature-switches-and-settings)
14. [Audit log](#14-audit-log)
15. [Environment variables](#15-environment-variables)
16. [Hosting](#16-hosting)
17. [Coding conventions](#17-coding-conventions)

---

## 1. Tech stack

Versions match the E-Commerce project's `package.json`.

| Part | Package | Version |
|---|---|---|
| Framework | `next` | 16.4.x (App Router, Turbopack, `authInterrupts` on) |
| UI | `react`, `react-dom` | 19.3.x |
| Language | `typescript` | 5 |
| Styling | `tailwindcss`, `@tailwindcss/turbopack` | 4.3.x |
| Icons | `@heroicons/react` | 2 |
| Database | PostgreSQL 17, `prisma`, `@prisma/client`, `@prisma/adapter-pg`, `pg` | Prisma 7.10.x |
| Validation | `zod` | 4 |
| Passwords and PINs | `bcryptjs` | 3 |
| QR make | `qrcode` | 1.5 |
| QR scan (new) | `@zxing/browser` | latest |
| PDFs | `@react-pdf/renderer` | 4 |
| Email | `nodemailer` | 10 |
| Jobs | `bullmq`, `ioredis` | 6 |
| Charts | `recharts` | latest |
| AI assistant | `@modelcontextprotocol/sdk` | 1.x |
| Running TS scripts | `tsx` | 4 |
| Tests | `vitest`, `@playwright/test` | 4, 1.65 |
| Node.js | | 22 LTS |

New compared with the E-Commerce project: `@zxing/browser` (camera scanning), `recharts` if not already installed, and a video provider client (plain `fetch` to the Bunny Stream API, no SDK).

> **Next.js 16 note.** As in the E-Commerce project's `AGENTS.md`, this Next.js version differs from older docs. Read the guides in `node_modules/next/dist/docs/` before writing code, and heed deprecation notices. `next dev` writes that `AGENTS.md` block itself.

---

## 2. Principles

1. **One installation per academy.** Own folder, `.env`, database, domain. No multi-tenant code.
2. **Modular monolith.** One Next.js app. Each business area is a folder in `src/modules` with its own actions, queries and rules. Modules call each other through exported functions, never by reaching into each other's tables directly from pages.
3. **Server first.** Server Components for pages, Server Actions for forms, Route Handlers only for webhooks, polling, the mobile API, file downloads and MCP.
4. **Plain business rules in plain functions**, separate from database calls, so Vitest can test them without a database (fee schedules, attendance %, certificate eligibility, QR states, stock levels).
5. **Generic, not one academy.** Names, branding, courses, fees, rules and messages live in Settings and tables. Demo data is dummy data.
6. **Every staff action has a name on it.** Shared logins are what QR login exists to stop.
7. **Simple English everywhere** in the UI and docs, as in the E-Commerce project.

---

## 3. Project structure

```
src/
├── app/
│   ├── (site)/                 public website (catalogue, course pages, checkout, enquiry, gallery, contact, policies)
│   ├── e/[slug]/               enquiry poster landing
│   ├── verify/                 certificate and receipt verification
│   ├── q/[code]/               QR landing route (see QR-LOGIN.md)
│   ├── login/                  student sign-in
│   ├── portal/                 student portal (PWA)
│   ├── kiosk/                  kiosk screens
│   ├── admin/
│   │   ├── (auth)/             staff sign-in, forgot password
│   │   └── (panel)/            dashboard, enquiries, admissions, students, courses, batches, timetable,
│   │                           attendance, fees, certificates, learning, parlour, inventory, purchases, expenses,
│   │                           reports, instagram, whatsapp, settings, team
│   ├── api/
│   │   ├── qr/                 QR sign-in status and hand-over
│   │   ├── app/                mobile app API (bearer tokens)
│   │   ├── video/              signed playback URLs, progress beacons
│   │   └── webhooks/           razorpay, meta/{instagram,facebook,whatsapp,leadgen}, video
│   ├── uploads/                public file route (as the E-Commerce project)
│   ├── files/                  private file route (permission checked)
│   ├── mcp/                    AI assistant
│   ├── manifest.ts             PWA manifest for the student portal
│   ├── robots.ts, sitemap.ts
├── modules/                    see the table below
├── components/
│   ├── ui.tsx                  shared component set (copied)
│   ├── admin/                  admin shell, tables, filters, board view
│   ├── portal/                 student portal shell
│   └── qr/                     QR display and scanner
├── lib/                        db, auth, storage, mail, crypto, rate-limit, search, money, dates, i18n
├── worker/                     BullMQ worker, schedules and tasks
└── proxy.ts                    request proxy (Next.js 16 replacement for middleware), as the E-Commerce project
```

### Modules

| Module | Owns |
|---|---|
| `auth` | Staff and student sign-in, OTP, sessions, devices (on top of `lib/auth`) |
| `qr` | Every QR flow ([QR-LOGIN.md](QR-LOGIN.md)) |
| `team` | Staff, roles, permissions |
| `settings` | Key-value settings, feature switches, branding |
| `branches` | Branches, classrooms, holidays |
| `courses` | Categories, courses, syllabus, fee templates, certificate rules |
| `trainers` | Trainer profiles, skills, pay rules, payouts |
| `batches` | Batches, timetable, class sessions, rescheduling |
| `crm` | Leads, sources, pipeline, follow-ups, call logs, assignment, posters |
| `admissions` | Admission form, documents, consent, conversion from leads |
| `students` | Profiles, enrolments, status, transfers, timeline, ID cards |
| `attendance` | Marks, leave, staff check-in, percentages, alerts |
| `fees` | Fee plans, instalments, discounts, payments, receipts, refunds, late fees |
| `payments` | Razorpay (copied), payment links, webhook |
| `assessments` | Marks, grades, work photos |
| `certificates` | Templates, eligibility, numbering, PDFs, verification |
| `learning` | Online course content, enrolment access, progress, drip, reviews |
| `video` | Video provider interface and drivers |
| `quizzes`, `assignments` | Quizzes and practical assignments |
| `storefront` | Public site, catalogue, online checkout |
| `coupons` | Coupons (copied, adapted to courses) |
| `social` | Instagram and Facebook (copied) |
| `whatsapp` | Broadcasts (copied) + new two-way inbox |
| `inventory` | Items, kits, stock, movements, counts, issue |
| `purchases` | Suppliers, purchase orders, receiving, bills, supplier payments |
| `parlour` | Services menu, stations, appointments, free-slot finder, online booking, POS bills, bridal bookings, student clinic ([06-parlour-salon.md](modules/06-parlour-salon.md)) |
| `clients` | Parlour clients, beauty profiles, patch tests, photos, feedback |
| `packages` | Packages, memberships, wallet, gift vouchers, loyalty points |
| `commissions` | Stylist commission rules, targets, payouts |
| `expenses` | Expense categories and entries |
| `insights`, `reports` | Dashboard numbers and reports |
| `notifications` | Email templates, WhatsApp templates, push, the bell |
| `mobile` | Mobile app API helpers (copied, adapted) |
| `ai` | MCP server (copied, new tools) |
| `audit` | Audit log writer and viewer |

---

## 4. What is reused from the E-Commerce project

Copy the file, then rename `Admin` → `Staff` and `Customer` → `Student` where they appear.

| E-Commerce project | Use here | Change |
|---|---|---|
| `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.mts`, `playwright.config.ts`, `prisma.config.ts` | Copy | None, or names only |
| `src/lib/db.ts`, `db-config.ts` | Copy | — |
| `src/lib/auth/tokens.ts` | Copy | — |
| `src/lib/auth/session.ts` | Adapt | Kinds `STAFF` / `STUDENT`; `method`, `trusted`, `kioskId`, `lastSeenAt`; cookies `bd_staff`, `bd_student` |
| `src/lib/crypto.ts`, `rate-limit.ts`, `search.ts`, `storage.ts`, `mail.ts` | Copy | — |
| `src/components/ui.tsx`, `form-status.tsx`, `delete-button.tsx`, `image-input.tsx`, `brand-style.tsx`, `wordmark.tsx` | Copy | — |
| `src/app/admin/(panel)/admin-shell.tsx`, `nav.ts`, layout | Adapt | New navigation |
| `src/modules/team` | Adapt | New permission sections; trainer link |
| `src/modules/settings` | Adapt | Academy settings groups |
| `src/modules/payments/razorpay.ts` | Copy | Used for course checkout and fee payment links |
| `src/modules/coupons` | Adapt | Apply to courses, not products |
| `src/modules/invoices` | Adapt | Becomes fee receipts and tax invoices |
| `src/modules/notifications` | Adapt | New templates; WhatsApp as a channel |
| `src/modules/social` | Copy | Hook new conversations into `crm` |
| `src/modules/whatsapp` | Copy + extend | Add two-way inbox and lead creation |
| `src/modules/newsletter` | Optional | Leads and students replace most of it |
| `src/modules/mobile` | Adapt | Staff app endpoints for the academy |
| `src/modules/ai` | Adapt | Academy tools |
| `src/modules/insights` | Rewrite | Academy numbers |
| `src/worker/*` | Adapt | New schedules |
| `OtpCode`, `ApiToken`, `MobilePairingCode`, `DeviceToken`, `AdminNotification`, `Setting`, `Role`, social and WhatsApp tables | Copy into the schema | Rename relations to `Staff` |
| `ecosystem.config.cjs`, `docs/DEPLOYMENT.md`, `.github/workflows/test.yml` | Adapt | `ACADEMY` instead of `SHOP` |

Not used: cart, checkout for physical goods, shipping and courier, orders, quotes, product catalog (replaced by courses and inventory), proof approval.

---

## 5. Users and sign-in

**Three logins**, each with its own cookie and session length (as the E-Commerce project keeps admins and customers apart):

| Kind | Table | Where | Main sign-in | Fallback |
|---|---|---|---|---|
| **Staff** (Owner, managers, counsellors, desk, accountants, trainers, store keepers) | `Staff` | `/admin`, staff app | QR (with number match) | Email + password; phone OTP if switched on |
| **Student** (offline, online and hybrid) | `Student` | `/portal`, kiosk | QR, welcome QR | Phone OTP; ID card + PIN on kiosks |
| **Client** (parlour customers) | `Client` | `/portal` (client menus), `/book` | Phone OTP | QR from a signed-in phone |

- A **trainer** is a `Staff` member with a `Trainer` profile linked (pay rules, skills, timetable). They use the admin panel with the Trainer role, which only shows their own classes.
- A **lead** is not a user. When a lead is admitted or buys online, a `Student` is created and linked back to the lead.
- **Online buyers** become students at checkout (phone OTP confirms the number). Same table, `type = ONLINE`.
- **Guardians** are stored on the student and get WhatsApp alerts. They don't sign in (decided).
- A person who is both a student and a parlour client has two records linked by phone number. The portal signs them in as whichever they choose and offers a switch.
- **Not separate logins:** the staff mobile app (same staff account, paired by QR), kiosks (a registered device; students still sign in as themselves) and the AI assistant (the Owner's staff login).

Full sign-in details: [QR-LOGIN.md](QR-LOGIN.md).

Page protection follows the E-Commerce project: `currentStaff()` / `currentStudent()` cached per request; `requirePermission("fees.edit")` calls `forbidden()` when the role lacks it; `unauthorized()` sends the person to sign in.

---

## 6. Roles and permissions

Same model as the E-Commerce project: `Role.isOwner` passes every check; other roles list `"section.ability"` strings. Abilities are `view`, `edit`, `delete`, plus a few special ones below.

### Sections

| Section | Special abilities |
|---|---|
| `dashboard` | `dashboard.finance` (see money widgets) |
| `enquiries` | `enquiries.all` (see every lead, not only own), `enquiries.assign` |
| `admissions` | |
| `students` | `students.export` |
| `courses` | |
| `batches` | |
| `attendance` | `attendance.override` (change a closed register) |
| `fees` | `fees.discount` (give discounts above the role's limit), `fees.refund`, `fees.void` |
| `certificates` | `certificates.issue`, `certificates.revoke` |
| `learning` | |
| `inventory` | `inventory.adjust` |
| `purchases` | |
| `parlour` | `parlour.billing`, `parlour.refund`, `parlour.all_stylists` (see every stylist's calendar and sales) |
| `clients` | `clients.export` |
| `expenses` | |
| `reports` | |
| `instagram` | |
| `whatsapp` | `whatsapp.broadcast` |
| `settings` | |
| `team` | |
| `ai` | |

**Scope:** each staff member has one or more branches. Lists only show rows from their branches unless their role has **All branches**.

**Discount limit:** each role has a maximum discount % it can give without approval. Above it, the discount goes to the Owner or Manager for approval.

### Built-in roles

| Role | Can do |
|---|---|
| **Owner** | Everything. Only Owners create Owners. |
| **Manager** | Everything except team, settings and owner-only finance |
| **Counsellor** | Own enquiries, follow-ups, admissions, view courses and batches, collect fees |
| **Front desk** | Enquiries, admissions, students, attendance, fee collection, kit issue, ID cards |
| **Accountant** | Fees, receipts, refunds, expenses, purchases bills, finance reports |
| **Trainer** | Own batches: timetable, attendance, assessments, assignment grading, own payouts |
| **Store keeper** | Inventory, purchases (receive), kit issue |
| **Receptionist** | Parlour calendar, bookings, walk-ins, clients, billing, packages and vouchers |
| **Stylist** | Own appointments, client notes and allergies, own sales and commission |

---

## 7. Branches

- Every academy has at least one branch (seeded).
- Belongs to a branch: batches, classrooms, kiosks, stock, receipt series, expenses, staff (many-to-many), leads (optional, the branch they asked about).
- Courses are shared across branches; a course can be switched off for a branch.
- Reports filter by branch or show all.
- One branch: the branch picker is hidden everywhere.

---

## 8. Money, numbering and GST

- **Money** is `Decimal(10,2)` in rupees, as in the E-Commerce project. A `lib/money.ts` helper formats ₹ with Indian grouping (₹1,25,000).
- **Numbers** come from a `Counter` table, one row per series, incremented inside the same transaction as the record:

| Series | Default format | Example |
|---|---|---|
| Admission | `{BRANCH}-{YY}{NNNN}` | `CHN-260142` |
| Fee receipt | `{BRANCH}/R/{FY}/{NNNNN}` | `CHN/R/26-27/00318` |
| Tax invoice (online sales) | `INV/{FY}/{NNNNN}` | `INV/26-27/00044` |
| Certificate | `{COURSE}/{YYYY}/{NNNN}` | `BMK/2026/0217` |
| Purchase order | `PO/{FY}/{NNNN}` | |
| Refund | `RF/{FY}/{NNNN}` | |

Formats are editable in Settings. Financial year starts in April.
- **GST** is a per-course setting (off, or a rate such as 18%) with "price includes GST" or "plus GST". The academy's GSTIN and state are in Settings. Receipts show CGST + SGST or IGST by the student's state.
- **Receipts are never edited.** A wrong receipt is voided (with a reason, needs `fees.void`) and a new one is made. Refunds are separate rows.

---

## 9. Files and storage

Local disk under `storage/`, as the E-Commerce project:
- `storage/uploads/` → public files served by `/uploads/...` (course images, gallery, trainer photos, logo)
- `storage/private/` → served only by `/files/...` after a permission check: student photos, ID proofs, documents, consent forms, receipts, certificates, assignment uploads, supplier bills, expense bills
- Recorded lessons are **not** stored here in production; they go to the video provider ([02-online-learning.md](modules/02-online-learning.md#4-recorded-lessons-and-video))

Upload rules: images are resized to a maximum width and stripped of location data; size limits per kind; allowed types listed per field.

---

## 10. Notifications

Channels: **WhatsApp** (Cloud API templates), **email** (SMTP), **push** (FCM to the staff app), **bell** (admin top bar). Each event × channel can be switched on or off in Settings → Notifications.

| Event | Student / guardian | Staff |
|---|---|---|
| New enquiry | Auto-reply (WhatsApp / Instagram) | Push + bell to assigned counsellor |
| Follow-up due / overdue | — | Push + bell, morning list |
| Visit / demo booked | WhatsApp reminder the day before | Bell |
| Admission done | WhatsApp welcome + welcome QR link, email | Bell to Owner |
| Fee due in 3 days / today / overdue | WhatsApp, email | Daily list to Accountant |
| Payment received | WhatsApp + receipt PDF | Bell |
| Class tomorrow / class rescheduled / cancelled | WhatsApp | Trainer push |
| Absent | WhatsApp to student (and guardian if set) | — |
| Leave request | — | Trainer push |
| Assignment graded | WhatsApp, portal | — |
| Certificate ready | WhatsApp + PDF, email | — |
| Online purchase | WhatsApp, email with invoice | Bell |
| Low stock / expiry soon | — | Store keeper push, daily |
| QR "This wasn't me" | — | Owner push |
| Appointment booked / day before / 2 hours before | Client: WhatsApp with confirm / reschedule | Stylist push |
| Bill closed | Client: WhatsApp invoice, feedback request 2 hours later | — |
| Low rating (1–3) | — | Manager push |
| Rebook due, birthday, win-back, package expiring | Client: WhatsApp offer | — |
| Daily summary | — | Owner WhatsApp at 9 pm |

WhatsApp templates (utility category) are listed in Settings with their Meta approval status, as in the E-Commerce project's template sync.

---

## 11. Background jobs

`npm run worker`, as in the E-Commerce project. With `REDIS_URL` the website queues work for the worker (BullMQ); without Redis the website sends right after the response and the worker runs schedules on timers. `npm run worker -- --once` runs every schedule once.

| Job | When |
|---|---|
| Expire QR requests, welcome codes, OTPs, pairing codes | every 15 min (delete after 1 day) |
| Close open attendance registers and mark absentees | every 10 min |
| Class reminders for tomorrow | daily 6 pm |
| Absent alerts | after each register closes |
| Fee reminders (due in 3 days, today, overdue 3 / 7 / 15 days) | daily 10 am |
| Late fees added | daily 1 am |
| Follow-up morning list and overdue alerts | daily 9 am, hourly check |
| Make class sessions for the next 30 days from timetables | daily |
| Online access expiry and drip unlock notices | daily |
| Cancel unpaid online checkouts | every 10 min |
| Low stock and expiry alerts | daily 8 am |
| Appointment reminders (day before, 2 hours before) | hourly |
| Mark unattended appointments as no-show | every 30 min |
| Rebooking, birthday, anniversary, win-back and package expiry messages | daily 11 am |
| Package, membership, wallet, voucher and points expiry | daily 1 am |
| Founder daily summary | daily 9 pm |
| Instagram / Facebook post sync, Meta token refresh | hourly / daily (copied) |
| WhatsApp campaign tick, template and spend sync | every minute / daily (copied) |
| Video processing status poll (if webhook missed) | every 5 min while any video is processing |
| Emails, WhatsApp messages, push, PDFs, CSV imports | queued |

---

## 12. Integrations

| Service | Used for | Interface |
|---|---|---|
| **Razorpay** | Online course checkout, fee payment links, webhook | `modules/payments/razorpay.ts` (copied) |
| **WhatsApp Cloud API** | OTP (authentication template), reminders, receipts, certificates, broadcasts, two-way inbox | `modules/whatsapp` |
| **Instagram / Facebook (Meta Graph)** | DM and comment enquiries, automations; Facebook lead ads | `modules/social` + new `leadgen` webhook |
| **SMS (MSG91)** | OTP fallback | `OtpSender` interface: `whatsapp`, `msg91`, `console` |
| **Bunny Stream** | Recorded lessons (HLS, signed URLs, webhook on encode) | `VideoProvider` interface: `bunny`, `local` |
| **SMTP** | Emails | `lib/mail.ts` |
| **FCM** | Staff app push | copied |
| **Zoom / Google Meet** | Live class links (stored links only, no API in v1) | — |
| **IP → city** (optional) | Place shown on the QR approve screen | `GEOIP_DB_PATH` to a local MaxMind GeoLite2 file; blank = no city shown |

Every external call goes through a small interface with a `demo` / `console` driver so the demo seed works without real accounts, as the E-Commerce project does with `demo-token`.

---

## 13. Feature switches and settings

Settings are rows in the `settings` key-value table (copied). Groups in Admin → Settings:

- **General:** academy name, tagline, logo, colours, contact numbers, WhatsApp, email, address and map, GSTIN, social links, second language
- **Branches and classrooms**
- **Sign-in & QR** and **Attendance** ([QR-LOGIN.md § Settings](QR-LOGIN.md#15-settings))
- **Admissions:** form fields on/off and required, documents list, consent text, admission number format
- **Fees:** payment modes, receipt formats, late fee rule, reminder schedule, discount reasons
- **Certificates:** templates, number format
- **Online learning:** device limit, default access days, watermark, video provider
- **Enquiries:** sources, stages, lost reasons, auto-assign rule, auto-reply text
- **Inventory:** units, item categories, expiry warning days
- **Parlour:** booking rules, deposits, cancellation window, reminders, invoice format, thermal printer, loyalty, rebooking and win-back offers
- **Notifications:** event × channel grid
- **Mobile app**, **Kiosks**, **AI assistant**

**Feature switches** (hide whole areas): Academy (courses, admissions, attendance, fees), Online learning, Parlour, Inventory, Instagram & Facebook, WhatsApp, AI assistant, Multiple branches, Second language, Kiosks, Assessments.

---

## 14. Audit log

`AuditLog` table: who (staff or student), what action, which record, before/after values for changed fields, IP, time.

Always logged: fee plan changes, discounts, payments, voids, refunds, attendance changes after closing, certificate issue and revoke, stock adjustments, student status changes, role and permission changes, staff activation, settings changes, every QR and sign-in security event, data exports.

Shown in Team → Audit log with filters, and on each record's timeline.

---

## 15. Environment variables

`.env.example` (to be created in Phase 1):

```dotenv
APP_URL=http://localhost:3000
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/beautydesk?schema=public"
REDIS_URL="redis://localhost:6379"
# Long random string: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
AUTH_SECRET=

# First Owner (used by the seed only). Blank password = a random one is printed by the seed.
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=
DEMO_ADMIN_EMAIL=
DEMO_ADMIN_PASSWORD=

# Mail (SMTP). Blank = printed to the console in development.
MAIL_HOST=
MAIL_PORT=587
MAIL_USER=
MAIL_PASSWORD=
MAIL_FROM=

# OTP: whatsapp | msg91 | console (console prints codes; development only)
OTP_DRIVER=console
MSG91_AUTH_KEY=
MSG91_TEMPLATE_ID=
MSG91_SENDER_ID=

# QR
# Show the /q/... link under each QR (development only)
QR_DEV_SHOW_LINK=
# Optional MaxMind GeoLite2-City.mmdb for the city on the approve screen
GEOIP_DB_PATH=

# Razorpay
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=

# Video: bunny | local
VIDEO_DRIVER=local
BUNNY_STREAM_LIBRARY_ID=
BUNNY_STREAM_API_KEY=
BUNNY_STREAM_CDN_HOST=
BUNNY_STREAM_TOKEN_KEY=
BUNNY_WEBHOOK_SECRET=

# Instagram / Facebook (copied from the E-Commerce project)
INSTAGRAM_ACCOUNT_ID=
INSTAGRAM_ACCESS_TOKEN=
INSTAGRAM_APP_SECRET=
META_WEBHOOK_VERIFY_TOKEN=
FACEBOOK_PAGE_ID=
FACEBOOK_PAGE_ACCESS_TOKEN=
FACEBOOK_APP_SECRET=

# WhatsApp Cloud API (copied from the E-Commerce project)
WHATSAPP_WABA_ID=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_APP_SECRET=

# Push notifications (Firebase service account JSON path)
FCM_CREDENTIALS_PATH=

# Staff app deep-link scheme for QR pairing: <scheme>://pair?code=...
ACADEMY_APP_SCHEME=beautydesk

# AI assistant: extra allowed OAuth redirect origins, comma separated
AI_ASSISTANT_REDIRECT_ORIGINS=
```

> Never copy one academy's `.env` to another installation.

---

## 16. Hosting

Same as the E-Commerce project ([../E-Commerce/docs/DEPLOYMENT.md](../../E-Commerce/docs/DEPLOYMENT.md)):
- Ubuntu 24.04 VPS, Node 22, PostgreSQL 17, Redis, nginx, Let's Encrypt
- PM2 with `ecosystem.config.cjs`: `<academy>-web` and `<academy>-worker`
- HTTPS is **required**: phone cameras and the in-browser scanner need it, and session cookies are `Secure`
- nginx: `client_max_body_size 50m` for assignment videos and documents
- Daily `pg_dump` and a copy of `storage/private`
- Vercel only for a public demo (no worker, files lost on deploy)

`docs/DEPLOYMENT.md` for the academy is written in Phase 15.

---

## 17. Coding conventions

Taken from the E-Commerce project:
- One Zod schema per form, shared by the Server Action and the mobile API
- Server Actions return `{ ok: true }` or `{ ok: false, error, fieldErrors }`, shown by `form-status.tsx`
- Every action starts with the permission check
- Text searches use `like()` from `src/lib/search.ts` (PostgreSQL is case-sensitive)
- Lists are paginated on the server, with filters in the URL
- Dates are stored in UTC and shown in the academy's time zone (`Asia/Kolkata` by default, in Settings)
- Prisma client is generated into `src/generated/prisma`
- No secrets in code; demo values only in the seed
- Tests: business rules in `tests/unit` with the database stubbed (`tests/support/db-stub.ts`), flows in `tests/e2e`
