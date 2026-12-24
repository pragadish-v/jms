import test from 'node:test'
import assert from 'node:assert/strict'
import {
  INVOICE_CATEGORIES,
  INVOICE_FIELDS,
  INVOICE_STATUSES,
  computeInvoiceTotals,
  invoicePaymentStatus,
  invoiceTaxRows,
  isNonGstAllowed,
  normalizeInvoiceInput,
  validateInvoice,
} from '../src/utils/invoices.js'

const SETTINGS = {
  tax: {
    rates: [{ id: 'g18', label: 'GST 18%', percent: 18 }],
    defaultRateId: 'g18',
    roundOff: false,
  },
}

function makeInvoice(lines) {
  return normalizeInvoiceInput({
    customerId: 'c1',
    customerName: 'Jana',
    vehicleId: 'v1',
    vehicleRegNo: 'KL01AB1234',
    date: '2026-12-21',
    status: 'unpaid',
    discount: '',
    items: [{ heading: 'ENGINE', lines }],
  })
}

test('invoice statuses are unpaid, partial, paid', () => {
  assert.deepEqual(INVOICE_STATUSES, ['unpaid', 'partial', 'paid'])
})

test('INVOICE_FIELDS lists the saved invoice keys', () => {
  assert.ok(INVOICE_FIELDS.includes('invoiceNo'))
  assert.ok(INVOICE_FIELDS.includes('settingsVersionId'))
  assert.ok(INVOICE_FIELDS.includes('paidAmount'))
  assert.ok(INVOICE_FIELDS.includes('balance'))
  assert.ok(INVOICE_FIELDS.includes('version'))
  assert.ok(INVOICE_FIELDS.includes('taxTreatment'))
  assert.ok(INVOICE_FIELDS.includes('billType'))
})

test('bill type defaults to GST and non-GST stays blocked', () => {
  const plain = makeInvoice([{ description: 'Oil', qty: '1', rate: '500', priceMode: 'priced', gstPercent: '0' }])
  assert.equal(plain.billType, 'gst')
  assert.deepEqual(validateInvoice(plain), {})
  const zeroGst = normalizeInvoiceInput({ ...plain, billType: '' })
  assert.equal(zeroGst.billType, 'gst')
  assert.deepEqual(validateInvoice(zeroGst), {})
  const nonGst = normalizeInvoiceInput({ ...plain, billType: 'non_gst' })
  assert.equal(nonGst.billType, 'non_gst')
  assert.equal(validateInvoice(nonGst).billType, 'invoices.invalid.billType')
})

test('non-GST bills are allowed when the option is on, with no CA gate', () => {
  const plain = makeInvoice([{ description: 'Oil', qty: '1', rate: '500', priceMode: 'priced', gstPercent: '18' }])
  const nonGst = normalizeInvoiceInput({ ...plain, billType: 'non_gst' })
  const off = { tax: { ...SETTINGS.tax, nonGstReceiptEnabled: false } }
  const onPendingCa = { tax: { ...SETTINGS.tax, nonGstReceiptEnabled: true, caStatus: 'pending' } }

  assert.equal(isNonGstAllowed(SETTINGS), false)
  assert.equal(isNonGstAllowed(off), false)
  assert.equal(isNonGstAllowed(onPendingCa), true)
  assert.equal(validateInvoice(nonGst).billType, 'invoices.invalid.billType')
  assert.equal(validateInvoice(nonGst, off).billType, 'invoices.invalid.billType')
  assert.deepEqual(validateInvoice(nonGst, onPendingCa), {})
})

test('tinkering and painting are billing categories on invoices with their own subtotals', () => {
  assert.ok(INVOICE_CATEGORIES.includes('tinkering'))
  assert.ok(INVOICE_CATEGORIES.includes('painting'))
  const invoice = makeInvoice([
    { description: 'Dent work', category: 'tinkering', qty: '1', rate: '400', priceMode: 'priced', gstPercent: '18' },
    { description: 'Paint RHS door', category: 'painting', qty: '1', rate: '600', priceMode: 'priced', gstPercent: '18' },
  ])
  assert.deepEqual(validateInvoice(invoice), {})
  const totals = computeInvoiceTotals(invoice, SETTINGS)
  assert.equal(totals.subtotal, 1000)
  assert.equal(totals.tinkeringSubtotal, 400)
  assert.equal(totals.paintingSubtotal, 600)
  assert.equal(totals.sparesSubtotal, 0)
  assert.equal(totals.labourSubtotal, 0)
  assert.equal(totals.grandTotal, 1180)
  assert.ok(INVOICE_FIELDS.includes('tinkeringSubtotal'))
  assert.ok(INVOICE_FIELDS.includes('paintingSubtotal'))
})

test('0% GST remains a GST bill and a non-GST bill carries no GST on any line', () => {
  const zeroGst = makeInvoice([{ description: 'Oil', qty: '1', rate: '500', priceMode: 'priced', gstPercent: '0' }])
  assert.equal(zeroGst.billType, 'gst')
  assert.deepEqual(validateInvoice(zeroGst), {})
  const zeroTotals = computeInvoiceTotals(zeroGst, SETTINGS)
  assert.equal(zeroTotals.grandTotal, 500)
  assert.equal(zeroGst.billType, 'gst')

  const nonGst = normalizeInvoiceInput({
    ...makeInvoice([{ description: 'Oil', qty: '1', rate: '500', priceMode: 'priced', gstPercent: '18' }]),
    billType: 'non_gst',
  })
  const totals = computeInvoiceTotals(nonGst, SETTINGS)
  assert.equal(totals.totalGst, 0)
  assert.deepEqual(totals.gstByRate, [])
  assert.equal(totals.grandTotal, 500)
  assert.equal(totals.items[0].lines[0].gstPercent, 0)
})

test('invoice tax treatment is saved, checked and shown in the summary rows', () => {
  const plain = makeInvoice([{ description: 'Oil', qty: '1', rate: '500', priceMode: 'priced', gstPercent: '18' }])
  assert.equal(plain.taxTreatment, '')
  assert.deepEqual(validateInvoice(plain), {})
  assert.equal(validateInvoice({ ...plain, taxTreatment: 'vat' }).taxTreatment, 'invoices.invalid.taxTreatment')
  assert.deepEqual(validateInvoice({ ...plain, taxTreatment: 'igst' }), {})

  const rows = invoiceTaxRows([{ percent: 18, amount: 180 }], 'cgst_sgst')
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[0], { kind: 'cgst', percent: 9, amount: 90 })
  assert.deepEqual(rows[1], { kind: 'sgst', percent: 9, amount: 90 })
  assert.deepEqual(invoiceTaxRows([{ percent: 18, amount: 180 }], 'igst'), [
    { kind: 'igst', percent: 18, amount: 180 },
  ])
  assert.deepEqual(invoiceTaxRows([{ percent: 18, amount: 180 }], ''), [
    { kind: 'gst', percent: 18, amount: 180 },
  ])
})

test('a valid invoice has no errors', () => {
  const invoice = makeInvoice([{ description: 'Oil', qty: '1', rate: '500', priceMode: 'priced', gstPercent: '18' }])
  assert.deepEqual(validateInvoice(invoice), {})
})

test('invoice totals match estimate totals', () => {
  const invoice = makeInvoice([
    { description: 'Brake pads', category: 'spares', qty: '2', rate: '500', gstPercent: '18', priceMode: 'priced' },
  ])
  const totals = computeInvoiceTotals(invoice, SETTINGS)
  assert.equal(totals.grandTotal, 1180)
})

test('payment status follows paid amount', () => {
  assert.equal(invoicePaymentStatus(0, 1000), 'unpaid')
  assert.equal(invoicePaymentStatus(400, 1000), 'partial')
  assert.equal(invoicePaymentStatus(1000, 1000), 'paid')
})
