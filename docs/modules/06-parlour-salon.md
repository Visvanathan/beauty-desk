# 6. Parlour (salon)

Many beauty academies also run a parlour. This area runs the parlour side: services, clients, appointments, billing, packages and memberships, stylist commissions, bridal bookings and client marketing. It shares staff, branches, stock, payments, WhatsApp, QR and the founder dashboard with the academy.

It is a **feature switch**: an academy without a parlour hides it, and a parlour without an academy can switch off the academy areas and use BeautyDesk as parlour software only.

Modules: `parlour` (services, appointments, billing), `clients`, `packages`, `commissions`, plus shared `inventory`, `payments`, `crm`, `whatsapp`, `qr`.

**Contents**
1. [How it connects to the academy](#1-how-it-connects-to-the-academy)
2. [Services menu](#2-services-menu)
3. [Clients](#3-clients)
4. [Appointments](#4-appointments)
5. [Billing (POS)](#5-billing-pos)
6. [Packages, memberships, wallet and gift vouchers](#6-packages-memberships-wallet-and-gift-vouchers)
7. [Stylists and commissions](#7-stylists-and-commissions)
8. [Bridal and event bookings](#8-bridal-and-event-bookings)
9. [Student clinic](#9-student-clinic)
10. [QR in the parlour](#10-qr-in-the-parlour)
11. [Client marketing and feedback](#11-client-marketing-and-feedback)
12. [Reports](#12-reports)
13. [Admin screens](#13-admin-screens)
14. [Business rules to unit test](#14-business-rules-to-unit-test)

---

## 1. How it connects to the academy

| Shared | How |
|---|---|
| **Staff and roles** | Stylists and receptionists are staff members. A trainer can also be a stylist. New roles: **Stylist** and **Receptionist**. |
| **Branches** | A branch can be academy only, parlour only, or both. Stations (chairs, beds, rooms) belong to a branch, like classrooms. |
| **Inventory** | Products sold at the parlour and consumables used in services come from the same stock ([04](04-inventory-operations.md)). Each service can use up stock automatically. |
| **Payments** | Razorpay, UPI, cash and card, the same cash book and day close ([01 § Fees](01-academy-management.md#8-fees)) |
| **CRM** | Parlour enquiries (especially bridal) are leads with type **Parlour**, in their own pipeline ([03](03-enquiries-crm.md)) |
| **WhatsApp and Instagram** | Same inbox. The auto-reply menu offers "Book an appointment" next to "Courses". |
| **QR** | Client check-in, UPI pay QR on bills, feedback QR ([section 10](#10-qr-in-the-parlour)) |
| **Students** | Students can practise on real clients in a **student clinic** ([section 9](#9-student-clinic)). Alumni can be hired as stylists. |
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
| **Consumables** | Items and quantities used per service (for example 1 wax strip pack portion, 20 ml cleanser). Deducted from stock when the bill is closed. |
| Rebook after | Days (for example colour retouch 30, facial 21, eyebrows 14), used for reminders |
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
- **History:** visits, services, stylists, products bought, amount spent, packages, wallet, feedback, no-shows
- **Numbers:** first visit, last visit, visits, lifetime spend, average bill, days since last visit
- **Client portal** (the third login, after staff and students; same PWA as students with client menus, signed in by phone OTP or QR): book, upcoming appointments, packages and wallet balance, bills, loyalty points

---

## 4. Appointments

### Calendar
- Day and week views by **stylist** (columns) or by **station**; colours by status; drag to move or resize; overlapping bookings refused unless overbooking is allowed
- Stylist shifts and breaks shown; leave blocks the column
- **Statuses:** booked → confirmed → checked in → in service → done (billed); or cancelled, no-show
- An appointment can have several services, done by different stylists one after another or at the same time

### Ways to book
| Channel | How |
|---|---|
| **Desk / phone** | Receptionist books from the calendar: client (search or quick add), services, stylist (or "any"), time. The first free slot is suggested. |
| **Online booking page** | `/book`: choose services, stylist or any, date and time from free slots, phone OTP, optional deposit by Razorpay |
| **WhatsApp** | The auto-reply menu offers "Book an appointment" with a link to `/book`, prefilled with the phone number |
| **Instagram** | "Book" button in the chat menu (copied social module) |
| **Walk-in queue** | Walk-ins join a queue with an estimated wait; the screen at reception shows the queue |

### Rules and reminders
- Free slots are worked out from shifts, breaks, existing bookings, service duration and stations of the right type
- **Reminders on WhatsApp:** when booked, the day before (with "Confirm / Reschedule" buttons), 2 hours before
- **Deposits:** required for chosen services (bridal, long treatments) or for clients with past no-shows; kept on cancellation within N hours (setting)
- **No-show:** marked by the desk; the count shows on the client; after X no-shows online booking needs a deposit
- **Reschedule and cancel** by the client from the link in the reminder, up to N hours before

---

## 5. Billing (POS)

A fast bill screen, built for a tablet or the reception computer:

1. Open from the appointment (services and stylists already filled in), or start a walk-in bill
2. Add services, products (scan barcode), packages, memberships, gift vouchers
3. Change stylist per line (decides commission)
4. Discounts: per line or on the bill, % or amount, reason, role limit (as fees); coupon; membership discount applied automatically
5. Redeem: package sessions, wallet balance, gift voucher, loyalty points
6. **Pay:** cash, UPI (dynamic UPI QR with the amount on the customer screen), card, Razorpay link, wallet, or split across several; tip (to a stylist)
7. **GST invoice** (series per branch), on WhatsApp and printed on a thermal printer (80 mm layout) or A4
8. Closing the bill: stock out for products and service consumables, commissions recorded, points earned, appointment marked done, feedback request scheduled

- **Credit note / refund** instead of editing a closed bill (needs `parlour.refund`)
- **Pending bills:** bills saved but unpaid, for example for regular clients who pay monthly
- **Day close** shares the cash book with academy fee collection

---

## 6. Packages, memberships, wallet and gift vouchers

| | What it is | Rules |
|---|---|---|
| **Package** | A prepaid set of services, for example "6 facials for ₹9,000" or "Bridal package: trial + engagement + wedding" | Validity days; which services count; transferable or not; sessions left shown on every visit |
| **Membership** | A paid plan, for example ₹2,000 a year for 15% off all services | Discount % by category; validity; auto-renew reminder |
| **Wallet (prepaid)** | Client pays ₹10,000 and gets ₹11,000 to spend | Bonus rules; validity; balance on every bill |
| **Gift voucher** | Fixed amount or a service, with a code and QR | Validity; one use or until the balance is used up; can be sold online |
| **Loyalty points** | Points for every ₹100 spent | Earn and burn rates; expiry; not on discounted lines (setting) |

Unused package sessions and wallet balances are money owed to clients. The dashboard shows this as **package and wallet liability**.

---

## 7. Stylists and commissions

- **Stylist profile:** level (junior, senior, expert), skills (services they can do), shift pattern, chair, photo for the booking page
- **Commission rules,** most specific first: by stylist + service, by stylist level + category, or a default. Each is a % of the service amount (before or after discount, a setting) or a fixed amount. Separate rule for product sales.
- **Targets:** monthly service and product sales targets with slabs (for example 10% up to ₹50,000, 15% above)
- **Tips** go to the stylist in full
- **Payout statement** per month: services done, sales, commission by slab, tips, deductions → approved → expense entry (shared with trainer payouts in [05](05-founder-dashboard.md#7-expenses-and-profit))
- **Stylist's own view** (staff app or admin): today's appointments, client notes and allergies, own sales and commission so far this month

---

## 8. Bridal and event bookings

High-value bookings that need a quote, an advance and several dates.

1. **Enquiry** (Instagram, WhatsApp, website) → lead of type Parlour in the **Bridal pipeline**: New → Quote sent → Trial booked → Advance paid → Confirmed → Done, or Lost
2. **Quote:** events (engagement, mehendi, wedding, reception), people (bride, family members), services per person, artist, place (at the parlour or on location with a travel charge), date and time. Quote PDF on WhatsApp.
3. **Trial session** booked as an appointment
4. **Advance** by Razorpay link; balance due date
5. **Event days** appear on the calendar, blocking the artists' time (with travel time for on-location work)
6. **Checklist** per event (products to carry, kit, assistant, transport) and a kit check-out from inventory
7. **After the event:** final bill, photos (with consent) for the portfolio, review request

Senior students can be assigned as assistants on bridal jobs (counts as practical hours, see the next section).

---

## 9. Student clinic

This links the academy and the parlour.

- **Clinic days:** parlour slots where students do services under a trainer, at a lower **clinic price** (set per service)
- Bookable online as "Student clinic" so clients know what to expect
- The appointment has a student (or several) and a supervising trainer
- Afterwards the trainer gives the student a practical score with photos. It counts towards their assessments ([01 § Assessments](01-academy-management.md#10-assessments)) and their **practical hours**.
- Students see their clinic hours and feedback in the portal
- Model calls: a course can ask for models for an exam day; clients book a free or low-price slot

---

## 10. QR in the parlour

Built on the shared QR system ([QR-LOGIN.md](../QR-LOGIN.md)):

| QR | Where | Does |
|---|---|---|
| **Client check-in** | Reception kiosk shows a QR; or the client shows the QR from their booking message | Marks the appointment checked in and alerts the stylist |
| **UPI pay QR** | Customer screen or the printed bill | `upi://pay` QR with the exact amount and bill number; the desk confirms when it arrives |
| **Feedback QR** | Mirror stickers, the bill | Opens the feedback page for that visit or branch |
| **Loyalty card / client QR** | Client portal, WhatsApp | The desk scans it to open the client, their packages, wallet and points |
| **Gift voucher QR** | Voucher PDF | The desk scans it to redeem |
| **Booking poster QR** | Shop window, flyers | Opens `/book`, with the source tagged for marketing reports |
| **Staff check-in** | Same as the academy | Stylist attendance and shift lateness |

---

## 11. Client marketing and feedback

- **Rebooking reminders:** WhatsApp when a service's "rebook after" days have passed ("Time for your colour retouch? Book here")
- **Birthday and anniversary offers:** automatic message with a voucher code
- **Win-back:** clients not seen for 60 / 90 days get a "We miss you" offer (days and offer set in Settings)
- **Package expiry and low balance** reminders
- **Feedback:** WhatsApp after the bill: rate 1–5 and a comment. 4 or 5 stars → link to the Google review page. 1 to 3 → alert to the manager to call back.
- **Broadcasts** to client segments (copied module): last visit, spend, service category, membership, tags
- Consent and STOP handling as for leads and students

---

## 12. Reports

- Parlour revenue by day, branch, category, service, stylist; services vs products vs packages
- **Stylist performance:** services, revenue, average bill, rebooking rate, product sales, rating, commission
- **Clients:** new vs returning, retention (came back within 90 days), lapsed list, top spenders, average visit gap
- **Appointments:** bookings by channel, no-show and cancellation rate, chair use % (booked minutes ÷ available minutes)
- **Packages and wallet:** sold, redeemed, expired, liability
- **Service profit:** price − consumables cost − commission
- **Bridal:** enquiries, quotes, conversion, revenue per event
- **Feedback:** average rating by stylist and service, low ratings
- GST summary combined with the academy

---

## 13. Admin screens

| Menu | Screens |
|---|---|
| **Parlour → Calendar** | Day / week by stylist or station, walk-in queue |
| **→ Bills** | New bill (POS), open bills, closed bills, credit notes |
| **→ Clients** | List with filters, client page (profile, beauty profile, patch tests, photos, history, packages, wallet, points, feedback) |
| **→ Services** | Menu, categories, combos, prices by level |
| **→ Packages** | Packages, memberships, gift vouchers, loyalty settings |
| **→ Bridal** | Pipeline, quotes, events calendar |
| **→ Stylists** | Profiles, shifts, commission rules, payouts |
| **→ Clinic** | Clinic days, student assignments |
| **→ Feedback** | Ratings, alerts |
| **Settings → Parlour** | Booking rules, deposits, cancellation window, reminders, invoice format, thermal printer, rebooking and win-back offers |

Public: `/book` (online booking), `/book/[appointmentId]` (manage booking), `/feedback/[code]`, `/voucher/[code]`.

---

## 14. Business rules to unit test

- Free slot finder: shifts, breaks, leave, processing time, station type, several services in a row
- Price by stylist level and by length; combo prices
- Bill totals: line and bill discounts, membership discount, coupon, GST inclusive / added, rounding
- Redemption order: package sessions, then vouchers, then wallet; split payments add up exactly
- Commission: rule priority, before / after discount, target slabs, product commission, tips
- Package validity, sessions left, transfer rules; wallet bonus and expiry
- Loyalty earn and burn, expiry, excluded lines
- Consumables deducted per service on bill close
- Deposit kept or refunded by the cancellation window
- Rebooking reminder dates; win-back selection
- UPI pay link format (`upi://pay?pa=…&pn=…&am=…&tn=…`)
