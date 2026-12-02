# 5. Founder dashboard

The founder's view of the whole business: admissions, revenue, pending fees, course performance, expenses and profit, with reports and a nightly summary on WhatsApp.

Modules: `insights`, `reports`, `expenses`, `ai`. Charts follow the E-Commerce project (Recharts, `dashboard-widgets.tsx`).

**Contents**
1. [Who sees what](#1-who-sees-what)
2. [Dashboard layout](#2-dashboard-layout)
3. [Admissions](#3-admissions)
4. [Revenue](#4-revenue)
5. [Pending fees](#5-pending-fees)
6. [Course performance](#6-course-performance)
7. [Expenses and profit](#7-expenses-and-profit)
8. [Trainers and team](#8-trainers-and-team)
9. [Reports](#9-reports)
10. [Daily summary](#10-daily-summary)
11. [AI assistant](#11-ai-assistant)
12. [Definitions](#12-definitions)
13. [Business rules to unit test](#13-business-rules-to-unit-test)

---

## 1. Who sees what

- **Owner:** everything, all branches
- **Manager:** everything for their branches; money widgets only with `dashboard.finance`
- **Other roles:** a role dashboard instead (counsellor: own leads and follow-ups; trainer: today's classes and grading queue; desk: today's dues and kits; store keeper: stock alerts; accountant: collections and bills)
- Filters on every view: **period** (today, this week, this month, last month, this financial year, custom), **branch**, **course mode** (online / offline / hybrid), and compare with the previous period

---

## 2. Dashboard layout

**Top row (stat tiles, with change vs previous period):**
Enquiries · Admissions · Conversion rate · Fees collected · Online sales · Parlour sales · Pending fees (overdue in red) · Expenses · Profit

**Middle:**
- Revenue chart: collected per day / week / month, stacked by offline fees, online sales, product sales
- Admissions chart by course
- Enquiry funnel (New → Admitted)
- Pending fees ageing bars (0–30, 31–60, 61–90, 90+ days)

**Lists:**
- Batches starting in the next 30 days with seats filled / capacity
- Running batches with attendance % and fee collection %
- Top overdue students (one tap: remind)
- Today: classes running, registers not opened, follow-ups overdue, kits pending, low stock
- Recent activity: admissions, big payments, refunds, discounts above limit, voided receipts

Each tile and chart opens the matching report with the same filters.

---

## 3. Admissions

- Admissions per day / week / month, by course, branch, mode, source, counsellor
- Enquiry → admission conversion %, by source and counsellor
- Average days from enquiry to admission
- Average discount given (₹ and %) by course and counsellor
- Drop-outs and on-hold this period, with reasons
- Seat fill rate of open batches

---

## 4. Revenue

- **Collected** (money actually received) vs **billed** (fee plans and invoices raised in the period) vs **expected** (instalments falling due in the period)
- Split: offline course fees, online course sales, kit fees, product sales, registration fees, late fees, **parlour services, parlour packages and memberships, gift vouchers**
- **Parlour:** revenue by service and stylist, average bill, client retention, chair use %, package and wallet liability ([06-parlour-salon.md § Reports](06-parlour-salon.md#12-reports))
- By course, batch, branch, payment mode (cash / UPI / card / bank / Razorpay)
- Refunds and voids in the period
- GST collected (CGST, SGST, IGST) for the accountant
- **Cash position:** cash collected by each staff member and day-close differences
- Month-by-month trend for the financial year, and the same month last year

---

## 5. Pending fees

- Total outstanding, overdue and due in the next 7 / 30 days
- **Ageing** of overdue amounts
- List of students with dues: name, course, batch, overdue amount, days overdue, last reminder, last payment, counsellor; one-tap WhatsApp reminder with payment link, or bulk remind
- **Collection efficiency:** collected ÷ due in the period
- Upcoming 3-month collection forecast from instalment due dates

---

## 6. Course performance

Per course (and per batch inside it):

| Measure | |
|---|---|
| Enquiries, admissions, conversion % | Demand |
| Batches run, average fill rate | Capacity use |
| Revenue, average fee after discount | Pricing |
| **Direct cost:** trainer pay for its sessions, kit cost, consumables | From trainers and inventory |
| **Margin** = revenue − direct cost, and margin % | Which courses actually make money |
| Attendance %, completion %, drop-out % | Delivery quality |
| Average assessment score, certificate rate | Results |
| Rating from reviews and feedback | Satisfaction |
| Online: sales, completion %, average watch %, refunds | Online health |

Sortable table plus a "best and worst 5" view.

---

## 7. Expenses and profit

### Expense entry
- Date, branch, **category** (rent, salaries, trainer payouts, marketing / ads, kit and product purchases, consumables, utilities, internet and software, repairs, events, travel, professional fees, taxes, other — editable), amount, GST, paid by (cash / bank / UPI / card), paid to, bill number, bill photo or PDF, notes
- **Recurring expenses:** rent, salaries, software, set once with a monthly date; the worker creates them as "to confirm"
- **Automatic entries** (not typed twice): approved trainer payouts, supplier bills, refunds (shown separately), Meta / WhatsApp spend (from the copied spend sync, optional)
- **Ad spend per source** per month: entered here or under marketing; used for cost per lead and cost per admission

### Profit
- **Profit for the period** = collected revenue − expenses paid (cash basis, simple and what most founders mean)
- Optional accrual view: billed revenue − expenses incurred
- By branch; month-by-month chart; expense breakdown pie
- This is a management view, not accounting. Export for the accountant (CSV of receipts, invoices, expenses, supplier bills with GST columns).

---

## 8. Trainers and team

- Per trainer: sessions scheduled vs taken, late starts, student attendance %, average scores, assignment grading turnaround, rating, payout this month
- Per counsellor: leads, response time, follow-up compliance, admissions, revenue, average discount
- Staff attendance from QR check-in: present days, late arrivals

---

## 9. Reports

Every report: filters, sort, totals row, **CSV** and **PDF** export (exports logged in the audit log), saved filter presets.

| Area | Reports |
|---|---|
| Admissions | Admissions register, by source, by counsellor, drop-outs, discounts |
| Students | Student list, birthdays, documents missing, ID cards, alumni |
| Attendance | Session registers, batch grid, low attendance, staff check-ins |
| Fees | Collections (day book), receipts, dues and ageing, refunds, voids, cash day close, GST summary |
| Courses | Course performance, batch performance, fill rate |
| Online | Sales, invoices, progress, completion, assignments pending |
| Certificates | Issued, eligible not issued, revoked |
| CRM | Leads, funnel, sources and posters, lost reasons, counsellor performance |
| Inventory | Stock on hand, movements, kits pending, consumables per batch, purchases, supplier balances, expiry |
| Parlour | Every report in [06 § Reports](06-parlour-salon.md#12-reports) |
| Finance | Revenue by stream, expenses by category, profit by month and branch, trainer and stylist payouts |
| Security | Sign-in log, QR events, audit log |

Scheduled reports: any saved report can be emailed weekly or monthly to chosen staff (worker).

---

## 10. Daily summary

At 9 pm (setting) the Owner gets a WhatsApp message (utility template) and an email:

```
{Academy name} · Mon 1 Dec
Enquiries 18 (Instagram 9, WhatsApp 6, Walk-in 3)
Admissions 3 · ₹1,28,000 booked
Collected ₹86,500 (UPI 52k, Cash 21k, Razorpay 13.5k)
Online sales 4 · ₹11,960
Overdue fees ₹3,42,000 (27 students)
Classes 9 · Attendance 88%
Parlour 22 clients · ₹38,400 · rating 4.7
Low stock: 4 items
```

With a link to the dashboard (signs in by QR on the computer, or opens directly on the phone if signed in). Weekly version on Monday mornings with week-on-week change.

---

## 11. AI assistant

Copied from the E-Commerce project (`/mcp/academy`, OAuth 2.1, read-only, only roles with the `ai` permission). Tools:

| Tool | Answers |
|---|---|
| `academy_summary` | Numbers for a period: enquiries, admissions, collections, dues, expenses, profit |
| `list_admissions` | Admissions with filters |
| `fee_dues` | Overdue and upcoming dues |
| `course_performance` | Per course measures |
| `batch_status` | Running and upcoming batches, fill, attendance |
| `lead_funnel` | Funnel and sources |
| `follow_ups` | Overdue follow-ups by counsellor |
| `low_stock` | Stock alerts |
| `parlour_summary` | Appointments, bills, stylist sales, no-shows for a period |
| `find_student` | Student summary (no ID proof data, no documents) |

Example questions: "How many admissions did we get from Instagram this month?", "Which batches starting in January are less than half full?", "Who owes more than ₹10,000 and is 30 days overdue?"

---

## 12. Definitions

So every number means the same thing everywhere:

| Term | Meaning |
|---|---|
| Enquiry | A new lead created in the period (returns of existing leads not counted again) |
| Admission | An enrolment confirmed in the period (offline admission confirmed or online purchase paid). Drafts don't count. |
| Conversion rate | Admissions from leads created in the period ÷ leads created in the period (cohort view), with a toggle for simple admissions ÷ enquiries |
| Collected | Payments received in the period minus refunds paid in the period; voided receipts excluded |
| Billed | Fee plan totals of admissions in the period + online invoices + desk sale invoices |
| Pending fees | Instalments due on or before today and unpaid |
| Overdue | Pending for more than the grace days (setting, default 0) |
| Fill rate | Students enrolled ÷ batch capacity |
| Completion rate | Enrolments completed ÷ enrolments that reached their end date |
| Attendance % | As defined in [01 § Attendance](01-academy-management.md#7-attendance) |
| Profit | Collected − expenses paid in the period |

---

## 13. Business rules to unit test

- Every definition above, especially collected with refunds and voids, and conversion as a cohort
- Ageing buckets on boundary days
- Course margin with trainer pay rules (per session, salary share by hours, % of fees)
- Recurring expense creation without duplicates
- Period comparisons across month and financial-year boundaries, in the academy's time zone
