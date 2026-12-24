import test from 'node:test'
import assert from 'node:assert/strict'
import { createDefaultSettings } from '../src/config/businessDefaults.js'
import {
  buildPolicyPreview,
  buildSettingsInvoicePreview,
  nextDocumentPreview,
  nextSerialFromCounter,
  normalizeSettings,
  numberingLocks,
  quotationModeLocked,
  resolveNumberingSeries,
  settingsRevision,
  validateNumbering,
  validateTax,
  SETTINGS_SAMPLE_TAXABLE,
} from '../src/utils/settings.js'
import { computeEstimateTotals } from '../src/utils/estimates.js'
import { buildReport } from '../src/utils/reports.js'

test('new configurable billing defaults are present and safe', () => {
  const s = createDefaultSettings()
  assert.equal(s.tax.defaultTreatment, 'cgst_sgst')
  assert.equal(s.tax.showCreditNotesSeparately, true)
  assert.equal(s.tax.caStatus, 'pending')
  assert.equal(s.tax.caConfirmedOn, '')
  assert.equal(s.numbering.estimateStart, 1)
  assert.equal(s.numbering.jobCardStart, 1)
  assert.equal(s.numbering.receiptStart, 1)
  assert.equal(s.tax.nonGstReceiptEnabled, false)
  assert.equal(s.tax.cancellationInstructions, '')
  assert.equal(s.numbering.invoiceStart, 1)
  assert.equal(s.numbering.estimateStart, 1)
  assert.equal(s.numbering.quotationStart, 1)
  assert.equal(s.numbering.creditNoteStart, 1)
  assert.equal(s.numbering.receiptStart, 1)
  assert.equal(s.numbering.jobCardStart, 1)
  assert.equal(s.numbering.quotationMode, 'shared')
  assert.equal(s.numbering.nonGstPrefix, 'NGST')
  assert.equal(s.numbering.nonGstStart, 1)
  assert.equal(s.policies.paymentTerms, '')
  assert.equal(s.policies.invoiceFooterMessage, '')
})

test('normalizeSettings adds new fields to old saved settings and keeps saved values', () => {
  const s = normalizeSettings({
    tax: {
      rates: [{ id: 'gst18', label: '18%', percent: 18 }],
      defaultRateId: 'gst18',
      roundOff: false,
      nonGstReceiptEnabled: true,
    },
    numbering: { invoicePrefix: 'ABC', digits: 4 },
    policies: { warranty: 'One year', salesInvoiceTerms: 'Parts only' },
  })
  assert.equal(s.tax.roundOff, false)
  assert.equal(s.tax.defaultTreatment, 'cgst_sgst')
  assert.equal(s.tax.caStatus, 'pending')
  assert.equal(s.tax.nonGstReceiptEnabled, true)
  assert.equal(s.tax.showCreditNotesSeparately, true)
  assert.equal(s.numbering.invoicePrefix, 'ABC')
  assert.equal(s.numbering.invoiceStart, 1)
  assert.equal(s.numbering.estimateStart, 1)
  assert.equal(s.numbering.quotationMode, 'shared')
  assert.equal(s.numbering.quotationStart, 1)
  assert.equal(s.numbering.receiptStart, 1)
  assert.equal(s.numbering.jobCardStart, 1)
  assert.equal(s.numbering.nonGstStart, 1)
  assert.equal(s.policies.warranty, 'One year')
  assert.equal(s.policies.salesInvoiceTerms, 'Parts only')
  assert.equal(s.policies.paymentTerms, '')
})

test('validateTax checks treatment and CA confirmation', () => {
  const tax = createDefaultSettings().tax
  assert.deepEqual(validateTax(tax), {})
  assert.equal(validateTax({ ...tax, defaultTreatment: 'vat' })['tax.defaultTreatment'], 'settings.invalid.treatment')
  assert.equal(validateTax({ ...tax, caStatus: 'waiting' })['tax.caStatus'], 'settings.invalid.caStatus')
  assert.equal(
    validateTax({ ...tax, caStatus: 'confirmed', caConfirmedOn: '' })['tax.caConfirmedOn'],
    'settings.invalid.caDate',
  )
  assert.equal(
    validateTax({ ...tax, caStatus: 'confirmed', caConfirmedOn: '2026-12-22' })['tax.caConfirmedOn'],
    undefined,
  )
  assert.equal(
    validateTax({ ...tax, cancellationInstructions: 'x'.repeat(4001) })['tax.cancellationInstructions'],
    'records.invalid.tooLong',
  )
  assert.equal(validateTax({ ...tax, caNotes: 'x'.repeat(1001) })['tax.caNotes'], 'records.invalid.tooLong')
})

test('the non-GST option cannot be saved while CA confirmation is pending', () => {
  const tax = createDefaultSettings().tax
  assert.equal(
    validateTax({ ...tax, nonGstReceiptEnabled: true })['tax.nonGstReceiptEnabled'],
    'settings.invalid.nonGstNeedsCa',
  )
  assert.equal(
    validateTax({
      ...tax,
      nonGstReceiptEnabled: true,
      caStatus: 'confirmed',
      caConfirmedOn: '2026-12-24',
    })['tax.nonGstReceiptEnabled'],
    undefined,
  )
  assert.equal(
    validateTax({
      ...tax,
      nonGstReceiptEnabled: false,
      caStatus: 'confirmed',
      caConfirmedOn: '2026-12-24',
    })['tax.nonGstReceiptEnabled'],
    undefined,
  )
})

test('validateNumbering checks starting numbers and the non-GST series only when enabled', () => {
  const numbering = createDefaultSettings().numbering
  assert.deepEqual(validateNumbering(numbering), {})
  assert.equal(validateNumbering({ ...numbering, invoiceStart: 0 })['numbering.invoiceStart'], 'settings.invalid.startNumber')
  assert.equal(validateNumbering({ ...numbering, creditNoteStart: 2.5 })['numbering.creditNoteStart'], 'settings.invalid.startNumber')
  assert.equal(validateNumbering({ ...numbering, estimateStart: '' })['numbering.estimateStart'], 'settings.invalid.startNumber')
  assert.equal(validateNumbering({ ...numbering, receiptStart: 0 })['numbering.receiptStart'], 'settings.invalid.startNumber')
  assert.equal(validateNumbering({ ...numbering, jobCardStart: -1 })['numbering.jobCardStart'], 'settings.invalid.startNumber')
  assert.equal(validateNumbering({ ...numbering, quotationMode: 'other' })['numbering.quotationMode'], 'settings.invalid.quotationMode')
  assert.equal(validateNumbering({ ...numbering, nonGstPrefix: '' })['numbering.nonGstPrefix'], undefined)
  // A quotation start number is required only when quotations use their own series.
  assert.equal(validateNumbering({ ...numbering, quotationMode: 'separate', quotationStart: '' })['numbering.quotationStart'], 'settings.invalid.startNumber')
  assert.equal(validateNumbering({ ...numbering, quotationMode: 'shared', quotationStart: '' })['numbering.quotationStart'], undefined)
  const enabled = { ...createDefaultSettings().tax, nonGstReceiptEnabled: true }
  assert.equal(
    validateNumbering({ ...numbering, nonGstPrefix: '' }, enabled)['numbering.nonGstPrefix'],
    'settings.invalid.prefix',
  )
  assert.equal(
    validateNumbering({ ...numbering, nonGstStart: '' }, enabled)['numbering.nonGstStart'],
    'settings.invalid.startNumber',
  )
})

test('nextSerialFromCounter starts a new series at the saved number and then goes up', () => {
  assert.equal(nextSerialFromCounter(0, 25), 25)
  assert.equal(nextSerialFromCounter(null, 5), 5)
  assert.equal(nextSerialFromCounter(25, 1), 26)
  assert.equal(nextSerialFromCounter(0, 0), 1)
  assert.equal(nextSerialFromCounter(undefined, '4'), 4)
})

test('numberingLocks locks only series that have issued a document', () => {
  const none = { invoice: false, creditNote: false, nonGst: false, estimate: false, quotation: false, receipt: false, jobCard: false }
  assert.deepEqual(numberingLocks({}), none)
  assert.deepEqual(
    numberingLocks({ invoice: { value: 12 }, creditNote: null }),
    { ...none, invoice: true },
  )
  assert.deepEqual(
    numberingLocks({ creditNote: { value: 1 } }),
    { ...none, creditNote: true },
  )
  assert.deepEqual(
    numberingLocks({ nonGst: { value: 3 } }),
    { ...none, nonGst: true },
  )
  assert.deepEqual(
    numberingLocks({ estimate: { value: 4 }, receipt: { value: 2 }, jobCard: { value: 6 } }),
    { ...none, estimate: true, quotation: true, receipt: true, jobCard: true },
  )
  // A separate quotation series locks only after its own counter starts.
  assert.deepEqual(
    numberingLocks({ estimate: { value: 4 }, quotation: { value: 2 } }, 'separate'),
    { ...none, estimate: true, quotation: true },
  )
  assert.deepEqual(
    numberingLocks({ estimate: { value: 4 } }, 'separate'),
    { ...none, estimate: true },
  )
})

test('estimate, job card and receipt series use their own start numbers and lock after use', () => {
  const s = createDefaultSettings()
  const numbering = { ...s.numbering, estimateStart: 40, jobCardStart: 100, receiptStart: 7 }
  assert.deepEqual(validateNumbering(numbering), {})
  assert.equal(validateNumbering({ ...numbering, estimateStart: 0 })['numbering.estimateStart'], 'settings.invalid.startNumber')
  assert.equal(validateNumbering({ ...numbering, jobCardStart: 1.5 })['numbering.jobCardStart'], 'settings.invalid.startNumber')
  assert.equal(validateNumbering({ ...numbering, receiptStart: '' })['numbering.receiptStart'], 'settings.invalid.startNumber')
  const fresh = buildSettingsInvoicePreview({ tax: s.tax, numbering, fyShort: '26-27', counters: {} })
  assert.equal(fresh.numbers.estimate, 'EST/26-27/0040')
  assert.equal(fresh.numbers.jobCard, 'JC/26-27/0100')
  assert.equal(fresh.numbers.receipt, 'RCP/26-27/0007')
  const used = buildSettingsInvoicePreview({
    tax: s.tax,
    numbering,
    fyShort: '26-27',
    counters: { estimate: { value: 41 }, jobCard: { value: 3 }, receipt: { value: 9 } },
  })
  assert.equal(used.numbers.estimate, 'EST/26-27/0042')
  assert.equal(used.numbers.jobCard, 'JC/26-27/0004')
  assert.equal(used.numbers.receipt, 'RCP/26-27/0010')
})

test('quotation mode locks after the separate quotation series starts', () => {
  assert.equal(quotationModeLocked({}, 'shared'), false)
  assert.equal(quotationModeLocked({ estimate: { value: 3 } }, 'shared'), false)
  assert.equal(quotationModeLocked({ estimate: { value: 3 } }, 'separate'), false)
  assert.equal(quotationModeLocked({ quotation: { value: 1 } }, 'separate'), true)
  assert.equal(quotationModeLocked({ quotation: { value: 1 } }, 'shared'), false)
})

test('resolveNumberingSeries shares or separates quotation numbering as chosen', () => {
  const numbering = {
    ...createDefaultSettings().numbering,
    estimatePrefix: 'EST',
    estimateStart: 4,
    quotationPrefix: 'QTN',
    quotationStart: 7,
    quotationMode: 'shared',
    receiptPrefix: 'RCP',
    receiptStart: 2,
    jobCardPrefix: 'JC',
    jobCardStart: 9,
  }
  assert.deepEqual(resolveNumberingSeries('estimate', numbering), { prefix: 'EST', start: 4, counterKey: 'estimate' })
  assert.deepEqual(resolveNumberingSeries('quotation', numbering), { prefix: 'EST', start: 4, counterKey: 'estimate' })
  const separate = { ...numbering, quotationMode: 'separate' }
  assert.deepEqual(resolveNumberingSeries('quotation', separate), { prefix: 'QTN', start: 7, counterKey: 'quotation' })
  assert.deepEqual(resolveNumberingSeries('estimate', separate), { prefix: 'EST', start: 4, counterKey: 'estimate' })
  assert.deepEqual(resolveNumberingSeries('receipt', numbering), { prefix: 'RCP', start: 2, counterKey: 'receipt' })
  assert.deepEqual(resolveNumberingSeries('jobCard', numbering), { prefix: 'JC', start: 9, counterKey: 'jobCard' })
})

test('nextDocumentPreview builds the financial-year number without writing', () => {
  assert.equal(
    nextDocumentPreview({ prefix: 'jms', fyShort: '26-27', digits: 4, start: 25 }).number,
    'JMS/26-27/0025',
  )
  assert.equal(
    nextDocumentPreview({ prefix: 'JMS', fyShort: '26-27', digits: 4, start: 1, counter: { value: 7 } }).number,
    'JMS/26-27/0008',
  )
  assert.equal(
    nextDocumentPreview({ prefix: 'JMS', fyShort: '26-27', digits: 99, start: 1 }).number,
    'JMS/26-27/0001',
  )
})

test('buildSettingsInvoicePreview shows CGST and SGST split, round-off and example numbers', () => {
  const s = createDefaultSettings()
  const preview = buildSettingsInvoicePreview({
    tax: { ...s.tax, roundOff: false, defaultTreatment: 'cgst_sgst' },
    numbering: s.numbering,
    fyShort: '26-27',
    counters: { invoice: { value: 7 } },
  })
  assert.equal(preview.taxable, SETTINGS_SAMPLE_TAXABLE)
  assert.equal(preview.ratePercent, 18)
  assert.equal(preview.gstRows.length, 2)
  assert.equal(preview.gstRows[0].kind, 'cgst')
  assert.equal(preview.gstRows[0].percent, 9)
  assert.equal(preview.gstRows[0].amount, 90.03)
  assert.equal(preview.gstRows[1].kind, 'sgst')
  assert.equal(preview.gstRows[1].amount, 90.03)
  assert.equal(preview.beforeRound, 1180.41)
  assert.equal(preview.grandTotal, 1180.41)
  assert.equal(preview.roundOff, 0)
  assert.equal(preview.roundDirection, 'none')
  assert.equal(preview.numbers.invoice, 'JMS/26-27/0008')
  assert.equal(preview.numbers.estimate, 'EST/26-27/0001')
  assert.equal(preview.numbers.quotation, 'EST/26-27/0001')
  assert.equal(preview.numbers.receipt, 'RCP/26-27/0001')
  assert.equal(preview.numbers.jobCard, 'JC/26-27/0001')
  assert.equal(preview.numbers.creditNote, 'CN/26-27/0001')
  assert.equal(preview.numbers.nonGst, '')
})

test('buildSettingsInvoicePreview shows IGST and a reducing round-off', () => {
  const s = createDefaultSettings()
  const preview = buildSettingsInvoicePreview({
    tax: { ...s.tax, roundOff: true, defaultTreatment: 'igst', nonGstReceiptEnabled: true },
    numbering: {
      ...s.numbering,
      estimateStart: 4,
      quotationMode: 'separate',
      quotationStart: 7,
      receiptStart: 2,
      jobCardStart: 9,
      creditNoteStart: 5,
      nonGstStart: 3,
    },
    fyShort: '26-27',
    counters: { estimate: { value: 4 }, receipt: { value: 2 }, jobCard: { value: 9 } },
  })
  assert.equal(preview.gstRows.length, 1)
  assert.equal(preview.gstRows[0].kind, 'igst')
  assert.equal(preview.gstRows[0].amount, 180.06)
  assert.equal(preview.beforeRound, 1180.41)
  assert.equal(preview.grandTotal, 1180)
  assert.equal(preview.roundOff, -0.41)
  assert.equal(preview.roundDirection, 'decrease')
  assert.equal(preview.numbers.estimate, 'EST/26-27/0005')
  assert.equal(preview.numbers.quotation, 'QTN/26-27/0007')
  assert.equal(preview.numbers.receipt, 'RCP/26-27/0003')
  assert.equal(preview.numbers.jobCard, 'JC/26-27/0010')
  assert.equal(preview.numbers.creditNote, 'CN/26-27/0005')
  assert.equal(preview.numbers.nonGst, 'NGST/26-27/0003')
})

test('buildPolicyPreview follows the invoice footer check boxes and keeps long text', () => {
  const long = 'Payment is due within seven days. '.repeat(40).trim()
  const policies = {
    salesInvoiceTerms: 'Parts carry a six month warranty.',
    paymentTerms: long,
    warranty: 'One year on labour.',
    returnPolicy: 'No return after fitment.',
    invoiceFooterMessage: 'Thank you for choosing JMS.',
    footerSlogan: 'Drive safe.',
  }
  const invoice = createDefaultSettings().documents.invoice
  const blocks = buildPolicyPreview(policies, invoice)
  assert.deepEqual(
    blocks.map((block) => block.key),
    ['terms', 'paymentTerms', 'warranty', 'returnPolicy', 'invoiceFooterMessage', 'footerSlogan'],
  )
  assert.equal(blocks[1].text, long)
  const withoutTerms = buildPolicyPreview(policies, {
    sections: { ...invoice.sections, terms: false, warranty: false },
  })
  assert.deepEqual(
    withoutTerms.map((block) => block.key),
    ['returnPolicy', 'invoiceFooterMessage', 'footerSlogan'],
  )
})

test('a saved invoice keeps its own number and totals when settings change', () => {
  const oldSettings = {
    tax: {
      rates: [{ id: 'g18', label: '18%', percent: 18 }],
      defaultRateId: 'g18',
      roundOff: false,
    },
  }
  const invoiceInput = {
    items: [{ heading: 'Service', lines: [{ description: 'Oil', qty: 1, rate: 999.6, gstPercent: 18 }] }],
    discount: 0,
  }
  const oldTotals = computeEstimateTotals(invoiceInput, oldSettings)
  const savedInvoice = {
    invoiceNo: 'JMS/26-27/0001',
    taxTreatment: 'cgst_sgst',
    grandTotal: oldTotals.grandTotal,
    terms: 'Saved terms',
  }
  const newSettings = {
    tax: {
      rates: [{ id: 'g18', label: '18%', percent: 18 }],
      defaultRateId: 'g18',
      roundOff: true,
    },
  }
  const newTotals = computeEstimateTotals(invoiceInput, newSettings)
  assert.equal(savedInvoice.invoiceNo, 'JMS/26-27/0001')
  assert.equal(savedInvoice.taxTreatment, 'cgst_sgst')
  assert.equal(savedInvoice.grandTotal, oldTotals.grandTotal)
  assert.equal(savedInvoice.terms, 'Saved terms')
  assert.notEqual(newTotals.grandTotal, oldTotals.grandTotal)
})

test('reports keep credit notes separate only when the setting is on', () => {
  const raw = {
    invoices: [{ date: '2026-12-05', grandTotal: 1000, totalGst: 180, discount: 0, paidAmount: 0, balance: 1000 }],
    payments: [],
    creditNotes: [{ date: '2026-12-06', amount: 100 }],
  }
  const range = { from: '2026-12-01', to: '2026-12-31' }
  assert.equal(buildReport(raw, range).revenue.credited, 100)
  assert.equal(buildReport(raw, range).revenue.creditNoteCount, 1)
  const hidden = buildReport(raw, range, { showCreditNotes: false })
  assert.equal(hidden.revenue.credited, 0)
  assert.equal(hidden.revenue.creditNoteCount, 0)
  assert.equal(hidden.revenue.invoiced, 1000)
})

test('settingsRevision reads a Firestore timestamp, seconds or number', () => {
  assert.equal(settingsRevision(null), 0)
  assert.equal(settingsRevision({ updatedAt: { toMillis: () => 1234 } }), 1234)
  assert.equal(settingsRevision({ updatedAt: { seconds: 2, nanoseconds: 500000000 } }), 2500)
  assert.equal(settingsRevision({ updatedAt: 99 }), 99)
  assert.equal(settingsRevision({}), 0)
})
