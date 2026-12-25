import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BACKUP_APP,
  BACKUP_KIND,
  buildBackup,
  findBackupIssues,
  invoiceRestoreSteps,
  parseBackupText,
  planRestore,
  summarizeRestore,
  validateBackupStructure,
} from '../src/utils/backup.js'
import {
  addBackupChecksum,
  parseDownloadedBackupText,
} from '../src/utils/driveBackup.js'

function backupOf(collections = {}) {
  return buildBackup({ collections, exportedBy: 'owner@example.com', exportedAt: new Date('2026-12-22T10:00:00.000Z') })
}

function planOf(collections, existing = {}) {
  const backup = backupOf(collections)
  const parsed = parseBackupText(JSON.stringify(backup))
  assert.equal(parsed.ok, true)
  return planRestore(parsed.backup, existing)
}

function itemsOf(plan, collection) {
  const row = plan.find((entry) => entry.collection === collection)
  assert.ok(row, `missing plan row ${collection}`)
  return row.items
}

const customer = (name = 'Ravi') => ({ name, mobile: '9876543210' })
const vehicle = (customerId = 'c1') => ({
  regNo: 'TN09DH2007', make: 'Maruti', model: 'Swift', year: 2020, customerId,
})
const jobCard = (customerId = 'c1', vehicleId = 'v1', jobCardNo = 'JC/26-27/0001') => ({
  jobCardNo, customerId, vehicleId, complaint: 'General service', status: 'received',
})
const estimate = (customerId = 'c1', vehicleId = 'v1', estimateNo = 'EST/26-27/0001') => ({
  estimateNo, customerId, vehicleId, date: '2026-12-22', items: [], subtotal: 1000,
  totalGst: 0, discount: 0, roundOff: 0, grandTotal: 1000, status: 'draft', version: 1,
})
const invoice = (customerId = 'c1', vehicleId = 'v1', invoiceNo = 'JMS/26-27/0001') => ({
  invoiceNo, customerId, vehicleId, date: '2026-12-22', items: [], subtotal: 1000,
  totalGst: 0, discount: 0, roundOff: 0, grandTotal: 1000, paidAmount: 0, balance: 1000,
  status: 'unpaid', version: 1,
})
const payment = (receiptNo = 'RCP/26-27/0001', invoiceId = 'i1', amount = 500) => ({
  receiptNo, invoiceId, amount, method: 'cash', date: '2026-12-22',
})
const creditNote = (creditNoteNo = 'CN/26-27/0001', invoiceId = 'i1', amount = 100) => ({
  creditNoteNo, invoiceId, amount, date: '2026-12-22',
})
const fullMenu = () => ({
  customers: [{ id: 'c1', data: customer() }],
  vehicles: [{ id: 'v1', data: vehicle('c1') }],
  jobCards: [{ id: 'j1', data: jobCard() }],
  estimates: [{ id: 'e1', data: estimate() }],
  invoices: [{ id: 'i1', data: invoice() }],
  payments: [{ id: 'p1', data: payment() }],
  creditNotes: [{ id: 'cn1', data: creditNote() }],
})

test('validateBackupStructure accepts a valid backup and stops damaged files', () => {
  const valid = backupOf(fullMenu())
  assert.deepEqual(validateBackupStructure(valid), { ok: true, errors: [] })
  assert.equal(validateBackupStructure(null).ok, false)
  assert.equal(validateBackupStructure({ ...valid, app: 'OTHER' }).ok, false)
  assert.equal(validateBackupStructure({ ...valid, formatVersion: 99 }).errors[0].code, 'invalidVersion')
  assert.equal(validateBackupStructure({ ...valid, collections: [] }).ok, false)
  const badId = backupOf({ customers: [{ id: 'a/b', data: {} }] })
  assert.equal(validateBackupStructure(badId).errors.some((e) => e.code === 'invalidRecord'), true)
  const access = backupOf({ settings: [{ id: 'access', data: { emails: [] } }] })
  assert.equal(validateBackupStructure(access).errors.some((e) => e.code === 'invalidRecord'), true)
  const duplicateId = backupOf({ customers: [{ id: 'c1', data: customer('A') }, { id: 'c1', data: customer('B') }] })
  assert.equal(validateBackupStructure(duplicateId).errors.some((e) => e.code === 'duplicateId'), true)
})

test('findBackupIssues finds duplicate numbers, missing numbers and bad counters inside the file', () => {
  assert.deepEqual(findBackupIssues(backupOf(fullMenu())), [])
  const issues = findBackupIssues(backupOf({
    customers: [{ id: 'c1', data: customer() }],
    vehicles: [{ id: 'v1', data: vehicle('c1') }],
    invoices: [
      { id: 'i1', data: invoice() },
      { id: 'i2', data: invoice('c1', 'v1', 'JMS/26-27/0001') },
      { id: 'i3', data: { ...invoice(), invoiceNo: '  ' } },
    ],
    counters: [{ id: 'invoice_26-27', data: { value: 0 } }],
  }))
  assert.deepEqual(
    issues.map((issue) => [issue.collection, issue.id, issue.reason]),
    [
      ['invoices', 'i2', 'duplicateNumber'],
      ['invoices', 'i3', 'missingNumber'],
      ['counters', 'invoice_26-27', 'invalidCounter'],
    ],
  )
})

test('restoring into an empty account adds parents before children with valid links', () => {
  const plan = planOf(fullMenu())
  for (const name of ['customers', 'vehicles', 'jobCards', 'estimates', 'invoices', 'payments', 'creditNotes']) {
    const items = itemsOf(plan, name)
    assert.equal(items.length, 1, name)
    assert.equal(items[0].action, 'create', `${name} ${items[0].reason || ''}`)
  }
  assert.equal(summarizeRestore(plan).add, 7)
})

test('a record whose customer, vehicle or invoice is missing is skipped with a reason', () => {
  const plan = planOf({
    customers: [{ id: 'c1', data: customer() }],
    vehicles: [
      { id: 'v1', data: vehicle('c1') },
      { id: 'v2', data: vehicle('ghost-customer') },
    ],
    invoices: [
      { id: 'i1', data: invoice('c1', 'v2') }, // vehicle v2 was skipped
      { id: 'i2', data: invoice('ghost-customer', 'v1') },
    ],
    payments: [{ id: 'p1', data: payment('RCP/26-27/0001', 'i1', 500) }],
  })
  const vehicles = itemsOf(plan, 'vehicles')
  assert.deepEqual(vehicles.map((item) => [item.id, item.action, item.reason]), [
    ['v1', 'create', undefined],
    ['v2', 'skipInvalid', 'missingCustomer'],
  ])
  const invoices = itemsOf(plan, 'invoices')
  assert.deepEqual(invoices.map((item) => [item.id, item.action, item.reason]), [
    ['i1', 'skipInvalid', 'missingVehicle'],
    ['i2', 'skipInvalid', 'missingCustomer'],
  ])
  const payments = itemsOf(plan, 'payments')
  assert.deepEqual(payments.map((item) => [item.id, item.action, item.reason]), [
    ['p1', 'skipInvalid', 'missingInvoice'],
  ])
  const summary = summarizeRestore(plan)
  assert.equal(summary.add, 2) // customer c1 and vehicle v1
  assert.equal(summary.skipped, 4) // v2, i1, i2 and p1
})

test('parents already in the cloud satisfy dependencies for new children', () => {
  const plan = planOf(
    {
      vehicles: [{ id: 'v1', data: vehicle('c1') }],
      invoices: [{ id: 'i1', data: invoice('c1', 'v1') }],
      payments: [{ id: 'p1', data: payment('RCP/26-27/0001', 'i1', 500) }],
    },
    {
      customers: { c1: { name: 'Ravi', mobile: '9876543210' } },
      invoices: { i0: { invoiceNo: 'JMS/26-27/0099' } },
    },
  )
  assert.equal(itemsOf(plan, 'vehicles')[0].action, 'create')
  assert.equal(itemsOf(plan, 'invoices')[0].action, 'create')
  assert.equal(itemsOf(plan, 'payments')[0].action, 'create')
})

test('old records without derived fields stay compatible; missing links are skipped safely', () => {
  // Old invoice with only core billing fields: name and registration are filled
  // from the linked customer and vehicle, and newer optional fields get defaults.
  const plan = planOf({
    customers: [{ id: 'c1', data: customer() }],
    vehicles: [{ id: 'v1', data: vehicle('c1') }],
    invoices: [{ id: 'i1', data: invoice('c1', 'v1', 'JMS/25-26/0001') }],
  })
  const created = itemsOf(plan, 'invoices')[0]
  assert.equal(created.action, 'create')
  assert.equal(created.data.customerName, 'Ravi')
  assert.equal(created.data.vehicleRegNo, 'TN09DH2007')
  assert.equal(created.data.terms, '')
  assert.deepEqual(created.data.gstByRate, [])

  // A record without its required link is never written as a broken document.
  const broken = planOf({
    invoices: [{ id: 'i2', data: { ...invoice(), customerId: '', vehicleId: '' } }],
  })
  assert.deepEqual(itemsOf(broken, 'invoices').map((item) => [item.id, item.action, item.reason]), [
    ['i2', 'skipInvalid', 'missingField'],
  ])
})

test('duplicate document numbers inside the backup are skipped after the first one', () => {
  const plan = planOf({
    customers: [{ id: 'c1', data: customer() }],
    vehicles: [{ id: 'v1', data: vehicle('c1') }],
    invoices: [
      { id: 'i1', data: invoice('c1', 'v1', 'JMS/26-27/0001') },
      { id: 'i2', data: invoice('c1', 'v1', 'JMS/26-27/0001') },
      { id: 'i3', data: invoice('c1', 'v1', 'JMS/26-27/0002') },
    ],
    estimates: [
      { id: 'e1', data: estimate('c1', 'v1', 'EST/26-27/0001') },
      { id: 'e2', data: estimate('c1', 'v1', 'EST/26-27/0001') },
    ],
    payments: [
      { id: 'p1', data: payment('RCP/26-27/0001', 'i1') },
      { id: 'p2', data: payment('RCP/26-27/0001', 'i1') },
    ],
  })
  assert.deepEqual(itemsOf(plan, 'invoices').map((item) => [item.id, item.action, item.reason]), [
    ['i1', 'create', undefined],
    ['i2', 'skipDuplicate', 'duplicateNumber'],
    ['i3', 'create', undefined],
  ])
  assert.equal(itemsOf(plan, 'invoices')[1].detail, 'JMS/26-27/0001')
  assert.deepEqual(itemsOf(plan, 'estimates').map((item) => [item.id, item.action, item.reason]), [
    ['e1', 'create', undefined],
    ['e2', 'skipDuplicate', 'duplicateNumber'],
  ])
  assert.deepEqual(itemsOf(plan, 'payments').map((item) => [item.id, item.action, item.reason]), [
    ['p1', 'create', undefined],
    ['p2', 'skipDuplicate', 'duplicateNumber'],
  ])
})

test('a document number already used in the cloud is not added under a new id', () => {
  const plan = planOf(
    {
      invoices: [
        { id: 'new-1', data: invoice('c1', 'v1', 'JMS/26-27/0001') },
        { id: 'new-2', data: invoice('c1', 'v1', 'JMS/26-27/0002') },
      ],
    },
    {
      customers: { c1: { name: 'Ravi' } },
      vehicles: { v1: { regNo: 'TN09DH2007' } },
      invoices: { existing: { invoiceNo: 'JMS/26-27/0001' } },
    },
  )
  assert.deepEqual(itemsOf(plan, 'invoices').map((item) => [item.id, item.action, item.reason]), [
    ['new-1', 'skipDuplicate', 'numberExists'],
    ['new-2', 'create', undefined],
  ])
  assert.equal(itemsOf(plan, 'invoices')[0].detail, 'JMS/26-27/0001')
})

test('business settings are never overwritten and old logo versions are preserved', () => {
  const backup = backupOf({
    settings: [{ id: 'business', data: { profile: { businessName: 'JMS CAR SERVICE' } } }],
    settingsVersions: [
      { id: 'logo-old', data: { logo: 'data:image/jpeg;base64,AAAA' } },
      { id: 'logo-new', data: { logo: 'data:image/jpeg;base64,BBBB' } },
    ],
  })
  const existsPlan = planRestore(backup, {
    settings: { business: { profile: { businessName: 'LIVE NAME' } } },
    settingsVersions: { 'logo-old': { logo: 'data:image/jpeg;base64,AAAA' } },
  })
  assert.deepEqual(itemsOf(existsPlan, 'settings').map((item) => [item.id, item.action]), [
    ['business', 'skipExisting'],
  ])
  assert.deepEqual(itemsOf(existsPlan, 'settingsVersions').map((item) => [item.id, item.action]), [
    ['logo-old', 'skipExisting'],
    ['logo-new', 'create'],
  ])
  // Into an empty account the settings record and all logo versions are added.
  const emptyPlan = planRestore(backup, {})
  assert.deepEqual(itemsOf(emptyPlan, 'settings').map((item) => [item.id, item.action]), [
    ['business', 'create'],
  ])
  assert.equal(itemsOf(emptyPlan, 'settingsVersions').every((item) => item.action === 'create'), true)
  // Only settings/business is allowed.
  const badPlan = planRestore(backupOf({ settings: [{ id: 'access', data: { emails: ['x@example.com'] } }] }), {})
  assert.deepEqual(itemsOf(badPlan, 'settings').map((item) => [item.action, item.reason]), [
    ['skipInvalid', 'invalidSettings'],
  ])
})

test('counters are created when missing, raised when higher, never lowered and validated', () => {
  const plan = planOf(
    {
      counters: [
        { id: 'invoice_26-27', data: { value: 12 } },
        { id: 'receipt_26-27', data: { value: 4 } },
        { id: 'estimate_26-27', data: { value: 9 } },
        { id: 'jobCard_27-28', data: { value: 1 } },
        { id: 'bad_key', data: { value: 'x' } },
      ],
    },
    {
      counters: {
        'invoice_26-27': { value: 6 },
        'receipt_26-27': { value: 4 },
        'estimate_26-27': { value: 15 },
      },
    },
  )
  assert.deepEqual(itemsOf(plan, 'counters').map((item) => [item.id, item.action, item.value, item.reason]), [
    ['invoice_26-27', 'raiseCounter', 12, undefined],
    ['receipt_26-27', 'skipExisting', undefined, undefined],
    ['estimate_26-27', 'skipExisting', undefined, undefined],
    ['jobCard_27-28', 'create', undefined, undefined],
    ['bad_key', 'skipInvalid', undefined, 'invalidCounter'],
  ])
})

test('invoice payment restore stays consistent for paid, partial, unpaid and out-of-range values', () => {
  const base = { invoiceNo: 'JMS/26-27/0001', grandTotal: 1000 }
  // No payment: one create write is enough.
  assert.equal(invoiceRestoreSteps({ ...base, status: 'unpaid', paidAmount: 0, balance: 1000, version: 1 }), null)
  // Full payment: created unpaid, then the saved summary.
  const paid = invoiceRestoreSteps({ ...base, status: 'paid', paidAmount: 1000, balance: 0, version: 2 })
  assert.equal(paid.initial.status, 'unpaid')
  assert.deepEqual(paid.summary, { paidAmount: 1000, balance: 0, status: 'paid', version: 2 })
  // Partial payment: both figures stay as saved inside the allowed range.
  const partial = invoiceRestoreSteps({ ...base, status: 'partial', paidAmount: 400, balance: 600, version: 2 })
  assert.deepEqual(partial.summary, { paidAmount: 400, balance: 600, status: 'partial', version: 2 })
  // Out-of-range values are clamped to the grand total and never negative.
  const clamped = invoiceRestoreSteps({ ...base, status: 'paid', paidAmount: 9999, balance: -50, version: 3 })
  assert.equal(clamped.initial.balance, 1000)
  assert.deepEqual(clamped.summary, { paidAmount: 1000, balance: 0, status: 'paid', version: 3 })
  // Missing balance falls back to grand total minus paid.
  const noBalance = invoiceRestoreSteps({ ...base, status: 'partial', paidAmount: 300, version: 2 })
  assert.deepEqual(noBalance.summary, { paidAmount: 300, balance: 700, status: 'partial', version: 2 })
})

test('an interrupted restore can run again: added records are skipped and the rest continue', () => {
  const backup = backupOf(fullMenu())
  // First run adds everything.
  const firstPlan = planRestore(backup, {})
  assert.equal(summarizeRestore(firstPlan).add, 7)

  // A second run after only the first records were written (customers, vehicles)
  // adds the remaining records and skips the ones already added.
  const existingAfterStop = {
    customers: { c1: customer() },
    vehicles: { v1: vehicle('c1') },
  }
  const secondPlan = planRestore(backup, existingAfterStop)
  const second = summarizeRestore(secondPlan)
  assert.equal(second.add, 5)
  assert.equal(second.existed, 2)
  assert.equal(second.skipped, 0)
  assert.equal(itemsOf(secondPlan, 'invoices')[0].action, 'create')
  assert.equal(itemsOf(secondPlan, 'customers')[0].action, 'skipExisting')

  // Once everything exists, a final run writes nothing and changes nothing.
  const existingAll = {
    customers: { c1: customer() },
    vehicles: { v1: vehicle('c1') },
    jobCards: { j1: { jobCardNo: 'JC/26-27/0001' } },
    estimates: { e1: { estimateNo: 'EST/26-27/0001' } },
    invoices: { i1: { invoiceNo: 'JMS/26-27/0001' } },
    payments: { p1: { receiptNo: 'RCP/26-27/0001' } },
    creditNotes: { cn1: { creditNoteNo: 'CN/26-27/0001' } },
  }
  const finalPlan = planRestore(backup, existingAll)
  const final = summarizeRestore(finalPlan)
  assert.equal(final.add, 0)
  assert.equal(final.existed, 7)
  assert.equal(final.skipped, 0)
})

test('old backup files without a checksum load; new manual files with a checksum are verified', async () => {
  const backup = backupOf(fullMenu())
  const oldFile = JSON.stringify(backup)
  const oldParsed = await parseDownloadedBackupText(oldFile)
  assert.equal(oldParsed.ok, true)
  assert.equal(oldParsed.backup.collections.invoices[0].id, 'i1')

  const withChecksum = await addBackupChecksum(backup)
  const newFile = JSON.stringify(withChecksum, null, 2)
  const newParsed = await parseDownloadedBackupText(newFile)
  assert.equal(newParsed.ok, true)
  assert.equal(newParsed.backup.collections.customers[0].id, 'c1')

  // A changed record is refused.
  const tampered = newFile.replace('Ravi', 'Ravix')
  assert.equal(tampered === newFile, false)
  const refused = await parseDownloadedBackupText(tampered)
  assert.equal(refused.ok, false)
  assert.equal(refused.error, 'settings.backup.error.checksum')

  assert.equal((await parseDownloadedBackupText('not json')).error, 'settings.backup.error.invalidFile')
  assert.equal((await parseDownloadedBackupText('')).ok, false)
})

test('backup format marker and version stay backward compatible', () => {
  const backup = backupOf(fullMenu())
  assert.equal(backup.app, BACKUP_APP)
  assert.equal(backup.kind, BACKUP_KIND)
  assert.equal(backup.formatVersion, 1)
  // A format with missing collections and no checksum still parses.
  const partial = {
    app: BACKUP_APP,
    kind: BACKUP_KIND,
    formatVersion: 1,
    exportedAt: '2026-01-01T00:00:00.000Z',
    exportedBy: '',
    collections: { customers: [{ id: 'c9', data: { name: 'Old' } }] },
  }
  const parsed = parseBackupText(JSON.stringify(partial))
  assert.equal(parsed.ok, true)
  assert.equal(parsed.backup.collections.customers[0].id, 'c9')
  assert.deepEqual(parsed.backup.collections.invoices, [])
})
