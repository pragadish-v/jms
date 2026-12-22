import test from 'node:test'
import assert from 'node:assert/strict'
import { buildWhatsAppUrl, buildInvoiceMessage, buildReceiptMessage } from '../src/utils/share.js'
import { buildInvoicePdfSummary, buildReceiptPdfSummary, invoiceQrFlags } from '../src/pdf/invoice.js'

const settings = {
  profile: { businessName: 'JMS CAR SERVICE' },
  whatsapp: {
    paymentReminder: 'Hello {customer}, {amount} is pending for {vehicle}. {shop}.',
    paymentReceipt: 'Hello {customer}, we received {amount} for {vehicle}. {shop}.',
  },
}
const customer = { name: 'Ravi', mobile: '9876543210' }
const vehicle = { regNo: 'TN01AB1234' }

test('buildWhatsAppUrl adds country code and encodes the text', () => {
  const url = buildWhatsAppUrl('9876543210', 'Hello & welcome')
  assert.equal(url, 'https://wa.me/919876543210?text=Hello%20%26%20welcome')
})

test('buildInvoiceMessage uses the reminder template with the balance', () => {
  const invoice = { customerName: 'Ravi', vehicleRegNo: 'TN01AB1234', grandTotal: 1000, paidAmount: 400, balance: 600 }
  const message = buildInvoiceMessage(settings, invoice, customer, vehicle)
  assert.match(message, /Hello Ravi/)
  assert.match(message, /600/)
  assert.match(message, /TN01AB1234/)
  assert.match(message, /JMS CAR SERVICE/)
})

test('buildInvoiceMessage uses the receipt template when the invoice is paid', () => {
  const invoice = { customerName: 'Ravi', vehicleRegNo: 'TN01AB1234', grandTotal: 1000, paidAmount: 1000, balance: 0 }
  const message = buildInvoiceMessage(settings, invoice, customer, vehicle)
  assert.match(message, /we received/)
  assert.match(message, /1,000/)
})

test('buildInvoiceMessage falls back to totals when balance is missing', () => {
  const invoice = { customerName: 'Ravi', vehicleRegNo: 'TN01AB1234', grandTotal: 750, paidAmount: 250 }
  const message = buildInvoiceMessage(settings, invoice, null, null)
  assert.match(message, /500/)
})

test('buildReceiptMessage uses the payment amount', () => {
  const payment = { amount: 450, method: 'cash', receiptNo: 'RCP/26-27/0001' }
  const invoice = { customerName: 'Ravi', vehicleRegNo: 'TN01AB1234', grandTotal: 1000, paidAmount: 450, balance: 550 }
  const message = buildReceiptMessage(settings, payment, invoice, customer, vehicle)
  assert.match(message, /we received/)
  assert.match(message, /450/)
  assert.match(message, /Ravi/)
})

test('buildInvoicePdfSummary adds Paid and Balance Due after Grand Total', () => {
  const invoice = {
    subtotal: 1000,
    gstByRate: [{ percent: 18, amount: 180 }],
    discount: 0,
    roundOff: 0,
    grandTotal: 1180,
    paidAmount: 400,
    balance: 780,
  }
  const summary = buildInvoicePdfSummary(invoice)
  assert.equal(summary.body.some((row) => row.grand), false)
  assert.equal(summary.grand.label, 'Grand Total')
  assert.equal(summary.grand.value, 1180)
  assert.deepEqual(summary.extra.map((row) => row.label), ['Paid', 'Balance Due'])
  assert.equal(summary.extra[0].value, 400)
  assert.equal(summary.extra[1].value, 780)
  assert.equal(summary.extra[1].strong, true)
})

test('buildInvoicePdfSummary computes the balance when the field is missing', () => {
  const invoice = { subtotal: 500, gstByRate: [], discount: 0, roundOff: 0, grandTotal: 500, paidAmount: 500 }
  const summary = buildInvoicePdfSummary(invoice)
  assert.equal(summary.extra[1].value, 0)
  assert.equal(summary.extra[1].strong, false)
})

test('invoiceQrFlags hides the UPI QR when the balance is zero', () => {
  const all = { upi: true, review: true, maps: true }
  assert.deepEqual(invoiceQrFlags(all, 780), { upi: true, review: true, maps: true })
  assert.deepEqual(invoiceQrFlags(all, 0), { upi: false, review: true, maps: true })
  assert.deepEqual(invoiceQrFlags(all, '0.00'), { upi: false, review: true, maps: true })
})

test('invoiceQrFlags keeps the settings off for Review and Maps', () => {
  assert.deepEqual(invoiceQrFlags({ upi: true, review: false, maps: false }, 100), { upi: true, review: false, maps: false })
  assert.deepEqual(invoiceQrFlags({}, 100), { upi: false, review: false, maps: false })
})

test('buildReceiptPdfSummary lists invoice total, total paid and balance', () => {
  const invoice = { grandTotal: 1180, paidAmount: 1180, balance: 0 }
  const rows = buildReceiptPdfSummary({ amount: 600 }, invoice)
  assert.deepEqual(rows.map((row) => row.label), ['Invoice Total', 'Total Paid', 'Balance Due'])
  assert.equal(rows[0].value, 1180)
  assert.equal(rows[2].value, 0)
  assert.equal(rows[2].strong, false)
})

test('buildReceiptPdfSummary reprints the totals at the payment date', () => {
  const invoice = { grandTotal: 1770, paidAmount: 1770, balance: 0 }
  const payment = { amount: 400, paidAfter: 400, balanceAfter: 1370 }
  const rows = buildReceiptPdfSummary(payment, invoice)
  assert.equal(rows[0].value, 1770)
  assert.equal(rows[1].value, 400)
  assert.equal(rows[2].value, 1370)
  assert.equal(rows[2].strong, true)
})
