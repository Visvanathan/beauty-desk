# 3. Enquiry and customer management (CRM)

Every enquiry from the website, the phone and the front desk lands in one list, moves through a pipeline with follow-ups, and turns into an admission.

Modules: `crm`.

**Contents**
1. [Lead sources](#1-lead-sources)
2. [The lead record](#2-the-lead-record)
3. [How leads are captured](#3-how-leads-are-captured)
4. [Pipeline](#4-pipeline)
5. [Counsellors and assignment](#5-counsellors-and-assignment)
6. [Follow-ups](#6-follow-ups)
7. [Conversion to admission](#7-conversion-to-admission)
8. [Reports](#8-reports)
9. [Admin screens](#9-admin-screens)
10. [Business rules to unit test](#10-business-rules-to-unit-test)

---

## 1. Lead sources

| Source | Captured how |
|---|---|
| **Website enquiry form** | Form on home, course pages, contact (`/enquiry`). Service and bridal requests use the Book form (`/book`) and go to Bookings, not here. |
| **Free mini-course sign-up** | Phone code sign-up (Phase 9) |
| **Phone call** | Counsellor adds it (quick add) |
| **Walk-in** | Desk adds it |
| **Referral** | Desk adds it with the referring student's name |
| **Event / college fest** | Added by hand or CSV import |
| **Instagram, Facebook, WhatsApp** | Picked by hand when the person says that's where they found us. Nothing is captured from these apps automatically. |
| **Google Ads / other** | UTM tags on the website form |

Source names are editable. UTM parameters and the first page visited are saved with website leads; the sub-source holds the campaign, ad or event name.

---

## 2. The lead record

| Field | Notes |
|---|---|
| Name, phone (WhatsApp), alternate phone, email, city | Phone is the key: normalised to `+91XXXXXXXXXX` |
| Type | **Academy** (course enquiry). The **Parlour** type and its bridal pipeline still exist in the database but are switched off (`BRIDAL_PIPELINE_ON` in `src/modules/crm/labels.ts`); booking requests are handled in Bookings, see [06-parlour-salon.md](06-parlour-salon.md#4-appointments). |
| Courses interested in | One or more; mode preferred (online / classroom) |
| Preferred branch, preferred batch timing | Weekday, weekend, evening |
| Budget, start when | Optional |
| Source, sub-source, UTM, referrer | |
| Stage | [Pipeline](#4-pipeline) |
| Owner (counsellor) | |
| Next follow-up date and time | Required while the lead is open |
| Temperature | Hot, warm, cold (set by the counsellor) |
| Tags | |
| Notes, call logs, tasks, timeline | |
| Lost reason | When lost |
| Linked student | After admission |

**Duplicate check:** a new enquiry with a phone that already exists joins the existing lead (a "returned" entry on the timeline, stage reopened if it was lost) instead of creating a new one. Manual **merge** for any duplicates that slip through.

---

## 3. How leads are captured

### Website form
- Fields: name, phone, course (dropdown), branch (if many), preferred timing, message. Optional: a one-time code to the phone (setting, cuts fake leads).
- Spam: honeypot field, rate limit per IP (copied `rate-limit.ts`).
- After submit: thank-you screen with a **"Chat on WhatsApp"** link (opens a normal chat with the academy's number) and the course brochure link.

### Manual and import
- **Quick add** (phone first, 3 fields) from anywhere in the admin
- **CSV import** with column mapping and duplicate handling (skip / update), up to 2,000 rows a file

---

## 4. Pipeline

Default stages (editable names, order and colours):

```
New → Contacted → Interested → Visit / demo booked → Visited → Negotiating → Admitted
                                                                         ↘ Lost (reason)
```

- **Board view** (cards per stage, drag to move) and **list view** (filters, bulk actions)
- **One pipeline, for courses.** The separate bridal pipeline (built in Phase 4) is switched off, along with its pipeline switch on the board, reports, import and Settings → Enquiries. Booking requests, bridal included, come in through `/book` as requested appointments in Bookings, and simple service questions ("price for keratin?") are answered and turned into a booking or client, not tracked as a lead.
- Moving to **Visit / demo booked** asks for the date and time; the visit shows on the counsellor's morning list
- Moving to **Lost** asks for a reason (fees too high, joined another academy, timing, location, not reachable, just asking, other) and optionally a "try again on" date that brings it back as a follow-up
- **Admitted** is set only by a real admission or online purchase, never by hand
- **Stale rule:** leads with no activity for N days (setting) are flagged
- Shortcuts on the card: call (tap to call, then log the outcome), open a WhatsApp chat, book visit, convert

---

## 5. Counsellors and assignment

- **Assignment rule** (Settings): manual, round robin among active counsellors, or round robin within the enquiry's branch. Counsellors marked away are skipped.
- Counsellors see their own leads; `enquiries.all` sees every lead; `enquiries.assign` can reassign (bulk too)
- **First response timer:** time from lead created to first contact is tracked; leads not called within X minutes (setting) are flagged
- **Counsellor targets:** monthly admissions target per counsellor, shown on their dashboard

---

## 6. Follow-ups

- Every open lead has a **next follow-up** date/time. Saving a lead without one asks for it.
- **Today's follow-ups** list (the counsellor's home screen): overdue first, then today, grouped by time; one tap to call, then the **outcome** form
- **Call outcome:** connected / no answer / busy / switched off / wrong number; notes; next follow-up (quick picks: tomorrow, 3 days, next week, custom); stage change
- **Tasks:** other to-dos on a lead (send fee details, arrange demo, call back guardian)
- **Morning list:** a bell notification to each counsellor with their follow-ups due and visits for the day (setting, sent by `/api/cron/crm`)

---

## 7. Conversion to admission

- **Convert to admission** on the lead opens the admission form ([01 § Admissions](01-academy-management.md#5-admissions)) with name, phone, email, city, course interest, preferred batch, source and counsellor filled in
- On save, the lead becomes **Admitted**, links to the student, and the counsellor gets the credit in reports
- Online purchases with the same phone convert the lead automatically (Phase 9)
- **Booking amount:** a lead can pay a seat booking amount by Razorpay link (stage "Negotiating" → booking recorded); it becomes the first payment at admission
- **Re-enquiry by an existing student** (for a second course) creates a new lead on the same phone, shown on the student's profile

---

## 8. Reports

- Leads by source, sub-source, course, branch, day / week / month
- **Funnel:** count and % at each stage; time spent in each stage
- **Conversion rate** by source, counsellor, course; **cost per lead and per admission** when ad spend is entered per source per month
- First response time and follow-up compliance per counsellor (done on time / late / missed)
- Lost reasons breakdown
- Counsellor leaderboard: leads handled, calls, visits, admissions, revenue from admissions
- CSV export

---

## 9. Admin screens

| Menu | Screens |
|---|---|
| **Enquiries** | Board, list, lead page (details, timeline, calls, tasks), quick add, import, merge, reports |
| **Follow-ups** | Today, overdue, upcoming, tasks |
| **Settings → Enquiries** | Sources, stages, lost reasons, assignment rule, response time flag, the public form's text, morning list |

---

## 10. Business rules to unit test

- Phone normalisation (`98400 12345`, `+91-9840012345`, `09840012345` → same)
- Duplicate matching by phone, reopening a lost lead
- Round robin with away dates and inactive counsellors
- Stage rules: Admitted only via admission; Lost needs a reason
- Follow-up required on open leads
- Funnel and conversion maths
