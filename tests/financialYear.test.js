import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  financialYearLong,
  financialYearShort,
  parseDocumentDate,
} from '../src/utils/format.js'
import {
  buildDocumentNumber,
  nextSerialFromCounter,
  resolveNumberingSeries,
} from '../src/utils/settings.js'
import { createDefaultSettings } from '../src/config/businessDefaults.js'

test('financial year comes from the document date and follows April to March', () => {
  // Boundary dates.
  assert.equal(financialYearShort('2027-03-31'), '26-27')
  assert.equal(financialYearShort('2027-04-01'), '27-28')
  assert.equal(financialYearShort('2026-03-31'), '25-26')
  assert.equal(financialYearShort('2026-04-01'), '26-27')
  // Historical dates.
  assert.equal(financialYearShort('2024-06-15'), '24-25')
  assert.equal(financialYearShort('2025-02-28'), '24-25')
  // Long labels.
  assert.equal(financialYearLong('2027-03-31'), '2026-2027')
  assert.equal(financialYearLong('2027-04-01'), '2027-2028')
  // Date objects still work.
  assert.equal(financialYearShort(new Date(2027, 2, 31)), '26-27')
  assert.equal(financialYearShort(new Date(2027, 3, 1)), '27-28')
})

test('document date parsing is local and rejects impossible dates', () => {
  const date = parseDocumentDate('2027-04-01')
  assert.equal(date.getFullYear(), 2027)
  assert.equal(date.getMonth(), 3)
  assert.equal(date.getDate(), 1)
  assert.equal(parseDocumentDate(''), null)
  assert.equal(parseDocumentDate(null), null)
  assert.equal(parseDocumentDate('2027-02-31'), null)
  assert.equal(parseDocumentDate('not a date'), null)
})

test('every document series has its own yearly counter and prefix', () => {
  const settings = createDefaultSettings()
  const fy = financialYearShort('2027-03-31')
  const counterId = (kind, numbering = settings.numbering) => {
    const series = resolveNumberingSeries(kind, numbering)
    return { id: `${series.counterKey}_${fy}`, prefix: series.prefix, start: series.start }
  }
  assert.deepEqual(counterId('invoice'), { id: 'invoice_26-27', prefix: 'JMS', start: 1 })
  assert.deepEqual(counterId('nonGst'), { id: 'nonGstReceipt_26-27', prefix: 'NGST', start: 1 })
  assert.deepEqual(counterId('estimate'), { id: 'estimate_26-27', prefix: 'EST', start: 1 })
  // Default quotation mode shares the estimate series.
  assert.deepEqual(counterId('quotation'), { id: 'estimate_26-27', prefix: 'EST', start: 1 })
  assert.deepEqual(counterId('receipt'), { id: 'receipt_26-27', prefix: 'RCP', start: 1 })
  assert.deepEqual(counterId('creditNote'), { id: 'creditNote_26-27', prefix: 'CN', start: 1 })
  assert.deepEqual(counterId('jobCard'), { id: 'jobCard_26-27', prefix: 'JC', start: 1 })

  // Separate quotation series.
  const separate = { ...settings.numbering, quotationMode: 'separate', quotationPrefix: 'QTN', quotationStart: 7 }
  assert.deepEqual(counterId('quotation', separate), { id: 'quotation_26-27', prefix: 'QTN', start: 7 })
  assert.deepEqual(counterId('estimate', separate), { id: 'estimate_26-27', prefix: 'EST', start: 1 })
})

test('the April boundary starts a new counter and never renumbers history', () => {
  const settings = createDefaultSettings()
  const digitCount = settings.numbering.digits
  // March 31, 2027: invoice 42 in FY 26-27.
  const marchFy = financialYearShort('2027-03-31')
  const marchSerial = nextSerialFromCounter(41, settings.numbering.invoiceStart)
  assert.equal(buildDocumentNumber(settings.numbering.invoicePrefix, marchFy, marchSerial, digitCount), 'JMS/26-27/0042')
  // April 1, 2027: a new series starts at the saved start number.
  const aprilFy = financialYearShort('2027-04-01')
  const aprilSerial = nextSerialFromCounter(0, settings.numbering.invoiceStart)
  assert.equal(buildDocumentNumber(settings.numbering.invoicePrefix, aprilFy, aprilSerial, digitCount), 'JMS/27-28/0001')
  // A saved start number is used only when the series is new.
  assert.equal(buildDocumentNumber('JMS', aprilFy, nextSerialFromCounter(null, 25), 4), 'JMS/27-28/0025')
  assert.equal(buildDocumentNumber('JMS', marchFy, nextSerialFromCounter(41, 25), 4), 'JMS/26-27/0042')
})

test('invoice, payment, credit note and estimate services use the document date for the financial year', () => {
  const invoiceSource = readFileSync(new URL('../src/services/firebase/invoices.js', import.meta.url), 'utf8')
  const estimateSource = readFileSync(new URL('../src/services/firebase/estimates.js', import.meta.url), 'utf8')
  const jobCardSource = readFileSync(new URL('../src/services/firebase/jobCards.js', import.meta.url), 'utf8')
  // Invoice, payment receipt and credit note each plan numbering from the document date.
  assert.equal((invoiceSource.match(/documentNumbering\(\{/g) || []).length, 3)
  assert.equal((invoiceSource.match(/date: docDate/g) || []).length >= 3, true)
  assert.equal(/documentNumbering\(\{[^}]*date: undefined/.test(invoiceSource), false)
  // Estimates and quotations pass the estimate date. Job cards have no date field.
  assert.equal(estimateSource.includes('documentNumbering({'), true)
  assert.equal(estimateSource.includes('date: docDate'), true)
  assert.equal(jobCardSource.includes('documentNumbering({'), true)
  assert.equal(jobCardSource.includes('date: createdDate'), true)
})
