# JMS CAR SERVICE

Cloud-based car service centre billing and management system.
Developed by Pragadish Web Solutions (PWS) for JMS CAR SERVICE.

**Stack:** React + Vite + Tailwind CSS + React Router (JavaScript) -> Firebase Authentication (Google) + Cloud Firestore (Spark free plan only) -> Firebase Hosting. Installable PWA.

**Online only:** the app needs internet for all business operations. Firestore uses the default in-memory cache. No business data is kept in localStorage or sessionStorage. Only temporary unsaved form text is kept in sessionStorage, per tab. It is cleared on save and on sign out.

## Commands

```sh
npm install        # install packages
npm run dev        # dev server on http://127.0.0.1:5173
npm run build      # production build into dist/
npm run preview    # preview the production build
npm test           # unit tests (node --test)
npm run icons      # regenerate PWA icons in public/
```

## Firebase setup (one time)

1. Create a Firebase project on the **Spark (free)** plan. Do not add a billing card.
2. **Build -> Authentication -> Get started -> Sign-in method:** enable **Google**. Keep the project support email.
3. **Authentication -> Settings -> Authorized domains:** `localhost` is present by default. Add your Hosting domain (for example `your-project.web.app` and any custom domain) after the first deploy.
4. **Build -> Firestore Database -> Create database:** production mode, choose a nearby region (for example `asia-south1`).
5. **Project settings -> General -> Your apps -> Web app:** register the app and copy the config values.
6. Copy `.env.example` to `.env` and fill in the values. Restart the dev server.
7. In Firestore, create the allow-list document:
   - Collection `settings`, document `access`
   - Field `emails` (type: array) with the allowed Google emails (Jana and the admin).
   Only these verified Google accounts can read or write. This document can be changed only in the Firebase console.
8. Install the Firebase CLI (`npm i -g firebase-tools`), run `firebase login`, then set the project in `.firebaserc` or pass `--project`.
9. Deploy rules, indexes and the app:

```sh
npm run build
firebase deploy --only firestore:rules,firestore:indexes,hosting
```

## Folder layout

```
src/
  components/   reusable UI components
  pages/        one file per screen
  layouts/      desktop sidebar + mobile bottom navigation layout
  contexts/     React contexts (AuthContext, SyncContext, SettingsContext, ToastContext)
  hooks/        custom hooks
  services/     firebase/ + one module per data area (customers, vehicles, jobCards, ...)
  config/       initial settings defaults and default logo
  utils/        formatting, validation and image helpers
  pdf/          browser-side PDF generators (Phase 9)
  qr/           browser-side QR link builders and image generation
  i18n/         all UI labels (en.js)
  styles/       Tailwind entry CSS and theme
```

Root: `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `.env.example`, `vite.config.js`.

## Phase status

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Foundation: React/Vite/Tailwind, routing, layouts, Firebase Auth, rules, indexes, access denied, setup screen | Done |
| 2 | Central Settings (business profile, logo, UPI, QR codes, tax, policies, services, WhatsApp templates) | Done |
| 3 | Online sync layer: live settings listener, Online/Saving/Offline badge, strict online saves, form recovery | Done |
| 4 | Customers and Vehicles | Done |
| 5 | Job Cards | Done |
| 6 | Estimates and Quotations | Done |
| 7 | Spare Parts and Stock | Removed (module and report sections deleted; not in use) |
| 8 | Invoices and Payments | Done |
| 9 | PDF, Print and WhatsApp sharing | Done |
| 10 | Reports | Done |
| 11 | Backup and Restore | Done |
| 12 | PWA testing, rules review, CA review, deployment | In progress: rules review, PWA check and deploy are done. CA review list is in PROJECT_BRIEF.md. Live browser and phone checks are pending. |

## Settings notes

- All business content is stored in one Firestore document, `settings/business`. The first Save creates it with the details from `src/config/businessDefaults.js`. Nothing is hardcoded after that; edit everything in **Settings**.
- The logo is resized in the browser to under 100 KB and stored inside `settings/business`. Each logo change also creates an immutable document in `settingsVersions`, and `logoVersionId` points to the current one. Finalized invoices will reference the version they used.
- QR codes are generated in the browser (library `qrcode`) from the UPI link, Google review link and Google Maps link. No QR image is uploaded. A QR is hidden when its setting is empty.
- `settings/access` can be changed only in the Firebase console. All other settings documents can be written only by an allowed verified Google account, with a server timestamp and its own email.

## Online synchronization notes

- `settings/business` is read with a live Firestore listener (`onSnapshot`). A save on one device reaches every other signed-in device without a refresh.
- The header shows an **Online / Saving... / Offline** badge. **Offline** comes from the browser connection state. **Saving...** shows while any Firestore write is running.
- Saves are online only. When the device is offline, the save is refused and the user sees a message. No write is queued and no offline write exists.
- Unsaved form text is kept in `sessionStorage` per signed-in email and per tab, so a reload or a dropped page does not lose typing. It is removed after a successful save and on sign out.
- If another device changes settings while this form has no local edits, the form follows the cloud copy. Local edits are never overwritten automatically.

## Customers and vehicles notes

- Customers are saved in `customers` with `name`, `nameLower`, `mobile` (10 digits), `address` and optional `gstin`. Vehicles are saved in `vehicles` with `regNo` (uppercase letters and numbers only; spaces, hyphens, dots, slashes and other marks are removed), `regNoLast4`, `regSearchTokens`, `make`, `model`, `year`, `customerId` and a copy of `customerName` for lists.
- A mobile number is unique per customer. A registration number is unique per vehicle. Each record writes a lookup document (`lookups/mobile_<digits>` or `lookups/reg_<REGNO>`) in the SAME transaction as the customer or vehicle. A duplicate shows a warning and a link to the existing record. When a mobile number or registration number is changed, the old lookup is kept with `active: false` and the new lookup is written in the same transaction.
- Customer name and mobile search uses Firestore prefix queries. Vehicle search matches any part of the normalized registration number with an indexed `array-contains` query on `regSearchTokens` (all letter/number parts of the registration, for example TN09, DH2007, 2007 or 09DH2007), plus prefix queries for make and model. Results are limited to 20 and show the registration number, customer name and mobile number. A vehicle also stores `regNoLast4`, the last four characters as text (leading zeros kept, for example `0042`). Prefix queries stay as a fallback for old vehicles that do not have tokens yet. The app never downloads a whole collection to filter it in the browser. The lists use one-time reads of 20 rows with a "Load more" button.
- Existing vehicles need a one-time `regNoLast4` and `regSearchTokens` backfill before partial and last-four search finds them. `node scripts/backfill-reg-suffix.mjs` is a dry run by default: it signs in with an allow-listed account, reads vehicles in pages of 50 and prints the vehicles to change and the short or missing registration numbers, with no writes. `--apply` writes only the two new fields in batches of 20 and stops on the first error; run it only after separate user approval and a deployed rules update. It needs the `.env` Firebase values plus `BACKFILL_EMAIL` and `BACKFILL_PASSWORD`; never commit these values.
- Customer page: details, vehicles, job cards, estimates, invoices, payments and outstanding balance. Vehicle page: details, owner link and the service history (job cards, estimates, invoices, costs and parts used). These lists are one-time reads of at most 20 rows each and update when the page is opened again.
- Create Bill and Create Estimate use a search box for the vehicle of the selected customer. It uses the same normalization as registration search, so any part of the number (for example TN09, DH2007, 2007 or 0042) finds the vehicle as you type, along with make, model or year. All matching vehicles are listed; the chosen vehicle is marked. Filtering runs on the customer's loaded vehicle list, so it needs no extra reads.
- Customer and vehicle forms keep unsaved text in `sessionStorage` only, like Settings. It is restored after a reload and removed after a save or sign out.
- Nothing can be deleted from the app. Firestore rules check field types, sizes, normalized fields, timestamps and that lookups are written only with their customer or vehicle.

## Dashboard notes

- The Dashboard is read-only. It uses the same date rules and summary helpers as Reports, so both screens show the same figures for the same records.
- Today and This month use saved invoices, payments and credit notes dated in the period. Outstanding invoices and stock show the current records.
- The search box finds customers by name or mobile and vehicles by any part of the registration number (for example TN09, DH2007, 2007 or 09DH2007; leading zeros kept). Each group shows 20 results per page with a Load more button. Vehicle results show the full registration number, customer name and mobile number. Clicking a customer or vehicle opens the customer activity view; a vehicle opens that vehicle's job cards, bills and receipts first. The term is debounced (350 ms) so typing does not fire a read on every key.
- Outstanding invoices use the same top 100 by balance limit as Reports. A note shows when a limit is reached.
- On Reports, the setting "Show credit notes separately in reports" hides the credit notes card and also the credit notes row in the PDF and Excel file, so all three show the same figures.

## Notes

- Firebase web keys in `.env` are public identifiers. Firestore rules and Google sign-in are the real protection.
- The PWA service worker caches only the app shell (static files). It never caches business data or Firebase responses.
- Reports and backups are not in the free Firebase automatic backup. Manual JSON download and restore are always available in Settings → Backup & Restore. Optional Google Drive backup uploads a JSON backup with a SHA-256 checksum to the user's own Drive (scope `drive.file`) while the app is open and connected, once every 24 hours, and offers Backup now, last backup status and restore from Drive. It is not a server-side scheduled backup: if the app is closed or the Google access session ends (about 50 minutes), no backup runs until the user connects again. Access tokens stay in memory only and are never saved or included in a backup. Drive restore checks the checksum and backup format before it shows the preview and confirmation, and uses the same add-only restore as manual files.
- Reports Excel export includes a GST and non-GST bill split, category totals (Spares, Labour, Machineries, Tinkering, Painting), tax summary by rate, invoice details (with customer GSTIN and bill type), credit note details and the summary, payments, outstanding and stock sections. It is a record for review, not a GST return or a filing document. Report reads page through the full date range in pages of 500, up to 5,000 rows per list, with a warning when a limit is reached. The export covers the selected dates and can be filtered by bill type (GST or non-GST) and payment status. Share Excel uses the phone share sheet when available, otherwise it downloads the file. The report PDF also lists the GST bill and Non-GST bill totals with their invoice counts under Summary, and prints the same auditor note.
- Report filters apply to invoices, invoice details, the bill-type split and the tax summary. Payments, credit notes, outstanding invoices and stock show the full period. Non-GST billing is off by default. Turn on Allow non-GST receipt in Settings → Invoice & Tax to use it; no CA approval gate is needed. The invoice form then enables the Bill without GST option, uses the separate `NGST` number series and `nonGstReceipt_<FY>` counter, removes GST from the bill lines and totals, and prints a non-GST invoice template (title INVOICE, Bill type Non-GST, no GSTIN card or GST column). 0% GST remains a GST bill. The live Firestore settings document is checked again on invoice create, so a stale browser follows the saved option.
- Google Drive backup needs the Google Drive API enabled in the linked Google Cloud project `jms-car-service` (project number `220308751832`) and the `https://www.googleapis.com/auth/drive.file` scope allowed for the Google sign-in OAuth client. In Google Cloud Console → APIs & Services → Library, enable Google Drive API. If Google asks you to accept the Workspace API Billing Terms first, accept them at https://console.cloud.google.com/terms/workspace-api-billing-terms for this project, then enable the API. The app requests only `drive.file`, so the app can see and manage only backup files it created. Manual JSON download and restore always remain available as a fallback.
- Backup includes `settingsVersions` (logo versions), `settings/business`, `counters`, `customers`, `lookups`, `vehicles`, `jobCards`, `estimates`, `invoices`, `payments`, `creditNotes` and `stats`. `settings/access` (the private allow list) is never included. `stats` stays in the file but restore does not write it back. Every new backup (Google Drive and manual download) adds a `checksum` object (SHA-256) at the top level. Restore verifies the checksum when it is present. Older manual files without a checksum stay compatible and are still accepted. Old files that still contain the removed `parts` and `stockMovements` collections load fine; those collections are ignored.
- Restore checks the whole backup before the first write: format, document IDs, required fields, duplicate document numbers (inside the file and against records already in the account) and links to customers, vehicles and invoices. Damaged or duplicate records are skipped with a reason instead of failing the batch. Old records with missing fields get safe defaults (for example lower-case search copies, sub-category totals, terms, empty settings version). Existing records and settings are never changed or deleted. Counters are created or raised only. A paid or partial invoice is written in two steps: first as unpaid with version 1, then with its saved payment summary. Its restored paid amount, balance and status are kept consistent. If the second step fails, the invoice stays unpaid and the restore result marks it as failed. The result shows Added, Already existed, Not restored and Failed, plus one line for every skipped or failed record. Restore was tested with unit tests and an in-memory Firestore stand-in on dummy data only, never against live customer data.
- Billing categories are shared across invoices, estimates, quotations, the service catalogue and Settings > Services: Spares, Labour, Machineries, Tinkering and Painting. Each category has its own subtotal on forms, PDFs and report category totals. Older records without the new subtotal fields load as zero.
- Document numbering uses prefix / financial year / serial (April to March). The financial year comes from the document date: invoice date, payment date, credit note date and estimate date. A date of 31 March 2027 therefore uses 26-27 and 1 April 2027 starts 27-28. A job card has no separate document date, so its number uses the day it is created. Settings → Invoice & Tax sets the prefix, starting number and preview for invoice, estimate, quotation, payment receipt, job card, credit note and non-GST series. A started series locks its prefix and starting number; serial digits (3 to 6) lock after any series starts. Quotation numbering is a clear choice: share the estimate series, or use a separate quotation series (`QTN` / `quotation_<FY>`) with its own prefix, start number and counter. Once a separate quotation series starts, that choice locks. The estimate form asks for the document type (Estimate or Quotation) before the first save; the type is fixed after saving. Existing issued numbers are kept in full and never change when settings change; estimate and job card update rules freeze their numbers, and a new estimate's type cannot be changed later.
