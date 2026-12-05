# 6. Parlour (salon)

> **Built so far (lean Phase 13):** services, appointments, bills (A5 / 80 mm, optional GST), clients, the Stylist's own-appointments view, guest booking at `/book`, regular-client login, booking requests in Enquiries, staff shown on the Services page, then **packages**, **memberships**, **gift vouchers** and **client marketing** (WhatsApp links, sent by hand). In the admin panel this area is called **Appointments** and stylists are **Staff**. The rest of this document is the fuller spec; wallet, loyalty points, commissions, shifts, the walk-in queue, automatic reminders and the student clinic were dropped and are not planned.

Many beauty academies also run a parlour. This area runs the parlour side: services, clients, appointments, billing, packages, memberships, gift vouchers, bridal bookings and client marketing. It shares staff, branches, payments, WhatsApp messages and the founder dashboard with the academy.

It is a **feature switch**: an academy without a parlour hides it, and a parlour without an academy can switch off the academy areas and use BeautyDesk as parlour software only.

Module: `parlour` (services, appointments, bills, packages, memberships, vouchers, marketing), plus shared `payments` and `crm`.

**Contents**
1. [How it connects to the academy](#1-how-it-connects-to-the-academy)
2. [Services menu](#2-services-menu)
3. [Clients](#3-clients)
4. [Appointments](#4-appointments)
5. [Billing (POS)](#5-billing-pos)
6. [Packages, memberships and gift vouchers](#6-packages-memberships-and-gift-vouchers)
7. [Bridal and event bookings](#7-bridal-and-event-bookings)
8. [Client marketing and feedback](#8-client-marketing-and-feedback)
9. [Reports](#9-reports)
10. [Admin screens](#10-admin-screens)
11. [Business rules to unit test](#11-business-rules-to-unit-test)

---

## 1. How it connects to the academy

| Shared | How |
|---|---|
| **Staff and roles** | Stylists and receptionists are staff members. A trainer can also be a stylist. New roles: **Stylist** and **Receptionist**. |
| **Branches** | A branch can be academy only, parlour only, or both. Stations (chairs, beds, rooms) belong to a branch, like classrooms. |
| **Payments** | Razorpay, UPI, cash and card, the same cash book and day close ([01 § Fees](01-academy-management.md#8-fees)) |
| **CRM** | Parlour enquiries (especially bridal) are leads with type **Parlour**, in their own pipeline ([03](03-enquiries-crm.md)) |
| **Students** | Alumni can be hired as stylists. |
| **Founder dashboard** | Parlour revenue is its own stream next to course fees and online sales ([05](05-founder-dashboard.md)) |

A **client** and a **student** are separate records. When they share a phone number they are linked, so one person's history shows in both places.

---

## 2. Services menu

| Field | Notes |
|---|---|
| Category | Hair, skin, makeup, nails, waxing, threading, spa, bridal, men's grooming… (editable) |
| Name, description, photo | Shown on the public booking page (both languages) |
| Duration | Minutes, plus optional processing time when the stylist is free (for example hair colour) |
| **Price** | One price, or a price by **stylist level** (junior, senior, expert) or by **length** (short / medium / long hair) |
| GST | Rate, inclusive or added (salon services are usually 18%) |
| Station type needed | Chair, bed, pedicure station, private room |
| Who can do it | Stylists with this skill |
| Rebook after | Days (for example colour retouch 30, facial 21, eyebrows 14), to spot clients due back |
| Patch test needed | For colour and some skin treatments. The client must have a valid patch test on record. |
| Online booking | On or off, deposit needed or not |
| Active, sort order | |

**Combos:** several services at a combo price (for example "Party ready: blow-dry + makeup + nails").

---

## 3. Clients

- Phone first (OTP not needed at the desk). Name, gender, date of birth, anniversary, email, address, photo, how they found us, tags (VIP, regular, bridal)
- **Beauty profile:** skin type, hair type, allergies and sensitivities, preferred stylist, preferred products, notes. Allergies show as a red flag on every appointment.
- **Patch tests:** date, product, result, valid until
- **Before / after photos** per visit, private, used for marketing only with the client's consent
- **History:** visits, services, stylists, amount spent, packages, vouchers, feedback, no-shows
- **Numbers:** first visit, last visit, visits, lifetime spend, average bill, days since last visit
- **Client portal** (the third login, after staff and students; same PWA as students with client menus, signed in by phone OTP): book, upcoming appointments, packages and membership, bills

---

## 4. Appointments

### Calendar
- Day and week views by **stylist** (columns) or by **station**; colours by status; drag to move or resize; overlapping bookings refused unless overbooking is allowed
- **Statuses:** booked → confirmed → checked in → in service → done (billed); or cancelled, no-show
- An appointment can have several services, done by different stylists one after another or at the same time

### Ways to book
| Channel | How |
|---|---|
| **Desk / phone** | Receptionist books from the calendar: client (search or quick add), services, stylist (or "any"), time. The first free slot is suggested. |
| **Online booking page** | `/book`: choose services, stylist or any, date and time from free slots, phone OTP, optional deposit by Razorpay |

### Rules
- Free slots are worked out from existing bookings, service duration and stations of the right type
- **Deposits:** required for chosen services (bridal, long treatments) or for clients with past no-shows; kept on cancellation within N hours (setting)
- **No-show:** marked by the desk; the count shows on the client; after X no-shows online booking needs a deposit

---

## 5. Billing (POS)

A fast bill screen, built for a tablet or the reception computer:

1. Open from the appointment (services and stylists already filled in), or start a walk-in bill
2. Add services, packages, memberships, gift vouchers
3. Change stylist per line
4. Discounts: per line or on the bill, % or amount, reason, role limit (as fees); coupon; membership discount applied automatically
5. Redeem: package sessions, gift voucher
6. **Pay:** cash, UPI (a `upi://pay` link with the exact amount and bill number; the desk confirms when it arrives), card, Razorpay link, or split across several; tip (to a stylist)
7. **GST invoice** (series per branch), on WhatsApp and printed on a thermal printer (80 mm layout) or A4
8. Closing the bill: appointment marked done, feedback request scheduled

- **Credit note / refund** instead of editing a closed bill (needs `parlour.refund`)
- **Pending bills:** bills saved but unpaid, for example for regular clients who pay monthly
- **Day close** shares the cash book with academy fee collection

---

## 6. Packages, memberships and gift vouchers

| | What it is | Rules |
|---|---|---|
| **Package** | A prepaid set of services, for example "6 facials for ₹9,000" or "Bridal package: trial + engagement + wedding" | Validity days; which services count; transferable or not; sessions left shown on every visit |
| **Membership** | A paid plan, for example ₹2,000 a year for 15% off all services | Discount %; validity |
| **Gift voucher** | Fixed amount or a service, with a code | Validity; one use or until the balance is used up; can be sold online |

Unused package sessions and voucher balances are money owed to clients. The dashboard can show this as **package and voucher liability**.

---

## 7. Bridal and event bookings

High-value bookings that need a quote, an advance and several dates.

1. **Enquiry** (website bridal form, phone, walk-in) → lead of type Parlour in the **Bridal pipeline**: New → Quote sent → Trial booked → Advance paid → Confirmed → Done, or Lost
2. **Quote:** events (engagement, mehendi, wedding, reception), people (bride, family members), services per person, artist, place (at the parlour or on location with a travel charge), date and time. Quote PDF on WhatsApp.
3. **Trial session** booked as an appointment
4. **Advance** by Razorpay link; balance due date
5. **Event days** appear on the calendar, blocking the artists' time (with travel time for on-location work)
6. **Checklist** per event (what to carry, assistant, transport)
7. **After the event:** final bill, photos (with consent) for the portfolio, review request

Senior students can be assigned as assistants on bridal jobs.

---

## 8. Client marketing and feedback

- **Built:** Appointments → Marketing picks a group of clients (not seen for 30 / 60 / 90 / 180 days, membership ending in the next 30 days, package sessions left, or everyone who has visited) and a message (`{name}` becomes the first name; the default is in Settings → Appointments). Each row opens WhatsApp with the message ready; staff press send. Nothing is sent automatically, so no WhatsApp templates are needed.
- **Feedback** (not built): WhatsApp after the bill: rate 1–5 and a comment. 4 or 5 stars → link to the Google review page. 1 to 3 → alert to the manager to call back.

---

## 9. Reports

- Parlour revenue by day, branch, category, service, stylist; services vs packages
- **Stylist performance:** services, revenue, average bill, rebooking rate, rating
- **Clients:** new vs returning, retention (came back within 90 days), lapsed list, top spenders, average visit gap
- **Appointments:** bookings by channel, no-show and cancellation rate, chair use % (booked minutes ÷ available minutes)
- **Packages and vouchers:** sold, redeemed, expired, liability
- **Service profit:** price − consumables cost
- **Bridal:** enquiries, quotes, conversion, revenue per event
- **Feedback:** average rating by stylist and service, low ratings
- GST summary combined with the academy

---

## 10. Admin screens

| Menu | Screens |
|---|---|
| **Parlour → Calendar** | Day / week by stylist or station |
| **→ Bills** | New bill (POS), open bills, closed bills, credit notes |
| **→ Clients** | List with filters, client page (profile, beauty profile, patch tests, photos, history, packages, membership, vouchers, feedback) |
| **→ Services** | Menu, categories, combos, prices by level |
| **→ Packages** | Packages, memberships, gift vouchers sold |
| **→ Bridal** | Pipeline, quotes, events calendar |
| **→ Marketing** | Pick a group of clients, WhatsApp each one |
| **→ Feedback** | Ratings, alerts |
| **Settings → Parlour** | GST rate and inclusive or not, gift voucher validity, the default marketing message |

Public: `/book` (online booking), `/book/[appointmentId]` (manage booking), `/feedback/[code]`, `/voucher/[code]`.

---

## 11. Business rules to unit test

- Free slot finder: existing bookings, processing time, station type, several services in a row
- Price by stylist level and by length; combo prices
- Bill totals: line and bill discounts, membership discount, coupon, GST inclusive / added, rounding
- Bill totals: membership % on services only, then the desk's discount, GST (none on vouchers sold), then the voucher pays what it can (built: `tests/unit/parlour.test.ts`)
- Package validity and sessions left; voucher balance and expiry
- Consumables deducted per service on bill close
- Deposit kept or refunded by the cancellation window
- Marketing groups: not seen for N days, membership ending, sessions left
- UPI pay link format (`upi://pay?pa=…&pn=…&am=…&tn=…`)
