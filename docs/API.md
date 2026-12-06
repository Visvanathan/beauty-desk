# Routes and API

Every URL the app serves. Pages use Server Components and Server Actions; JSON endpoints exist only where something outside a page form calls them (polling, mobile app, webhooks, video, files, MCP).

---

## 1. Public website

| Route | Page |
|---|---|
| `/` | Home |
| `/courses`, `/courses/category/[slug]` | Catalogue |
| `/courses/[slug]` | Course page (curriculum, preview lessons, batches, reviews, buy / book / enquire) |
| `/checkout/[courseSlug]` | Online checkout (phone OTP, coupon, Razorpay) |
| `/checkout/thank-you/[orderId]` | After payment |
| `/admission` | Online admission form for offline courses |
| `/enquiry` | Course enquiry form (booking requests use `/book`) |
| `/trainers`, `/gallery`, `/about`, `/contact` | |
| `/policies/[slug]` | Privacy, terms, refund, data deletion |
| `/services` | Services with prices and photos (each card books that service), Meet our team. Only when Bookings is on. |
| `/book`, `/book?service=[id]` | Booking request: service, calendar day, offered time. Saved as a Requested appointment in Bookings. |
| `/book/[appointmentId]`, `/feedback/[code]`, `/voucher/[code]` | Not built: manage a booking, feedback after a visit, gift voucher page |
| `/verify`, `/verify/[code]` | Certificate verification (search + result) |
| `/verify/receipt/[code]` | Receipt verification |
| `/lang/[locale]` | Language switch (copied) |
| `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest` | |

## 2. Sign-in

| Route | Method | Purpose |
|---|---|---|
| `/login` | page | Student sign-in: phone OTP or password |
| `/login?as=client` | page | Booking client sign-in: phone + password (set by staff), or phone code when SMS / WhatsApp is set up |
| `/admin/login` | page | Staff sign-in: email + password (+ OTP if on) |
| `/admin/forgot-password`, `/admin/reset-password` | page | Copied |

Server Actions (not URLs): `studentLogin`, `sendLoginCode`, `verifyLoginCode`, `sendOtp`, `verifyOtp`, `signOutDevice`, `signOutEverywhere`.

Rate limits (copied `rate-limit.ts`): `sendOtp` 3 per 10 minutes per phone and 10 per hour per IP; `verifyOtp` 5 tries per code; student password sign-in 10 tries per 10 minutes.

## 3. Student portal

`/portal/*`, needs a student session.

| Route | Page |
|---|---|
| `/portal` | Dashboard |
| `/portal/courses`, `/portal/courses/[id]` | My courses, course overview |
| `/portal/learn/[lessonId]` | Lesson player |
| `/portal/quizzes/[id]`, `/portal/assignments/[id]` | Take quiz, submit assignment |
| `/portal/timetable`, `/portal/attendance`, `/portal/leave` | |
| `/portal/fees`, `/portal/fees/pay/[instalmentId]` | Fees and Pay now |
| `/portal/certificates`, `/portal/id-card` | |
| `/portal/profile`, `/portal/devices`, `/portal/refer` | |

## 4. Admin panel

`/admin/*`, needs a staff session; each page checks its permission.

| Area | Routes |
|---|---|
| Home | `/admin` (dashboard by role), `/admin/today` |
| Enquiries | `/admin/enquiries` (board / list), `/admin/enquiries/[id]`, `/admin/follow-ups`, `/admin/enquiries/import` |
| Admissions | `/admin/admissions/new`, `/admin/admissions/drafts`, `/admin/admissions/approvals` |
| Students | `/admin/students`, `/admin/students/[id]` (tabs), `/admin/students/id-cards` |
| Courses | `/admin/courses`, `/admin/courses/[id]`, `/admin/courses/categories` |
| Batches | `/admin/batches`, `/admin/batches/[id]`, `/admin/timetable`, `/admin/holidays` |
| Attendance | `/admin/attendance`, `/admin/attendance/session/[id]` (register), `/admin/attendance/leave` |
| Fees | `/admin/fees/collect`, `/admin/fees/dues`, `/admin/fees/payments`, `/admin/fees/cash-book`, `/admin/fees/refunds` |
| Assessments | `/admin/assessments`, `/admin/batches/[id]/assessments` |
| Certificates | `/admin/certificates`, `/admin/certificates/templates/[id]` |
| Online learning | `/admin/learning/courses/[id]` (content builder), `/admin/learning/grading`, `/admin/learning/quizzes`, `/admin/learning/reviews`, `/admin/learning/sales` |
| Trainers | `/admin/trainers`, `/admin/trainers/[id]`, `/admin/trainers/payouts` |
| Expenses | `/admin/expenses`, `/admin/expenses/recurring` |
| Bookings | `/admin/bookings` (website requests + one day's appointments, `?date=`), `/admin/bookings/bills`, `/admin/bookings/bills/new` (`?appointment=` or walk-in), `/admin/bookings/clients`, `/admin/bookings/clients/[id]`, `/admin/bookings/services`, `/admin/bookings/packages`, `/admin/bookings/marketing`; print `/admin/print/parlour-bill/[id]`; settings `/admin/settings/appointments`. Old `/admin/parlour/*` URLs redirect here (`next.config.ts`). |
| Reports | `/admin/reports`, `/admin/reports/[report]` |
| Settings | `/admin/settings/[group]` |
| Team | `/admin/team/staff`, `/admin/team/roles`, `/admin/team/audit-log`, `/admin/team/security` |
| Profile | `/admin/profile`, `/admin/profile/devices`, `/admin/profile/connect-phone` |

## 5. Files and video

| Route | Method | Purpose |
|---|---|---|
| `/uploads/[...path]` | `GET` | Public files (copied) |
| `/files/[...path]` | `GET` | Private files after a permission check (staff with the section, or the student who owns it) |
| `/api/video/[lessonId]/play` | `GET` | Signed playback URL for a student with access (`bunny`), or the stream itself (`local`, range requests) |
| `/api/video/progress` | `POST` | Player beacon `{ lessonId, positionSec, watchedPercent }`; also enforces one playback at a time |
| `/api/video/upload` | `POST` | Start a direct upload (staff) → provider upload URL |

## 6. Webhooks

| Service | URL | Check |
|---|---|---|
| Razorpay | `/api/webhooks/razorpay` | `X-Razorpay-Signature` (copied) |
| Video provider | `/api/webhooks/video` | `BUNNY_WEBHOOK_SECRET` |

## 7. Mobile app API (staff app)

`/api/app/*`, adapted from the E-Commerce project. The app is paired from Admin → Profile → Staff app: a one-time code for 2 minutes, shown as a QR code (`{ACADEMY_APP_SCHEME}://pair?code=K7QM2XPA&host={site}`, scheme `beautydesk` by default) and as text to type. The app scans it, reads `host` and posts `code` there and then sends `Authorization: Bearer <token>`: a staff session with method `APP`, shown in My devices, kept signed in for 60 days after it was last used. Every endpoint checks the role's permissions, branches and "own records only"; writes go through the dashboard's own Server Actions, so the same rules, audit log and messages apply. JSON in and out; times are ISO strings, money is rupees.

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/app/pair` | `POST` | `{ code, device }` → `{ token, user }` |
| `/api/app/me` | `GET` | Profile, role, permissions, branches, academy, features on |
| `/api/app/logout` | `POST` | End this app session |
| `/api/app/today` | `GET` | Home for a day (`?date=`): classes, my follow-ups, appointments, unread count |
| `/api/app/dashboard` | `GET` | Founder dashboard numbers (`?period=`), needs "Dashboard money" |
| `/api/app/classes/[id]` | `GET` | Class with its register |
| `/api/app/classes/[id]/attendance` | `POST` | `start`, `mark`, `all_present`, `close` |
| `/api/app/leads` | `GET` / `POST` | List (`?q=`, `?stage=`, `?mine=1`, `?page=`); quick add |
| `/api/app/leads/options` | `GET` | Stages, sources, courses, call outcomes, follow-up picks, lost reasons |
| `/api/app/leads/[id]` | `GET` / `PATCH` | Details with tasks and activity; `stage`, `call`, `note` |
| `/api/app/students` | `GET` | Search (`?q=` name, phone, admission number) |
| `/api/app/students/[id]` | `GET` | Card: courses with attendance %, fee balance (with "Fees") |
| `/api/app/students/[id]/fees` | `GET` / `POST` | Open instalments, credit, modes; collect a payment → receipt |
| `/api/app/appointments` | `GET` / `POST` | A day's appointments and waiting website requests; book |
| `/api/app/appointments/options` | `GET` | Services and staff for the booking form |
| `/api/app/appointments/[id]` | `PATCH` | `confirm`, `decline`, `cancel`, `no_show` |
| `/api/app/bills` | `POST` | Bill an appointment or a walk-in (services; packages and memberships are sold on the dashboard) |
| `/api/app/notifications` | `GET` / `POST` | The bell; mark one or all read |

Errors: `401` missing, expired or ended session (`{ message }`), `403` the role doesn't allow it, `404` not found or outside the staff member's branches, `422` `{ message, errors }` with field errors. No push service: the app polls the bell (no background tasks).

## 8. AI assistant

| Route | Purpose |
|---|---|
| `/mcp/academy` | MCP server (read-only tools listed in [05-founder-dashboard.md § 11](modules/05-founder-dashboard.md#11-ai-assistant)) |
| `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource` | Discovery (copied) |
| `/oauth/register`, `/admin/oauth/authorize`, `/oauth/token`, `/oauth/revoke` | OAuth 2.1 with PKCE and dynamic client registration (copied); only staff whose role has "AI assistant" |
