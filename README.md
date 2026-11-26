# The Doctors – Elizabeth Medical Centre

The clinic's website and patient and staff portal. It has three parts:

- **Public site** (`/`): the "coming soon" page, built from the brand guidelines.
- **Patient portal** (`/login` → `/portal`): families see their patient cards, invoices and insurance claims, and pay their bill.
- **Staff dashboard** (`/staff/login` → `/dashboard`): patient cards, family accounts, invoicing, insurance billing, payments, and a PIN-locked finance area with the budget tracker, bills and bank statements.

The prominent **Patient login** button sits top-right on the website. The **Staff** login is a small, low-contrast link in the footer.

## Stack

Next.js 16 (App Router), React 19, TypeScript and Tailwind CSS, with Postgres via `pg`. It's designed for Vercel with Neon Postgres and a private Vercel Blob store. It follows the patterns of the Selong Bay School system: iron-session cookies, bcrypt passwords, tables created automatically on first use, `@react-pdf/renderer` invoices and Brevo email.

## Roles

| Role | Can do |
| --- | --- |
| Patient | Sees only their own family: patient cards, invoices (PDF), insurance claims and payments. Can update contact details and pay invoices by uploading a transfer receipt. |
| Staff | Finds and views patient cards, checks patients in to the clinic, records allergies and blood type, writes admin notes, and uses the operations checklists, inventory and project boards. |
| Admin | Everything staff can do, plus: sets up checklists, inventory items, suppliers, stock orders and project boards; creates patients and family accounts, links family members, creates and resets patient portal logins, and manages staff accounts. |
| Super admin | Everything, plus: invoicing, payments, insurance claims, clinic settings and admin accounts. Also opens the PIN-locked finance area (budget tracker, bills to pay, bank statements, transactions). |

**Clinical access** is a separate setting on each staff account (doctor, nurse, midwife, pharmacist), which only a super admin can grant on **Staff accounts**. It is what unlocks clinical notes, triage, medications and the protocols; only doctors can prescribe and approve clinical content. An admin or super admin without a clinical role sees no clinical-only notes.

Permissions are defined in one place (`PERMISSIONS` in `src/lib/auth.ts`). Every page and server action checks them against the database, not just the menu. For example, to let front-desk admins take payments, add `'admin'` to `finance` there.

## Patient cards and family accounts

These work like the student cards and family linking in the Selong Bay system:

- Every patient has a **patient card**: an MRN (`EMC-1001`…), personal and contact details, a highlighted allergies box, medications and notes, insurance details, family members and billing.
- Patients belong to a **family account**, which is the billing account. Invoices, payments and the balance live on the family, so one parent can see and pay for the whole family from one portal login. Admins add members with **Add family member** on the family page.

## Clinical records

Built for a walk-in clinic in Kuta, Lombok (`/dashboard/clinic`, `/dashboard/encounters/…`, `src/clinical/`).

- **Clinic board.** Anyone at the front desk checks a patient in (from the board or the patient card) with the reason for the visit. The board sorts by triage category, then waiting time, and flags anyone past their target time.
- **Triage.** SATS-based: adult TEWS from vital signs, age-specific limits for children, and clinical signs (including Lombok ones: methanol from arak, dengue warning signs, marine stings, rabies-risk bites). The category is calculated on the server; staff can raise it but never lower it. Repeat observations warn if the patient is getting worse.
- **Protocols.** 20 step-by-step protocols for the most common presentations (fever and dengue, travellers' diarrhoea, scooter injuries and road rash, head injury, burns, jellyfish and sea urchin, dog and monkey bites, surfer's ear, cellulitis, asthma, anaphylaxis, chest pain, heat illness, methanol, UTI, red eye…). The visit page suggests one from the complaint and shows red flags, management, prescribing links, referral (RSUD Praya / Mataram, 119) and follow-up.
- **Notes.** SOAP or free-text, signed notes cannot be edited (corrections are addenda), and every note is one of: 🔒 *clinical staff only* (the default), 👥 *all staff* or 🏠 *shared with the patient* (appears in their portal). Who can read what is enforced in the database queries, not just the screen.
- **Dictation.** Every note box has a 🎙 Dictate button (English or Bahasa Indonesia) using the browser's speech recognition. In Chrome the audio goes to Google, so a super admin can switch dictation off under **Clinic settings**.
- **Prescriptions.** Doctors pick from a 28-item formulary with adult and child doses. The page checks for allergies as you type, and issuing over a penicillin or other drug-class allergy needs a written reason, which is logged. The printed prescription comes with an **information sheet for every medicine** (with the patient's own dose) and **patient leaflets** for the condition (18 leaflets). Families can reprint them from the portal.
- **Blood tests.** Order from a visit or the patient card; the visit's protocol pre-ticks the usual tests (e.g. FBC, NS1, dengue serology and LFTs for dengue). Print a lab request form, then type the results in or upload the lab's report (PDF or photo). With `ANTHROPIC_API_KEY` set, the app can read the values off the report for you to check before saving. Results are flagged H/L against the lab's printed range (or ours), with critical values (‼ LL/HH) at the top of the **Blood tests** inbox and on the dashboard, and earlier values shown alongside for trends.
- **Sharing results.** Results stay on the clinical record until a doctor reviews them. The doctor ticks exactly which results (and whether the full report) the family can see, and can add a plain-language message. Editing results afterwards sends them back for review. Lab reports are never shown to finance or reception staff.
- **Referrals.** Six templates: emergency transfer, hospital admission, specialist opinion, allied health, imaging and rabies post-exposure treatment. The letter is pre-filled from the visit (reason, history, examination and latest observations, recent results, medicines, allergies, management). Pick the recipient from the **Referral directory** (hospitals, specialists, allied health), confirm patient consent, sign, then email the PDF letter with the chosen clinical notes and results attached, or print it. The email body only shows the patient's initials, and replies go to the referring clinician. Record the outcome and upload the reply letter when it comes back. A signed letter can be shared to the patient portal.
- **Billing link.** After a visit, **Create invoice for this visit** fills in the consultation fee (Clinic settings) and each medicine, and links the invoice to the visit.
- **Clinical content approval.** Protocols, triage rules, drug sheets and leaflets are written as drafts based on WHO and common international guidance. Each one shows a "not yet approved" warning until a doctor reviews and approves it (Protocols / Formulary pages). Editing content in `src/clinical/*.ts` means bumping its `version`, which asks for approval again.

## Appointments and online booking

- **Online booking (`/book`).** Patients choose a doctor consultation at the clinic, a home / hotel / villa visit, a phone or video consultation, or **Urgent: coming in now**, then pick a free time (Lombok time) and enter their details. Portal users book for anyone in their family. The urgent option screens for emergency warning signs (chest pain, breathing difficulty, heavy bleeding…): ticking any shows "Call 119 now", and the clinic gets an URGENT email and sees them on the clinic board as on their way.
- **Emails.** Confirmation with a calendar invite (.ics), a reminder the day before, and emails when an appointment is moved or cancelled. Each has a private link where the patient can change the time or cancel without logging in. Home visits are requests that staff confirm first. New bookings, moves and cancellations are also emailed to the clinic (Booking settings → "Email new bookings to").
- **Reminders** go out every morning at 08:00 Lombok time through Vercel Cron (`vercel.json` → `/api/cron/reminders`). Set `CRON_SECRET` in Vercel so only Vercel can trigger it. Each booking is reminded once however often it runs, and staff can press **Send due reminders now** in the diary.
- **Staff diary** (Dashboard → Appointments): day and week views, requests to confirm, phone bookings (any time, including double-booking), moving, cancelling, did-not-attend, clinician and video link, and a history of every change and email. A web booking is matched to an existing patient card by phone, email or name, or a new card is created from it. **Arrived / Start visit** puts the patient on the clinic board as a visit.
- **Settings** (admins): online booking on/off (off until the clinic opens; when on, the website shows a "Book an appointment" button), opening hours per weekday, closed days, and for each appointment type the length, how many can be booked at once, minimum notice, automatic or manual confirmation, price note and its own hours.

## Operations

For everyone on the team (Dashboard → Operations). Admins and super admins set things up; all staff use them.

- **Daily checklists.** Recurring tasks every day, week or month: opening and closing, cleaning, vaccine fridge and room temperatures, oxygen, sharps bins, emergency trolley, stock count. A task can ask for a reading with a safe range. An out-of-range reading needs a note saying what was done, and is flagged on the overview and in the 14-day history. Each tick records who and when, and staff can catch up on yesterday. **Add the suggested clinic checklist** sets up a starting list.
- **Inventory.** Items with category, location, reorder level, usual order quantity, supplier and cost. Stock is kept in batches with expiry dates, and "Used" always takes from the batch that expires first. Staff record use, deliveries, stock counts (set the total) and disposals; every change is in the item's history. Low and out-of-stock items and batches expiring within 60 days are flagged.
- **Reordering.** "Needs reordering" lists items at or below their reorder level (counting what's already on order). Tick them to make one draft order per supplier, edit it, print it for the supplier and mark it ordered. Book deliveries in with batch and expiry (part deliveries are fine); a super admin can add the cost straight to **Bills to pay**.
- **Project boards.** Trello-style boards with lists and cards you drag between them (or move with the list menu on a card, on phones). Cards have several people, start and due dates, priority, labels, a checklist where each step can have its own owner and deadline, comments, and an automatic history of who moved, assigned or ticked what. Filter by person or label, switch to a by-deadline list, and see **My tasks** and the next two weeks' deadlines on the Operations overview. **Clinic launch plan** creates a board of about 40 cards over six months: licensing, fit-out, equipment, clinical set-up, staffing, IT, marketing and opening. Its regulatory steps are a starting point: confirm them with the Dinas Kesehatan and your legal adviser.

## HR, attendance and payroll

Dashboard → HR is for admins and super admins (the `hr` permission). Salaries, pay items and payroll are super admin only (`payroll`). Both are set in `PERMISSIONS` in `src/lib/auth.ts`.

- **Staff cards.** One card per person: job and contract, personal and emergency contacts, CV and documents, NIK, NPWP and PTKP status, BPJS Kesehatan and Ketenagakerjaan numbers and which programmes they're enrolled in, bank account, and, for non-Indonesian staff, passport, visa or KITAS and work permit (RPTKA/IMTA). Clinical staff also have STR and SIP. **Requirements** lists anything missing or expiring within 60 days, and the HR overview shows them for everyone. Every change is in the card's change log, including those staff made themselves. Documents are private: only HR and the person can open them.
- **Staff logins.** Link a card to a staff account (or create one from the card). Staff then use **My HR & check-in** to update their own contact, ID, BPJS and bank details, upload documents, see what's still needed and download their payslips. They can't change their job, salary or HR notes.
- **Check-in and check-out.** Staff check in and out each working day from My HR or the dashboard. The phone's location is recorded and compared with the clinic's map pin (allowed distance and late grace period in **HR settings**). HR sees a month grid (present, late, no check-out, sick, leave, holiday, absent), can correct or add any day, and can export a CSV.
- **Payroll.** Choose a month to create a draft payslip for everyone employed that month: basic salary, recurring allowances and deductions, BPJS employee and employer contributions (rates and wage caps in **HR settings**), PPh 21, and the month's attendance. Add one-off lines (overtime, bonus, unpaid leave), then finalise. Staff only see payslips once finalised. Download PDFs, email each payslip to the person's personal email, and download a bank transfer CSV. Mark the run paid when done.
- **PPh 21.** Calculated monthly with the TER method on gross pay plus the employer's JKK, JKM and Kesehatan contributions. The TER rate itself is entered on each staff card (or overridden on a payslip): look it up in the current PMK table for their category (A, B or C, shown from PTKP status). December's year-end reconciliation and non-resident tax (PPh 26) are not automatic: enter the amount on the payslip. Check rates with your accountant.
- **Recruitment.** Add roles and publish them on the public **Careers** page, where people apply with a CV. HR gets an email and the applicant gets a confirmation. Applicants (including those added by hand) sit on a board you drag between Applied, Screening, Interview, Offer, Hired and Rejected, with ratings, interview times and notes. **Hire** creates their staff card and carries over the CV.

Not built yet: leave requests and balances (HR records leave and sick days on the attendance grid).

## Invoicing, insurance and payments

- **Invoices.** Invoices have line items per patient, with a common-items list, a discount and an optional tax rate. You can save a draft, issue, edit, void, download a branded PDF and email it (Brevo). Numbers run `EMC-00001`…
- **Insurance billing.** Pick an insurer on the invoice and tick the lines it covers. The invoice then splits into an insurer share and a family share, and both are tracked separately.
  - **Start insurance claim** creates a claim that moves through draft → submitted → approved, partly approved or rejected → paid.
  - Insurer payments are recorded against the claim, or matched from the bank statement.
  - If the insurer pays less than claimed, **Move shortfall to family** puts the difference on the family's bill.
- **Customer payments:**
  - At reception: cash, card, QRIS or bank transfer, recorded on the invoice with an optional receipt.
  - Online: in the portal, the family sees the clinic's bank details and the invoice number to use as the reference, then uploads their transfer receipt. The payment shows as "checking" until a super admin confirms it under **Payments**, or until it's matched on a bank statement.
  - There's no card payment gateway yet. See "Next steps".

## Finance area (PIN-locked)

The finance area needs the super admin login and a separate 4–8 digit **budget PIN**, set in Clinic settings. The PIN locks again after 30 minutes, or straight away with **Lock**. Five wrong PINs block entry for 15 minutes, and every unlock is logged.

- **Budget tracker.** Shows monthly budgets per category against actual spending. Bars are teal below 80%, amber at 80–100% and red when over. Money in, money out, net, a cash position from an opening balance, and a six-month trend are also shown. Budget changes are logged with who made them.
- **Bills to pay.** Upload a supplier bill (PDF or photo) with an amount, due date and category, then mark it paid. You can also record an expense that's already been paid.
- **Bank statements.** Upload the CSV or Excel export from internet banking.
  - The importer reads BCA-style `CR`/`DB` amounts, Mandiri-style debit and credit columns, signed amounts, Indonesian number formats and day-first dates. Lines already imported are skipped.
  - PDF statements are read by Claude when `ANTHROPIC_API_KEY` is set.
  - **Auto-match** only matches confident lines: an exact amount plus a matching name or invoice number.
  - Every other line gets ranked suggestions: an invoice (family or insurer share), a patient-reported payment, or an unpaid bill. You can also record it as other income or an expense, or ignore it. **Undo** reverses any match.
- **Transactions.** A combined in/out ledger with search, date range and links to receipts.

## Security and privacy

Patient records are health data under Indonesia's PDP law (UU 27/2022):

- Every sign-in, patient-card view and change is written to `audit_log`. The most recent entries appear in Clinic settings.
- Passwords are hashed with bcrypt. Accounts lock for 15 minutes after five failed attempts. Logins created by staff use a one-time temporary password that must be changed at first sign-in.
- Uploaded files go to a **private** Blob store and are only served through `/api/files/[id]` after a permission check. Patients only ever see their own family's files and invoices.
- Patients see their allergies, medications and blood type in the portal, but never the clinical notes.

## Setup

```bash
npm install
cp .env.example .env.local   # fill in DATABASE_URL and SESSION_SECRET at least
npm run db:init              # creates tables (also happens automatically on first request)
npm run db:create-user -- you@clinic.com "Your Name" super_admin   # prints a one-time password
npm run dev
```

On a fresh deployment where you can't run scripts, set a `SETUP_TOKEN` environment variable instead and open `/setup`: it creates the first super admin and closes for good once any staff account exists.

Then sign in at `/staff/login`, set the budget PIN and bank details in **Clinic settings**, and add your insurers under **Insurance claims**.

To try every screen locally with made-up data, run `npm run db:seed-demo` against an **empty, local** database. It refuses to run if any patients exist. Demo logins are printed at the end.

### Environment variables

See `.env.example`.

- **Required:** `DATABASE_URL` and `SESSION_SECRET` (at least 32 random characters).
- **Uploads:** `BLOB_READ_WRITE_TOKEN`, from a Vercel Blob store created with *private* access. Without it, uploads are saved to `.data/uploads`, which is for local development only.
- **Optional:**
  - `ANTHROPIC_API_KEY`: reads PDF bank statements.
  - `BREVO_API_KEY` and `EMAIL_FROM`: email invoices.
  - `NEXT_PUBLIC_SITE_URL`.
  - `NEXT_PUBLIC_NOTIFY_FORM_ENDPOINT`: a Formspree-style endpoint for the "Notify me" form. Until it's set, the form tells visitors sign-ups aren't open yet.

Uploads are capped at 4 MB because Vercel functions reject larger request bodies.

### Checks

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

`npm test` covers the bank-statement parser and the invoice and insurance-split maths.

## Brand

The palette, logos and typography come from the brand guidelines (Daniela Design Studio):

- **Colours:** Vitality Clay `#a35038`, Clinical Off-White `#e3ceb1`, Medical Teal `#466c67`, Healing Sage `#9aa585`, Pulse Red `#662b1d`.
- **Logos:** vector logos extracted from the PDF are in `public/assets/logo/` and `src/components/brand-svg.ts`.
- **Fonts:** the brand typefaces aren't available as webfonts, so Google Fonts stand in. Nunito replaces TD Arial, expanded Archivo replaces Elizabeth Sans, Montserrat is used for labels, and Instrument Serif replaces Marlide Display. To use the licensed fonts, swap them in `src/app/layout.tsx`.

## Next steps

- **Online card payments.** Add a payment gateway such as Xendit or Midtrans for cards, VA and e-wallets, and record its webhook as a confirmed payment.
- **Patient self-service.** Password reset by email and self sign-up. Logins are currently created by the clinic.
- **Appointments.** Booking is not built yet; visits start from check-in.
- **Bahasa Indonesia leaflets.** Patient sheets are in English only for now.
- **Lab integration.** Results arrive by upload or typing; labs can't send results straight into the system yet.
