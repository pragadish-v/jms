import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BACKUP_APP,
  BACKUP_KIND,
  EXPORT_COLLECTIONS,
  RESTORE_ORDER,
  SKIPPED_RESTORE,
  backupCounts,
  backupFilename,
  backupReminder,
  buildBackup,
  invoiceRestoreSteps,
  isValidDocId,
  parseBackupText,
  planRestore,
  prepareRestoreData,
  summarizeRestore,
  toBackupValue,
} from '../src/utils/backup.js'

function makeBackup(collections = {}) {
  return buildBackup({ collections, exportedBy: 'owner@example.com', exportedAt: new Date('2026-12-22T10:00:00.000Z') })
}

test('backup collections cover every data area and restore order puts parents first', () => {
  for (const name of ['customers', 'vehicles', 'jobCards', 'estimates', 'invoices', 'payments', 'creditNotes', 'parts', 'stockMovements', 'settingsVersions', 'counters', 'stats', 'lookups']) {
    assert.ok(EXPORT_COLLECTIONS.includes(name), name)
  }
  assert.ok(RESTORE_ORDER.indexOf('customers') < RESTORE_ORDER.indexOf('vehicles'))
  assert.ok(RESTORE_ORDER.indexOf('vehicles') < RESTORE_ORDER.indexOf('jobCards'))
  assert.ok(RESTORE_ORDER.indexOf('invoices') < RESTORE_ORDER.indexOf('payments'))
  assert.deepEqual(SKIPPED_RESTORE, ['stockMovements', 'stats'])
  assert.ok(!RESTORE_ORDER.includes('stockMovements'))
  assert.ok(!RESTORE_ORDER.includes('stats'))
  assert.ok(EXPORT_COLLECTIONS.includes('stats'))
})

test('toBackupValue turns dates and timestamps into ISO strings, deep in maps and lists', () => {
  const stamp = { toDate: () => new Date('2026-12-21T08:30:00.000Z') }
  const value = toBackupValue({
    a: stamp,
    b: [new Date('2026-01-02T00:00:00.000Z'), { seconds: 1, nanoseconds: 0 }],
    c: 12,
    d: 'text',
    e: null,
  })
  assert.equal(value.a, '2026-12-21T08:30:00.000Z')
  assert.equal(value.b[0], '2026-01-02T00:00:00.000Z')
  assert.equal(value.b[1], '1970-01-01T00:00:01.000Z')
  assert.equal(value.c, 12)
  assert.equal(value.d, 'text')
  assert.equal(value.e, null)
})

test('buildBackup writes the app marker and one list per collection', () => {
  const backup = makeBackup({
    customers: [{ id: 'c1', data: { name: 'Ravi', createdAt: new Date('2026-12-01T00:00:00.000Z') } }],
  })
  assert.equal(backup.app, BACKUP_APP)
  assert.equal(backup.kind, BACKUP_KIND)
  assert.equal(backup.formatVersion, 1)
  assert.equal(backup.exportedAt, '2026-12-22T10:00:00.000Z')
  assert.equal(backup.exportedBy, 'owner@example.com')
  assert.equal(backup.collections.customers.length, 1)
  assert.equal(backup.collections.customers[0].data.createdAt, '2026-12-01T00:00:00.000Z')
  assert.deepEqual(backup.collections.vehicles, [])
})

test('parseBackupText rejects bad files and accepts a valid backup', () => {
  assert.equal(parseBackupText('not json').ok, false)
  assert.equal(parseBackupText('not json').error, 'settings.backup.error.invalidFile')
  assert.equal(parseBackupText('{}').error, 'settings.backup.error.invalidFormat')
  assert.equal(
    parseBackupText(JSON.stringify({ app: BACKUP_APP, kind: BACKUP_KIND, formatVersion: 99, collections: {} })).error,
    'settings.backup.error.invalidVersion',
  )
  const valid = makeBackup({ customers: [{ id: 'c1', data: { name: 'Ravi' } }] })
  const parsed = parseBackupText(JSON.stringify(valid))
  assert.equal(parsed.ok, true)
  assert.equal(parsed.backup.collections.customers[0].id, 'c1')
  assert.deepEqual(parsed.backup.collections.vehicles, [])
})

test('parseBackupText refuses settings/access and malformed records', () => {
  const withAccess = makeBackup({ settings: [{ id: 'access', data: { emails: [] } }] })
  assert.equal(parseBackupText(JSON.stringify(withAccess)).error, 'settings.backup.error.invalidFormat')

  const badId = makeBackup({ customers: [{ id: 'a/b', data: {} }] })
  assert.equal(parseBackupText(JSON.stringify(badId)).ok, false)

  const badData = makeBackup({ customers: [{ id: 'c1', data: 'text' }] })
  assert.equal(parseBackupText(JSON.stringify(badData)).ok, false)

  const duplicate = makeBackup({
    customers: [
      { id: 'c1', data: { name: 'A' } },
      { id: 'c1', data: { name: 'B' } },
    ],
  })
  assert.equal(parseBackupText(JSON.stringify(duplicate)).ok, false)

  const business = makeBackup({ settings: [{ id: 'business', data: { profile: {} } }] })
  assert.equal(parseBackupText(JSON.stringify(business)).ok, true)
})

test('isValidDocId checks Firestore document ID rules', () => {
  assert.equal(isValidDocId('abc123'), true)
  assert.equal(isValidDocId(''), false)
  assert.equal(isValidDocId('a/b'), false)
  assert.equal(isValidDocId('.'), false)
  assert.equal(isValidDocId('..'), false)
  assert.equal(isValidDocId('__x__'), false)
  assert.equal(isValidDocId(null), false)
})

test('planRestore adds missing records and skips existing ones', () => {
  const backup = makeBackup({
    customers: [
      { id: 'c1', data: { name: 'Existing' } },
      { id: 'c2', data: { name: 'Missing' } },
    ],
    stockMovements: [{ id: 'm1', data: { partId: 'p1' } }],
  })
  const plan = planRestore(backup, { customers: { c1: { name: 'Existing' } } })
  const customers = plan.find((row) => row.collection === 'customers')
  assert.deepEqual(
    customers.items.map((item) => [item.id, item.action]),
    [['c1', 'skipExisting'], ['c2', 'create']],
  )
  const movements = plan.find((row) => row.collection === 'stockMovements')
  assert.deepEqual(movements.items.map((item) => item.action), ['skipImmutable'])

  const summary = summarizeRestore(plan)
  assert.equal(summary.add, 1)
  assert.equal(summary.existed, 1)
  assert.equal(summary.skipped, 1)
  assert.equal(summary.total, 3)
})

test('counters are created when missing, raised when higher, and never lowered', () => {
  const backup = makeBackup({
    counters: [
      { id: 'invoice_26-27', data: { value: 10 } },
      { id: 'estimate_26-27', data: { value: 4 } },
      { id: 'jobCard_26-27', data: { value: 2 } },
      { id: 'bad_key', data: { value: 'x' } },
    ],
  })
  const plan = planRestore(backup, {
    counters: {
      'invoice_26-27': { value: 6 },
      'estimate_26-27': { value: 9 },
    },
  })
  const row = plan.find((entry) => entry.collection === 'counters')
  assert.deepEqual(
    row.items.map((item) => [item.id, item.action]),
    [
      ['invoice_26-27', 'raiseCounter'],
      ['estimate_26-27', 'skipExisting'],
      ['jobCard_26-27', 'create'],
      ['bad_key', 'skipInvalid'],
    ],
  )
  assert.equal(row.items[0].value, 10)
})

test('prepareRestoreData replaces timestamps and emails and keeps other values', () => {
  const stamp = { __serverTimestamp: true }
  const original = {
    name: 'Ravi',
    mobile: '9876543210',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    createdBy: 'old@example.com',
    updatedBy: 'old@example.com',
  }
  const prepared = prepareRestoreData(original, 'new@example.com', stamp)
  assert.equal(prepared.createdAt, stamp)
  assert.equal(prepared.updatedAt, stamp)
  assert.equal(prepared.createdBy, 'new@example.com')
  assert.equal(prepared.updatedBy, 'new@example.com')
  assert.equal(prepared.name, 'Ravi')
  assert.equal(prepared.mobile, '9876543210')
  assert.equal(original.createdAt, '2026-01-01T00:00:00.000Z')

  const noDates = prepareRestoreData({ value: 3 }, 'new@example.com', stamp)
  assert.deepEqual(noDates, { value: 3 })
})

test('backupCounts lists only collections with records', () => {
  const backup = makeBackup({
    customers: [{ id: 'c1', data: {} }],
    invoices: [{ id: 'i1', data: {} }, { id: 'i2', data: {} }],
  })
  assert.deepEqual(backupCounts(backup), [
    { collection: 'customers', count: 1 },
    { collection: 'invoices', count: 2 },
  ])
})

test('invoices with payments are restored in two steps, unpaid first then the saved summary', () => {
  const unpaid = {
    invoiceNo: 'INV/26-27/0001',
    grandTotal: 1180,
    status: 'unpaid',
    paidAmount: 0,
    balance: 1180,
    version: 1,
  }
  assert.equal(invoiceRestoreSteps(unpaid), null)

  const paid = { ...unpaid, status: 'paid', paidAmount: 1180, balance: 0, version: 3 }
  const steps = invoiceRestoreSteps(paid)
  assert.equal(steps.initial.status, 'unpaid')
  assert.equal(steps.initial.paidAmount, 0)
  assert.equal(steps.initial.balance, 1180)
  assert.equal(steps.initial.version, 1)
  assert.equal(steps.initial.grandTotal, 1180)
  assert.deepEqual(steps.summary, { paidAmount: 1180, balance: 0, status: 'paid', version: 3 })

  const partial = { ...unpaid, status: 'partial', paidAmount: 500, balance: 680, version: 2 }
  const partialSteps = invoiceRestoreSteps(partial)
  assert.equal(partialSteps.initial.status, 'unpaid')
  assert.deepEqual(partialSteps.summary, { paidAmount: 500, balance: 680, status: 'partial', version: 2 })

  // A credit note can leave an invoice unpaid but at version 2 with a lower balance.
  const credited = { ...unpaid, status: 'unpaid', paidAmount: 0, balance: 900, version: 2 }
  const creditedSteps = invoiceRestoreSteps(credited)
  assert.equal(creditedSteps.initial.version, 1)
  assert.equal(creditedSteps.initial.balance, 1180)
  assert.deepEqual(creditedSteps.summary, { paidAmount: 0, balance: 900, status: 'unpaid', version: 2 })
})

test('stats stay in the backup file but restore skips them', () => {
  const backup = makeBackup({
    stats: [{ id: 'overview', data: { total: 10 } }],
    customers: [{ id: 'c1', data: { name: 'Ravi' } }],
  })
  const plan = planRestore(backup, {})
  const stats = plan.find((row) => row.collection === 'stats')
  assert.ok(stats)
  assert.deepEqual(stats.items.map((item) => item.action), ['skipImmutable'])
  const customers = plan.find((row) => row.collection === 'customers')
  assert.deepEqual(customers.items.map((item) => item.action), ['create'])
  const summary = summarizeRestore(plan)
  assert.equal(summary.add, 1)
  assert.equal(summary.skipped, 1)
})

test('backupReminder shows due after 30 days and never without a date', () => {
  const now = new Date('2026-12-22T10:00:00.000Z')
  assert.equal(backupReminder('', now), 'never')
  assert.equal(backupReminder(null, now), 'never')
  assert.equal(backupReminder('not a date', now), 'never')
  assert.equal(backupReminder('2026-12-10T10:00:00.000Z', now), 'ok')
  assert.equal(backupReminder('2026-11-22T10:00:00.000Z', now), 'due')
  assert.equal(backupReminder('2026-11-23T10:00:00.000Z', now), 'ok')
})

test('backupFilename uses local date and time', () => {
  const name = backupFilename(new Date(2026, 11, 22, 14, 5))
  assert.equal(name, 'jms-backup-2026-12-22-1405.json')
})

