import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BACKUP_APP,
  BACKUP_KIND,
  RESTORE_ORDER,
  buildBackup,
  buildRestoreWrites,
  normalizeRestoreRecord,
  parseBackupText,
  planRestore,
  prepareRestoreData,
  summarizeRestore,
} from '../src/utils/backup.js'
import { restoreBackup } from '../src/services/firebase/backup.js'
import { addBackupChecksum, parseBackupFileText } from '../src/utils/driveBackup.js'

const CUSTOMER = (id = 'c1', name = 'Ravi', mobile = '9876543210') => ({
  id,
  data: { name, nameLower: name.toLowerCase(), mobile, address: '', gstin: '' },
})

const VEHICLE = (id = 'v1', customerId = 'c1', regNo = 'TN09AB1234') => ({
  id,
  data: {
    regNo,
    make: 'Maruti',
    makeLower: 'maruti',
    model: 'Swift',
    modelLower: 'swift',
    year: 2020,
    customerId,
    customerName: 'Ravi',
  },
})

const INVOICE = (id = 'inv1', overrides = {}) => ({
  id,
  data: {
    invoiceNo: 'JMS/26-27/0001',
    customerId: 'c1',
    customerName: 'Ravi',
    customerNameLower: 'ravi',
    customerGstin: '',
    vehicleId: 'v1',
    vehicleRegNo: 'TN09AB1234',
    date: '2026-12-20',
    odometer: 1000,
    items: [],
    subtotal: 1000,
    gstByRate: [],
    totalGst: 180,
    discount: 0,
    roundOff: 0,
    grandTotal: 1180,
    sparesSubtotal: 0,
    labourSubtotal: 1000,
    machineriesSubtotal: 0,
    tinkeringSubtotal: 0,
    paintingSubtotal: 0,
    terms: '',
    status: 'unpaid',
    paidAmount: 0,
    balance: 1180,
    version: 1,
    settingsVersionId: '',
    ...overrides,
  },
})

const JOB = (id = 'jc1', overrides = {}) => ({
  id,
  data: {
    jobCardNo: 'JC/26-27/0001',
    customerId: 'c1',
    customerName: 'Ravi',
    customerNameLower: 'ravi',
    customerPhone: '9876543210',
    vehicleId: 'v1',
    vehicleRegNo: 'TN09AB1234',
    vehicleMake: 'Maruti',
    vehicleModel: 'Swift',
    complaint: 'Oil leak',
    odometer: 1000,
    fuelLevel: 'half',
    status: 'received',
    inspectionNotes: '',
    serviceNotes: '',
    ...overrides,
  },
})

const ESTIMATE = (id = 'est1', overrides = {}) => ({
  id,
  data: {
    estimateNo: 'EST/26-27/0001',
    customerId: 'c1',
    customerName: 'Ravi',
    customerNameLower: 'ravi',
    vehicleId: 'v1',
    vehicleRegNo: 'TN09AB1234',
    date: '2026-12-19',
    validTill: '2026-12-26',
    odometer: 1000,
    items: [],
    subtotal: 1000,
    gstByRate: [],
    totalGst: 180,
    discount: 0,
    roundOff: 0,
    grandTotal: 1180,
    sparesSubtotal: 0,
    labourSubtotal: 1000,
    machineriesSubtotal: 0,
    terms: '',
    status: 'draft',
    version: 1,
    ...overrides,
  },
})

const PAYMENT = (id = 'pay1', overrides = {}) => ({
  id,
  data: {
    receiptNo: 'RCP/26-27/0001',
    invoiceId: 'inv1',
    invoiceNo: 'JMS/26-27/0001',
    customerId: 'c1',
    customerName: 'Ravi',
    amount: 500,
    method: 'cash',
    date: '2026-12-21',
    notes: '',
    ...overrides,
  },
})

const CREDIT = (id = 'cn1', overrides = {}) => ({
  id,
  data: {
    creditNoteNo: 'CN/26-27/0001',
    invoiceId: 'inv1',
    invoiceNo: 'JMS/26-27/0001',
    customerId: 'c1',
    customerName: 'Ravi',
    amount: 80,
    date: '2026-12-21',
    reason: 'Discount',
    ...overrides,
  },
})

const SETTINGS_VERSION = {
  id: 'sv1',
  data: { logo: 'data:image/png;base64,AAAA', createdAt: '2026-01-01T00:00:00.000Z', createdBy: 'old@example.com' },
}

const SETTINGS = {
  id: 'business',
  data: { profile: { businessName: 'JMS' }, updatedAt: '2026-01-01T00:00:00.000Z', updatedBy: 'old@example.com' },
}

function build(collections) {
  return buildBackup({
    collections,
    exportedAt: new Date('2026-12-22T10:00:00.000Z'),
    exportedBy: 'owner@example.com',
  })
}

function fullBackup() {
  return build({
    settingsVersions: [SETTINGS_VERSION],
    settings: [SETTINGS],
    customers: [CUSTOMER()],
    lookups: [{ id: 'mobile_9876543210', data: { mobile: '9876543210', customerId: 'c1', active: true } }],
    vehicles: [VEHICLE()],
    jobCards: [JOB()],
    estimates: [ESTIMATE()],
    invoices: [INVOICE('inv1', { paidAmount: 500, balance: 600, status: 'partial', version: 3 })],
    payments: [PAYMENT('pay1', { amount: 500, paidAfter: 500, balanceAfter: 600 })],
    creditNotes: [CREDIT('cn1', { amount: 80 })],
    counters: [
      { id: 'invoice_26-27', data: { value: 12 } },
      { id: 'receipt_26-27', data: { value: 3 } },
    ],
    stats: [{ id: 'overview', data: { total: 1 } }],
  })
}

const byCollection = (plan, name) => plan.find((row) => row.collection === name).items

function fakeError(code) {
  const error = new Error(code)
  error.code = code
  return error
}

// Firestore stand-in: records commits and keeps documents in memory.
function makeFakeIo(existing = {}, options = {}) {
  const store = {}
  for (const name of RESTORE_ORDER) store[name] = { ...((existing && existing[name]) || {}) }
  const calls = { commit: [], commitOne: [], followUp: [] }
  const clone = (value) => JSON.parse(JSON.stringify(value))

  function apply(write) {
    if (write.kind === 'counter') {
      const current = store[write.collection] && store[write.collection][write.id]
      if (!current) throw fakeError('not-found')
      store[write.collection][write.id] = { ...current, ...clone(write.data) }
      return
    }
    if (Object.prototype.hasOwnProperty.call(store[write.collection], write.id)) {
      throw fakeError('already-exists')
    }
    store[write.collection][write.id] = clone(write.data)
  }

  return {
    store,
    calls,
    timestamp: () => 'SERVER_TIME',
    async readExisting() {
      const out = {}
      for (const name of RESTORE_ORDER) out[name] = clone(store[name] || {})
      return out
    },
    async commit(writes) {
      calls.commit.push(writes.map((write) => `${write.collection}/${write.id}`))
      if (options.failBatch) throw fakeError('invalid-argument')
      for (const write of writes) {
        const error = options.failWrite && options.failWrite(write)
        if (error) throw error
      }
      for (const write of writes) apply(write)
    },
    async commitOne(write) {
      calls.commitOne.push(`${write.collection}/${write.id}`)
      const error = options.failWrite && options.failWrite(write)
      if (error) throw error
      apply(write)
    },
    async followUp(write, { userEmail }) {
      calls.followUp.push(`${write.collection}/${write.id}`)
      const error = options.failFollowUp && options.failFollowUp(write)
      if (error) throw error
      const current = store[write.collection][write.id]
      if (!current) throw fakeError('not-found')
      store[write.collection][write.id] = {
        ...current,
        ...clone(write.followUp),
        updatedAt: 'SERVER_TIME',
        updatedBy: userEmail,
      }
    },
  }
}

test('validation skips damaged records, duplicate numbers and broken links before any write', () => {
  const backup = build({
    customers: [
      { id: 'c1', data: { name: 'Ravi', mobile: '9876543210' } },
      { id: 'c2', data: { name: 'Bad Mobile', mobile: '123' } },
    ],
    vehicles: [
      { id: 'v1', data: { regNo: 'TN09AB1234', make: 'Maruti', model: 'Swift', year: 2020, customerId: 'c1' } },
      {
        id: 'v2',
        data: { regNo: 'TN09AB5678', make: 'Maruti', model: 'Swift', year: 2020, customerId: 'missing', customerName: 'Ghost' },
      },
    ],
    invoices: [
      INVOICE('inv1', { invoiceNo: 'JMS/26-27/0001' }),
      INVOICE('inv2', { invoiceNo: 'JMS/26-27/0001' }),
      INVOICE('inv3', { invoiceNo: 'JMS/26-27/0003', vehicleId: 'no-vehicle' }),
      INVOICE('inv4', { invoiceNo: 'JMS/26-27/0004', status: 'paid', paidAmount: 0, balance: 0 }),
    ],
    payments: [PAYMENT('pay1', { invoiceId: 'no-invoice' })],
  })
  const plan = planRestore(backup, {})

  assert.deepEqual(
    byCollection(plan, 'customers').map((item) => [item.id, item.action, item.reason || '']),
    [
      ['c1', 'create', ''],
      ['c2', 'skipInvalid', 'invalidMobile'],
    ],
  )
  assert.deepEqual(
    byCollection(plan, 'vehicles').map((item) => [item.id, item.action, item.reason || '']),
    [
      ['v1', 'create', ''],
      ['v2', 'skipInvalid', 'missingCustomer'],
    ],
  )
  assert.deepEqual(
    byCollection(plan, 'invoices').map((item) => [item.id, item.action, item.reason || '']),
    [
      ['inv1', 'create', ''],
      ['inv2', 'skipDuplicate', 'duplicateNumber'],
      ['inv3', 'skipInvalid', 'missingVehicle'],
      // A paid invoice with zero paid amount and zero balance is repaired to paid.
      ['inv4', 'create', ''],
    ],
  )
  assert.deepEqual(
    byCollection(plan, 'payments').map((item) => [item.id, item.action, item.reason || '']),
    [['pay1', 'skipInvalid', 'missingInvoice']],
  )

  const summary = summarizeRestore(plan)
  assert.equal(summary.skipped, 5)
  assert.equal(summary.add, 4)
  assert.ok(summary.issues.some((issue) => issue.id === 'inv2' && issue.reason === 'duplicateNumber'))
  assert.ok(summary.issues.some((issue) => issue.id === 'pay1' && issue.reason === 'missingInvoice'))
})

test('a document number that already exists in the account is skipped, not duplicated', () => {
  const backup = build({ customers: [CUSTOMER()], vehicles: [VEHICLE()], invoices: [INVOICE('inv1')] })
  const existing = {
    customers: { c1: { name: 'Ravi', mobile: '9876543210' } },
    vehicles: { v1: { regNo: 'TN09AB1234' } },
    invoices: { old1: { invoiceNo: 'JMS/26-27/0001' } },
  }
  const plan = planRestore(backup, existing)
  const invoice = byCollection(plan, 'invoices')[0]
  assert.equal(invoice.action, 'skipDuplicate')
  assert.equal(invoice.reason, 'numberExists')
  assert.equal(invoice.field, 'invoiceNo')
})

test('legacy records get safe field defaults and every rule-required key', () => {
  const backup = build({
    settingsVersions: [{ id: 'sv1', data: { logo: 'data:image/png;base64,AAAA' } }],
    settings: [{ id: 'business', data: { profile: { businessName: 'JMS' } } }],
    customers: [{ id: 'c1', data: { name: 'Ravi', mobile: '9876543210' } }],
    vehicles: [{ id: 'v1', data: { regNo: 'tn 09 ab 1234', make: 'Maruti', model: 'Swift', year: '2020', customerId: 'c1' } }],
    jobCards: [{ id: 'jc1', data: { jobCardNo: 'JC/26-27/0001', customerId: 'c1', vehicleId: 'v1', complaint: 'Oil leak' } }],
    estimates: [
      {
        id: 'est1',
        data: { estimateNo: 'EST/26-27/0001', customerId: 'c1', vehicleId: 'v1', items: [], subtotal: 500, totalGst: 0, discount: 0, roundOff: 0, grandTotal: 500 },
      },
    ],
    invoices: [
      {
        id: 'inv1',
        data: {
          invoiceNo: 'JMS/26-27/0001',
          customerId: 'c1',
          vehicleId: 'v1',
          items: [],
          subtotal: 1000,
          totalGst: 180,
          discount: 0,
          roundOff: 0,
          grandTotal: 1180,
          status: 'unpaid',
          paidAmount: 0,
          balance: 1180,
          version: 1,
          createdAt: '2026-12-20T10:00:00.000Z',
        },
      },
    ],
  })
  const plan = planRestore(backup, {})
  for (const name of ['settingsVersions', 'settings', 'customers', 'vehicles', 'jobCards', 'estimates', 'invoices']) {
    assert.deepEqual(byCollection(plan, name).map((item) => item.action), ['create'], name)
  }
  const customer = byCollection(plan, 'customers')[0].data
  assert.equal(customer.nameLower, 'ravi')
  assert.equal(customer.address, '')
  assert.equal(customer.gstin, '')

  const vehicle = byCollection(plan, 'vehicles')[0].data
  assert.equal(vehicle.regNo, 'TN09AB1234')
  assert.equal(vehicle.makeLower, 'maruti')
  assert.equal(vehicle.modelLower, 'swift')
  assert.equal(vehicle.year, 2020)
  assert.equal(vehicle.customerName, 'Ravi')

  const job = byCollection(plan, 'jobCards')[0].data
  assert.equal(job.customerName, 'Ravi')
  assert.equal(job.customerNameLower, 'ravi')
  assert.equal(job.vehicleRegNo, 'TN09AB1234')
  assert.equal(job.status, 'received')
  assert.equal(job.odometer, null)

  const estimate = byCollection(plan, 'estimates')[0].data
  assert.equal(estimate.status, 'draft')
  assert.equal(estimate.version, 1)
  assert.equal(estimate.date, '')
  assert.equal(estimate.validTill, '')
  assert.equal(estimate.sparesSubtotal, 0)
  assert.equal(estimate.terms, '')

  const invoice = byCollection(plan, 'invoices')[0].data
  assert.equal(invoice.date, '2026-12-20')
  assert.equal(invoice.customerName, 'Ravi')
  assert.equal(invoice.customerNameLower, 'ravi')
  assert.equal(invoice.vehicleRegNo, 'TN09AB1234')
  assert.equal(invoice.odometer, null)
  assert.equal(invoice.gstByRate.length, 0)
  assert.equal(invoice.sparesSubtotal, 0)
  assert.equal(invoice.terms, '')
  assert.equal(invoice.settingsVersionId, '')

  const invoiceKeys = Object.keys(prepareRestoreData(invoice, 'new@example.com', 'SERVER_TIME', 'invoices'))
  for (const key of [
    'invoiceNo', 'customerId', 'customerName', 'customerNameLower', 'vehicleId', 'vehicleRegNo', 'date',
    'odometer', 'items', 'subtotal', 'gstByRate', 'totalGst', 'discount', 'roundOff', 'grandTotal',
    'sparesSubtotal', 'labourSubtotal', 'machineriesSubtotal', 'terms', 'status', 'paidAmount',
    'balance', 'version', 'settingsVersionId', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy',
  ]) {
    assert.ok(invoiceKeys.includes(key), key)
  }

  const preparedVersion = prepareRestoreData(byCollection(plan, 'settingsVersions')[0].data, 'new@example.com', 'SERVER_TIME', 'settingsVersions')
  assert.equal(preparedVersion.createdAt, 'SERVER_TIME')
  assert.equal(preparedVersion.createdBy, 'new@example.com')
  const preparedSettings = prepareRestoreData(byCollection(plan, 'settings')[0].data, 'new@example.com', 'SERVER_TIME', 'settings')
  assert.equal(preparedSettings.updatedAt, 'SERVER_TIME')
  assert.equal(preparedSettings.updatedBy, 'new@example.com')
})

test('restored invoice payment summary is made consistent', () => {
  const ctx = { customers: new Map(), vehicles: new Map(), invoices: new Map() }
  const base = {
    invoiceNo: 'JMS/26-27/0001',
    customerId: 'c1',
    customerName: 'Ravi',
    vehicleId: 'v1',
    vehicleRegNo: 'TN09AB1234',
    date: '2026-12-20',
    items: [],
    subtotal: 1000,
    totalGst: 180,
    discount: 0,
    roundOff: 0,
    grandTotal: 1180,
  }
  const tooHigh = normalizeRestoreRecord('invoices', { ...base, status: 'partial', paidAmount: 500, balance: 900 }, ctx)
  assert.equal(tooHigh.ok, true)
  assert.equal(tooHigh.data.balance, 680)
  assert.equal(tooHigh.data.status, 'partial')

  const credited = normalizeRestoreRecord('invoices', { ...base, status: 'unpaid', paidAmount: 0, balance: 900, version: 2 }, ctx)
  assert.equal(credited.data.balance, 900)
  assert.equal(credited.data.status, 'unpaid')

  const wrongStatus = normalizeRestoreRecord('invoices', { ...base, status: 'paid', paidAmount: 500, balance: 680 }, ctx)
  assert.equal(wrongStatus.data.status, 'partial')

  const settled = normalizeRestoreRecord('invoices', { ...base, status: 'unpaid', paidAmount: 0, balance: 0 }, ctx)
  assert.equal(settled.data.status, 'paid')

  const negative = normalizeRestoreRecord('invoices', { ...base, status: 'bad', paidAmount: -50, balance: 5000 }, ctx)
  assert.equal(negative.data.paidAmount, 0)
  assert.equal(negative.data.balance, 1180)
  assert.equal(negative.data.status, 'unpaid')
})

test('restore into an empty account adds every record in dependency order', async () => {
  const backup = fullBackup()
  const io = makeFakeIo()
  const result = await restoreBackup(backup, 'new@example.com', { io })

  assert.equal(result.failed, 0)
  assert.equal(result.added, 12)
  assert.equal(result.existed, 0)
  assert.equal(result.skipped, 1) // stats stays in the file only
  assert.ok(result.issues.some((issue) => issue.collection === 'stats' && issue.reason === 'notRestored'))

  assert.equal(io.store.settings.business.profile.businessName, 'JMS')
  assert.equal(io.store.customers.c1.mobile, '9876543210')
  assert.equal(io.store.vehicles.v1.regNo, 'TN09AB1234')
  assert.equal(io.store.counters['invoice_26-27'].value, 12)
  assert.equal(io.store.counters['receipt_26-27'].value, 3)

  // Timestamps and emails come from the restore, not from the backup file.
  assert.equal(io.store.customers.c1.createdAt, 'SERVER_TIME')
  assert.equal(io.store.customers.c1.createdBy, 'new@example.com')
  assert.equal(io.store.invoices.inv1.createdBy, 'new@example.com')

  // The partial invoice is created unpaid, then its saved summary is written.
  assert.deepEqual(io.calls.followUp, ['invoices/inv1'])
  assert.equal(io.store.invoices.inv1.status, 'partial')
  assert.equal(io.store.invoices.inv1.paidAmount, 500)
  assert.equal(io.store.invoices.inv1.balance, 600)
  assert.equal(io.store.invoices.inv1.version, 3)
  assert.equal(io.store.invoices.inv1.updatedBy, 'new@example.com')

  // Dependency order inside the committed batch.
  const order = io.calls.commit[0]
  assert.ok(order.indexOf('customers/c1') < order.indexOf('vehicles/v1'))
  assert.ok(order.indexOf('vehicles/v1') < order.indexOf('jobCards/jc1'))
  assert.ok(order.indexOf('invoices/inv1') < order.indexOf('payments/pay1'))
  assert.ok(order.indexOf('payments/pay1') < order.indexOf('counters/invoice_26-27'))
})

test('restore into an account with data keeps existing records and settings safe', async () => {
  const backup = fullBackup()
  const existing = {
    settings: { business: { profile: { businessName: 'OLD NAME' }, updatedAt: 'old' } },
    customers: { c1: { name: 'Old Name', mobile: '9876543210' } },
    vehicles: { v1: { regNo: 'TN09AB1234' } },
    counters: { 'invoice_26-27': { value: 20 } },
  }
  const io = makeFakeIo(existing)
  const result = await restoreBackup(backup, 'new@example.com', { io })

  assert.equal(result.failed, 0)
  assert.equal(result.added, 8)
  assert.equal(result.existed, 4)
  assert.equal(result.skipped, 1)

  // Existing documents are not changed.
  assert.equal(io.store.settings.business.profile.businessName, 'OLD NAME')
  assert.equal(io.store.customers.c1.name, 'Old Name')
  assert.equal(io.store.vehicles.v1.regNo, 'TN09AB1234')
  // The higher counter is not lowered; the missing receipt counter is created.
  assert.equal(io.store.counters['invoice_26-27'].value, 20)
  assert.equal(io.store.counters['receipt_26-27'].value, 3)
  // Missing records are added.
  assert.equal(io.store.jobCards.jc1.jobCardNo, 'JC/26-27/0001')
  assert.equal(io.store.invoices.inv1.status, 'partial')
  assert.equal(io.store.payments.pay1.amount, 500)
  assert.equal(io.store.creditNotes.cn1.amount, 80)
})

test('partial restore failure is reported per record and a retry adds only missing records', async () => {
  const backup = fullBackup()
  const io = makeFakeIo(
    {},
    {
      failBatch: true, // forces the per-record fallback path
      failWrite: (write) =>
        write.collection === 'vehicles' && write.id === 'v1' ? fakeError('permission-denied') : null,
      failFollowUp: (write) => (write.collection === 'invoices' ? fakeError('permission-denied') : null),
    },
  )
  const result = await restoreBackup(backup, 'new@example.com', { io })

  assert.equal(result.failed, 2)
  assert.equal(result.added, 10)
  const vehicleFailure = result.failures.find((failure) => failure.collection === 'vehicles')
  assert.equal(vehicleFailure.id, 'v1')
  assert.equal(vehicleFailure.code, 'permission-denied')
  assert.equal(vehicleFailure.step, 'create')
  const invoiceFailure = result.failures.find((failure) => failure.collection === 'invoices')
  assert.equal(invoiceFailure.id, 'inv1')
  assert.equal(invoiceFailure.step, 'summary')
  const invoiceRow = result.rows.find((row) => row.collection === 'invoices')
  assert.equal(invoiceRow.failed, 1)
  assert.equal(invoiceRow.added, 0)

  // The invoice exists but its saved summary did not write. Existing records
  // are never changed, so it stays unpaid and is reported, not hidden.
  assert.equal(io.store.invoices.inv1.status, 'unpaid')
  assert.equal(io.store.invoices.inv1.paidAmount, 0)

  // Second run on the partly restored account: only the missing vehicle is
  // added; all records that exist are skipped without error.
  const retry = makeFakeIo(io.store)
  const second = await restoreBackup(backup, 'new@example.com', { io: retry })
  assert.equal(second.failed, 0)
  assert.equal(second.added, 1)
  assert.equal(retry.store.vehicles.v1.regNo, 'TN09AB1234')
  assert.equal(retry.store.invoices.inv1.status, 'unpaid')
})

test('existing settings and historical logo versions are only added when missing', async () => {
  const backup = build({ settingsVersions: [SETTINGS_VERSION], settings: [SETTINGS] })
  const io = makeFakeIo({ settings: { business: { profile: { businessName: 'SAVED' } } } })
  const result = await restoreBackup(backup, 'new@example.com', { io })
  assert.equal(result.failed, 0)
  assert.equal(result.added, 1) // only the missing logo version
  assert.equal(io.store.settings.business.profile.businessName, 'SAVED')
  assert.equal(io.store.settingsVersions.sv1.logo, 'data:image/png;base64,AAAA')

  const existingVersionIo = makeFakeIo({ settingsVersions: { sv1: { logo: 'old logo' } } })
  const second = await restoreBackup(backup, 'new@example.com', { io: existingVersionIo })
  assert.equal(second.failed, 0)
  assert.equal(existingVersionIo.store.settingsVersions.sv1.logo, 'old logo')
})

test('restore refuses an invalid backup object before reading or writing', async () => {
  const io = makeFakeIo()
  await assert.rejects(
    () => restoreBackup({ app: 'OTHER', kind: BACKUP_KIND, formatVersion: 1, collections: {} }, 'new@example.com', { io }),
    (error) => error.code === 'invalid-backup',
  )
  assert.equal(io.calls.commit.length, 0)
  assert.equal(io.calls.commitOne.length, 0)
})

test('old backup files with removed parts collections stay readable', () => {
  const raw = {
    app: BACKUP_APP,
    kind: BACKUP_KIND,
    formatVersion: 1,
    exportedAt: '2026-12-20T10:00:00.000Z',
    exportedBy: 'owner@example.com',
    collections: {
      customers: [CUSTOMER()],
      parts: [{ id: 'p1', data: { name: 'Oil filter' } }],
      stockMovements: [{ id: 's1', data: { qty: 2 } }],
    },
  }
  const parsed = parseBackupText(JSON.stringify(raw))
  assert.equal(parsed.ok, true)
  assert.equal(parsed.backup.formatVersion, 1)
  assert.equal(parsed.backup.collections.customers.length, 1)
  assert.equal(parsed.backup.collections.parts, undefined)
  assert.equal(parsed.backup.collections.stockMovements, undefined)
  const plan = planRestore(parsed.backup, {})
  assert.equal(byCollection(plan, 'customers')[0].action, 'create')
})

test('manual backup checksum is optional and verified when present', async () => {
  const backup = build({ customers: [CUSTOMER()] })
  const plain = await parseBackupFileText(JSON.stringify(backup))
  assert.equal(plain.ok, true)

  const signed = await addBackupChecksum(backup)
  const checked = await parseBackupFileText(JSON.stringify(signed))
  assert.equal(checked.ok, true)
  assert.equal(checked.backup.collections.customers[0].id, 'c1')

  const tampered = JSON.parse(JSON.stringify(signed))
  tampered.collections.customers[0].data.name = 'Changed'
  const bad = await parseBackupFileText(JSON.stringify(tampered))
  assert.equal(bad.ok, false)
  assert.equal(bad.error, 'settings.backup.error.checksum')

  assert.equal((await parseBackupFileText('not json')).error, 'settings.backup.error.invalidFile')
})

test('buildRestoreWrites keeps writes in plan order and adds missing rule fields', () => {
  const plan = planRestore(fullBackup(), {})
  const writes = buildRestoreWrites(plan, 'new@example.com', 'SERVER_TIME')
  assert.equal(writes.length, 12)
  assert.equal(writes[0].collection, 'settingsVersions')
  assert.equal(writes[0].data.createdAt, 'SERVER_TIME')
  const counter = writes.find((write) => write.collection === 'counters' && write.id === 'invoice_26-27')
  assert.equal(counter.data.updatedAt, 'SERVER_TIME')
  assert.equal(counter.data.updatedBy, 'new@example.com')
})
