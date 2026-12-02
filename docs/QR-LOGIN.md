# QR login and the QR system

QR login is the core feature of BeautyDesk. Students, trainers and staff sign in by scanning a QR code instead of typing a password. The same QR system marks attendance, issues kits, identifies students at the desk and proves certificates are genuine.

This document is the full specification: every flow, its screens, its rules, the tables behind it and the security checks.

**Contents**
1. [Why QR login](#1-why-qr-login)
2. [The QR codes at a glance](#2-the-qr-codes-at-a-glance)
3. [One landing route: `/q/<code>`](#3-one-landing-route-qcode)
4. [Flow A: sign in on a computer by scanning with your phone](#4-flow-a-sign-in-on-a-computer-by-scanning-with-your-phone)
5. [Flow B: welcome QR for new students](#5-flow-b-welcome-qr-for-new-students)
6. [Flow C: mobile app pairing for staff](#6-flow-c-mobile-app-pairing-for-staff)
7. [Flow D: kiosk and lab computers](#7-flow-d-kiosk-and-lab-computers)
8. [Flow E: class attendance by QR](#8-flow-e-class-attendance-by-qr)
9. [Flow F: staff check-in](#9-flow-f-staff-check-in)
10. [Student ID card QR](#10-student-id-card-qr)
11. [Other QR uses: kit issue, certificates, enquiry posters](#11-other-qr-uses)
12. [Fallback sign-in methods](#12-fallback-sign-in-methods)
13. [Sessions and devices](#13-sessions-and-devices)
14. [Security rules](#14-security-rules)
15. [Settings](#15-settings)
16. [Tables](#16-tables)
17. [Code layout](#17-code-layout)
18. [Development and testing](#development-and-testing)

---

## 1. Why QR login

| Problem at a beauty academy | What QR login does |
|---|---|
| Students forget passwords; many don't use email | They sign in with their phone. The phone is the key. |
| Lab and reception computers are shared, and people stay signed in | Sign in by scan, automatic sign-out on kiosks, one tap to sign out everywhere |
| Staff share one admin login | Every staff member signs in as themselves, so every fee entry and discount has a name on it |
| Students share paid online courses with friends | Sign-in needs the student's own phone, and there is a device limit |
| Paper attendance registers get faked | Attendance by a class QR that changes every 15 seconds |
| Fake certificates in the market | Every certificate has a QR that opens a public verify page |

---

## 2. The QR codes at a glance

| QR | Shown where | Scanned by | Lifetime | Result |
|---|---|---|---|---|
| **Web login QR** | Sign-in page of the admin panel and student portal | Signed-in phone (camera app) | 60 s, new one every 30 s | Computer is signed in |
| **Welcome QR** | Admission slip, desk screen, WhatsApp link | New student's phone | 7 days, one use | Student account ready on their phone |
| **App pairing QR** | Admin → Settings → Mobile app | Academy staff app | 2 min, one use | App gets a bearer token |
| **Class QR** | Trainer's class screen (projector, tablet or laptop) | Students' signed-in phones | Changes every 15 s | Student marked present or late |
| **Staff check-in QR** | Reception kiosk screen (or a printed poster with location check) | Staff phones | Changes every 15 s (poster: permanent) | Staff check-in or check-out |
| **Student ID card QR** | Printed ID card, and the student portal | Kiosk, trainer, desk or store-keeper scanner | Until the card is reissued | Identify the student: attendance, kiosk login with PIN, kit issue, fee desk |
| **Certificate QR** | Printed certificate PDF | Anyone | Permanent | Public verify page |
| **Enquiry QR** | Posters, standees, flyers, Instagram story | Anyone | Permanent | Enquiry form tagged with its source |
| **Parlour QRs** | Reception, bills, mirrors, vouchers, shop window | Clients and the desk | Varies | Client check-in, UPI payment with the exact amount, feedback, loyalty card, voucher redeem, online booking ([06-parlour-salon.md § QR](modules/06-parlour-salon.md#10-qr-in-the-parlour)) |

All codes are made with the `qrcode` package (as in the E-Commerce project). In-browser scanning (kiosk, trainer, desk) uses `@zxing/browser`, and the native `BarcodeDetector` API where the browser has it.

---

## 3. One landing route: `/q/<code>`

Every QR that a phone camera scans is a normal HTTPS link: `{APP_URL}/q/<code>`. The phone's camera app opens it in the browser. No app is needed for students.

The first characters of the code say what kind it is, so the route knows which table to look in:

| Prefix | Kind | Example |
|---|---|---|
| `L` | Web login request | `/q/L7fKq2...` |
| `W` | Welcome (student onboarding) | `/q/Wd91Ab...` |
| `C` | Class attendance (signed, not stored) | `/q/C.1842.5893021.x8Hk...` |
| `S` | Staff check-in (signed, not stored) | `/q/S.2.5893021.Pq7m...` |
| `I` | Student ID card | `/q/Ia8Zt0...` |

Certificates use their own readable route, `/verify/<code>`, and enquiry posters use `/e/<slug>`, because these are public and permanent.

Random codes are 22 characters of base64url (128 bits) made with `newToken(16)` from `lib/auth/tokens.ts`. **Only the SHA-256 hash is stored** (`hashToken`), the same way the E-Commerce project stores session tokens. A database leak doesn't reveal usable codes.

Welcome and ID card codes must be printable again (admission slip, reissued card print), so for those two the code is `prefix + HMAC(AUTH_SECRET, kind:nonce)` cut to 22 base64url characters (`modules/students/codes.ts`). The table keeps the random `nonce` and the SHA-256 of the code; without `AUTH_SECRET` a database copy still can't make a working code.

What `/q/<code>` does:
1. Read the prefix, look up the code (or check the signature for `C` and `S`).
2. Unknown, expired or used → a friendly page: "This code has expired. Refresh the page on the computer and scan again."
3. Needs a signed-in phone and there is none → show the phone sign-in (OTP for students, password or OTP for staff) and come back to the same `/q/<code>` afterwards.
4. Otherwise → the screen for that kind (approve sign-in, confirm attendance, open student profile, and so on).

The page is `noindex`, sends `Cache-Control: no-store` and `Referrer-Policy: no-referrer`, so codes don't leak into caches, search engines or other sites.

---

## 4. Flow A: sign in on a computer by scanning with your phone

The main QR login, like WhatsApp Web. It works for the **admin panel** (`/admin/login`, staff and trainers) and the **student portal** (`/login`). The two never mix: a student phone can't approve an admin sign-in, and the other way round.

### 4.1 Steps

```
 Computer (browser)                      Server                               Phone (already signed in)
 ──────────────────                      ──────                               ─────────────────────────
 1. Opens /admin/login ───────────────▶ create QrLoginRequest (PENDING, 60 s)
                                         set cookie bd_qr = browser secret
    shows QR of /q/L<code> ◀─────────── return id + code
    polls status every 2 s ────────────▶
                                                                              2. Camera scans QR, opens /q/L<code>
                                         PENDING → SCANNED (scannedBy = user) ◀──
                                         extend expiry to 2 min
    "Scanned. Approve on your phone." ◀─                                         shows device, place, time;
    shows 2-digit number (staff only)                                            staff: pick the matching number
                                                                              3. Taps Approve
                                         SCANNED → APPROVED ◀──────────────────
 4. Sees APPROVED, posts consume ──────▶ check bd_qr cookie matches
    with bd_qr cookie                    APPROVED → CONSUMED (one time)
                                         create session (method QR)
    redirected to the dashboard ◀─────── clear bd_qr                         "Signed in on Chrome · Windows"
```

### 4.2 Computer screen
- A QR code, the academy logo in the middle, and the line **"Scan with your phone camera"**
- Short steps: 1. Open the camera on the phone where you're signed in. 2. Point it at this code. 3. Tap Approve.
- The QR fades and a new one appears every **30 seconds**. A request lives for 60 seconds, so a code scanned just before it changes still works.
- After 5 minutes with no scan the page stops making codes and shows **"Show QR again"**, so an open tab doesn't create requests all day.
- After a scan: **"Scanned by Priya S. Approve on your phone."** For staff it also shows a large 2-digit number.
- Links under the QR: **"Sign in with phone number"** (students, OTP) and **"Sign in with email and password"** (staff, if allowed in Settings).

### 4.3 Phone screen
- **"Sign in to {academy name} admin?"** (or "student portal"). The academy's own name and logo, never the product name.
- The computer's details: browser and system (from the user agent), approximate city (from the IP, optional), IP address and the time
- **Staff:** three numbers to pick from; only the one on the computer screen continues. A wrong pick denies the request.
- **Approve** and **"This wasn't me"** buttons
- The warning line: *Only approve if you are signing in on a computer in front of you right now. Academy staff will never ask you to scan a code.*
- If the computer's IP is in a different city or country from the phone, a red warning shows above the buttons.
- "This wasn't me" denies the request, records a security event, alerts the Owner (for staff accounts) and offers **"Sign out all my other devices"**.

### 4.4 States

| From | To | When |
|---|---|---|
| — | `PENDING` | Sign-in page asks for a code |
| `PENDING` | `SCANNED` | A signed-in phone of the right kind opens the link. Only the first phone wins. |
| `SCANNED` | `APPROVED` | The **same** user taps Approve (and picks the right number, for staff) |
| `SCANNED` | `DENIED` | "This wasn't me", or wrong number |
| `APPROVED` | `CONSUMED` | The computer that made the request (matching `bd_qr` cookie) collects its session |
| `PENDING` / `SCANNED` / `APPROVED` | `EXPIRED` | Past `expiresAt` (PENDING 60 s; SCANNED and APPROVED 2 min from the scan) |

Every change is a single conditional update (`updateMany` with the expected old status in `where`), so two phones or two tabs can't both win. This is the same pattern as `consumePairingCode` in the E-Commerce project.

### 4.5 Who may approve
- The phone must be signed in with a **trusted session**: one started by phone OTP, password, the welcome QR or app pairing. Sessions that were themselves started by QR approval or on a kiosk **can't approve**. So a stolen or forgotten computer session can't be used to sign in more computers.
- The user must be active. Staff must also have a role that allows the admin panel. Students must not be blocked or on hold (if Settings blocks portal access while on hold).
- Staff only: if **"Staff QR sign-in only from academy network"** is on, the computer's IP must be in the allowed list.

### 4.6 Status check (computer side)
- Polling `GET /api/qr/login/<id>` every 2 seconds, with the `bd_qr` cookie. Without a matching cookie the answer is `404`, so nobody else can watch the request.
- It answers only `{ status, scannedByName?, matchNumber? }`. Nothing else about the user.
- Polling slows to every 5 seconds when the tab is hidden and stops at expiry.
- Polling is chosen over server-sent events because it works the same behind nginx, PM2 and Vercel, and the lookup is one indexed row. Server-sent events can be added later without changing the states.

---

## 5. Flow B: welcome QR for new students

How a new student gets into their account without email or a password.

1. The front desk completes the admission. The system makes a **welcome code** (valid 7 days, one use) and prints it as a QR on the admission slip. The same link is sent on WhatsApp ("Tap to open your student account").
2. The student scans it. The phone shows **"Welcome, Priya! Confirm your phone number ending 4321."**
3. An OTP goes to the student's phone number on record (WhatsApp, SMS fallback). The student enters it. The QR alone is never enough, so a lost slip is harmless.
4. Optional: the student sets a **4-digit PIN** for kiosk sign-in.
5. A trusted student session starts on the phone. The portal offers **"Add to home screen"** so it opens like an app.
6. The code is marked used. The desk screen shows **"Account opened"** next to the student.

Rules:
- Making a new welcome code cancels the old one (only the newest works).
- Wrong phone number on record: the desk fixes the number and reissues the code.
- After 5 wrong OTPs the code is locked; the desk reissues it.
- Desk can also skip the QR and send only the WhatsApp link.

---

## 6. Flow C: mobile app pairing for staff

Copied from the E-Commerce project (`src/modules/mobile/pairing.ts`):
- Admin → Settings → Mobile app (or Profile → Connect phone) shows a one-time QR of `<scheme>://pair?code=…&host=…`, valid **2 minutes**. Only the newest code works.
- The Expo staff app scans it, posts the code to `POST /api/app/pair`, and gets a bearer token. The app never handles a password.
- The app session counts as **trusted**, so a paired app can also approve web QR sign-ins (Flow A) with a native screen and a push notification instead of the camera.
- Scheme from `ACADEMY_APP_SCHEME` in `.env` (default `beautydesk`).

Later, the same app can pair for students; the web portal is enough for day one.

---

## 7. Flow D: kiosk and lab computers

Shared computers at reception or in the practice lab.

### 7.1 Making a kiosk
- Admin → Settings → Kiosks → **"Make this browser a kiosk"**, choose the branch and the mode (Attendance, Student sign-in, Staff check-in, or all).
- This sets a long-lived, httpOnly **kiosk cookie** tied to a `KioskDevice` row. The Owner can switch a kiosk off at any time, which ends it at once.
- `/kiosk` shows full screen with the camera scanner on, the academy logo and the clock.

### 7.2 Student sign-in at a kiosk
- Two ways, side by side:
  1. **Scan your phone:** the kiosk shows the normal web login QR (Flow A).
  2. **Show your ID card:** the kiosk camera reads the ID card QR, then asks for the student's **4-digit PIN**.
- The session is marked **kiosk**: it can't approve QR codes, can't change the phone number or PIN, and can't make payments.
- Signs out after **5 minutes** idle (setting), with a 30-second warning. A big **Sign out** button is always on screen.
- PIN: stored as a bcrypt hash. 5 wrong tries lock PIN sign-in for 15 minutes. The student resets it from their phone, or the desk resets it.

### 7.3 Attendance at a kiosk
- Scan the ID card: the kiosk finds the student's class running now (or starting within the window) at this branch and marks them present or late. No PIN needed for attendance.
- Big green tick with the student's photo and name, or a red message ("No class for you right now", "Already marked at 10:04").

---

## 8. Flow E: class attendance by QR

### 8.1 Trainer side
- Admin → Today's classes (or the staff app) → open the class → **Start attendance**.
- The screen shows the **class QR**, the batch name, a live count ("14 of 18 present") and the list of names filling in. It's made to be put on a projector or TV.
- The QR changes every **15 seconds**. A photo of it sent to a friend at home is useless a few seconds later.
- **Close attendance** when done. Students not marked are set to absent (or "leave" if they had approved leave).
- The trainer can change any mark afterwards (with a reason, kept in the log).

### 8.2 The class code (no database rows)
The code isn't stored. It is signed:

```
C.<classSessionId>.<window>.<signature>
window    = floor(unixSeconds / 15)
signature = base64url( HMAC-SHA256( key, "C|classSessionId|window" ) )[0..16]
key       = HKDF(AUTH_SECRET, "class-qr")
```

The server accepts the current window and the one before it (up to 30 seconds old). Staff check-in codes (`S`) use the same scheme with the branch id.

### 8.3 Checks when a student scans

| Check | Message if it fails |
|---|---|
| Signature valid and window fresh | "This code has changed. Scan the screen again." |
| Attendance for this class is open (trainer started it, not closed) | "Attendance isn't open for this class." |
| Student is signed in on this phone (any session; kiosk sessions not allowed) | Sign in, then return |
| Student is enrolled in this batch (or allowed as a make-up class) | "You're not in this batch." |
| Not already marked | "Already marked present at 10:04." |
| **One phone, one student per class:** this device hasn't marked another student in this class | "This phone was already used for another student." |
| **Location** (only if switched on): within the set distance of the branch | "You need to be at the academy to mark attendance." |

Result: **Present**, or **Late** if after the grace time (default 10 minutes after start). The phone shows a green tick with the class name and time.

The device check uses a random long-lived `bd_dev` cookie set on first visit (no fingerprinting).

### 8.4 Other ways to mark
- **Trainer scans ID cards** with their phone or tablet (fast for a queue at the door)
- **Kiosk** (section 7.3)
- **Manual register:** tick boxes, for when phones or the internet are down
- Each mark records its **method** (`CLASS_QR`, `ID_CARD`, `KIOSK`, `MANUAL`, `ONLINE_LIVE`), who recorded it and when.

---

## 9. Flow F: staff check-in

- **Recommended:** the reception kiosk in Staff check-in mode shows a rotating `S` code. Staff scan it with their phone when they arrive and leave.
- **Simple option:** a printed static poster QR per branch. Because a poster can be photographed, the location check is required for it.
- The staff member's phone must be signed in (web or staff app).
- First scan of the day = check-in, next = check-out. Late arrival compared with their shift time. Shown in Trainers → Attendance and in trainer payouts.

---

## 10. Student ID card QR

- Each student gets an **ID card PDF** (credit-card size, front and back, ready to print): photo, name, admission number, course, batch, validity date, branch phone and a QR of `/q/I<code>`.
- The code is random and stored hashed in `IdCard`. **Reissue** (lost card) makes a new code and revokes the old one at once.
- The card QR is **an identity, not a password.** Alone it can only mark attendance at a kiosk or be scanned by staff. Signing in with it needs the PIN (kiosk only).
- What a scan shows depends on who scans:
  - **Anyone else's phone:** "{Academy name} student card · Valid until Mar 2027" and the first name. Nothing more.
  - **Signed-in staff:** the student's profile card with quick actions their role allows: mark attendance, issue kit, collect fee, open profile.
  - **Kiosk:** attendance or the PIN sign-in.
- The ID card also shows in the student portal, so the phone screen works as the card.

---

## 11. Other QR uses

### Kit issue
The store keeper scans the student's ID card → the student's kit for their course opens → tick the items handed over → stock goes down, the student's kit record shows what is still pending. See [04-inventory-operations.md](modules/04-inventory-operations.md#5-distribution).

### Certificates
Every certificate PDF carries a QR of `{APP_URL}/verify/<code>`. The public page shows: name, course, duration, grade, issue date, certificate number, academy name and logo, and **Valid** or **Revoked**. The page also has a search by certificate number. See [01-academy-management.md](modules/01-academy-management.md#9-certificates).

### Enquiry posters
Admin → Enquiries → QR posters: make a poster QR for each place (shop counter, college fest, Instagram story, salon tie-up). It opens `/e/<slug>`, the enquiry form, and the lead is tagged with that source. The founder dashboard shows leads and admissions per poster. See [03-enquiries-crm.md](modules/03-enquiries-crm.md).

### Fee receipts
Each receipt PDF has a small QR to `/verify/receipt/<code>`, so a parent can check the receipt is real.

---

## 12. Fallback sign-in methods

QR is the default. These exist for when there is no second device.

| Who | Fallback | Notes |
|---|---|---|
| Student | **Phone number + OTP** | 6-digit code, 5-minute life, sent by WhatsApp authentication template, SMS (MSG91) if WhatsApp fails. Rate limited per phone and per IP. Uses the `OtpCode` table pattern from the E-Commerce project. |
| Staff | **Email + password** | bcrypt, as the E-Commerce project. Can be switched off per role in Settings, but never for Owners (so the academy can't lock itself out). |
| Staff | **Phone + OTP** | Optional, switched on in Settings |
| Everyone | **Forgot password / lost phone** | Owner or Manager can reset a staff member; desk can update a student's phone and reissue the welcome QR. |

Sessions started by OTP and password are trusted (they can approve QR sign-ins).

---

## 13. Sessions and devices

The `Session` table from the E-Commerce project is extended:

- `kind`: `STAFF`, `STUDENT` or `CLIENT` (the three logins)
- `method`: `QR`, `OTP`, `PASSWORD`, `WELCOME`, `KIOSK_PIN`, `APP`
- `trusted`: can approve QR sign-ins (true for OTP, PASSWORD, WELCOME, APP)
- `approvedBySessionId`: for QR sessions, the phone session that approved it
- `deviceLabel` ("Chrome on Windows"), `ip`, `lastSeenAt`, `kioskId`

**My devices** page (portal and admin profile): every signed-in device, how it signed in, last seen, and **Sign out** per device or **Sign out everywhere else**.

**Device limit for students** (online course sharing): default 2 active non-kiosk sessions. A third sign-in asks which device to sign out. Setting: ask, or sign out the oldest automatically.

**Session length:** staff 12 hours (setting, up to 7 days), students 30 days on their own phone, kiosk 5 minutes idle.

Staff deactivation, password change, phone number change or "sign out everywhere" ends every session, cancels open QR requests and revokes app tokens (`destroyAllSessions` from the E-Commerce project, extended).

---

## 14. Security rules

| Risk | Defence |
|---|---|
| **QR phishing ("QRLjacking")**: a scammer sends their login QR and asks the victim to scan it | Phone shows the requesting device, place and time; red warning when the place doesn't match; number match for staff; plain warning text; codes die in 60 s; optional "staff only from academy network" IP list; "This wasn't me" alerts the Owner |
| Someone photographs the QR on the screen | They don't have the `bd_qr` browser cookie, so they can't collect the session even if the owner approves |
| Guessing codes | 128-bit random codes; rate limit on `/q/*` per IP (60 per minute) and on making login requests (20 per 10 minutes per IP) |
| Database leak | Only SHA-256 hashes of codes, sessions and tokens are stored; PINs and passwords are bcrypt |
| Race: two phones scan, or a code is used twice | Conditional single-row updates for every state change; one winner |
| A stolen computer session signs in more computers | Only trusted sessions approve; QR and kiosk sessions don't |
| Attendance proxy (friend marks for you) | 15 s rotating code, one phone one student per class, optional location, trainer sees live count |
| Lost ID card | Card QR is not a password; kiosk sign-in also needs the PIN; reissue revokes the old code |
| Codes leaking via logs, caches, referrers | `no-store`, `no-referrer`, `noindex` on `/q/*`; codes never logged in full (first 6 characters only) |
| Abandoned sign-in pages | Request creation stops after 5 minutes without a scan; the worker deletes expired QR rows every 15 minutes |
| Cookies | `bd_staff`, `bd_student`, `bd_client`, `bd_qr`, `bd_kiosk`, `bd_dev`: httpOnly, `Secure` in production, `SameSite=Lax` |

Every QR event is written to the audit log: request made, scanned, approved, denied, consumed, expired with a scan, wrong number, kiosk PIN failures and ID card reissues. The Owner sees them under Team → Security log.

---

## 15. Settings

Admin → Settings → **Sign-in & QR**

| Setting | Default |
|---|---|
| QR sign-in for the admin panel | On |
| QR sign-in for the student portal | On |
| Number match for staff | On |
| Email + password sign-in for staff (per role; Owners always keep it) | On |
| Phone OTP for staff | Off |
| Staff QR sign-in only from these IP addresses | Empty (anywhere) |
| OTP channel | WhatsApp, then SMS |
| Staff session length | 12 hours |
| Student session length | 30 days |
| Student device limit | 2 (when full: ask) |
| Welcome QR valid for | 7 days |
| Kiosk idle sign-out | 5 minutes |
| Kiosk PIN | On |

Admin → Settings → **Attendance**

| Setting | Default |
|---|---|
| Class QR changes every | 15 seconds |
| Attendance opens | 15 minutes before class start |
| Late after | 10 minutes |
| Attendance closes automatically | 30 minutes after class end |
| Location check | Off (or a radius in metres around each branch's map pin) |
| One phone, one student per class | On |
| Staff check-in mode | Kiosk rotating QR |

---

## 16. Tables

Prisma models in the same style as the E-Commerce project. Full list of tables in [DATABASE.md](DATABASE.md).

```prisma
enum SessionKind {
  STAFF
  STUDENT
  CLIENT
}

enum SignInMethod {
  QR
  OTP
  PASSWORD
  WELCOME
  KIOSK_PIN
  APP
}

/// Browser session. Only a SHA-256 hash of the cookie token is stored.
model Session {
  id                  Int          @id @default(autoincrement())
  tokenHash           String       @unique @db.Char(64)
  kind                SessionKind
  staffId             Int?
  staff               Staff?       @relation(fields: [staffId], references: [id], onDelete: Cascade)
  studentId           Int?
  student             Student?     @relation(fields: [studentId], references: [id], onDelete: Cascade)
  method              SignInMethod
  trusted             Boolean      @default(false) // may approve QR sign-ins
  approvedBySessionId Int?
  kioskId             Int?
  kiosk               KioskDevice? @relation(fields: [kioskId], references: [id], onDelete: Cascade)
  deviceLabel         String?      @db.VarChar(120)
  ip                  String?      @db.VarChar(45)
  userAgent           String?      @db.VarChar(500)
  lastSeenAt          DateTime     @default(now())
  expiresAt           DateTime
  createdAt           DateTime     @default(now())

  @@index([staffId])
  @@index([studentId])
  @@index([expiresAt])
  @@map("sessions")
}

enum QrLoginStatus {
  PENDING
  SCANNED
  APPROVED
  DENIED
  CONSUMED
  EXPIRED
}

/// One web sign-in by QR (Flow A). The code in the QR and the browser's bd_qr cookie are stored only as hashes.
model QrLoginRequest {
  id                Int           @id @default(autoincrement())
  codeHash          String        @unique @db.Char(64)
  browserSecretHash String        @db.Char(64)
  audience          SessionKind
  status            QrLoginStatus @default(PENDING)
  matchNumber       Int?          // 10–99, staff only
  requesterIp       String?       @db.VarChar(45)
  requesterAgent    String?       @db.VarChar(500)
  requesterCity     String?       @db.VarChar(120)
  scannedSessionId  Int?          // the phone session that scanned it
  staffId           Int?
  studentId         Int?
  createdSessionId  Int?
  scannedAt         DateTime?
  decidedAt         DateTime?
  consumedAt        DateTime?
  expiresAt         DateTime
  createdAt         DateTime      @default(now())

  @@index([expiresAt])
  @@map("qr_login_requests")
}

/// Welcome QR printed at admission (Flow B). Only the newest one per student works.
model WelcomeCode {
  id         Int       @id @default(autoincrement())
  studentId  Int
  student    Student   @relation(fields: [studentId], references: [id], onDelete: Cascade)
  codeHash   String    @unique @db.Char(64)
  otpTries   Int       @default(0)
  issuedById Int?
  expiresAt  DateTime
  usedAt     DateTime?
  revokedAt  DateTime?
  createdAt  DateTime  @default(now())

  @@index([studentId])
  @@map("welcome_codes")
}

/// Student ID card. Reissue = new row, old one revoked.
model IdCard {
  id         Int       @id @default(autoincrement())
  studentId  Int
  student    Student   @relation(fields: [studentId], references: [id], onDelete: Cascade)
  codeHash   String    @unique @db.Char(64)
  validUntil DateTime?
  issuedById Int?
  revokedAt  DateTime?
  createdAt  DateTime  @default(now())

  @@index([studentId])
  @@map("id_cards")
}

/// A shared computer registered as a kiosk (Flow D).
model KioskDevice {
  id         Int       @id @default(autoincrement())
  name       String    @db.VarChar(80)
  branchId   Int
  branch     Branch    @relation(fields: [branchId], references: [id])
  tokenHash  String    @unique @db.Char(64)
  modes      Json      // ["ATTENDANCE", "STUDENT_SIGN_IN", "STAFF_CHECK_IN"]
  isActive   Boolean   @default(true)
  lastSeenAt DateTime?
  sessions   Session[]
  createdAt  DateTime  @default(now())

  @@map("kiosk_devices")
}

/// Staff app pairing (Flow C). Same as the E-Commerce project's MobilePairingCode.
model MobilePairingCode {
  id         Int       @id @default(autoincrement())
  staffId    Int
  staff      Staff     @relation(fields: [staffId], references: [id], onDelete: Cascade)
  code       String    @unique @db.VarChar(64)
  expiresAt  DateTime
  consumedAt DateTime?
  createdAt  DateTime  @default(now())

  @@index([staffId])
  @@map("mobile_pairing_codes")
}
```

Also used: `OtpCode` (from the E-Commerce project), `Student.pinHash`, `Student.pinFailedCount`, `Student.pinLockedUntil`, `Attendance.method`, `Attendance.deviceId`, `StaffCheckIn`, `AuditLog`.

---

## 17. Code layout

```
src/modules/qr/
├── codes.ts          make random codes, prefixes, hashing; signed rotating codes (C, S) with HKDF key
├── login.ts          Flow A: start, scan, approve, deny, consume, status; state changes as conditional updates
├── welcome.ts        Flow B: issue, reissue, verify with OTP, set PIN
├── kiosk.ts          Flow D: register kiosk, kiosk session, PIN check and lock-out
├── class-code.ts     Flow E/F: make and verify class and staff check-in codes
├── id-card.ts        issue, reissue, look up, what each kind of scanner may see
├── route.ts          /q/<code> dispatcher: prefix → handler
└── device.ts         device label from user agent, bd_dev cookie, optional IP → city
src/modules/mobile/pairing.ts   Flow C (copied from the E-Commerce project)
src/lib/auth/session.ts         createSession(kind, id, { method, trusted, kioskId, approvedBySessionId })
src/components/qr/
├── qr-display.tsx    rotating QR with fade, countdown ring, "Show QR again"
└── qr-scanner.tsx    camera scanner (@zxing/browser, BarcodeDetector first), torch and camera switch
src/app/
├── q/[code]/page.tsx              landing route
├── login/                         student sign-in: QR + phone OTP
├── admin/(auth)/login/            staff sign-in: QR + email/password
├── kiosk/                         kiosk screens
└── api/qr/login/[id]/route.ts     status (GET) and consume (POST)
```

Server Actions are used for everything started from a page (start request, approve, deny, mark attendance). The route handler exists only for the computer's polling and the session hand-over.

---

## Development and testing

### Trying it on your phone locally
- The phone's camera opens the URL inside the QR, so `APP_URL` must be reachable from the phone. Use your computer's LAN address (`npm run dev -- -H 0.0.0.0`, `APP_URL=http://192.168.1.20:3000`) with both on the same Wi-Fi.
- **Browser camera scanning** (kiosk, trainer scanner) needs HTTPS except on `localhost`. To test the scanner on a phone or tablet, use `next dev --experimental-https` or a tunnel (for example `cloudflared tunnel --url http://localhost:3000`) and set `APP_URL` to the tunnel URL.
- The demo seed prints a **demo student** and **demo trainer** with phone numbers. With `OTP_DRIVER=console` (the default in development) OTP codes are printed in the server console instead of being sent.
- `QR_DEV_SHOW_LINK=1` shows the `/q/...` link as text under each QR, so you can open it in a second browser profile instead of scanning.

### Unit tests (Vitest, `tests/unit/qr/*`)
- Every allowed and refused state change of `QrLoginRequest`, including expiry, double approve and approve by a different user
- Consume refused without the right browser secret, and refused twice
- Untrusted sessions (QR, kiosk) can't approve; student can't approve staff and the other way round
- Number match: wrong number denies
- Class code: valid in current and previous window, refused older, refused with a changed session id or signature
- Attendance rules: not enrolled, closed, already marked, one phone one student, late after grace
- Welcome code: only newest works, OTP lock after 5 tries, used once
- Kiosk PIN lock-out and unlock time
- Device limit: third session asks or signs out the oldest, by setting

### Browser tests (Playwright, `tests/e2e/qr-login.spec.ts`)
Two browser contexts play the computer and the phone:
1. Context A opens `/admin/login` and reads the code from the QR's `data-link` (test builds only).
2. Context B, signed in as a trainer, opens `/q/<code>`, picks the number shown in A, taps Approve.
3. Context A ends up on the dashboard; context B's device list shows the new session.
Plus: expiry, "This wasn't me", the student portal flow, and class attendance with a student in a third context.
