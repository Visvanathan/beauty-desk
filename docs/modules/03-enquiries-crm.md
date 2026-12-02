# 3. Enquiry and customer management (CRM)

Every enquiry from Instagram, WhatsApp, the website and the front desk lands in one list, moves through a pipeline with follow-ups, and turns into an admission.

Modules: `crm`, `social` (copied from the E-Commerce project), `whatsapp` (copied and extended).

**Contents**
1. [Lead sources](#1-lead-sources)
2. [The lead record](#2-the-lead-record)
3. [How leads are captured](#3-how-leads-are-captured)
4. [Pipeline](#4-pipeline)
5. [Counsellors and assignment](#5-counsellors-and-assignment)
6. [Follow-ups](#6-follow-ups)
7. [Conversion to admission](#7-conversion-to-admission)
8. [Conversations in one place](#8-conversations-in-one-place)
9. [Automations](#9-automations)
10. [Broadcasts and nurturing](#10-broadcasts-and-nurturing)
11. [Reports](#11-reports)
12. [Admin screens](#12-admin-screens)
13. [Business rules to unit test](#13-business-rules-to-unit-test)

---

## 1. Lead sources

| Source | Captured how | Automatic? |
|---|---|---|
| **Instagram DM** | Meta webhook (copied `social` module) | Yes |
| **Instagram comment** | Comment automation with keyword ("FEES", "DETAILS") → DM → lead | Yes |
| **Facebook Messenger / comment** | Meta webhook | Yes |
| **Facebook / Instagram lead ads** | `leadgen` webhook, form fields mapped | Yes |
| **WhatsApp** | Message from an unknown number (Cloud API webhook) | Yes |
| **Website enquiry form** | Form on home, course pages, contact | Yes |
| **Enquiry QR poster** | `/e/<slug>` form tagged with the poster | Yes |
| **Free mini-course sign-up** | Phone OTP sign-up | Yes |
| **Phone call** | Counsellor adds it (quick-add) | Manual |
| **Walk-in** | Desk adds it | Manual |
| **Referral** | Existing student refers (portal "Refer a friend" link or desk) | Both |
| **Event / college fest** | Poster QR or CSV import | Both |
| **Google Ads / other** | UTM tags on the website form | Yes |

Source list and sub-sources (campaign, poster, ad name) are editable. UTM parameters and the first page visited are saved with website leads.

---

## 2. The lead record

| Field | Notes |
|---|---|
| Name, phone (WhatsApp), alternate phone, email, city | Phone is the key: normalised to `+91XXXXXXXXXX` |
| Instagram / Facebook handle | Linked social contact |
| Type | **Academy** (course enquiry) or **Parlour** (service or bridal enquiry). Each type has its own pipeline; see [06-parlour-salon.md](06-parlour-salon.md#8-bridal-and-event-bookings). |
| Courses interested in | One or more; mode preferred (online / classroom) |
| Preferred branch, preferred batch timing | Weekday, weekend, evening |
| Budget, start when | Optional |
| Source, sub-source, UTM, referrer | |
| Stage, status | [Pipeline](#4-pipeline) |
| Owner (counsellor) | |
| Next follow-up date and time | Required while the lead is open |
| Temperature | Hot, warm, cold (set by counsellor; optional auto score) |
| Tags | |
| Notes, call logs, messages, tasks, timeline | |
| Lost reason | When lost |
| Linked student | After admission |

**Duplicate check:** a new enquiry with a phone that already exists joins the existing lead (a "returned" entry on the timeline, stage reopened if it was lost) instead of creating a new one. Instagram contacts without a phone are matched by Instagram id, and merged once the phone is known. Manual **merge** for any duplicates that slip through.

---

## 3. How leads are captured

### Website and poster forms
- Fields: name, phone, course (dropdown), branch (if many), preferred timing, message. Optional: OTP check on the phone (setting, cuts fake leads).
- Spam: honeypot field, rate limit per IP (copied `rate-limit.ts`).
- After submit: thank-you screen with **"Chat on WhatsApp now"** button and the course brochure link.

### Enquiry QR posters
- Admin → Enquiries → Posters: name ("College fest Jan 2027"), source, sub-source, course (optional, pre-selects it), branch, active switch.
- Each poster gets `/e/<slug>` and a print-ready PDF (A4 / A5 / standee) with the QR, the academy branding and a headline.
- Report: scans, leads and admissions per poster.

### Instagram and Facebook
- The copied `social` module keeps working as in the E-Commerce project (inbox, comment automations, DM auto replies, chat menu).
- New hook: when a conversation starts with a new contact, or a contact taps a course in the chat menu, a lead is created (or matched) and linked to the contact. The bot can ask for the phone number; a reply that looks like a phone number is saved to the lead.

### WhatsApp
- New: incoming messages from numbers that aren't a lead or student create a lead with source WhatsApp.
- Click-to-WhatsApp ads: the ad's referral data (ad id, headline) is saved as the sub-source.

### Facebook lead ads
- Webhook `/api/webhooks/meta/leadgen`, fetch the lead from the Graph API, map form fields to lead fields (mapping per form in Settings).

### Manual and import
- **Quick add** (phone-first, 3 fields) from anywhere in the admin, and in the staff app
- **CSV import** in the background with column mapping and duplicate handling (skip / update)

---

## 4. Pipeline

Default stages (editable names, order and colours):

```
New → Contacted → Interested → Visit / demo booked → Visited → Negotiating → Admitted
                                                                         ↘ Lost (reason)
```

- **Board view** (cards per stage, drag to move) and **list view** (filters, bulk actions)
- **Parlour leads** use a separate **Bridal pipeline** (New → Quote sent → Trial booked → Advance paid → Confirmed → Done / Lost). Simple parlour enquiries ("price for keratin?") are answered and turned into a booking or client, not tracked as a deal.
- Moving to **Visit / demo booked** asks for the date and time; a reminder goes to the lead the day before and to the counsellor in the morning
- Moving to **Lost** asks for a reason (fees too high, joined another academy, timing, location, not reachable, just asking, other) and optionally a "try again on" date that brings it back as a follow-up
- **Admitted** is set only by a real admission or online purchase, never by hand
- **Stale rule:** leads with no activity for N days (setting) are flagged
- Status shortcuts on the card: call (tap-to-call, then log the outcome), WhatsApp, send brochure, book visit, convert

---

## 5. Counsellors and assignment

- **Assignment rules** (Settings): manual, round robin among active counsellors, by branch, by course, or by source. Leave days skip a counsellor.
- Counsellors see their own leads; `enquiries.all` sees every lead; `enquiries.assign` can reassign (bulk too)
- **First response timer:** time from lead created to first contact is tracked; leads not contacted within X minutes (setting) alert the manager
- **Counsellor targets:** monthly admissions target per counsellor, shown on their dashboard

---

## 6. Follow-ups

- Every open lead has a **next follow-up** date/time. Saving a lead without one asks for it.
- **Today's follow-ups** list (the counsellor's home screen): overdue first, then today, grouped by time; one tap to call or WhatsApp, then the **outcome** form
- **Call outcome:** connected / no answer / busy / switched off / wrong number; notes; next follow-up (quick picks: tomorrow, 3 days, next week, custom); stage change
- **Tasks:** other to-dos on a lead (send fee details, arrange demo, call back guardian)
- **Reminders:** push to the counsellor's phone at the follow-up time; morning list at 9 am; overdue list to the manager
- **Auto follow-up tasks:** no answer 3 times → WhatsApp template "We tried calling you…" and a follow-up in 2 days

---

## 7. Conversion to admission

- **Convert to admission** on the lead opens the admission form ([01 § Admissions](01-academy-management.md#5-admissions)) with name, phone, email, city, course interest, preferred batch, source and counsellor filled in
- On save, the lead becomes **Admitted**, links to the student, and the counsellor gets the credit in reports
- Online purchases with the same phone convert the lead automatically
- **Booking amount:** a lead can pay a seat booking amount by Razorpay link (stage "Negotiating" → booking recorded); it becomes the first payment at admission
- **Re-enquiry by an existing student** (for a second course) creates a new opportunity on the same person, shown on the student's profile

---

## 8. Conversations in one place

- **Instagram / Facebook inbox:** copied from the E-Commerce project (24-hour window, star, done, tags, notes, pause bot)
- **WhatsApp inbox (new):** two-way chat using the Cloud API
  - Conversation list with unread counts, assigned counsellor, lead stage chip
  - Free text inside the 24-hour customer service window; outside it only approved templates can be sent (the composer switches to template mode automatically)
  - Send media: brochure PDF, course images, location pin
  - **Quick replies:** saved answers with variables (`{name}`, `{course}`, `{next_batch_date}`, `{fee}`)
  - Assign conversation, internal notes, mark done
- **On the lead page**, the Messages tab shows WhatsApp and Instagram threads together in time order, with call logs between them
- Students' conversations show on the student profile in the same way

---

## 9. Automations

| Trigger | Action |
|---|---|
| New WhatsApp message from an unknown number | Auto-reply with welcome and a **course menu** (interactive list); the choice is saved to the lead |
| New Instagram DM / comment keyword | Copied automations; DM includes the course menu and asks for the phone number |
| Website form submitted | WhatsApp template: thanks + brochure + "Reply to book a visit" |
| Visit booked | Reminder to lead the day before; reminder to counsellor in the morning |
| No answer 3 times | WhatsApp "We tried calling you" template |
| Lead lost with "try again on" date | Follow-up created on that date |
| New batch opens for a course | Optional broadcast to interested, non-admitted leads |
| Outside working hours | Away message with working hours |

Automations can be switched off one by one. Bot replies stop for X hours after a counsellor replies (as in the E-Commerce project).

---

## 10. Broadcasts and nurturing

- The copied **WhatsApp broadcasts** module, with audiences built from CRM filters: stage, course interest, source, lead age, tags, city; and from students: course, batch, status, alumni
- Consent tracking and STOP / START handling as in the E-Commerce project
- Ideas the templates support: new batch dates, workshop invitations, festival offers, student result showcases, alumni master classes
- Cost estimate before sending (copied)

---

## 11. Reports

- Leads by source, sub-source, poster, course, branch, day / week / month
- **Funnel:** count and % at each stage; time spent in each stage
- **Conversion rate** by source, counsellor, course; **cost per lead and per admission** when ad spend is entered per source per month
- First response time and follow-up compliance per counsellor (done on time / late / missed)
- Lost reasons breakdown
- Counsellor leaderboard: leads handled, calls, visits, admissions, revenue from admissions

---

## 12. Admin screens

| Menu | Screens |
|---|---|
| **Enquiries** | Board, list, lead page (details, timeline, messages, calls, tasks), quick add, import, merge |
| **Follow-ups** | Today, overdue, upcoming, tasks |
| **Inbox** | WhatsApp, Instagram & Facebook |
| **Posters** | Enquiry QR posters |
| **Automations** | WhatsApp auto replies, Instagram automations (copied) |
| **Broadcasts** | Copied from the E-Commerce project |
| **Settings → Enquiries** | Sources, stages, lost reasons, assignment rule, response time alert, quick replies, field mapping for lead ads |

---

## 13. Business rules to unit test

- Phone normalisation (`98400 12345`, `+91-9840012345`, `09840012345` → same)
- Duplicate matching by phone and by Instagram id, reopening a lost lead
- Round robin with leave days and inactive counsellors
- Stage rules: Admitted only via admission; Lost needs a reason
- Follow-up required on open leads
- 24-hour window: free text allowed or template required
- Funnel and conversion maths
