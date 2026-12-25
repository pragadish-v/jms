import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JOB_CARD_STATUSES, mergeJobCardPage } from '../src/utils/jobCards.js'
import {
  BACKUP_APP,
  BACKUP_FORMAT_VERSION,
  BACKUP_KIND,
  backupFormatVersion,
  invoiceRestoreSteps,
  normalizeRestoreRecord,
  parseBackupText,
  planRestore,
  summarizeRestore,
  validateBackupStructure,
} from '../src/utils/backup.js'

const page = (name) => readFileSync(new URL(`../src/pages/${name}`, import.meta.url), 'utf8')

// ---------- QA-02: job card pagination ----------

test('mergeJobCardPage keeps order and never adds the same card twice', () => {
  const first = [{ id: 'a' }, { id: 'b' }]
  const second = [{ id: 'b' }, { id: 'c' }]
  assert.deepEqual(mergeJobCardPage(first, second).map((job) => job.id), ['a', 'b', 'c'])
})

test('mergeJobCardPage handles empty pages and missing ids', () => {
  assert.deepEqual(mergeJobCardPage([], []), [])
  assert.deepEqual(mergeJobCardPage(undefined, [{ id: 'a' }, null, {}]).map((job) => job.id), ['a'])
})

test('Job Cards board loads older cards with a per-status Load more', () => {
  const source = page('JobCardsPage.jsx')
  // Every status column keeps its own cursor, and older cards come from the
  // same Firestore query with startAfter.
  assert.ok(source.includes('const [cursors, setCursors] = useState({})'))
  assert.ok(source.includes('listJobCards({ pageSize: PAGE_SIZE, status, cursor: cursors[status] })'))
  assert.ok(source.includes('mergeJobCardPage(previous[status] || [], page.items)'))
  assert.ok(source.includes('setCursors((previous) => ({ ...previous, [status]: page.cursor || null }))'))
  // Both the mobile list and every desktop column offer the next page.
  assert.equal(source.split("{loadingMore === status ? t('records.loading') : t('records.loadMore')}").length, 2)
  assert.ok(source.includes("{loadingMore === selectedStatus ? t('records.loading') : t('records.loadMore')}"))
  // A column with no cursor shows no button, so the end of the list is clear.
  assert.ok(source.includes('{cursors[status] ? ('))
  assert.equal(JOB_CARD_STATUSES.length, 7)
})

// ---------- QA-04: dashboard universal search ----------

test('Dashboard search covers bills, estimates and job cards again', () => {
  const source = page('DashboardPage.jsx')
  assert.ok(source.includes("import { searchInvoices } from '../services/firebase/invoices.js'"))
  assert.ok(source.includes("import { searchEstimates } from '../services/firebase/estimates.js'"))
  assert.ok(source.includes("import { searchJobCards } from '../services/firebase/jobCards.js'"))
  assert.ok(source.includes('searchInvoices(searchText, { maxResults: 10 })'))
  assert.ok(source.includes('searchEstimates(searchText, { maxResults: 10 })'))
  assert.ok(source.includes('searchJobCards(searchText, { maxResults: 10 })'))
  // Each kind of result opens its own record page.
  assert.ok(source.includes('to={`/invoices/${item.id}`}'))
  assert.ok(source.includes('to={`/estimates/${item.id}`}'))
  assert.ok(source.includes('to={`/jobs/${item.id}`}'))
  // Customer and vehicle search is still there.
  assert.ok(source.includes('searchCustomersPage(searchText, { pageSize: 20 })'))
  assert.ok(source.includes('searchVehiclesPage(searchText, { pageSize: 20 })'))
})

// ---------- QA-05: estimate to bill ----------

test('estimate page offers Create Bill from Estimate that opens a draft bill', () => {
  const source = page('EstimateDetailPage.jsx')
  assert.ok(source.includes('to={`/invoices/new?estimate=${estimate.id}`}'))
  assert.ok(source.includes('estimates.createBill'))
  // A second click can not start a second bill.
  assert.ok(source.includes('if (converting) {'))
  assert.ok(source.includes('setConverting(true)'))
  // The estimate itself is only read, never written.
  assert.equal(source.includes('updateEstimate('), false)
  assert.equal(source.includes('createInvoice('), false)
})

test('new bill page prefills from the estimate and keeps the estimate untouched', () => {
  const source = page('InvoiceNewPage.jsx')
  assert.ok(source.includes("searchParams.get('estimate')"))
  assert.ok(source.includes('getEstimate(estimateIdParam)'))
  assert.ok(source.includes('items = estimate.items'))
  // The draft is saved only when the user presses Save in the form.
  assert.equal(source.includes('createInvoice('), false)
})

// ---------- Backup and restore ----------

function legacyBackup(collections) {
  return { app: BACKUP_APP, kind: BACKUP_KIND, collections }
}

test('backupFormatVersion reads old and new files safely', () => {
  assert.equal(backupFormatVersion(undefined), 0)
  assert.equal(backupFormatVersion(''), 0)
  assert.equal(backupFormatVersion('1'), 1)
  assert.equal(backupFormatVersion(BACKUP_FORMAT_VERSION), BACKUP_FORMAT_VERSION)
  assert.ok(Number.isNaN(backupFormatVersion('one')))
})

test('a backup file without a version number is upgraded, a newer file is refused', () => {
  const old = parseBackupText(
    JSON.stringify(legacyBackup({ customers: [{ id: 'c1', data: { name: 'Ravi', mobile: '9876543210' } }] })),
  )
  assert.equal(old.ok, true)
  assert.equal(old.backup.formatVersion, BACKUP_FORMAT_VERSION)
  assert.equal(old.backup.collections.customers.length, 1)
  assert.deepEqual(old.backup.collections.invoices, [])

  const newer = parseBackupText(
    JSON.stringify({ ...legacyBackup({}), formatVersion: BACKUP_FORMAT_VERSION + 1 }),
  )
  assert.equal(newer.ok, false)
  assert.equal(newer.error, 'settings.backup.error.invalidVersion')
})

test('an older backup structure passes validation', () => {
  assert.equal(validateBackupStructure(legacyBackup({})).ok, true)
  assert.equal(validateBackupStructure(legacyBackup({ customers: 'no' })).ok, false)
})

test('a settings version without a logo is restored instead of skipped', () => {
  const result = normalizeRestoreRecord('settingsVersions', { updatedAt: '2026-12-20T10:00:00.000Z' })
  assert.equal(result.ok, true)
  assert.equal(result.data.logo, '')

  const plan = planRestore(
    legacyBackup({ settingsVersions: [{ id: 'v1', data: { label: 'old' } }] }),
    { settingsVersions: {} },
  )
  const summary = summarizeRestore(plan)
  assert.equal(summary.add, 1)
  assert.equal(summary.skipped, 0)
})

function invoiceBackup(invoiceData) {
  return legacyBackup({
    customers: [{ id: 'c1', data: { name: 'Ravi Kumar', mobile: '9876543210' } }],
    vehicles: [
      { id: 'v1', data: { regNo: 'TN09AB1234', make: 'Maruti', model: 'Swift', year: 2020, customerId: 'c1' } },
    ],
    invoices: [{ id: 'i1', data: invoiceData }],
  })
}

const invoiceData = {
  invoiceNo: 'INV/25-26/0001',
  customerId: 'c1',
  vehicleId: 'v1',
  customerName: 'Ravi Kumar',
  date: '2026-12-20',
  items: [],
  subtotal: 100,
  totalGst: 18,
  discount: 0,
  roundOff: 0,
  grandTotal: 118,
  paidAmount: 0,
  balance: 118,
  status: 'unpaid',
  version: 1,
}

test('restore adds a missing invoice and skips a number that already exists', () => {
  const plan = planRestore(invoiceBackup(invoiceData), { customers: {}, vehicles: {}, invoices: {} })
  assert.equal(summarizeRestore(plan).add, 3)

  const duplicate = planRestore(invoiceBackup(invoiceData), {
    customers: {},
    vehicles: {},
    invoices: { other: { invoiceNo: 'INV/25-26/0001' } },
  })
  const issues = summarizeRestore(duplicate).issues
  assert.equal(issues.length, 1)
  assert.equal(issues[0].collection, 'invoices')
  assert.equal(issues[0].action, 'skipDuplicate')
  assert.equal(issues[0].reason, 'numberExists')
})

test('a paid invoice is created unpaid, then its saved payment summary is written', () => {
  const steps = invoiceRestoreSteps({ ...invoiceData, paidAmount: 118, balance: 0, status: 'paid', version: 3 })
  assert.ok(steps)
  assert.equal(steps.initial.status, 'unpaid')
  assert.equal(steps.initial.paidAmount, 0)
  assert.equal(steps.initial.balance, 118)
  assert.equal(steps.summary.status, 'paid')
  assert.equal(steps.summary.paidAmount, 118)
  assert.equal(steps.summary.balance, 0)
  // An unpaid invoice needs one write only.
  assert.equal(invoiceRestoreSteps(invoiceData), null)
})

test('restore refuses a damaged backup before any write', () => {
  assert.equal(validateBackupStructure({ app: 'OTHER', kind: BACKUP_KIND, collections: {} }).ok, false)
  assert.equal(validateBackupStructure(legacyBackup({ customers: [{ id: 'a/b', data: {} }] })).ok, false)
})
