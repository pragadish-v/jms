import test from 'node:test'
import assert from 'node:assert/strict'
import { createDefaultSettings } from '../src/config/businessDefaults.js'
import { localDateString, financialYearLong, financialYearShort } from '../src/utils/format.js'
import { buildDocumentNumber, counterDocumentId, documentNumbering } from '../src/utils/settings.js'

const numbering = () => createDefaultSettings().numbering

test('financial year runs from 1 April to 31 March, from the date passed in', () => {
  assert.equal(financialYearShort(new Date(2027, 2, 31)), '26-27') // 31 Mar 2027
  assert.equal(financialYearShort(new Date(2027, 3, 1)), '27-28') // 1 Apr 2027
  assert.equal(financialYearShort(new Date(2026, 11, 24)), '26-27')
  assert.equal(financialYearShort(new Date(2028, 0, 15)), '27-28')
  assert.equal(financialYearLong(new Date(2027, 2, 31)), '2026-2027')
  assert.equal(financialYearLong(new Date(2027, 3, 1)), '2027-2028')
  // Date-only text (YYYY-MM-DD) is read as a local calendar date.
  assert.equal(financialYearShort('2027-03-31'), '26-27')
  assert.equal(financialYearShort('2027-04-01'), '27-28')
  assert.equal(financialYearShort('2027-12-31'), '27-28')
  assert.equal(financialYearShort('2028-03-31'), '27-28')
  assert.equal(localDateString(new Date(2027, 0, 5)), '2027-01-05')
})

test('invoice numbers use the invoice date year, not the computer clock', () => {
  const n = numbering()
  // March 2027 document while the computer is in the next financial year.
  const march = documentNumbering({ kind: 'invoice', numbering: n, date: '2027-03-31', counterValue: 12 })
  assert.equal(march.fy, '26-27')
  assert.equal(march.counterId, 'invoice_26-27')
  assert.equal(march.serial, 13)
  assert.equal(march.number, 'JMS/26-27/0013')
  // The same day of the next financial year starts its own counter series.
  const april = documentNumbering({ kind: 'invoice', numbering: n, date: '2027-04-01', counterValue: 0 })
  assert.equal(april.fy, '27-28')
  assert.equal(april.counterId, 'invoice_27-28')
  assert.equal(april.number, 'JMS/27-28/0001')
  // December 2026 is still the 2026-27 series.
  const dec = documentNumbering({ kind: 'invoice', numbering: n, date: '2026-12-24', counterValue: 6 })
  assert.equal(dec.number, 'JMS/26-27/0007')
})

test('missing counter uses the configured start; an existing counter always continues', () => {
  const n = { ...numbering(), invoiceStart: 25 }
  assert.equal(
    documentNumbering({ kind: 'invoice', numbering: n, date: '2027-04-05', counterValue: 0 }).number,
    'JMS/27-28/0025',
  )
  assert.equal(
    documentNumbering({ kind: 'invoice', numbering: n, date: '2027-04-05' }).number,
    'JMS/27-28/0025',
  )
  // A started counter ignores the start number and goes up by one.
  assert.equal(
    documentNumbering({ kind: 'invoice', numbering: n, date: '2027-04-05', counterValue: 9 }).number,
    'JMS/27-28/0010',
  )
  // Invalid or old counter values are treated as an unused series.
  assert.equal(
    documentNumbering({ kind: 'invoice', numbering: n, date: '2027-04-05', counterValue: 'x' }).number,
    'JMS/27-28/0025',
  )
})

test('every document series has its own FY counter and number format', () => {
  const n = numbering()
  const cases = [
    ['invoice', '2027-03-31', 12, 'invoice_26-27', 'JMS/26-27/0013'],
    ['nonGst', '2027-03-31', 3, 'nonGstReceipt_26-27', 'NGST/26-27/0004'],
    ['estimate', '2027-03-31', 7, 'estimate_26-27', 'EST/26-27/0008'],
    ['quotation', '2027-03-31', 7, 'estimate_26-27', 'EST/26-27/0008'], // shared mode
    ['receipt', '2027-04-01', 4, 'receipt_27-28', 'RCP/27-28/0005'],
    ['creditNote', '2027-04-01', 1, 'creditNote_27-28', 'CN/27-28/0002'],
    ['jobCard', new Date(2027, 3, 1), 2, 'jobCard_27-28', 'JC/27-28/0003'],
  ]
  for (const [kind, date, counterValue, counterId, number] of cases) {
    const plan = documentNumbering({ kind, numbering: n, date, counterValue })
    assert.equal(plan.counterId, counterId, `${kind} counter id`)
    assert.equal(plan.number, number, `${kind} number`)
    assert.equal(counterDocumentId(kind, n, date), counterId, `${kind} counter helper`)
  }
})

test('separate quotation series uses its own prefix and counter', () => {
  const n = { ...numbering(), quotationMode: 'separate', quotationPrefix: 'QTN', quotationStart: 3 }
  const plan = documentNumbering({ kind: 'quotation', numbering: n, date: '2027-03-31', counterValue: 1 })
  assert.equal(plan.counterId, 'quotation_26-27')
  assert.equal(plan.serial, 2)
  assert.equal(plan.number, 'QTN/26-27/0002')
  // The estimate counter is untouched in separate mode.
  const est = documentNumbering({ kind: 'estimate', numbering: n, date: '2027-03-31', counterValue: 0 })
  assert.equal(est.number, 'EST/26-27/0001')
})

test('non-GST receipts stay independent from GST invoices', () => {
  const n = numbering()
  const gst = documentNumbering({ kind: 'invoice', numbering: n, date: '2027-04-10', counterValue: 41 })
  const nonGst = documentNumbering({ kind: 'nonGst', numbering: n, date: '2027-04-10', counterValue: 0 })
  assert.equal(gst.number, 'JMS/27-28/0042')
  assert.equal(nonGst.number, 'NGST/27-28/0001')
  assert.notEqual(gst.counterId, nonGst.counterId)
})

test('prefix, digit padding and old issued numbers stay stable', () => {
  const n = { ...numbering(), invoicePrefix: ' jms ', digits: 5 }
  assert.equal(
    documentNumbering({ kind: 'invoice', numbering: n, date: '2027-04-01', counterValue: 0 }).number,
    'JMS/27-28/00001',
  )
  // Out-of-range digits fall back to 4 (same guard as the read-only preview).
  assert.equal(
    documentNumbering({ kind: 'invoice', numbering: { ...numbering(), digits: 99 }, date: '2027-04-01', counterValue: 0 }).number,
    'JMS/27-28/0001',
  )
  // Old numbers are built by the same formatter and never rewritten.
  assert.equal(buildDocumentNumber('JMS', '25-26', 1, 4), 'JMS/25-26/0001')
  assert.equal(buildDocumentNumber('EST', '25-26', 123, 4), 'EST/25-26/0123')
})

test('sequential allocations continue the counter without repeats', () => {
  const n = numbering()
  const first = documentNumbering({ kind: 'receipt', numbering: n, date: '2027-04-01', counterValue: 4 })
  const second = documentNumbering({ kind: 'receipt', numbering: n, date: '2027-04-01', counterValue: first.serial })
  assert.equal(first.serial, 5)
  assert.equal(second.serial, 6)
  assert.notEqual(first.number, second.number)
  // Moving to the next financial year starts from the configured start again.
  const nextFy = documentNumbering({ kind: 'receipt', numbering: n, date: '2028-04-01', counterValue: 0 })
  assert.equal(nextFy.number, 'RCP/28-29/0001')
})

test('a document just after midnight IST uses the new FY, not the UTC day', () => {
  // 2026-04-01T00:10:00Z is 05:40 IST on 1 Apr 2026. The UTC date is still
  // 1 Apr, but a UTC-midnight timestamp can also read as 31 Mar in some
  // timezones. The India date must be 1 Apr and the counter must be 26-27.
  const indiaDate = '2026-04-01'
  assert.equal(counterDocumentId('invoice', numbering(), indiaDate), 'invoice_26-27')
  assert.equal(documentNumbering({ kind: 'invoice', numbering: numbering(), date: indiaDate, counterValue: 0 }).number, 'JMS/26-27/0001')
  // 2026-03-31T18:30:00Z is 1 Apr 2026 00:00 IST. Its India date is 1 Apr.
  const instant = new Date('2026-03-31T18:30:00.000Z')
  const ist = new Date(instant.getTime() + 5.5 * 60 * 60 * 1000)
  const key = `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}-${String(ist.getUTCDate()).padStart(2, '0')}`
  assert.equal(key, '2026-04-01')
  assert.equal(counterDocumentId('invoice', numbering(), key), 'invoice_26-27')
})

test('all series keep independent counters on the same date', () => {
  const date = '2026-07-15'
  const kinds = ['invoice', 'nonGst', 'creditNote', 'estimate', 'quotation', 'receipt', 'jobCard']
  const counters = new Map()
  const numbers = []
  for (const kind of kinds) {
    const plan = documentNumbering({ kind, numbering: numbering(), date, counterValue: 0 })
    counters.set(kind, plan.counterId)
    numbers.push(plan.number)
  }
  // Six distinct FY counters for seven document kinds. Quotations share the
  // estimate counter in shared mode, which is the existing business rule: one
  // quotation numbering series. Job cards have their own counter.
  const distinctCounters = new Set(counters.values())
  assert.equal(distinctCounters.size, 6, 'six FY counters; quotations share the estimate counter')
  assert.equal(counters.get('quotation'), counters.get('estimate'))
  assert.ok(counters.has('jobCard'), 'job cards use their own FY counter')
  assert.notEqual(counters.get('quotation'), counters.get('invoice'))
  assert.notEqual(counters.get('quotation'), counters.get('receipt'))
  // Every series produces a number. In shared mode the quotation number is
  // the same as the estimate number, because it is the same series; that is
  // the existing rule, not a duplicate bug. In separate mode it differs.
  assert.equal(new Set(numbers).size, 6, 'six distinct numbers; quotation shares the estimate number in shared mode')
  assert.ok(numbers.every((n) => n.includes('/26-27/')), 'every number must use the document date FY')
  // In separate mode quotations get their own counter too.
  const separate = { ...numbering(), quotationMode: 'separate' }
  assert.equal(counterDocumentId('quotation', separate, date), 'quotation_26-27')
  assert.notEqual(counterDocumentId('quotation', separate, date), counterDocumentId('estimate', separate, date))
  const separateNumbers = kinds.map((kind) => documentNumbering({ kind, numbering: separate, date, counterValue: 0 }).number)
  assert.equal(new Set(separateNumbers).size, 7, 'separate mode gives quotations their own number')
})

test('April 1 starts a fresh series and a historical date uses its own counter', () => {
  const date = '2027-04-01'
  assert.equal(counterDocumentId('invoice', numbering(), date), 'invoice_27-28')
  assert.equal(documentNumbering({ kind: 'invoice', numbering: numbering(), date, counterValue: 0 }).number, 'JMS/27-28/0001')
  // The same invoice number space before April belongs to the earlier FY.
  assert.equal(counterDocumentId('invoice', numbering(), '2027-03-31'), 'invoice_26-27')
  assert.equal(documentNumbering({ kind: 'invoice', numbering: numbering(), date: '2027-03-31', counterValue: 42 }).number, 'JMS/26-27/0043')
})

test('a new counter starts at the configured number and never reuses an old one', () => {
  const date = '2026-06-10'
  const first = documentNumbering({ kind: 'invoice', numbering: numbering(), date, counterValue: 0 })
  assert.equal(first.serial, numbering().invoiceStart)
  // A counter that already has a value continues from there, even if the start
  // number would be smaller.
  const second = documentNumbering({ kind: 'invoice', numbering: numbering(), date, counterValue: first.serial })
  assert.equal(second.serial, first.serial + 1)
  assert.notEqual(second.number, first.number)
})

test('a failed creation does not move the next allocation in the pure plan', () => {
  // The plan is read-only: a failed write leaves the stored counter unchanged,
  // so the retry gets the same serial and the transaction either commits both
  // writes or neither.
  const date = '2026-08-01'
  const plan = documentNumbering({ kind: 'invoice', numbering: numbering(), date, counterValue: 9 })
  assert.equal(plan.serial, 10)
  assert.equal(documentNumbering({ kind: 'invoice', numbering: numbering(), date, counterValue: 9 }).number, plan.number)
})

test('numbering plan does not mutate the settings object', () => {
  const n = numbering()
  const before = JSON.stringify(n)
  documentNumbering({ kind: 'invoice', numbering: n, date: '2027-03-31', counterValue: 4 })
  assert.equal(JSON.stringify(n), before)
})
