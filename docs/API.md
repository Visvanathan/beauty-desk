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
| `/enquiry`, `/enquiry/bridal` | Enquiry forms |
| `/trainers`, `/gallery`, `/about`, `/contact` | |
| `/policies/[slug]` | Privacy, terms, refund, data deletion |
| `/services` | Parlour services menu with prices |
| `/book`, `/book/[appointmentId]` | Parlour online booking; manage, reschedule or cancel a booking |
| `/feedback/[code]` | Feedback after a parlour visit |
| `/voucher/[code]` | Gift voucher (buy online, view balance) |
| `/verify`, `/verify/[code]` | Certificate verification (search + result) |
| `/verify/receipt/[code]` | Receipt verification |
| `/lang/[locale]` | Language switch (copied) |
| `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest` | |

## 2. Sign-in

| Route | Method | Purpose |
|---|---|---|
| `/login` | page | Student sign-in: phone OTP or password |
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
| `/portal/certificates`, `/portal/kit`, `/portal/id-card` | |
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
| Inventory | `/admin/inventory/items`, `/admin/inventory/kits`, `/admin/inventory/issue`, `/admin/inventory/stock`, `/admin/inventory/transfers`, `/admin/inventory/counts`, `/admin/inventory/sales` |
| Purchases | `/admin/purchases/suppliers`, `/admin/purchases/orders`, `/admin/purchases/receive`, `/admin/purchases/bills` |
| Expenses | `/admin/expenses`, `/admin/expenses/recurring` |
| Parlour | `/admin/parlour/calendar`, `/admin/parlour/queue`, `/admin/parlour/bills/new`, `/admin/parlour/bills`, `/admin/parlour/bills/[id]`, `/admin/parlour/clients`, `/admin/parlour/clients/[id]`, `/admin/parlour/services`, `/admin/parlour/packages`, `/admin/parlour/vouchers`, `/admin/parlour/bridal`, `/admin/parlour/stylists`, `/admin/parlour/commissions`, `/admin/parlour/clinic`, `/admin/parlour/feedback` |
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

`/api/app/*`, adapted from the E-Commerce project. Bearer token from app pairing; every endpoint checks the staff member's role permissions and branches. JSON in and out; Zod schemas shared with the Server Actions.

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/app/pair` | `POST` | `{ code, device }` → `{ token, staff }` |
| `/api/app/me` | `GET` | Profile, role, permissions, branches |
| `/api/app/device` | `POST` / `DELETE` | Register / remove FCM token |
| `/api/app/logout` | `POST` | Revoke this token |
| `/api/app/dashboard` | `GET` | Role dashboard numbers |
| `/api/app/today` | `GET` | Today's classes, follow-ups, dues, kits |
| `/api/app/classes/[id]` | `GET` | Session with register |
| `/api/app/classes/[id]/attendance` | `POST` | Open / close register, manual marks |
| `/api/app/leads` | `GET` / `POST` | List (own or all), quick add |
| `/api/app/leads/[id]` | `GET` / `PATCH` | Details, stage, follow-up, call outcome |
| `/api/app/students` | `GET` | Search |
| `/api/app/students/[id]` | `GET` | Summary |
| `/api/app/fees/[studentId]` | `GET` / `POST` | Dues; record a payment; send payment link |
| `/api/app/kits/[enrolmentId]` | `GET` / `POST` | Kit status; issue items |
| `/api/app/assessments/[batchId]` | `GET` / `POST` | Marks grid |
| `/api/app/grading` | `GET` / `POST` | Assignment grading queue |
| `/api/app/parlour/appointments` | `GET` / `POST` | Stylist's or branch calendar; book |
| `/api/app/parlour/appointments/[id]` | `PATCH` | Check in, start, done, no-show, reschedule |
| `/api/app/parlour/slots` | `GET` | Free slots for services, stylist and date |
| `/api/app/parlour/clients/[id]` | `GET` | Client card: allergies, notes, packages, wallet, points |
| `/api/app/parlour/bills` | `POST` | Create and close a bill |
| `/api/app/parlour/my-sales` | `GET` | Stylist's sales and commission this month |
| `/api/app/notifications` | `GET` | The bell |

Errors: `401` bad or revoked token, `403` permission, `422` validation `{ error, fieldErrors }`, `429` rate limit.

## 8. AI assistant

| Route | Purpose |
|---|---|
| `/mcp/academy` | MCP server (read-only tools listed in [05-founder-dashboard.md § 11](modules/05-founder-dashboard.md#11-ai-assistant)) |
| `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource` | Discovery (copied) |
| `/oauth/register`, `/oauth/authorize`, `/oauth/token` | OAuth 2.1 with PKCE and dynamic client registration (copied) |
