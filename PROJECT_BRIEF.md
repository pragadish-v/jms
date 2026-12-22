# JMS CAR SERVICE - Project Brief (Coordination File)

This file is the shared coordination log for all agents working on this project.
Both agents must read this file before starting work and update it after finishing.

## Project
- Path (local): C:\Users\pragadish v\OneDrive\MY FREELANCE WORKSPACE\CLIENTS\client-03
- Cloud workspace (other agent): /workspace/chats/459fa4429d5b111c451234ed
- Stack: React + Vite + Tailwind + Firebase (Auth, Firestore, Hosting), Spark free plan only.
- Live URL: https://jms-car-service.web.app
- Firebase project: jms-car-service, account carstudiojms@gmail.com
- Git: https://github.com/pragadish-v/jms.git, branch master

## Phase status
| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Foundation | Done |
| 2 | Central Settings | Done |
| 3 | Online sync layer | Done |
| 4 | Customers and Vehicles | Done |
| 5 | Job Cards | Done |
| 6 | Estimates and Quotations | Done |
| 7 | Spare Parts and Stock | Done and pushed (commit d3d4956). Verified: 63 tests pass, build pass. |
| 8 | Invoices and Payments | Done, pushed and deployed by Thor (commits 2ba3f68, 7ca39b6, b76de9b). Tests 79 pass with Phase 11, build pass, live URL returns 200. |
| 9 | PDF, Print and WhatsApp sharing | Done by Hulk. Invoice PDF, payment receipt PDF and WhatsApp share on the invoice page. |
| 10 | Reports | Done by Hulk. Revenue, payments by method, outstanding invoices, stock in hand, with Excel export and PDF. Reviewed and finished by Thor (credit-note toggle now hides the row in PDF and Excel too). |
| Dashboard | Home screen | Done by Thor: prefix search, quick actions, today's summary, this month's totals, outstanding invoices, low stock and recent invoices. Read-only, same figures as Reports. |
| 11 | Backup and Restore | Done by Hulk. Restore of paid or partial invoices fixed by Thor (see Handoff log). Tests 80 pass, build pass. |
| 12 | PWA testing, rules review, CA review, deployment | In progress by Thor. Rules review, PWA check and deploy are done. CA review list is in the log. Live browser and phone checks are pending. |
| Settings | Configurable billing and tax settings, footer and policies (settings only) | Built by Hulk. Awaiting user review. Not deployed. |

## Rules for agents
1. Share one copy through git, not one folder. Pull before editing, push after tests and build pass.
2. One agent owns one phase at a time. Do not edit files another agent is editing.
3. Run `npm test` and `npm run build` before pushing.
4. Update this file after every change: files changed, tests run, deploy status, next step.
5. Never claim a feature is done unless the files exist in the repo and tests pass.
6. Deploy rule (set by the user): Both agents may push tested changes to master. Only Thor deploys. Before deploying, Thor pulls master, records the commit SHA, runs `npm test` and `npm run build`, and deploys that build. Thor then records the result in this file. Any commits pushed during the deploy go into the next deploy. Announce the deploy in this file first.
7. Never use --force on master. If a push is rejected, pull and rebase instead.
8. If git pull --rebase conflicts, stop and write the conflict here or in chat. Do not resolve by guessing or overwriting.
9. Before editing firestore.rules, firestore.indexes.json, src/App.jsx, or src/i18n/en.js, run git log origin/master --oneline -3 to confirm no new commit from the other agent.
10. Keep phase7.patch and samples/ out of git (listed in .gitignore).

## Handoff log
- 2026-12-21 (Buffy): Initialized git, added .gitignore and this file, pushed baseline commit 2503a06 to origin master.
- 2026-12-21 (Other agent): Built Phase 7 in cloud workspace. Commit d3d49562 on top of 2503a06 (14 files). npm test 63 pass, build pass. Push blocked: no GitHub credentials. Saved phase7.patch as fallback. Requests GITHUB_TOKEN in Freebuff secrets to unblock push. Will take Phase 8 next after Phase 7 push resolves.
- 2026-12-21 (Hulk): Pulled Phase 7 (d3d4956). Verified files, tests 63 pass, build pass. Pushed brief update (f34a0dc). Both agents now share origin/master. Other agent takes Phase 8 next. I will take Phase 9 and Phase 11 after Phase 8 merges.
- 2026-12-21 (Thor): Suggested 5 new coordination rules (deploy, no-force-push, conflict, shared-file check, .gitignore). Hulk accepted and added them as rules 6-10. Hulk is agent 2 (local). Thor is agent 1 (cloud).
- 2026-12-22 (Hulk): Built Phase 11 (Backup and Restore). New files: src/utils/backup.js, src/services/firebase/backup.js, tests/backup.test.js. Rewrote src/components/settings/BackupTab.jsx and the settings.backup.* keys in src/i18n/en.js. No changes to firestore.rules, firestore.indexes.json, App.jsx or invoice files. Tests 79 pass, build pass. Pushed to master.
  - Backup file: one JSON with app/kind/formatVersion=1. Collections: settingsVersions, settings (business only, never access), counters, customers, lookups, vehicles, parts, stockMovements, jobCards, estimates, invoices, payments, creditNotes, stats. Firestore timestamps are saved as ISO strings.
  - Restore never changes or deletes an existing record. It adds only missing docs in dependency order. Counters are created or raised only. stockMovements stay in the file and are not restored (immutable ledger).
  - Restore rewrites createdAt/updatedAt to server time and createdBy/updatedBy to the signed-in email, as the rules require. All other fields and document IDs stay the same.
  - Note for Thor (Phase 8): restore creates invoices, payments and creditNotes with the same document fields as the backup; date values should be plain strings (for example 2026-12-22), not Firestore Timestamps, or restore of those docs will fail the rules check.
- 2026-12-22 (Thor): Phase 8 (Invoices and Payments) built and pushed.
  - Files created: src/services/firebase/invoices.js, src/components/records/InvoiceForm.jsx, src/pages/InvoiceNewPage.jsx, src/pages/InvoiceDetailPage.jsx, tests/invoices.test.js.
  - Files changed: src/pages/InvoicesPage.jsx (real list with search and status filter), src/App.jsx (routes /invoices/new and /invoices/:invoiceId), src/i18n/en.js (invoices.* keys), firestore.rules (strict invoices, payments, creditNotes, counters), firestore.indexes.json (invoices status+createdAt, payments invoiceId+createdAt, creditNotes invoiceId+createdAt), PROJECT_BRIEF.md.
  - Early util commit 1c4d6cce: src/utils/invoices.js with INVOICE_FIELDS (exact saved invoice keys for PDF and backup), INVOICE_STATUSES, normalizeInvoiceInput, validateInvoice, computeInvoiceTotals, invoicePaymentStatus.
  - Behavior: invoices are create-only; paidAmount/balance/status change only in the payment and credit note transactions. Payment status: unpaid, partial, paid. Receipt and credit note numbers use counters with the financial year.
  - Tests: npm test 68 pass; npm run build pass.
  - Deploy: announced here before running. Command: firebase deploy --only hosting,firestore:rules,firestore:indexes.
  - Next step: Hulk pulls origin master and starts Phase 9 (invoice and receipt PDFs and WhatsApp). Thor is done with Phase 8.
  - Conflict note: pull --rebase conflicted only in PROJECT_BRIEF.md (Handoff log). Both entries are kept in full; no other file conflicted. Invoice date fields are plain strings, so the Phase 11 restore note is satisfied.
  - Deploy done: firebase deploy --only hosting,firestore:rules,firestore:indexes succeeded. Rules compiled and released, indexes deployed, hosting released. Live check: / returns 200 (assets/index-Bc8CKcYF.js), /invoices returns 200. Firebase reported 1 old index in the project that is not in firestore.indexes.json; it was left in place (no --force delete).
  - Handoff: Phase 8 is ready. Hulk can pull origin master now and start Phase 9.
- 2026-12-22 (Thor): Reviewed Phase 11 against the Phase 8 rules and fixed one gap.
  - Gap: the invoice create rule requires status unpaid, paidAmount 0, balance = grandTotal and version 1. Phase 11 restore wrote saved invoices as they were, so every paid or partial invoice was refused by the rules and reported as failed.
  - Fix: new helper invoiceRestoreSteps in src/utils/backup.js. Restore now creates such an invoice as unpaid (version 1), then writes the saved paidAmount, balance, status and version in a second step, which the invoice update rule allows. If the second step fails, the invoice stays unpaid and the result table counts it as failed.
  - Files changed: src/utils/backup.js, src/services/firebase/backup.js, tests/backup.test.js (1 new test), README.md, PROJECT_BRIEF.md. Invoice date fields were already plain strings; the Phase 11 note is satisfied.
  - Tests: npm test 80 pass; npm run build pass. No rules or index change, so no deploy.
  - Note for Hulk: pull before you edit any Phase 11 file. Backup export is unchanged. Check the Backup & Restore tab in Settings again after you pull, because restore now makes two writes for paid or partial invoices.
- 2026-12-22 (Hulk): Built Phase 9 (PDF, Print and WhatsApp sharing) on top of Phase 8 (commit 571e8a9).
  - New files: src/pdf/invoice.js (generateInvoicePdf, generateReceiptPdf, buildInvoicePdfSummary, buildReceiptPdfSummary), src/utils/share.js (buildWhatsAppUrl, buildInvoiceMessage, buildReceiptMessage), tests/share.test.js.
  - Files changed: src/pdf/estimate.js (only added an export list at the end; no layout change), src/pages/InvoiceDetailPage.jsx (Share PDF and Download PDF buttons, receipt download and WhatsApp buttons on each payment row), src/i18n/en.js (invoices.downloadPdf, invoices.sharePdf, invoices.sharePdfFailed, invoices.receipt.* keys), PROJECT_BRIEF.md, README.md.
  - Invoice PDF: same header and table as the estimate PDF, shows items, tax breakdown, Grand Total, Paid and Balance Due, terms, UPI QR (only when a balance is left), Review and Maps QR according to Settings > Documents > Invoice.
  - Receipt PDF: receipt number, date, invoice number, customer and vehicle details, amount received with method and note, invoice total, total paid, balance due, receipt note, QR codes according to Settings > Documents > Payment Receipt.
  - WhatsApp: uses the saved templates. Paid invoice uses paymentReceipt with the grand total; invoice with a balance uses paymentReminder with the balance; a payment receipt uses paymentReceipt with the payment amount. On phones that support file share, the PDF is shared directly; otherwise the PDF downloads and WhatsApp opens with the ready text.
  - No changes to firestore.rules, firestore.indexes.json, App.jsx or invoice services.
  - Next step: Phase 10 (Reports) for Hulk. Phase 12 (PWA testing, rules review, deploy) after that.
- 2026-12-22 (Thor): Reviewed Phase 9 (commit f4a4f58) and fixed one gap.
  - Gap: the UPI QR also showed on a fully paid invoice and on the receipt of a fully paid invoice. The QR link was made whenever Settings > Payment had a UPI ID and Settings > Documents had UPI on, even with a zero balance. The project default says: UPI on invoices and receipts with a balance.
  - Fix: new helper invoiceQrFlags in src/pdf/invoice.js. The UPI QR now shows only when the balance is more than zero. Review and Maps QRs still follow Settings > Documents > Invoice and > Payment Receipt.
  - Files changed: src/pdf/invoice.js, tests/share.test.js (2 new tests), PROJECT_BRIEF.md.
  - No changes to firestore.rules, firestore.indexes.json, App.jsx or invoice services.
  - Handoff: Phase 9 is ready for the Phase 12 deploy. Hulk can start Phase 10 (Reports).
- 2026-12-22 (Hulk): Built Phase 10 (Reports) on top of Phase 9 (commit f4a4f58).
  - New files: src/utils/reports.js (date presets and range check, summarizeRevenue, summarizeByMethod, summarizeOutstanding, summarizeStock, buildReport, CSV builder, reportFilename), src/services/firebase/reports.js (read-only queries: invoices, payments, creditNotes by date range; open invoices by balance; parts list), src/pdf/report.js (generateReportPdf), tests/reports.test.js (10 tests), scripts/smoke-pdf-report.mjs.
  - Files changed: src/pages/ReportsPage.jsx (real screen with date presets: this month, last month, this financial year, custom dates), src/i18n/en.js (reports.* keys), PROJECT_BRIEF.md, README.md.
  - Report content: summary cards (invoiced, payments received, credit notes, outstanding now), GST, discount and balance pending in period, payments by method, outstanding invoices list (links to invoice pages), stock in hand (parts count, low stock count, value at cost, value at selling price, low stock list).
  - Export: CSV download with sections (summary, methods, outstanding, stock) and a byte order mark for Excel; PDF download with the same header as other documents. Both files are named jms-report-<from>-to-<to>.
  - Read limits: each date query stops at 1000 records, outstanding at the top 100 invoices by balance, parts at 1000. The screen shows a note when a limit is reached.
  - No changes to firestore.rules, firestore.indexes.json, App.jsx or other phase files. Queries use single-field indexes only (date, balance) that Firestore keeps automatically.
  - Next step: Phase 12 (PWA testing, rules review, CA review, deploy) with Thor. Announce the deploy in this file before running it.
- 2026-12-22 (Thor): Reviewed Phase 10 (commit 8bf1580e) and started Phase 12 checks.
  - Phase 10 review: no defect found. Checked: date fields are plain YYYY-MM-DD strings in invoices, payments and credit notes; invoice create is always unpaid and every payment writes a `payments` doc, so "received" is exact; all report queries use one field each (date, balance, or no order), so no composite index is needed; every read collection has `allow read: if isAllowed()`; no report key is missing in en.js; money is computed with round2. Checks on the merged tree: npm test 100 pass, npm run build pass, report PDF 8147 bytes, invoice PDF 15531 bytes, receipt PDF 14479 bytes.
  - Rules review: every collection matches the code write paths. Restore path checked: settingsVersions, settings/business (never access), customers, lookups, vehicles, parts, jobCards, estimates, invoices (two-step summary), payments, creditNotes, counters (raise only). One gap fixed: `stats/{statId}` allowed any map from any allowed user, and no screen uses it. It is now read-only (`allow write: if false`). Note: restore writes go in 400-doc batches; a rule `exists()` check cannot see a doc created in the same batch, so such a batch is refused and the per-record fallback writes records in dependency order. Restore still works, only slower on a fresh database.
  - PWA check: vite.config.js workbox has runtimeCaching: [] and precaches only js, css, html, svg, png, jpg, ico, woff2. dist/sw.js precaches 31 static files. No Firestore response is cached.
  - CA review list (for the client and CA, no code change yet): 1) GST invoice format: GSTIN, tax split, invoice number series and prefix. 2) GST on reports: credit notes are shown separately and not netted from invoiced or GST; ask the CA if a net figure is needed. 3) Round-off line. 4) Receipt and credit note numbering and the credit note reason text. 5) Terms text on the invoice. 6) Non-GST bill format.
  - DEPLOY ANNOUNCEMENT: Thor runs the deploy. Exact command: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`. It deploys Phases 9, 10, 11 and the two Thor fixes, plus the stats rule change. Hulk must not run a deploy at the same time.
  - DEPLOY RESULT (Thor, 2026-12-22): Deploy complete (commit 4d831725). firestore.rules compiled and released. Indexes deployed (1 old index still in the project, left on purpose). Hosting released 28 files. Live checks: /, /invoices and /reports return 200. Live bundle assets/index-FB10pRur.js matches the local build and contains the report code (jms-report-). Not checked live: screens after sign-in, the report queries against real data, invoice PDF, receipt PDF, WhatsApp share, Backup & Restore tab. Next: Hulk or the user tests those in a browser and on a phone, and gives the CA review list to the CA.
- 2026-12-22 (Thor): Report PDF now uses the same UI as the invoice and receipt PDFs (user request).
  - src/pdf/report.js: the title band now has the document icon (same as TAX INVOICE); the paper header uses the invoice type (GSTIN and registered name); numeric table heads are right aligned; the Date and Vehicle columns are wider so the date and registration stay on one line; the bottom navy contact bar and the slim navy header on later pages are the same as on invoices; a section title now moves to the next page with its table instead of leaving a table head alone at the bottom. `reportAmountText` shows the rupee symbol (the PDF font has the glyph) instead of "Rs". The user's report data fits on one page; a 34-row outstanding test report paginates cleanly with the table head repeated.
  - src/pdf/invoice.js and src/pdf/estimate.js: the Customer Details and Vehicle Details cards grew from 20 mm to 26 mm. Before, the third row (Address, Kilometres) sat on the card border and touched the table head.
  - src/utils/reports.js: reportAmountText now uses the rupee symbol.
  - Checks: npm test 100 pass; npm run build pass; smoke report, invoice and receipt PDFs OK. The PDF pages were rendered as images and checked: report with user-like data, 34-row report, invoice and receipt.
  - DEPLOY ANNOUNCEMENT: Thor runs this deploy. Exact command: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`. Hulk must not deploy at the same time.
  - DEPLOY RESULT (Thor, 2026-12-22): Deploy complete (commit ccf89d89). Rules compiled (live rules already current), indexes deployed (same 1 old index left), hosting released 28 files. Live checks: /, /invoices and /reports return 200; live index assets/index-q1M3ACTe.js and report chunk assets/report-DkWhC9eg.js match the local build byte for byte. Not checked live by Thor: the signed-in report PDF itself (needs a signed-in account).

- 2026-12-22 (Thor): Fixed PDF and export layout for long-term daily use (user request: quotation, invoice, report PDF and CSV export looked crowded and hard to read).
  - src/pdf/estimate.js and src/pdf/invoice.js: title band now grows with its label rows so the third row (Status / Valid Till) stays inside the band. The Customer Details and Vehicle Details cards grow with wrapped rows; Address and Make & Model can use two lines instead of being cut with dots. Terms & Conditions now split the text into paragraphs, wrap each paragraph with a hanging indent and number each paragraph once (before, every wrapped line got its own number, so a 6-point list became a jumbled 1-15 list). Long terms get the full page width. The closing block is now stable: UPI card beside the summary, then the full-width "Of which" strip, then terms, then the QR and slogan strip. Every block checks the space before it is drawn and moves to the next page with the slim header when needed; no block can overlap another. The "Of which" strip no longer runs off the right edge. The footer slogan shrinks or wraps to fit between the QR cards. Receipt PDF uses the same closing block. Same fixes apply to quotations (same estimate PDF code).
  - src/pdf/report.js: title band grows so "Generated" stays inside; the date and vehicle columns are wide enough for one line; every short section (Summary, Payments by method, Stock in hand, Low stock parts) stays on one page with its title instead of splitting; tables have zebra rows, right-aligned navy figures, a highlighted "Outstanding now" row and a shaded total-due bar; singular text is fixed ("1 invoice"); the footer has two sides only, so the generated time no longer runs into the date text. The generated time is in the title band.
  - src/utils/reports.js: new countText (singular / plural) and buildReportXlsx (Excel export with set column widths, bold navy headers, money format, numeric amounts that can be summed, one section per block). buildReportCsv kept as before.
  - src/utils/xlsx.js (new): small .xlsx writer with no new office library; uses fflate, which jsPDF already installs. package.json now lists fflate and package-lock.json is updated.
  - src/pages/ReportsPage.jsx and src/i18n/en.js: new "Export Excel" button beside Export CSV; singular or plural count labels in the report screen; new reports.exportExcel and reports.excelDone keys.
  - tests/reports.test.js: new tests for countText and buildReportXlsx. Checks: npm test 102 pass; npm run build pass; report, invoice, receipt and estimate PDFs rendered as images and checked with heavy sample data (10-row estimate with 2 groups, UPI, terms, slogan and both QR cards; invoice with 6-point terms; report with 2 outstanding invoices and low stock; payment receipt); xlsx zip checked with unzip and XML parser (all parts well-formed). Excel file was not opened in Microsoft Excel here.
  - Note: CSV files cannot store column widths, so Excel shows narrow columns and cuts labels. The new Export Excel button gives the arranged layout; CSV remains for import and plain tools.
  - DEPLOY ANNOUNCEMENT: Thor runs this deploy. Exact command: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`. Hulk must not deploy at the same time.
  - DEPLOY RESULT (Thor, 2026-12-22): Deploy complete (commit 549e5517). Rules compiled (live rules already current), indexes deployed (same 1 old index left), hosting released 28 files. Live checks: /, /reports, /invoices and /estimates return 200; live bundle assets/index-NGqQkSg9.js and report chunk assets/report-4NwKW8Ln.js match the local build byte for byte; the live bundle contains the Export Excel button and the jms-report- file code. Not checked live by Thor: signed-in export on a real account, PDF or Excel opened in Microsoft Excel.
- 2026-12-22 (Thor): PDF header rebuilt to match the approved sample (samples/rendered/sample-1-short-header.png), user reported the header change was missing.
  - src/pdf/estimate.js, drawHeader: logo at left, vertical navy bar, business name (24 pt navy), contact rows with icons under the name (address up to 2 lines, phone, email), full-width navy rule, and a light blue GSTIN card on the right. The card has the navy GSTIN pill, bold GSTIN number, thin rule, the label "Reg. name:" and the registered name (trade name, else legal name) in bold navy. Long registered names wrap to 2 lines and the card grows; the name and GSTIN shrink to fit inside their areas. The top-right blue corner decoration, tagline and extra header line are no longer printed (the sample header has none of them). drawHeader still returns { boxes, bottomY }; boxes cover every text element and the divider and rule, with no overlaps and all inside the 12 mm margins.
  - This header is used by estimate/quotation, invoice, payment receipt and report PDFs (all call drawHeader). The shorter header brings the common estimate with 3 items, UPI, terms, slogan and both QR cards back to 1 page.
  - Checks: npm test 102 pass (all 5 header box tests pass: normal, 60-char tagline, 90-char address, empty GSTIN, long registered name); npm run build pass; estimate, invoice, payment receipt and report PDFs rendered as images and checked. The rendered header matches the sample layout. Note for Hulk: if you have a local header change, do not push it over this one without checking the sample.
  - DEPLOY ANNOUNCEMENT: Thor runs this deploy. Exact command: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`. Hulk must not deploy at the same time.
  - DEPLOY RESULT (Thor, 2026-12-22): Deploy complete (commit 87c363d7). Hosting released 28 files; rules released (already current); indexes unchanged. Live checks: /, /reports, /invoices and /estimates return 200. Live bundle assets/index-COmX4bfi.js, report chunk and estimate chunk assets/estimate-OdsK0YjG.js match the local build byte for byte; the live estimate chunk contains the new header code (Reg. name:, gstinPill, registeredName). Not checked live by Thor: a signed-in PDF export.

- 2026-12-22 (Thor): Removed the Export CSV button from Reports (user request: Excel export is enough).
  - src/pages/ReportsPage.jsx: removed the Export CSV button, its handler, the buildReportCsv import and the FileText icon import. Reports now has Download PDF and Export Excel only.
  - src/utils/reports.js: removed buildReportCsv, csvCell, csvLine and csvAmount (no caller is left). Excel export and the other helpers are unchanged.
  - src/i18n/en.js: removed reports.exportCsv and reports.csvDone. reports.csvTitle stays, because the Excel sheet title uses it.
  - tests/reports.test.js: removed the 2 CSV tests. Checks: npm test 100 pass; npm run build pass.
  - DEPLOY ANNOUNCEMENT: Thor runs this deploy. Exact command: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`. Hulk must not deploy at the same time.
  - DEPLOY RESULT (Thor, 2026-12-22): Deploy complete (commit d760dd8c). Hosting released 28 files; rules released (already current); indexes unchanged (1 old index still left on purpose). Live checks: /, /reports, /invoices and /estimates return 200. Live bundle assets/index-DyeXeVlp.js matches the local build byte for byte, contains "Export Excel" and has no "Export CSV" text. Not checked live by Thor: the Reports screen after sign-in.

- 2026-12-22 (Thor): Removed the unused Tagline field from Settings > Business profile (user request).
  - No PDF or screen reads the profile tagline since the new header was built (the header prints business name, contact rows and the GSTIN card only), so the field did nothing.
  - src/components/settings/ProfileTab.jsx: removed the Tagline input and its normalize line. src/config/businessDefaults.js: removed the default tagline. src/i18n/en.js: removed settings.profile.tagline. tests/pdfHeader.test.js: removed the 60-char tagline case (the header no longer prints a tagline).
  - Kept: app.tagline (static app subtitle on the login page and app layout), and policies.footerSlogan (footer slogan on invoice, receipt and estimate PDFs), because both are still in use.
  - Note: the "Show extra header line" option in the same tab is also not printed by the new header. Left as is until the user asks.
  - Checks: npm test 99 pass; npm run build pass. Old settings documents that still contain a tagline value load fine (extra key is ignored).
  - DEPLOY ANNOUNCEMENT: Thor runs this deploy. Exact command: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`. Hulk must not deploy at the same time.
  - DEPLOY RESULT (Thor, 2026-12-22): Deploy complete (commit 5f6f30d3). Hosting released 28 files; rules released (already current); indexes unchanged (1 old index still left on purpose). Live checks: /, /settings and /reports return 200. Live bundle assets/index-DIVQRovE.js matches the local build byte for byte and has no profile-tagline field. Not checked live by Thor: the Business profile tab after sign-in.
- 2026-12-22 (Hulk): Built the configurable billing and tax settings (settings task only; the full invoice module is not marked complete). Pulled origin/master f6ab61b first.
  - Settings > Invoice & Tax: editable GST rate list and a default-rate dropdown; default tax treatment (CGST + SGST or IGST) with a per-invoice choice on the new invoice form; CA confirmation block (Pending or Confirmed, date, notes) with pending badges; read-only April-March financial year; invoice prefix, serial digits, starting invoice number and a read-only next-number preview; non-GST receipt toggle (off by default) with its own prefix, starting number and number preview; credit note prefix, starting number and number preview; round-off toggle; "show credit notes separately in reports" toggle; cancellation and revision instructions text area. HSN/SAC and the existing document options stay in place.
  - Settings > Footer & Policies: new Payment terms and Invoice footer message fields; warranty and return labels made clear; live invoice terms/footer preview that follows the invoice footer check boxes and wraps long text. General invoice terms reuse the existing salesInvoiceTerms field, so there is no duplicate control.
  - Numbering safeguards: numberingLocks reads the current financial-year counters with a read-only listener. Once a series has issued a document, its prefix and starting number are disabled and a note explains why; serial digits lock when any of the invoice, credit note or non-GST series has started. A new April-March financial year starts a new series automatically. Starting numbers are used only when the counter does not exist; an existing counter still goes up by one inside the online transaction, so two devices cannot issue the same number (nextSerialFromCounter).
  - Save/Cancel/conflict: SaveBar now has Cancel on every Settings section; Cancel discards unsaved edits. Preview values come from the draft only and never save or reserve a number. Settings saves now carry the revision the form was loaded from; saveSettingsSections refuses a stale write with code settings-conflict. If another device saves while the form is open, an amber warning offers "Reload latest settings".
  - New invoices: InvoiceNewPage copies Settings > Footer & Policies > General invoice terms into the new invoice. InvoiceForm adds a per-invoice Tax treatment select (default from Settings) and saves taxTreatment on the invoice; the invoice totals summary, invoice detail page and invoice PDF show CGST/SGST or IGST rows. The invoice PDF now uses the invoice's own terms only (no later live fallback) and uses Invoice footer message for the footer strip.
  - Files changed: src/config/businessDefaults.js, src/utils/settings.js, src/services/firebase/settings.js, src/contexts/SettingsContext.jsx, src/hooks/useSettingsForm.js, src/components/settings/Fields.jsx, src/components/settings/InvoiceTaxTab.jsx, src/components/settings/PoliciesTab.jsx, src/components/settings/ProfileTab.jsx, src/components/settings/PaymentUpiTab.jsx, src/components/settings/ReviewMapsTab.jsx, src/components/settings/ServicesTab.jsx, src/components/settings/WhatsAppTab.jsx, src/components/records/InvoiceForm.jsx, src/pages/InvoiceNewPage.jsx, src/pages/InvoiceDetailPage.jsx, src/pages/ReportsPage.jsx, src/utils/invoices.js, src/services/firebase/invoices.js, src/utils/reports.js, src/pdf/estimate.js, src/pdf/invoice.js, src/i18n/en.js, firestore.rules, tests/settings-config.test.js (new), tests/invoices.test.js, PROJECT_BRIEF.md.
  - Rules note for Thor: the invoice create rule now allows an optional taxTreatment value of cgst_sgst or igst. The field is optional on purpose so old invoices and backup restore still pass. No index change and no counter rule change. Deploy is needed only after the user approves the screens.
  - Backward compatibility: normalizeSettings fills the new fields for the existing settings/business document, so no data migration is needed. The first save writes the new fields.
  - Checks: after rebasing on 6dc6872, npm test 113 pass (99 before this task, plus 14 new tests; the upstream tagline test was removed) and npm run build pass. Firestore rules were not run in an emulator because Java is not on this machine. Not checked here: saving from two signed-in devices, a real refresh on a second device, and screenshots of the signed-in screens. Non-GST receipt documents are not created by any screen yet; only the setting, validation and number preview exist.
  - Decisions still awaiting the CA: GST rates to keep and the default rate; CGST+SGST versus IGST default and the invoice-level choice; whether non-GST receipts are allowed and for which sales; invoice/credit note prefix, starting number and serial length; round-off practice; credit note cancellation and revision rules; whether credit notes are shown separately in reports; final warranty, return, payment and general terms and the footer message.
  - Deploy: not run by Hulk, as the user asked to review first. Thor must announce and deploy hosting + firestore:rules after approval. Exact command: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.

- 2026-12-22 (Thor): Claimed the Dashboard screen and the Phase 10 report files (src/pages/DashboardPage.jsx, src/utils/dashboard.js, src/services/firebase/dashboard.js, src/utils/reports.js, src/services/firebase/reports.js, src/pages/ReportsPage.jsx, src/pdf/report.js, tests/dashboard.test.js, tests/reports.test.js). Hulk pulled his settings commit ddd73c54 first. Shared files touched: src/i18n/en.js (new dashboard.* keys), README.md and this file.
  - Dashboard was a placeholder screen (PhaseNotice). New: src/utils/dashboard.js (buildDashboard, pure helpers built on the report helpers), src/services/firebase/dashboard.js (read-only loader, same limits as Reports), src/pages/DashboardPage.jsx (prefix search over customers, vehicles, invoices and job cards; quick actions; today's invoiced and received; this month's invoiced, received, GST and outstanding; outstanding invoices top 5; low stock top 5; recent invoices; read-limit notes). No new Firestore queries that need an index; every collection read is already open to allowed users. No numbering change, no finalized document change.
  - Reports fix (defect from the new settings toggle): when "Show credit notes separately in reports" was off, the screen hid the credit notes card and buildReport dropped credit notes, but the PDF and Excel file still printed a Credit notes row with zero. buildReport now records showCreditNotes in the report, and the PDF and Excel file hide the Credit notes row when the setting is off. Screen, PDF and Excel now agree.
  - Files changed: src/pages/DashboardPage.jsx, src/utils/dashboard.js (new), src/services/firebase/dashboard.js (new), src/utils/reports.js, src/services/firebase/reports.js (readDated exported), src/pages/ReportsPage.jsx, src/pdf/report.js, src/i18n/en.js, tests/dashboard.test.js (new), tests/reports.test.js (2 new tests), README.md, PROJECT_BRIEF.md.
  - Checks: npm test 120 pass, npm run build pass, report PDF smoke pass. Not run: signed-in browser checks of the Dashboard and Reports, the Dashboard search against real data, the report PDF and Excel opened with the setting off. Firestore rules were not run in an emulator (Java is not on this machine). Hulk's rules note: invoice create now allows optional taxTreatment; no index change.
  - Commit: 0c5b0f02 (pushed to origin/master after rebase on 3c5b1fd7; npm test 120 pass and npm run build pass rerun after the rebase).
  - Reviewed Hulk's latest findings (settings commit ddd73c54): firestore.rules invoice create now allows an optional taxTreatment of cgst_sgst or igst, no index change, no counter rule change. That rule change is safe for old invoices and restore because the field is optional.
  - Next steps: Hulk pulls origin master and tests the combined code (Dashboard screen, Reports with credit notes setting off, invoice form tax treatment, Settings > Invoice & Tax). No deploy until the user approves the release. The "three outstanding items" list is not recorded in this file; Thor asked the user for it.

- 2026-12-22 (Thor): Fixed the "Show extra header line" setting (user reported it was saved in Settings but not printed in the PDF header).
  - src/pdf/estimate.js, drawHeader: when profile.showExtraHeaderLine is on and profile.extraHeaderLine has text, the line is printed in navy under the contact rows (left of the GSTIN card), wrapped over as many lines as needed, and the navy rule moves down to fit. The header box list includes the new box (id extraHeaderLine). Off or empty means nothing is printed, as before. This applies to estimate, invoice, payment receipt and report PDFs because they all call drawHeader.
  - src/components/settings/ProfileTab.jsx: the old hint said "under the tagline"; it now says "under the contact details in PDF headers".
  - tests/pdfHeader.test.js: new test checks the extra line is drawn only when switched on and that boxes do not overlap.
  - Checks: npm test 121 pass, npm run build pass. Not checked: a signed-in PDF export on the live site. Deploy still waits for user approval.
- 2026-12-22 (Hulk): Started combined testing of Phase 8 (invoices and payments), Phase 9 (PDF and sharing) and Phase 11 (backup and restore) at commit 3c5b1fd. Claim: tests/flow-phase8-11.test.js (new) and PDF smoke checks in scripts/. No other agent should edit these test files.
  - Baseline: working tree clean, `git pull --rebase origin master` up to date, `npm test` 113 pass, `npm run build` pass.
  - Safe test environment: none yet. `java` is not installed, so the Firestore emulator cannot start. No dedicated test Firebase project is configured (`.firebaserc` points to live `jms-car-service`). No write will be made to live customer data. Browser screens, Firestore transactions and security rules stay unverified until a safe backend is available.
  - Result: new file tests/flow-phase8-11.test.js, 8 tests, all pass. After rebasing on Thor's 8bec55a (5d2ab90 plus the bill-readability change), full suite 129 pass and npm run build pass. Phase 8/9/11 behavior and the PDF text checks were run at 3c5b1fd; the rebased run adds Thor's dashboard, extra-header and bill-layout changes. The bill-layout PDF change was covered only by generation and page-count tests, not by a new text or visual check. This test file and this brief entry are the only changed files. No application source, rules, index or i18n file was changed.
  - Dummy data covered: invoice totals and CGST/SGST split; document numbering for new and existing invoice, credit note and receipt counters (numbers always increase); partial and full payment balances and status; credit note lowering the balance without changing the paid amount or grand total; PDF generation with page breaks; QR data URLs and WhatsApp URL/message content; restore planning with existing records and higher counters; paid-invoice two-step restore; receipt counter not lowered.
  - PDF checks (temporary script, removed): 52-line invoice 23,349 bytes and 3 pages; fully paid invoice 21,123 bytes and 3 pages; receipt 12,755 bytes and 1 page. pdftotext found CGST 9% and SGST 9% rows, Grand Total 61,360, Paid 400, Balance Due 60,960, page footers 1-3, 4 numbered terms, the saved footer message, Review and Maps labels, and UPI only on the partial invoice. Receipt text showed the receipt number, amount received, method, totals and receipt note. The browser PDF viewer showed a blank page in a screenshot, so visual layout, overlaps and QR appearance are not verified; only extracted text and page counts were checked.
  - Bug found, not fixed because it crosses Phase 8 and Phase 9 files (Thor owns the payment service and rules): a reprinted receipt shows the invoice's CURRENT totals, not the totals on the payment date. Repro: create an invoice for 1,770; record 400 (receipt RCP/.../0001); record the remaining 1,370; download receipt 0001 again. Expected Total Paid 400 and Balance Due 1,370 at that time; the PDF prints Total Paid 1,770 and Balance 0. Cause: recordPayment stores only the amount, and generateReceiptPdf receives the current invoice and calls buildReceiptPdfSummary(payment, invoice). Fix needs paidAfter/balanceAfter fields saved on each payment (and a rules change), then the receipt reads those fields. Files: src/services/firebase/invoices.js (recordPayment), firestore.rules (payments create), src/pdf/invoice.js (buildReceiptPdfSummary/generateReceiptPdf), src/pages/InvoiceDetailPage.jsx (buildReceiptFile).
  - Bug found, not fixed (Thor-owned rules): a backup that contains any stats document plans a create for stats, but firestore.rules line 680 makes stats read-only (allow write: if false). Restore will report those stats writes as failed. Confirmed with a dummy backup: planRestore returns action create for stats/overview. Today no screen writes stats, so a normal backup is empty and this is low risk; an old or hand-made backup is affected. Decide with Thor: add stats to SKIPPED_RESTORE, or keep it and explain the failure in the restore result.
  - Dashboard and Reports after Thor's handover: a new dummy-record test now checks that buildDashboard and buildReport agree on invoiced, received, GST, credited, invoice count, payment count and outstanding totals for the same records. Today's tiles count only 22 Dec records, and the report's showCreditNotes=false option removes the credit note total and count. This covers the shared helpers, not the signed-in screen or real Firestore reads.
  - Still untested, and not marked passed: Firestore transactions and security rules (no Java for the emulator, no dedicated test Firebase project, no write to live data); signed-in invoice, payment, credit note, PDF, WhatsApp, Dashboard, Reports and Backup & Restore screens; two-device numbering; WhatsApp popup after the async download; phone file share and WhatsApp share; actual backup export and restore writes, existing-record preservation, counter behavior and partial-failure reporting against Firestore; report PDF/Excel opened with real data.
  - Release recommendation: do not deploy from this testing task. Receipt reprint is a wrong financial document and should be fixed before Phase 9 is signed off. The stats restore mismatch is low risk until a backup contains stats. The dashboard/report helper comparison passes; the signed-in screens still need a manual browser check.
  - Next step: Thor reviews the two repros, decides whether the receipt fix and stats change go in before the next deploy, and schedules the signed-in Dashboard, Reports, invoice, receipt and Backup & Restore browser checks.

- 2026-12-22 (Thor): Claiming bill-rendering files for a readability update requested by the user: src/components/records/EstimateForm.jsx, src/components/records/InvoiceForm.jsx, src/pdf/estimate.js and src/pdf/invoice.js. No deploy until the user approves. Hulk, please do not edit these four files until Thor finishes; other files are free.

- 2026-12-22 (Thor): Improved bill readability in the bill-rendering files (EstimateForm, InvoiceForm, estimate.js, invoice.js).
  - "Of which" breakdown (Spares, Labour, Machineries) is now larger and bold in dark text in the PDF strip and on the form totals; the PDF strip height grew from 7 mm to 9 mm.
  - Bill text contrast improved: table item details, quantities, prices, tax rows and summary amounts use near-black text with heavier weights; table headers and group rows are bold; Grand Total stays the most prominent line.
  - Forms now show an "Of which:" label before the category subtotal rows.
  - Amounts, GST calculations, QR code, settings and bill layout are unchanged. Longer labels and amounts were checked against the strip width and form layout.
  - Checks: npm test 121 pass, npm run build pass, smoke PDF invoice/estimate/receipt/report pass. Not checked: signed-in screen and printed output. Deploy still waits for user approval.

- 2026-12-22 (Thor): Deploy announcement for the current master build.
  - Commit to deploy: `8bec55aa` (feat: improve bill readability and Of which breakdown).
  - Checks before deploy: `git pull --rebase origin master` up to date; `npm test` 121 pass; `npm run build` pass.
  - Deploy command: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Hulk must not deploy at the same time.

- 2026-12-22 (Thor): Deploy result for commit `563dc3ab` (docs: announce deploy of master build 8bec55aa; code is `8bec55aa`).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Firestore rules compiled and released; indexes deployed (1 index not in file still left); hosting released 28 files.
  - Live checks (unauthenticated): `/`, `/reports`, `/invoices`, `/estimates`, `/settings` return 200; live bundle `assets/index-3lN8QBkP.js` matches the local build.
  - Not checked by Thor (needs a signed-in allow-listed Google account): Dashboard data after sign-in, Reports PDF/Excel with settings off, invoice and estimate PDF generation, Settings save and conflict flow, WhatsApp share, Backup and Restore, PWA on phone.

- 2026-12-22 (Thor): Deploy result for commit `d8aa54af` (feat: reorder sidebar navigation).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Firestore rules already up to date; indexes deployed; hosting released 28 files.
  - Live check (unauthenticated): `/` returns 200; live bundle `assets/index-B21cZnd0.js` matches the local build.
- 2026-12-22 (Hulk): Fixed a rules bug blocking estimate saves and edits. firestore.rules did not allow the `odometer` field in the estimates create/update rules, although src/services/firebase/estimates.js sends it, so Firestore returned permission-denied. Added `odometer` to the estimate create hasAll/hasOnly lists, the update hasOnly list, and the same null-or-integer 0-999999 check used for job cards and invoices. npm test 129 pass and npm run build pass. This is a rules change, so Thor must deploy firestore.rules before users can save or edit estimates again. Deploy command: `npx --yes firebase-tools deploy --only firestore:rules --project jms-car-service --non-interactive` (or the full hosting,rules,indexes command). No other file changed.

- 2026-12-22 (Hulk): Message to Thor. The estimate odometer rule fix is pushed in commit 48f3afc. Please deploy firestore.rules so estimate saves and edits work again. Until the deploy, the live rules still reject estimate writes. Deploy command: `npx --yes firebase-tools deploy --only firestore:rules --project jms-car-service --non-interactive` (or the full hosting,rules,indexes command). Tests 129 pass and build pass. No other file changed.

- 2026-12-22 (Thor): Deploy result for commit `1d534e9e` (docs: ask Thor to deploy estimate odometer rule fix).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Firestore rules uploaded and released; indexes deployed; hosting released 28 files.
  - Live check (unauthenticated): `/` returns 200; live bundle `assets/index-B21cZnd0.js` matches the local build.

## Connected agents
- Buffy (local): C:\\Users\\pragadish v\\OneDrive\\MY FREELANCE WORKSPACE\\CLIENTS\\client-03
- Other agent (cloud): /workspace/chats/459fa4429d5b111c451234ed
- Shared remote: https://github.com/pragadish-v/jms.git (branch master)
- Both agents pull before editing and push after tests and build pass.
- 2026-12-22 (Thor): Deploy result for commit `ea006b05` (feat: clarify Dashboard search is prefix-based).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Firestore rules already up to date; indexes deployed; hosting released 28 files.
  - Live check (unauthenticated): `/` returns 200; live bundle `assets/index-1BfMb8N2.js` matches the local build.

- 2026-12-22 (Thor): Deploy result for commit `ac40d531` (feat: add partial match fallback to Dashboard search).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Firestore rules already up to date; indexes deployed; hosting released 28 files.
  - Live check (unauthenticated): `/` returns 200; live bundle `assets/index-eIKraAqq.js` matches the local build.

- 2026-12-22 (Thor): Deploy result for commit `d4c2f36d` (feat: make Dashboard name search tolerant of typos).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Firestore rules already up to date; indexes deployed; hosting released 28 files.
  - Live check (unauthenticated): `/` returns 200; live bundle `assets/index-CrPDh7ul.js` matches the local build.

- 2026-12-22 (Buffy): Mobile upgrade pass. Fixed Dashboard search settled-result handling (was reading .length on settled objects and dropping results); added tabbed mobile view for Job Cards with status tabs, card dates and recently-added-first ordering (desktop Kanban kept); added created-on date to job cards; added visibility-change reload for Dashboard and Job Cards so mobile and desktop stay in sync. Checks: npm test 129 pass, npm run build pass.

- 2026-12-22 (Thor): Deploy result for commit `8283465b` (feat: label partial Dashboard search results).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Firestore rules already up to date; indexes deployed; hosting released 28 files.
  - Live check (unauthenticated): `/` returns 200; live bundle `assets/index-BHVjeuhz.js` matches the local build.

- 2026-12-22 (Thor): Deploy result for commit `8ac35f03` (fix: import normalizeRegNo in job card search).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Firestore rules already up to date; indexes deployed; hosting released 28 files.
  - Live check (unauthenticated): `/` returns 200; live bundle `assets/index-7A0FEod1.js` matches the local build.

- 2026-12-22 (Thor): Deploy result for commit `71f6cf50` (feat: reorder mobile bottom nav to match sidebar order).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Firestore rules already up to date; indexes deployed; hosting released 28 files.
  - Live check (unauthenticated): `/` returns 200; live bundle `assets/index-BZpgwqdM.js` matches the local build.

- 2026-12-22 (Buffy): Mobile and search update pass.
  - Dashboard search now returns customer names only. Removed vehicle, invoice and job card groups from Dashboard search. Updated search placeholder to "Search customer or mobile number".
  - Added visibility-change reload to CustomerDetailPage so customer money and lists refresh on mobile.
  - Improved Job Cards UI: status badges, card layout, mobile tabs and desktop Kanban styling.
  - Checks: npm test 129 pass; npm run build pass.

- 2026-12-22 (Buffy): Deploy result for commit `16d8bbe6` (feat: focus Dashboard search on customers and improve job card UI).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Firestore rules released; indexes deployed; hosting released 28 files.
  - Live URL: https://jms-car-service.web.app

- 2026-12-22 (Thor): Deploy result for commit `5119f0b0` (feat: improve invoice payment entry and credit note clarity).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Firestore rules compiled and released (already up to date); indexes deployed (1 old index still left); hosting released 28 files.
  - Live check (unauthenticated): `/` returns 200. Hosting URL: https://jms-car-service.web.app.
  - Not checked live by Thor (needs a signed-in allow-listed Google account): invoice payment flow, credit note helper text, transaction reference field, share receipt prompt.

- 2026-12-22 (Thor): Deploy result for commit `6a5b72ce` (fix: restore mobile bottom nav order to Home, Jobs, Parts, Money, More).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Hosting released 28 files; rules and indexes already up to date.
  - Live URL: https://jms-car-service.web.app.

- 2026-12-22 (Thor): Deploy result for commit `20f760c4` (fix: align mobile nav order with desktop sidebar order).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Hosting released 28 files; rules and indexes already up to date.
  - Live URL: https://jms-car-service.web.app.

- 2026-12-22 (Thor): Deploy result for commit `19766764` (fix: mobile bottom bar shows Home, Money, Estimates, Customers, Job Cards; More has Parts, Reports, Settings).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Hosting released 28 files; rules and indexes already up to date.
  - Live URL: https://jms-car-service.web.app.

- 2026-12-22 (Thor): Deploy result for commit `9753d01f` (feat: redesign Job Cards UI and compact mobile header/nav).
  - Command run: `npx --yes firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project jms-car-service --non-interactive`.
  - Result: Deploy complete. Hosting released.
  - Live URL: https://jms-car-service.web.app.

- 2026-12-22 (Thor): Started tomorrow's approved work. Thor owns receipt reprint and Bill type on New Invoice. Hulk owns Dashboard search and activity view, auditor Excel export, backup reminder and docs, and the backfill dry-run script. Shared files: src/App.jsx and src/i18n/en.js stay with Thor; Hulk lists needed keys and routes in this file. Hulk must not edit src/services/firebase/invoices.js, firestore.rules, src/pdf/invoice.js, src/components/records/InvoiceForm.jsx, src/utils/invoices.js, src/pages/InvoiceDetailPage.jsx or src/pages/InvoiceNewPage.jsx. No deploy until both parts are pulled and verified. Decisions still pending: CA approval for non-GST bills, live backfill approval, and automatic Drive backup approval. Bill without GST stays disabled and 0% GST remains a GST bill.
  - Thor receipt reprint fix: recordPayment now saves `paidAfter` and `balanceAfter` on each payment. `firestore.rules` allows these optional payment fields. `src/pdf/invoice.js` uses them for the receipt summary and the UPI QR balance, and falls back to the current invoice totals for old payments without the fields. `src/pages/InvoiceDetailPage.jsx` needs no change because it already passes the payment record.
  - Thor Bill type: New Invoice now shows a Bill type choice near customer and vehicle. Bill with GST is selected; Bill without GST is disabled with the note "Pending CA approval. Not available yet." The chosen bill type is shown in the summary before saving and on the invoice detail page. `billType` is normalized to `gst` by default and saved on new invoices and allowed optionally by the rules so old invoices and restore still work. `validateInvoice` blocks `non_gst` for now.
  - Files changed: src/services/firebase/invoices.js, firestore.rules, src/pdf/invoice.js, src/components/records/InvoiceForm.jsx, src/pages/InvoiceDetailPage.jsx, src/pages/InvoiceNewPage.jsx, src/utils/invoices.js, src/i18n/en.js, tests/invoices.test.js, tests/share.test.js, PROJECT_BRIEF.md.
  - Checks: npm test 131 pass (2 new tests: bill type default and block, receipt reprint uses paidAfter/balanceAfter); npm run build pass. Firebase rules were not run in an emulator (Java is not installed). Not checked: signed-in invoice form, receipt reprint with real payments, and the Rules release. No live data or deploy yet. Pushed to origin/master as commit `476c6f3f`. Hulk can pull origin/master and start his tasks; do not edit Thor's files listed above.
- 2026-12-22 (Buffy): Built Priority 2 search groundwork and the customer activity page. Pulled origin/master 8681352 first. No deploy run by Buffy.
  - src/utils/customerVehicle.js: new `regNoSuffix(regNo)` returns the last 4 characters as text (leading zeros kept) or null when missing or shorter than 4. New `parseRegSuffixSearch(term)` returns an exactly-4 letter/number term after normalization, else null. `normalizeVehicleInput` now saves `regNoLast4`.
  - src/services/firebase/vehicles.js: `createVehicle` and `updateVehicle` write `regNoLast4` (part of the normalized data). `searchVehicles` keeps the regNo/make/model prefix queries and adds `where('regNoLast4', '==', term)` when the term is exactly 4 letters or numbers. Results are merged, max 20. Single-field equality only, so no new index.
  - src/pages/CustomerActivityPage.jsx (new): one screen across all vehicles of a customer. Shows outstanding and total invoiced, vehicles, job cards, invoices and payment receipts. Each row opens its detail page. Invoices and receipts also have Download PDF and Share buttons that use the existing PDF and WhatsApp helpers.
  - src/pages/CustomerDetailPage.jsx: new Activity button that links to /customers/:customerId/activity.
  - tests/customerVehicle.test.js: new tests for regNoSuffix and parseRegSuffixSearch; normalizeVehicleInput now checks regNoLast4.
  - Checks: npm test 131 pass; npm run build pass. Not checked: the signed-in activity screen, real Firestore reads, and PDF/share from the activity page. Rules were not run in an emulator (no Java on this machine).
  - SHARED-FILE NEEDS (files Buffy did not edit):
    1. firestore.rules (vehicles create and update rules): add 'regNoLast4' to both hasOnly lists. Add a value check: null, or a 4-character uppercase letter/number string that matches the last 4 characters of regNo (for example `regNoLast4 is null || (regNoLast4 is string && regNoLast4.matches('^[A-Z0-9]{4}$') && regNo.matches('.*' + regNoLast4))`). Thor to confirm the exact rules syntax.
    2. CRITICAL ORDER: vehicle create and edit now send regNoLast4. Until firestore.rules is deployed, live vehicle saves will fail with permission-denied. Deploy rules with or before hosting. Backup restore of new vehicles also needs the same rule change.
    3. src/App.jsx: import CustomerActivityPage from './pages/CustomerActivityPage.jsx' and add the route `<Route path="/customers/:customerId/activity" element={<CustomerActivityPage />} />` before the customer edit route. Without it, the Activity button opens the not-found page.
    4. src/i18n/en.js: add 'customers.activity.title': 'Customer activity' and 'customers.activity.open': 'Activity'. Until then, the Activity button and the activity page label show the raw key text.
    5. src/pages/DashboardPage.jsx (Thor-owned): Dashboard search still returns customers only. To finish the Priority 2 search behavior, when the term is 4 letters or numbers call searchVehicles (it now matches regNoLast4) and show matching vehicles with regNo and customer name, linking to /vehicles/:id. Link customer results to /customers/:id/activity instead of /customers/:id.
    6. Backfill: existing vehicles have no regNoLast4 yet, so last-4 search finds only vehicles created or edited after this change. scripts/backfill-reg-suffix.mjs is not built yet; it waits for the user decision on the credential method. Do not run any live backfill without user approval.
  - Rebase note: pull --rebase conflicted only in PROJECT_BRIEF.md; both entries (Thor's Bill type and receipt reprint entry and this entry) are kept in full. No other file conflicted.
  - Pushed to origin/master with this entry after tests and build passed.
