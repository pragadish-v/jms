import test from 'node:test'
import assert from 'node:assert/strict'
import {
  INVOICE_FIELDS,
  INVOICE_STATUSES,
  computeInvoiceTotals,
  invoicePaymentStatus,
  invoiceTaxRows,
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
