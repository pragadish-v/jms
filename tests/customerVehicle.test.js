import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeRegNo } from '../src/utils/format.js'
import {
  buildVehicleTimeline,
  customerLookupId,
  docAmount,
  filterVehiclesByTerm,
  invoiceBalance,
  invoicePartsUsed,
  normalizeCustomerInput,
  normalizeVehicleInput,
  parseCustomerSearch,
  parseRegSuffixSearch,
  parseVehiclePageSearch,
  parseVehicleSearch,
  planRegSuffixBackfill,
  prefixEnd,
  planVehicleSearchBackfill,
  regSearchTokens,
  regNoSuffix,
  regNoLast4,
  recordErrorMessage,
  sortByDateDesc,
  sumOutstanding,
  timestampMillis,
  validateCustomer,
  validateVehicle,
  vehicleLookupId,
} from '../src/utils/customerVehicle.js'

test('customer input is normalized: name lowercase field, digits mobile, upper GSTIN', () => {
  const c = normalizeCustomerInput({
    name: '  Ravi   Kumar ',
    mobile: '+91 98765 43210',
    address: ' 12, Main Road ',
    gstin: '33akqpk7046l2zn',
  })
  assert.equal(c.name, 'Ravi Kumar')
  assert.equal(c.nameLower, 'ravi kumar')
  assert.equal(c.mobile, '9876543210')
  assert.equal(c.address, '12, Main Road')
  assert.equal(c.gstin, '33AKQPK7046L2ZN')
  assert.equal(normalizeCustomerInput({ name: 'A', mobile: '09876543210' }).mobile, '9876543210')
})

test('validateCustomer checks name, 10-digit mobile and optional GSTIN', () => {
  assert.deepEqual(
    validateCustomer({ name: 'Ravi', mobile: '9876543210', address: '', gstin: '' }),
    {},
  )
  assert.deepEqual(
    validateCustomer({ name: 'Ravi', mobile: '9876543210', address: '', gstin: '33AKQPK7046L2ZN' }),
    {},
  )
  assert.equal(validateCustomer({ name: '', mobile: '9876543210' }).name, 'records.invalid.required')
  assert.equal(validateCustomer({ name: 'Ravi', mobile: '98765' }).mobile, 'customers.invalid.mobile')
  assert.equal(validateCustomer({ name: 'Ravi', mobile: '' }).mobile, 'customers.invalid.mobile')
  assert.equal(
    validateCustomer({ name: 'Ravi', mobile: '9876543210', gstin: 'ABC' }).gstin,
    'customers.invalid.gstin',
  )
  assert.equal(
    validateCustomer({ name: 'x'.repeat(121), mobile: '9876543210' }).name,
    'records.invalid.tooLong',
  )
})

test('vehicle input is normalized: uppercase registration, lowercase make and model', () => {
  const v = normalizeVehicleInput({
    regNo: ' tn-09 ab 1234 ',
    make: ' Maruti  Suzuki ',
    model: ' SWIFT ',
    year: '2020',
    customerId: 'cust1',
  })
  assert.equal(v.regNo, 'TN09AB1234')
  assert.equal(v.regNoLast4, '1234')
  assert.ok(v.regSearchTokens.includes('TN09AB1234'))
  assert.ok(v.regSearchTokens.includes('09AB'))
  assert.equal(new Set(v.regSearchTokens).size, v.regSearchTokens.length)
  assert.equal(v.make, 'Maruti Suzuki')
  assert.equal(v.makeLower, 'maruti suzuki')
  assert.equal(v.model, 'SWIFT')
  assert.equal(v.modelLower, 'swift')
  assert.equal(v.year, 2020)
  assert.equal(v.customerId, 'cust1')
  assert.equal(normalizeVehicleInput({ year: '' }).year, '')
  assert.equal(normalizeVehicleInput({ year: '' }).regNoLast4, null)
})

test('regNoSuffix keeps the last 4 characters as text, or null when short or missing', () => {
  assert.equal(regNoSuffix('TN09AB1234'), '1234')
  assert.equal(regNoSuffix('tn-09-ab-1234'), '1234')
  assert.equal(regNoSuffix('MH120067'), '0067')
  assert.equal(typeof regNoSuffix('MH120067'), 'string')
  assert.equal(regNoSuffix('0001'), '0001')
  assert.equal(regNoSuffix('AB123'), 'B123')
  assert.equal(regNoSuffix('TN09'), 'TN09')
  assert.equal(regNoSuffix('TN9'), null)
  assert.equal(regNoSuffix(''), null)
  assert.equal(regNoSuffix(null), null)
  assert.equal(regNoSuffix(undefined), null)
})

test('last-4 search term is exactly 4 letters or numbers after normalization', () => {
  assert.equal(parseRegSuffixSearch('1234'), '1234')
  assert.equal(parseRegSuffixSearch(' 12 34 '), '1234')
  assert.equal(parseRegSuffixSearch('abcd'), 'ABCD')
  assert.equal(parseRegSuffixSearch('ab-12'), 'AB12')
  assert.equal(parseRegSuffixSearch('123'), null)
  assert.equal(parseRegSuffixSearch('12345'), null)
  assert.equal(parseRegSuffixSearch(''), null)
  assert.equal(parseRegSuffixSearch('  '), null)
  assert.equal(parseRegSuffixSearch('1234A'), null)
})

test('validateVehicle checks registration, make, model, year and owner', () => {
  const good = {
    regNo: 'TN09AB1234',
    make: 'Maruti Suzuki',
    model: 'Swift',
    year: 2020,
    customerId: 'cust1',
  }
  assert.deepEqual(validateVehicle(good, 2027), {})
  assert.equal(validateVehicle({ ...good, regNo: 'AB' }, 2027).regNo, 'vehicles.invalid.regNo')
  assert.equal(validateVehicle({ ...good, make: '' }, 2027).make, 'records.invalid.required')
  assert.equal(validateVehicle({ ...good, model: '' }, 2027).model, 'records.invalid.required')
  assert.equal(validateVehicle({ ...good, year: 1899 }, 2027).year, 'vehicles.invalid.year')
  assert.equal(validateVehicle({ ...good, year: 2028 }, 2027).year, 'vehicles.invalid.year')
  assert.equal(validateVehicle({ ...good, year: '' }, 2027).year, 'vehicles.invalid.year')
  assert.equal(validateVehicle({ ...good, year: 2020.5 }, 2027).year, 'vehicles.invalid.year')
  assert.equal(validateVehicle({ ...good, customerId: '' }, 2027).customerId, 'vehicles.invalid.customer')
})

test('lookup IDs and prefix search ranges are deterministic', () => {
  assert.equal(customerLookupId('9876543210'), 'mobile_9876543210')
  assert.equal(customerLookupId('+91 98765 43210'), 'mobile_9876543210')
  assert.equal(vehicleLookupId('tn 09 ab 1234'), 'reg_TN09AB1234')
  assert.equal(prefixEnd('ravi'), 'ravi\uf8ff')
  assert.equal(prefixEnd(''), '\uf8ff')
})

test('registration search tokens cover every partial part of TN 09 DH 2007', () => {
  const tokens = regSearchTokens('TN 09 DH 2007')
  for (const part of ['TN09DH2007', 'TN09', '09DH', '09DH2007', 'DH2007', '2007', 'T', 'N09', 'DH20', '07']) {
    assert.ok(tokens.includes(part), `missing token ${part}`)
  }
  assert.equal(tokens.length, new Set(tokens).size)
  assert.deepEqual(regSearchTokens('tn-09/dh.2007'), regSearchTokens('TN09DH2007'))
  assert.deepEqual(regSearchTokens(''), [])
  assert.ok(regSearchTokens('TN09DH2007').length >= 50)
  assert.ok(regSearchTokens('TN09DH2007').length <= (10 * 11) / 2)
})

test('every example input normalizes to a token of TN 09 DH 2007', () => {
  const tokens = new Set(regSearchTokens('TN 09 DH 2007'))
  for (const input of [
    'TN09DH2007',
    'TN 09 DH 2007',
    'tn 09 dh 2007',
    'TN09 DH2007',
    '09DH2007',
    'DH2007',
    '2007',
    'TN09',
    'TN 09 DH',
  ]) {
    assert.ok(tokens.has(normalizeRegNo(input)), input)
  }
})

test('multiple vehicles match one partial registration token', () => {
  const vehicles = ['TN 09 DH 2007', 'TN 09 DH 2007', 'MH 12 AB 2007', 'TN 09 AB 1234'].map((regNo, index) => ({
    id: `v${index}`,
    regNo: normalizeRegNo(regNo),
    regSearchTokens: regSearchTokens(regNo),
  }))
  const byPart = (term) => vehicles.filter((v) => v.regSearchTokens.includes(normalizeRegNo(term)))
  assert.deepEqual(byPart('DH2007').map((v) => v.id), ['v0', 'v1'])
  assert.deepEqual(byPart('2007').map((v) => v.id), ['v0', 'v1', 'v2'])
  assert.deepEqual(byPart('TN09').map((v) => v.id), ['v0', 'v1', 'v3'])
  assert.deepEqual(byPart('09DH2007').map((v) => v.id), ['v0', 'v1'])
})

test('last four search keeps leading zeros and ignores names', () => {
  assert.equal(regNoLast4('KL01AB0042'), '0042')
  assert.equal(regNoLast4('TN 09 AB 0042'), '0042')
  assert.equal(regNoLast4('AB12'), 'AB12')
  assert.equal(regNoLast4('AB1'), null)
  assert.equal(regNoLast4(''), null)
  assert.deepEqual(parseVehiclePageSearch('0042'), {
    token: '0042',
    prefix: { field: 'regNoLast4', value: '0042', exact: true },
  })
  assert.deepEqual(parseVehiclePageSearch('2007'), {
    token: '2007',
    prefix: { field: 'regNoLast4', value: '2007', exact: true },
  })
  assert.deepEqual(parseVehiclePageSearch('200'), { token: '200', prefix: null })
  assert.deepEqual(parseVehiclePageSearch('TN 09 DH'), {
    token: 'TN09DH',
    prefix: { field: 'regNo', value: 'TN09DH', exact: false },
  })
  assert.deepEqual(parseVehiclePageSearch('TN09AB0042'), {
    token: 'TN09AB0042',
    prefix: { field: 'regNo', value: 'TN09AB0042', exact: false },
  })
  assert.equal(parseVehiclePageSearch('Ravi'), null)
  assert.equal(parseVehiclePageSearch('9876543210'), null)
})

test('form vehicle filter matches any part of the number, last four, make or model', () => {
  const vehicles = [
    { id: 'v1', regNo: 'TN09DH2007', make: 'Hyundai', model: 'i20', year: 2020 },
    { id: 'v2', regNo: 'TN09AB1234', make: 'Maruti Suzuki', model: 'Swift', year: 2019 },
    { id: 'v3', regNo: 'KL01AB2007', make: 'Honda', model: 'City', year: 2021 },
  ]
  const ids = (term) => filterVehiclesByTerm(vehicles, term).map((v) => v.id)
  assert.deepEqual(ids(''), ['v1', 'v2', 'v3'])
  assert.deepEqual(ids('tn 09 dh 2007'), ['v1'])
  assert.deepEqual(ids('tn-09-dh'), ['v1'])
  assert.deepEqual(ids('dh2007'), ['v1'])
  assert.deepEqual(ids('2007'), ['v1', 'v3'])
  assert.deepEqual(ids('0042'), [])
  assert.deepEqual(ids('swift'), ['v2'])
  assert.deepEqual(ids('maruti swift'), ['v2'])
  assert.deepEqual(ids('city'), ['v3'])
})

test('search backfill plans both suffix and tokens and leaves valid rows alone', () => {
  const tokens = regSearchTokens('KL01AB0042')
  const plan = planVehicleSearchBackfill([
    { id: 'v1', regNo: 'KL01AB0042' },
    { id: 'v2', regNo: 'KL01AB0042', regNoLast4: '0042', regSearchTokens: tokens },
    { id: 'v3', regNo: 'TN 09 DH 2007', regNoLast4: '2007' },
    { id: 'v4', regNo: '' },
    { id: 'v5', regNo: 'AB1' },
  ])
  assert.equal(plan.total, 5)
  assert.deepEqual(plan.ok.map((row) => row.id), ['v2'])
  assert.deepEqual(plan.updates.map((row) => row.id), ['v1', 'v3'])
  assert.deepEqual(plan.updates[0].regNoLast4, '0042')
  assert.ok(plan.updates[0].regSearchTokens.includes('DH2007') === false)
  assert.deepEqual(plan.updates[1].regNoLast4, '2007')
  assert.ok(plan.updates[1].regSearchTokens.includes('DH2007'))
  assert.equal(plan.updates[1].regNo, 'TN09DH2007')
  assert.deepEqual(plan.invalid.map((row) => [row.id, row.reason]), [['v4', 'missing'], ['v5', 'short']])
})

test('backfill plan lists updates and flags missing or short registrations', () => {
  const plan = planRegSuffixBackfill([
    { id: 'v1', regNo: 'KL01AB0042' },
    { id: 'v2', regNo: 'KL01AB0042', regNoLast4: '0042' },
    { id: 'v3', regNo: '' },
    { id: 'v4', regNo: 'AB1' },
  ])
  assert.equal(plan.total, 4)
  assert.deepEqual(plan.updates, [{ id: 'v1', regNo: 'KL01AB0042', regNoLast4: '0042' }])
  assert.deepEqual(plan.ok, [{ id: 'v2', regNo: 'KL01AB0042' }])
  assert.deepEqual(plan.invalid.map((row) => [row.id, row.reason]), [['v3', 'missing'], ['v4', 'short']])
})

test('search parsing picks prefix fields without downloading a collection', () => {
  assert.equal(parseCustomerSearch('   '), null)
  assert.deepEqual(parseCustomerSearch('Ravi'), { field: 'nameLower', value: 'ravi' })
  assert.deepEqual(parseCustomerSearch('98765'), { field: 'mobile', value: '98765' })
  assert.equal(parseVehicleSearch(''), null)

  const byReg = parseVehicleSearch('tn 09 ab')
  assert.deepEqual(byReg[0], { field: 'regSearchTokens', value: 'TN09AB', array: true })
  assert.deepEqual(byReg[1], { field: 'regNo', value: 'TN09AB' })
  assert.deepEqual(byReg[2], { field: 'makeLower', value: 'tn 09 ab' })
  assert.deepEqual(byReg[3], { field: 'modelLower', value: 'tn 09 ab' })

  const byModel = parseVehicleSearch('Swift')
  assert.deepEqual(byModel[0], { field: 'regSearchTokens', value: 'SWIFT', array: true })
  assert.deepEqual(byModel[1], { field: 'regNo', value: 'SWIFT' })
  assert.deepEqual(byModel[3], { field: 'modelLower', value: 'swift' })

  const byLast4 = parseVehicleSearch('0042')
  assert.deepEqual(byLast4[0], { field: 'regSearchTokens', value: '0042', array: true })
  assert.deepEqual(byLast4[2], { field: 'regNoLast4', value: '0042' })
})

test('balances and outstanding totals come from invoice records', () => {
  assert.equal(invoiceBalance({ grandTotal: 1000, balance: 400 }), 400)
  assert.equal(invoiceBalance({ grandTotal: 1000, paidAmount: 250 }), 750)
  assert.equal(invoiceBalance({ grandTotal: 1000, paidAmount: 1500 }), 0)
  assert.equal(invoiceBalance(null), 0)
  assert.equal(
    sumOutstanding([
      { grandTotal: 1000, balance: 400 },
      { grandTotal: 500, balance: 0 },
      { grandTotal: 200, paidAmount: 50 },
    ]),
    550,
  )
  assert.equal(sumOutstanding(null), 0)
})

test('amounts, parts used and service timeline are built from records', () => {
  assert.equal(docAmount({ grandTotal: 1250 }), 1250)
  assert.equal(docAmount({ total: '900' }), 900)
  assert.equal(docAmount({}), null)
  assert.equal(docAmount(null), null)

  const parts = invoicePartsUsed({
    items: [
      { category: 'spares', description: 'Engine oil', qty: 4 },
      { category: 'labour', description: 'General service', qty: 1 },
      { category: 'spares', name: 'Oil filter', quantity: 1 },
      { category: 'spares', description: '', qty: 2 },
    ],
  })
  assert.deepEqual(parts, [
    { description: 'Engine oil', qty: 4 },
    { description: 'Oil filter', qty: 1 },
  ])

  const rows = buildVehicleTimeline({
    jobCards: [
      { id: 'j1', jobCardNo: 'JC/26-27/0001', date: new Date('2026-12-01'), complaint: 'Brake noise', status: 'ready' },
    ],
    estimates: [{ id: 'e1', estimateNo: 'EST/26-27/0001', date: new Date('2026-12-02'), total: 5000 }],
    invoices: [
      {
        id: 'i1',
        invoiceNo: 'JMS/26-27/0001',
        date: new Date('2026-12-03'),
        grandTotal: 4500,
        status: 'paid',
        items: [{ category: 'spares', description: 'Brake pad', qty: 2 }],
      },
    ],
  })
  assert.deepEqual(rows.map((row) => row.kind), ['invoice', 'estimate', 'jobCard'])
  assert.equal(rows[0].number, 'JMS/26-27/0001')
  assert.equal(rows[0].amount, 4500)
  assert.deepEqual(rows[0].parts, [{ description: 'Brake pad', qty: 2 }])
  assert.equal(rows[2].complaint, 'Brake noise')
  assert.equal(rows[2].amount, null)
})

test('date helpers accept Firestore timestamps, dates and seconds objects', () => {
  assert.equal(timestampMillis({ seconds: 100 }), 100000)
  assert.equal(timestampMillis(new Date('2026-12-18T00:00:00Z')), Date.UTC(2026, 11, 18))
  assert.equal(timestampMillis({ toMillis: () => 555 }), 555)
  assert.equal(timestampMillis(null), 0)

  const sorted = sortByDateDesc([
    { id: 'old', date: new Date('2026-01-01') },
    { id: 'new', date: new Date('2026-12-01') },
  ])
  assert.deepEqual(sorted.map((item) => item.id), ['new', 'old'])
})

test('recordErrorMessage maps error codes to clear messages', () => {
  assert.notEqual(recordErrorMessage({ code: 'permission-denied' }), recordErrorMessage({ code: 'offline' }))
  assert.equal(recordErrorMessage({ code: 'offline' }), recordErrorMessage({ code: 'unavailable' }))
  assert.notEqual(recordErrorMessage({ code: 'not-found' }), recordErrorMessage({}))
  assert.ok(recordErrorMessage(null).length > 0)
})
