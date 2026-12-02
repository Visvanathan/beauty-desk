# 2. Online learning and course sales

**Online Learning** is one of the academy's two learning models. Students buy a course online and learn remotely. The other model, **Direct Course (offline training)**, is in [01-academy-management.md](01-academy-management.md).

| Online Learning feature | Section |
|---|---|
| Recorded video lessons | [4. Recorded lessons and video](#4-recorded-lessons-and-video) |
| Student login and dashboard | [5. Student portal and dashboard](#5-student-portal-and-dashboard) (sign-in: [QR-LOGIN.md](../QR-LOGIN.md)) |
| Online payments | [3. Buying a course online](#3-buying-a-course-online) |
| Course progress tracking | [6. Progress tracking](#6-progress-tracking) |
| Quizzes and assignments | [7. Quizzes](#7-quizzes), [8. Practical assignments](#8-practical-assignments) |
| Online certificates | [9. Online certificates](#9-online-certificates) |

Modules: `storefront`, `learning`, `video`, `quizzes`, `assignments`, `coupons`, `payments`, `certificates`.

**Contents**
1. [Course modes](#1-course-modes)
2. [Public website and catalogue](#2-public-website-and-catalogue)
3. [Buying a course online](#3-buying-a-course-online)
4. [Recorded lessons and video](#4-recorded-lessons-and-video)
5. [Student portal and dashboard](#5-student-portal-and-dashboard)
6. [Progress tracking](#6-progress-tracking)
7. [Quizzes](#7-quizzes)
8. [Practical assignments](#8-practical-assignments)
9. [Online certificates](#9-online-certificates)
10. [Live classes](#10-live-classes)
11. [Access rules and stopping account sharing](#11-access-rules-and-stopping-account-sharing)
12. [Reviews](#12-reviews)
13. [Admin screens](#13-admin-screens)
14. [Business rules to unit test](#14-business-rules-to-unit-test)

---

## 1. Course modes

| Mode | Learning | Sold | Fees | Certificate |
|---|---|---|---|---|
| **Online** | Recorded lessons, quizzes, assignments, optional live sessions | Online checkout, one payment (or Razorpay EMI) | Paid in full at checkout | Automatic when rules are met |
| **Offline (Direct Course)** | Classes at the academy in a batch | Admission at the desk | Instalments | After assessments |
| **Hybrid** | Batch classes + recorded lessons for revision | Admission (or online with a batch choice) | Instalments | Rules from both |

An offline student can also get an online course free as revision material (setting per course: "include online content for offline students").

---

## 2. Public website and catalogue

Built like the E-Commerce project's storefront (`(site)` route group, same SEO helpers).

- **Home:** hero, featured courses, upcoming batches with seats left, why us, trainers, student work gallery, testimonials and video reviews, Instagram feed, enquiry form, contact
- **Courses:** filter by category, mode (online / classroom / hybrid), level, price, language; sort by popular, newest, price
- **Course page:**
  - Title, short pitch, price (MRP and offer price), GST note, rating
  - Intro video, what you'll learn, who it's for, requirements, kit included
  - **Curriculum:** modules and lessons with durations; **free preview** lessons playable without buying
  - Trainer card(s)
  - Upcoming batches (offline / hybrid) with dates, timetable, branch and seats left
  - Student work and reviews
  - FAQ
  - Buttons: **Buy now** (online), **Book a seat** (offline: online admission form or pay a booking amount), **Enquire on WhatsApp**
- **Free mini-courses** (lead magnets): signing up with phone OTP creates a lead and gives access
- **Gallery, Trainers, About, Contact, Policies** (privacy, terms, refund), data deletion page
- **SEO:** titles, meta, Open Graph, `Course` and `Organization` schema (JSON-LD), sitemap, robots
- Second language, phone first, floating WhatsApp button

---

## 3. Buying a course online

1. **Buy now** on the course page.
2. **Who are you:** name, phone, email (optional), state (for GST). Phone confirmed with OTP. Already signed in → skipped.
3. **Coupon** (copied from the E-Commerce project, applied to courses: percent, amount, first purchase, specific courses, dates, usage limits).
4. **Pay** with Razorpay (UPI, cards, net banking, wallets, EMI). Signature check on return and webhook, exactly as the E-Commerce project.
5. **Done:**
   - Student created (`type = ONLINE`) or matched by phone; enrolment created with access dates
   - Lead (if any) marked **Admitted** with source "Online"
   - Tax invoice PDF (number series `INV`)
   - WhatsApp + email: invoice and "Start learning" link that signs them in on that phone
   - The thank-you page shows **Start learning**
- Unpaid checkouts are cancelled after 60 minutes by the worker.
- **Bundles:** several courses at one price.
- **Gift / pay for someone else:** optional (buyer's phone and learner's phone differ).
- **Refund** within the policy window and if under X% watched (setting): from the admin, through Razorpay refund API, access removed.

---

## 4. Recorded lessons and video

### Content structure
Course content → **sections** → **lessons**. Lesson types:
- **Video** (main)
- **PDF / notes** (product lists, face charts, step sheets), download on or off
- **Text** (rich text with images)
- **Quiz** ([section 7](#7-quizzes))
- **Assignment** ([section 8](#8-practical-assignments))
- **Live session** ([section 10](#10-live-classes))

Per lesson: title, description, duration, free preview switch, required for completion switch, drip rule, attachments.

### Video provider
A `VideoProvider` interface with two drivers:

| | `bunny` (production) | `local` (demo, small academies) |
|---|---|---|
| Upload | Direct upload from the admin browser to Bunny (tus), no load on our server | Upload to `storage/private/videos` |
| Playback | HLS with adaptive quality, signed URLs with short expiry | MP4 streamed by a permission-checked route with range requests |
| Encoding status | Webhook `/api/webhooks/video` + poll fallback | Instant |
| Thumbnails, duration | From Bunny | `ffprobe` if installed, or typed in |

Interface: `createUpload()`, `getStatus()`, `playbackUrl(videoId, studentId)`, `delete()`.

### Protection
- Playback URLs are made per student per request, expire in minutes, and are only given to signed-in students with access
- **Moving watermark** over the player: student's name and last 4 digits of the phone, changing position
- Right-click and download off in the player; no direct file links
- Device limit and QR / OTP sign-in ([section 11](#11-access-rules-and-stopping-account-sharing))
- Screen recording can't be fully stopped on the web; the watermark is the deterrent. This is stated honestly in the admin help text.

### Player
Speed (0.75×–2×), quality, resume where you left off, next lesson, notes beside the video with timestamps, mark complete, keyboard shortcuts, works in portrait and full screen on phones.

---

## 5. Student portal and dashboard

`/portal`, phone first, installable as a PWA ("Add to home screen"). Same portal for online, offline and hybrid students; menus show what applies to them.

**Sign-in:** QR, welcome QR or phone OTP ([QR-LOGIN.md](../QR-LOGIN.md)).

| Page | What it shows |
|---|---|
| **Home (dashboard)** | Continue learning (last lesson), next class, attendance %, fee due, new grades, announcements, certificate ready |
| **My courses** | Each course with progress bar, access end date, Continue button |
| **Course player** | Sections, lessons, locked lessons with unlock date, notes |
| **Timetable** | Upcoming classes (offline / hybrid / live), rescheduled and cancelled shown clearly |
| **Attendance** | Calendar, %, leave requests |
| **Quizzes and assignments** | Pending, submitted, graded, with feedback |
| **Fees** | Plan, paid, due, Pay now (Razorpay), receipts |
| **Certificates** | Download, share link, verify QR |
| **My kit** | Items received and pending |
| **ID card** | The card with QR (shown on the phone) |
| **Profile** | Photo, details (some fields locked, change by request), PIN, language |
| **My devices** | Signed-in devices, sign out |
| **Help** | Contact academy on WhatsApp |

---

## 6. Progress tracking

- **Lesson progress:** video watched % (from player beacons every 15 seconds to `/api/video/progress`), last position, completed (auto at 90% watched, or the student taps Complete for non-video lessons)
- **Course progress** = required lessons completed ÷ required lessons
- Students see progress per course and per section
- **Trainers / admin see:** per student (progress, last active, time watched, quiz scores, assignments) and per course (completion funnel, drop-off lesson, average watch %)
- **Nudges** (worker): inactive for 7 days → WhatsApp "Continue where you left off"; access ending in 7 days → reminder
- Skipping ahead: allowed by default; setting "lessons in order" locks each lesson until the previous one is complete

---

## 7. Quizzes

- Question types: single choice, multiple choice, true/false, image choice ("which blending is correct?")
- Question bank per course; a quiz can take N random questions from it
- Settings per quiz: pass mark %, time limit, attempts allowed, shuffle questions and options, show answers after submit / after pass / never
- Score saved per attempt; best or last attempt counts (setting)
- A quiz can be required to unlock the next section

---

## 8. Practical assignments

Beauty skills are practical, so assignments are the core of online assessment.

- **Brief:** task description ("Create a soft glam look on a model"), reference images, checklist of what to show, rubric, due days after unlock
- **Submission:** photos (before / after, close-ups) and/or a short video, plus a note. Phone camera upload straight from the portal. Size limits in Settings. Files stored privately (or to the video provider for video).
- **Grading:** the trainer sees a queue (oldest first), opens the submission, scores the rubric, writes feedback, can mark up an image, and chooses **Approved** or **Redo**. Redo lets the student resubmit.
- Student gets a WhatsApp message when graded
- Approved work can be added to the public gallery only if the student gave photo consent

---

## 9. Online certificates

- Rules per course (from [01 § Certificates](01-academy-management.md#9-certificates)): required lessons done, quizzes passed, assignments approved, fees paid
- Issued **automatically** by the worker the moment the last rule is met, using the course's template, with number and verify QR
- WhatsApp + email with the PDF; download and **Share on LinkedIn / Instagram** buttons in the portal
- Public verify page at `/verify/<code>` shows course mode ("Online") so verifiers know how it was earned

---

## 10. Live classes

- A live session lesson or a batch session with a Zoom / Google Meet link (pasted, no API in v1)
- Shows in the timetable with a **Join** button active from 10 minutes before
- Joining marks attendance (`ONLINE_LIVE`)
- Recording can be added afterwards as a video lesson

---

## 11. Access rules and stopping account sharing

- **Access period:** lifetime, or N days from purchase (per course). Extend access (admin, or paid extension).
- **Drip:** lesson unlocks N days after enrolment, or on a date, or after the previous section
- **Device limit:** 2 signed-in devices per student by default ([QR-LOGIN.md § 13](../QR-LOGIN.md#13-sessions-and-devices))
- **Concurrent playback limit:** only one video playing at a time per student; a second device starting playback pauses the first
- **Unusual use alert:** many different IPs or cities in a day → flag on the student for the admin to check
- Access paused automatically while an offline student's fees are overdue beyond X days (setting, off by default)

---

## 12. Reviews

- After 50% progress or completion, the student is asked for a rating (1–5) and review text
- Admin approves before it shows on the course page; can reply
- Average rating on course cards and in schema markup

---

## 13. Admin screens

| Menu | Screens |
|---|---|
| **Online learning → Courses** | Content builder (sections and lessons, drag to reorder, upload videos with progress, encoding status), access and drip settings, certificate rules |
| **→ Students** | Enrolments, progress, extend access, revoke, reset devices |
| **→ Assignments** | Grading queue |
| **→ Quizzes** | Question banks, results |
| **→ Reviews** | Approve, reply |
| **→ Sales** | Online orders, invoices, refunds, coupons, bundles |
| **→ Analytics** | Sales by course, completion, drop-off, watch time |

---

## 14. Business rules to unit test

- Checkout total with coupon and GST (inclusive / added, CGST+SGST / IGST)
- Razorpay signature check (copied tests)
- Access: active, expired, extended, revoked, drip unlock dates, lessons-in-order lock
- Progress: required lessons only, video 90% rule, recalculation when lessons are added
- Quiz scoring: multiple choice partial answers wrong, best vs last attempt, attempts limit, time limit
- Certificate auto-issue fires once only when all rules are met
- Refund allowed by window and watched %
- Device limit and one-playback-at-a-time
