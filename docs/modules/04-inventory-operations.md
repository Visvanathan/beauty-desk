# 4. Inventory and operations

Makeup kits, beauty products, consumables and equipment: what is in stock at each branch, what was bought, what went to which student or class, and what it cost.

Modules: `inventory`, `purchases`. Can be switched off as a whole for academies that don't track stock.

**Contents**
1. [Items](#1-items)
2. [Stock and locations](#2-stock-and-locations)
3. [Kits](#3-kits)
4. [Suppliers and purchases](#4-suppliers-and-purchases)
5. [Distribution](#5-distribution)
6. [Stock counts and adjustments](#6-stock-counts-and-adjustments)
7. [Alerts](#7-alerts)
8. [Reports](#8-reports)
9. [Admin screens](#9-admin-screens)
10. [Business rules to unit test](#10-business-rules-to-unit-test)

---

## 1. Items

| Field | Notes |
|---|---|
| Name, brand, shade / variant | "Foundation · Brand X · Shade 220" |
| SKU, barcode | Barcode can be scanned with the same scanner as QR codes |
| Type | **Kit item** (given to students), **Product for sale** (sold at the desk), **Consumable** (used up in class: cotton, wipes, disposable mascara wands, spatulas, sanitiser), **Tool / equipment** (ring lights, chairs, hair dryers, kept and tracked, not used up) |
| Category | Face, eyes, lips, brushes, hair, nails, skin, hygiene, equipment… (editable) |
| Unit | Piece, box, bottle, ml, g, pack (with pack size: 1 box = 100 pieces) |
| Cost price | Last purchase price; stock value uses **weighted average cost** |
| Selling price, GST %, HSN | For desk sales |
| Reorder level, reorder quantity | Per branch |
| Track expiry | On → stock is kept in **lots** with expiry dates; issue uses the earliest expiry first |
| Photo, notes, active switch | |

**Tools / equipment** also keep: serial number, purchase date, assigned classroom, condition, service due date.

---

## 2. Stock and locations

- Stock is kept **per branch** (each branch is one store location). Optional sub-locations: main store, classroom shelf.
- Every change is a **stock movement** row: item, branch, quantity (+ / −), type, reference (purchase, kit issue, sale, transfer, adjustment, class usage), cost, who, when. Current stock is the sum, also kept in a `StockLevel` row per item per branch for speed (updated in the same transaction).
- **Transfer** between branches: send (stock out at A, "in transit") → receive (stock in at B). Part-receive allowed; differences logged.
- Stock can't go below zero unless the Owner switches on "allow negative stock" (useful while setting up).

---

## 3. Kits

- A **kit** is a named list of items with quantities: "Bridal Makeup Kit 2027" = 1 foundation palette, 1 concealer palette, 12 brushes set, 1 eyeshadow palette…
- **Choices inside a kit:** an item line can be "choose one of" (for example a foundation in the student's shade); the shade is picked at issue time
- A course links to one kit (or none). The enrolment records the kit at admission: **included in fee**, **bought separately** (kit fee in the fee plan), or **student brings own**.
- **Kit cost** = sum of item average costs; shown on the course page in admin to see the margin
- **Kit versions:** editing a kit makes a new version from a date; students keep the version they were promised at admission

---

## 4. Suppliers and purchases

- **Suppliers:** name, contact person, phone, WhatsApp, email, GSTIN, address, payment terms (days), bank / UPI details, items they supply with last prices
- **Purchase order (PO):** supplier, branch, items, quantities, prices, GST, expected date, notes. Status: draft → sent (PDF on WhatsApp / email) → part received → received → closed / cancelled
- **Suggested PO:** items below reorder level at a branch, grouped by their usual supplier
- **Receiving (GRN):** against a PO or without one; quantities received, lot and expiry for tracked items, damaged / short noted; stock goes in at the received cost
- **Supplier bill:** bill number, date, amount, GST, file upload, linked to receipts of goods; due date from payment terms
- **Supplier payments:** amount, mode, reference; bills marked part paid / paid; supplier balance (what we owe)
- Purchase bills and supplier payments feed the **expenses** view in the founder dashboard (as "Kit and product purchases") so they aren't entered twice

---

## 5. Distribution

### Kit issue to students
1. The store keeper or desk scans the student's **ID card QR** ([QR-LOGIN.md § 10](../QR-LOGIN.md#10-student-id-card-qr)) or searches by name / admission number.
2. The student's kit opens with each line: promised, already issued, pending.
3. Tick what is handed over now (pick shades for choice lines; lots chosen automatically by earliest expiry).
4. Save → stock goes down at that branch, kit record updated, a **kit issue slip** (PDF / WhatsApp) lists what was given. Optional: the student confirms on their phone or signs on screen.
- **Part issue** is normal (an item out of stock); pending items show on the student profile, the batch page ("kits pending: 4 students") and in the morning list.
- **Kit issue rule** (setting): issue only after the first instalment (or the kit fee) is paid.
- **Replacement / damaged:** issue again with a reason; charged or free.
- **Returns:** a dropped student returns items; stock back in if unused.

### Class consumables
- Per class session, the trainer or store keeper records consumables used (or uses the **batch default**: per student per session quantities set on the course, for example 4 cotton pads, 2 disposable wands)
- Optional "auto-deduct by attendance": after the register closes, default quantities × students present are deducted
- **Consumables cost per batch** in reports

### Equipment use
- Tools assigned to a classroom or trainer; checked out / checked in for outdoor shoots or events

### Desk sales
- Sell products to students or walk-ins from the desk: scan items, quantity, price, discount, payment mode; GST invoice; stock out
- Student sales show on the student's profile and in revenue as "Product sales"

---

## 6. Stock counts and adjustments

- **Stock count:** choose branch and categories (or all), print or use a phone count sheet, enter counted quantities; the system shows differences and value; confirm → adjustments made
- **Adjustment:** item, quantity +/−, reason (damaged, expired, lost, found, sample used, correction), needs `inventory.adjust`, logged
- **Expired stock:** list of lots past expiry with one-click write-off

---

## 7. Alerts

| Alert | To | When |
|---|---|---|
| Below reorder level | Store keeper, Manager | Daily 8 am + on the dashboard |
| Expiring within N days (setting, default 60) | Store keeper | Daily |
| Kits pending for a running batch | Store keeper, desk | Daily, and on the batch page |
| Not enough stock for an upcoming batch's kits | Store keeper, Manager | When a batch is 14 days from start |
| Supplier bills due | Accountant | Daily |
| Equipment service due | Manager | Weekly |

---

## 8. Reports

- **Stock on hand** per branch with value (weighted average cost)
- **Movement history** per item, filterable by type and date
- **Kit cost per student** and **kit margin per course** (kit fee charged − kit cost)
- **Consumables cost per batch / per student** and trend
- **Purchases** by supplier, item, month; supplier balances
- **Desk sales** by item and month, with margin
- **Dead stock:** no movement for 90 days
- **Expiry losses** per month

---

## 9. Admin screens

| Menu | Screens |
|---|---|
| **Inventory** | Items, item page (stock per branch, lots, movements), kits, stock on hand, transfers, stock counts, adjustments, expiring |
| **Issue** | Kit issue (scan screen), consumables usage, desk sale |
| **Purchases** | Suppliers, purchase orders, suggested PO, receive goods, supplier bills, supplier payments |
| **Equipment** | List, assignment, check-out / in, service |

The kit issue screen and desk sale are built phone-first so the store keeper can use the staff app or a tablet.

---

## 10. Business rules to unit test

- Weighted average cost on receipt; value after mixed in / out
- Pack conversions (box ↔ piece)
- Earliest-expiry-first lot picking; expired lots never picked
- Kit pending calculation with part issues, choice lines, replacements, returns
- Kit version kept per enrolment
- No negative stock unless allowed
- Transfer in transit and part receive
- PO status from received quantities
- Supplier balance from bills and payments
- Auto-deduct consumables by attendance count
