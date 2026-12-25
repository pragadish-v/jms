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

test('numbering plan does not mutate the settings object', () => {
  const n = numbering()
  const before = JSON.stringify(n)
  documentNumbering({ kind: 'invoice', numbering: n, date: '2027-03-31', counterValue: 4 })
  assert.equal(JSON.stringify(n), before)
})
