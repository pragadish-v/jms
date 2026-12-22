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
| 10 | Reports | Done by Hulk. Revenue, payments by method, outstanding invoices, stock in hand, with Excel export and PDF. |
| 11 | Backup and Restore | Done by Hulk. Restore of paid or partial invoices fixed by Thor (see Handoff log). Tests 80 pass, build pass. |
| 12 | PWA testing, rules review, CA review, deployment | In progress by Thor. Rules review, PWA check and deploy are done. CA review list is in the log. Live browser and phone checks are pending. |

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

## Connected agents
- Buffy (local): C:\\Users\\pragadish v\\OneDrive\\MY FREELANCE WORKSPACE\\CLIENTS\\client-03
- Other agent (cloud): /workspace/chats/459fa4429d5b111c451234ed
- Shared remote: https://github.com/pragadish-v/jms.git (branch master)
- Both agents pull before editing and push after tests and build pass.