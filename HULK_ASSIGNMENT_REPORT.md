# Hulk assignment report — QA-02, QA-04, QA-05 and backup reliability

Date: 25 December 2026
Repository: pragadish-v/jms
Branch: master

- Starting commit: `95fd9ad` (local and `origin/master` were the same at pre-flight)
- Final commit: the commit named `Final commit SHA` in the git log of this push (see the chat message and `git log -1`)
- No deploy, no Firestore rules change, no index change, no production data change.

## 1. Files changed

| File | Change | Area |
| --- | --- | --- |
| `src/pages/JobCardsPage.jsx` | Load more per status column, per-status cursors, load-more error state | QA-02 |
| `src/utils/jobCards.js` | New `mergeJobCardPage` (de-duplicate one page into the board) | QA-02 |
| `src/pages/DashboardPage.jsx` | Bill, estimate and job card groups added back to search | QA-04 |
| `src/pages/EstimateDetailPage.jsx` | New "Create Bill from Estimate" action with a click lock | QA-05 |
| `src/i18n/en.js` | `estimates.createBill`, `estimates.createBillHint` | QA-05 |
| `src/utils/backup.js` | Old backup file version upgrade, settings version without logo | Backup |
| `src/components/settings/BackupTab.jsx` | Show the failed step of a failed restore record | Backup |
| `tests/workflowReliability.test.js` | 13 new tests | All |
| `PROJECT_BRIEF.md` | Handoff log entry | Coordination |

No Thor-owned file was edited: no date handling, no HSN/SAC PDF label, no financial-year numbering file.

## 2. QA-02 — Job cards older records

Problem: each status column loaded only the 20 newest cards. Older cards were not reachable.

Cause: `JobCardsPage.jsx` called `listJobCards({ pageSize: 20, status })` one time per status and threw the cursor away. The service (`src/services/firebase/jobCards.js`) already supported `cursor` with `startAfter` and `orderBy('createdAt', 'desc')`.

Change:
- Each status column now keeps its own cursor in `cursors[status]`.
- A new `loadMore(status)` calls the same query with `startAfter(cursor)`, merges the page into that column only, and stores the new cursor.
- `mergeJobCardPage` keeps the arrival order and drops a card id that is already on the board, so a second page can not show a card two times.
- The button shows on the mobile list for the selected status and at the bottom of every desktop column. No button when the cursor is null, so the end of a list is visible.
- A failed page load shows an error line and keeps the cards already on screen.
- Status columns, sort order, search, filters and status change behaviour are unchanged. Search still uses `searchJobCards` on the server.

Query check: `where('status','==')` with `orderBy('createdAt')` needs the single-field indexes Firestore keeps automatically. No composite index was added.

Test result: `mergeJobCardPage` order and de-duplicate test pass; source guards for the cursor, the merge and both Load more buttons pass. Not tested in a browser: a real status column with more than 20 cards.

## 3. QA-04 — Dashboard universal search

Investigation: the search was never missing by architecture. It was a regression.
- `git log -S searchInvoices -- src/pages/DashboardPage.jsx` shows the feature was added in `001fea4` and `4d22996`.
- Commit `1cf1209` ("simplify bill workflow…", 24 Dec) removed the imports, the three result states, the three queries and the three result groups. Only customers and vehicles were left.
- The search services stayed in the code base: `searchInvoices`, `searchEstimates`, `searchJobCards` all use bounded prefix queries plus `findRecordsByVehicleTerm` for a full or last-4 registration.
- The translation keys `dashboard.invoices`, `dashboard.estimates` and `dashboard.jobCards` were still present.

Change: the two lists are restored in the current UI, not copied from the old code:
- Search runs five bounded queries: customers (20, with Load more), vehicles (20, with Load more), bills (10), estimates (10), job cards (10).
- Each result opens its own record page: `/invoices/:id`, `/estimates/:id`, `/jobs/:id`.
- Invoice rows show customer, vehicle and date with the grand total. Estimate rows show document type, customer, vehicle and date. Job card rows show customer and vehicle.
- Empty state and the "some results failed" state now count all five result sets.
- No full-collection read and no new search architecture.

Test result: source guards for the three queries and the three links pass. Not tested with a signed-in account against real data.

## 4. QA-05 — Estimate to bill

Investigation: the data model already supports it.
- `InvoiceNewPage.jsx` reads `?estimate=<id>` and copies customer, vehicle, odometer, items, terms, discount, job card number, mechanic and next-service date into the draft.
- Estimate items and invoice items have the same group/line shape (`heading`, `lines[]` with `description`, `hsnSac`, `category`, `qty`, `rate`, `gstPercent`, `priceMode`).
- No UI pointed to that route, so the workflow could not be reached.

Change: `EstimateDetailPage` has a "Create Bill from Estimate" button that opens `/invoices/new?estimate=<id>` and a short note that the estimate stays unchanged. Bills are still created only when the user presses Save in the bill form.

Safety:
- The estimate is only read. No estimate write call is in the page, and the tests check that.
- A repeated click is blocked by a `converting` lock on the open page.
- No estimate field, status or document number changes, so printed historical estimates are untouched.

Limitation to report: an estimate does not store a link to a bill it produced. There is no field for it and no rules change was made, so the app cannot warn "this estimate was already billed". Two separate bills can be made from one estimate by opening the page twice. Fixing that needs a stored link (`billedInvoiceId`) and a rules change — not done here, needs Thor and the user.

Not tested: the signed-in button, the filled draft, and save of the draft bill.

## 5. Backup and restore — risk assessment and fixes

### Already safe in the current code (checked, no change)

| Risk from the earlier audit | State now |
| --- | --- |
| Restore skips existing IDs but not duplicate document numbers | Fixed earlier: `planRestore` compares `invoiceNo`, `estimateNo`, `jobCardNo`, `receiptNo`, `creditNoteNo` against existing documents and against the file itself (`skipDuplicate`, `numberExists`). |
| Restore is not atomic; partial restore possible | Correct and documented: writes go in batches of 400, and a refused batch is retried record by record. It is not atomic, and it does not claim to be. |
| Invoice restored before its payment summary update | `invoiceRestoreSteps` creates a paid or partial invoice as unpaid (rules require that), then writes the saved summary in a second step. A failed second step is reported, and the invoice stays unpaid. |
| `stats` exported but skipped on restore | `SKIPPED_RESTORE = ['stats']` and the Settings page lists it as not restored. |
| Duplicate or damaged records written | `validateBackupStructure` runs before any read or write; every record is normalized and checked, and each skip has a reason. |
| Manual JSON backup has no checksum | Not true any more: `addBackupChecksum` signs manual downloads too, and `parseBackupFileText` checks it when it is present. |

### Fixed in this assignment

1. **Old backup file version.** A file with no `formatVersion` was refused as `invalidFormat`, because only version 1 was accepted. New `backupFormatVersion()` reads a missing or empty version as 0, and `parseBackupText` / `validateBackupStructure` accept 0..current. Missing collections become empty lists, and every record keeps its document ID and is then normalized with safe defaults. A file from a newer build is still refused, because it may hold unknown fields.
2. **Historical settings / logo versions.** `normalizeRestoreRecord('settingsVersions')` required a `logo` string, so an early version without a logo was skipped as `missingField`. A missing logo is now filled with an empty string, and the version restores.
3. **Clear failure text for a half-restored invoice.** The restore result now adds the existing `settings.backup.stage.payment-summary` text ("invoice added but payment details failed") to a failed record, so the user can see that the bill exists as unpaid. Counts were already conservative: such a record counts as failed, not as added.

### Remaining risks (reported, not changed)

- Restore is not atomic. A connection loss in the middle leaves the records already written in place. The result table and the failed list report exactly what was added and what failed.
- A half-restored invoice (added, payment summary failed) stays in the account as an unpaid bill. It is reported, but it is not deleted, because restore never deletes.
- Two devices can run restore at the same time. Nothing locks the account.
- Restore checks duplicate numbers against documents already read. A bill created by another user in the same second as the restore read is not seen.
- Refused batches make restore slow on a fresh database (per-record retry).
- The Drive auto-backup reminder is per device (local storage).
- Firestore rules were not run in an emulator (no Java on this machine), so every rules statement above comes from reading `firestore.rules` and the existing tests.

## 6. Tests and build

| Check | Command | Result |
| --- | --- | --- |
| Unit tests | `npm test` | 250 pass, 0 fail (237 before this work, 13 new) |
| Production build | `npm run build` | see chat message |
| Whitespace | `git diff --check` | see chat message |

New tests in `tests/workflowReliability.test.js`:
- Job card page merge: order kept, no duplicate id, empty page, bad entry.
- Job card board: per-status cursor, `startAfter` query, merge, Load more in the mobile list and in each desktop column, no button at the end.
- Dashboard: the three document searches and the three record links are present, customer and vehicle search kept.
- Estimate to bill: the link, the click lock, no estimate write, no direct invoice create.
- Backup: version reading, old file accepted, newer file refused, older structure accepted, damaged structure refused, settings version without logo restored, duplicate invoice number skipped, paid invoice two-step restore, unpaid invoice one step.

## 7. Blocked / not tested

- No isolated test account and no Google test login, so no signed-in check of Load more, the new search groups or the Create Bill button. No write was made to Jana's live data.
- No Firebase emulator (Java is absent), so no live restore run and no rules run.
- Google Drive backup and restore not run (needs a signed-in Google account).
- No browser view of the changed screens, desktop or mobile.
- Second-device behaviour (two agents, two tabs, numbering) not tested.

## 8. Needs Thor or the user

- Deploy of this build (Thor owns deployment). No rules or index change, so hosting only is enough.
- A decision on an estimate-to-bill link field if a "already billed" warning is wanted.
- A signed-in manual check of: an old job card through Load more, all five search types, Create Bill from Estimate, and one restore from a real backup on a test account.
