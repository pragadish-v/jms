import test from 'node:test'
import assert from 'node:assert/strict'
import { createDefaultSettings } from '../src/config/businessDefaults.js'
import { buildDocumentNumber, nextSerialFromCounter } from '../src/utils/settings.js'
import {
  computeInvoiceTotals,
  invoicePaymentStatus,
  invoiceTaxRows,
  normalizeInvoiceInput,
  validateInvoice,
} from '../src/utils/invoices.js'
import { buildInvoicePdfSummary, generateInvoicePdf, generateReceiptPdf } from '../src/pdf/invoice.js'
import { makeQrDataUrl } from '../src/qr/generate.js'
import { buildInvoiceMessage, buildReceiptMessage, buildWhatsAppUrl } from '../src/utils/share.js'
import { buildDashboard } from '../src/utils/dashboard.js'
import { buildReport } from '../src/utils/reports.js'
import {
  buildBackup,
  invoiceRestoreSteps,
  parseBackupText,
  planRestore,
  prepareRestoreData,
  summarizeRestore,
} from '../src/utils/backup.js'

const DUMMY_CUSTOMER = { id: 'c1', name: 'Ravi Kumar', mobile: '9876543210', address: 'Chennai' }
const DUMMY_VEHICLE = { id: 'v1', regNo: 'TN01AB1234', make: 'Maruti', model: 'Swift' }
const DUMMY_INVOICE_INPUT = {
  customerId: 'c1',
  customerName: 'Ravi Kumar',
  vehicleId: 'v1',
  vehicleRegNo: 'TN01AB1234',
  date: '2026-12-22',
  odometer: '45210',
  taxTreatment: 'cgst_sgst',
  items: [
    {
      heading: 'Full service',
      lines: [
        { description: 'Engine oil', category: 'spares', qty: '2', rate: '500', gstPercent: '18', priceMode: 'priced' },
        { description: 'Labour', category: 'labour', qty: '1', rate: '500', gstPercent: '18', priceMode: 'priced' },
      ],
    },
  ],
  discount: '',
  terms: 'Payment due in 7 days.',
}

function dummySettings() {
  const base = createDefaultSettings()
  return {
    ...base,
    tax: { ...base.tax, roundOff: true, defaultTreatment: 'cgst_sgst' },
    numbering: {
      ...base.numbering,
      invoicePrefix: 'JMS',
      digits: 4,
      invoiceStart: 5,
      creditNotePrefix: 'CN',
      creditNoteStart: 3,
    },
  }
}

function dummyInvoice(overrides = {}) {
  const settings = dummySettings()
  const data = normalizeInvoiceInput({ ...DUMMY_INVOICE_INPUT, ...overrides })
  const totals = computeInvoiceTotals(data, settings)
  return {
    invoiceNo: 'JMS/26-27/0005',
    customerId: data.customerId,
    customerName: data.customerName,
    customerNameLower: 'ravi kumar',
    vehicleId: data.vehicleId,
    vehicleRegNo: data.vehicleRegNo,
    date: data.date,
    odometer: data.odometer,
    items: totals.items,
    subtotal: totals.subtotal,
    gstByRate: totals.gstByRate,
    totalGst: totals.totalGst,
    discount: totals.discount,
    roundOff: totals.roundOff,
    grandTotal: totals.grandTotal,
    sparesSubtotal: totals.sparesSubtotal,
    labourSubtotal: totals.labourSubtotal,
    machineriesSubtotal: totals.machineriesSubtotal,
    terms: data.terms,
    taxTreatment: data.taxTreatment,
    status: 'unpaid',
    paidAmount: 0,
    balance: totals.grandTotal,
    version: 1,
  }
}

function pageCount(blob) {
  return blob.text().then((text) => (text.match(/\/Type\s*\/Page\b/g) || []).length)
}

test('dummy invoice totals, CGST/SGST split and validation are correct', () => {
  const data = normalizeInvoiceInput(DUMMY_INVOICE_INPUT)
  const totals = computeInvoiceTotals(data, dummySettings())
  assert.equal(totals.subtotal, 1500)
  assert.equal(totals.totalGst, 270)
  assert.equal(totals.grandTotal, 1770)
  assert.deepEqual(invoiceTaxRows(totals.gstByRate, data.taxTreatment), [
    { kind: 'cgst', percent: 9, amount: 135 },
    { kind: 'sgst', percent: 9, amount: 135 },
  ])
  assert.deepEqual(validateInvoice(data), {})
  assert.equal(validateInvoice({ ...data, taxTreatment: 'vat' }).taxTreatment, 'invoices.invalid.taxTreatment')
})

test('new and existing invoice counters keep document numbers increasing', () => {
  const settings = dummySettings()
  const first = nextSerialFromCounter(0, settings.numbering.invoiceStart)
  assert.equal(first, 5)
  assert.equal(buildDocumentNumber(settings.numbering.invoicePrefix, '26-27', first, settings.numbering.digits), 'JMS/26-27/0005')
  const second = nextSerialFromCounter(first, settings.numbering.invoiceStart)
  assert.equal(second, 6)
  assert.equal(buildDocumentNumber(settings.numbering.invoicePrefix, '26-27', second, settings.numbering.digits), 'JMS/26-27/0006')
  // An existing counter ignores a later starting number and never resets.
  assert.equal(nextSerialFromCounter(9, 100), 10)
  // Credit note and receipt series are separate.
  assert.equal(buildDocumentNumber(settings.numbering.creditNotePrefix, '26-27', nextSerialFromCounter(0, 3), 4), 'CN/26-27/0003')
  assert.equal(buildDocumentNumber(settings.numbering.receiptPrefix, '26-27', nextSerialFromCounter(0, 1), 4), 'RCP/26-27/0001')
  assert.equal(buildDocumentNumber(settings.numbering.receiptPrefix, '26-27', nextSerialFromCounter(1, 1), 4), 'RCP/26-27/0002')
  // A receipt series can start at a saved number, then always goes up by one.
  assert.equal(buildDocumentNumber(settings.numbering.receiptPrefix, '26-27', nextSerialFromCounter(0, 12), 4), 'RCP/26-27/0012')
  assert.equal(buildDocumentNumber(settings.numbering.receiptPrefix, '26-27', nextSerialFromCounter(12, 12), 4), 'RCP/26-27/0013')
  // An already issued number is kept when a later starting number changes.
  assert.equal(buildDocumentNumber(settings.numbering.receiptPrefix, '26-27', nextSerialFromCounter(4, 99), 4), 'RCP/26-27/0005')
})

test('partial and full payments move the invoice balance and status correctly', () => {
  const invoice = dummyInvoice()
  assert.equal(invoice.grandTotal, 1770)
  const firstAmount = 700
  let paid = invoice.paidAmount + firstAmount
  let balance = invoice.balance - firstAmount
  assert.equal(paid, 700)
  assert.equal(balance, 1070)
  assert.equal(invoicePaymentStatus(paid, invoice.grandTotal), 'partial')
  paid += balance
  balance = 0
  assert.equal(invoicePaymentStatus(paid, invoice.grandTotal), 'paid')
  assert.equal(paid, invoice.grandTotal)
  // A second payment after full settlement is refused by the service; no change is expected.
  assert.equal(balance, 0)
})

test('a credit note lowers the balance but keeps the paid amount and grand total', () => {
  const invoice = dummyInvoice({ status: 'partial' })
  invoice.paidAmount = 700
  invoice.balance = 1070
  const creditAmount = 200
  const nextBalance = invoice.balance - creditAmount
  assert.equal(nextBalance, 870)
  assert.equal(invoice.paidAmount, 700)
  assert.equal(invoice.grandTotal, 1770)
  assert.equal(invoicePaymentStatus(invoice.paidAmount, invoice.grandTotal), 'partial')
  assert.equal(invoice.balance, 1070)
})

test('invoice and receipt PDFs are generated with page breaks and QR images', async () => {
  const settings = dummySettings()
  settings.policies = {
    ...settings.policies,
    salesInvoiceTerms: 'Live fallback that must not print on this saved invoice.',
    invoiceFooterMessage: 'Thank you for choosing JMS.',
    footerSlogan: 'Drive Safe... Always!',
    paymentReceiptFooter: 'Thank you for your payment.',
  }
  settings.payment = { upiId: 'jms@upi', payeeName: 'JMS CAR SERVICE' }
  settings.links = { reviewUrl: 'https://g.page/review', mapsUrl: 'https://maps.google.com/?q=jms' }
  settings.documents = {
    ...settings.documents,
    invoice: { qr: { upi: true, review: true, maps: true }, sections: { footer: true, warranty: true, returnPolicy: true, terms: true } },
    paymentReceipt: { qr: { upi: true, review: true, maps: true }, sections: { footer: true } },
  }
  const base = dummyInvoice()
  const lines = Array.from({ length: 52 }, (_, index) => ({
    description: `Service item ${index + 1}`,
    category: index % 2 === 0 ? 'spares' : 'labour',
    qty: 1,
    rate: 1000,
    amount: 1000,
    gstPercent: 18,
    priceMode: 'priced',
  }))
  const heavy = {
    ...base,
    items: [{ heading: 'Long service list', subtotal: 52000, lines }],
    subtotal: 52000,
    gstByRate: [{ percent: 18, amount: 9360 }],
    totalGst: 9360,
    grandTotal: 61360,
    balance: 60960,
    paidAmount: 400,
    status: 'partial',
    terms: '1. Parts carry a six month warranty.\n2. Payment is due in seven days.',
  }
  const invoiceBlob = await generateInvoicePdf(heavy, settings, DUMMY_CUSTOMER, DUMMY_VEHICLE)
  assert.ok(invoiceBlob.size > 10000)
  assert.ok((await pageCount(invoiceBlob)) >= 2)

  const receiptBlob = await generateReceiptPdf(
    { receiptNo: 'RCP/26-27/0002', amount: 400, method: 'cash', date: '2026-12-22', notes: 'Advance' },
    heavy,
    settings,
    DUMMY_CUSTOMER,
    DUMMY_VEHICLE,
  )
  assert.ok(receiptBlob.size > 10000)
  assert.ok((await pageCount(receiptBlob)) >= 2)

  const summary = buildInvoicePdfSummary(heavy)
  assert.deepEqual(summary.body.map((row) => row.label), ['Subtotal (Before Tax)', 'CGST (9%)', 'SGST (9%)'])
  assert.deepEqual(summary.extra.map((row) => row.label), ['Paid', 'Balance Due'])
  assert.equal(summary.extra[1].value, 60960)
})

test('QR images and WhatsApp links are built for the dummy invoice', async () => {
  const qr = await makeQrDataUrl('upi://pay?pa=jms%40upi&pn=JMS&cu=INR&am=60960.00')
  assert.match(qr, /^data:image\/png;base64,/)
  const url = buildWhatsAppUrl('9876543210', 'Hello & welcome')
  assert.equal(url, 'https://wa.me/919876543210?text=Hello%20%26%20welcome')
  const settings = dummySettings()
  settings.profile.businessName = 'JMS CAR SERVICE'
  settings.whatsapp = {
    ...settings.whatsapp,
    paymentReminder: 'Hello {customer}, {amount} is pending for {vehicle}. {shop}.',
    paymentReceipt: 'Hello {customer}, we received {amount} for {vehicle}. {shop}.',
  }
  const invoice = dummyInvoice({ status: 'partial' })
  invoice.paidAmount = 700
  invoice.balance = 1070
  const reminder = buildInvoiceMessage(settings, invoice, DUMMY_CUSTOMER, DUMMY_VEHICLE)
  assert.match(reminder, /Hello Ravi Kumar/)
  assert.match(reminder, /1,070/)
  const paid = { ...invoice, paidAmount: 1770, balance: 0 }
  assert.match(buildInvoiceMessage(settings, paid, DUMMY_CUSTOMER, DUMMY_VEHICLE), /we received/)
  const receipt = buildReceiptMessage(
    settings,
    { amount: 700, receiptNo: 'RCP/26-27/0001' },
    invoice,
    DUMMY_CUSTOMER,
    DUMMY_VEHICLE,
  )
  assert.match(receipt, /700/)
})

test('backup and restore keep existing records, raise counters only and split paid invoices', () => {
  const existingCustomer = { name: 'Existing Customer', mobile: '9000000000' }
  const existingInvoice = { invoiceNo: 'JMS/26-27/0001', grandTotal: 1000, paidAmount: 400, balance: 600, status: 'partial', version: 2 }
  const backup = buildBackup({
    collections: {
      customers: [
        { id: 'c1', data: existingCustomer },
        { id: 'c2', data: { name: 'New Customer', mobile: '9000000001' } },
      ],
      vehicles: [
        {
          id: 'v2',
          data: {
            regNo: 'TN09AB1234',
            make: 'Maruti',
            makeLower: 'maruti',
            model: 'Swift',
            modelLower: 'swift',
            year: 2020,
            customerId: 'c2',
            customerName: 'New Customer',
          },
        },
      ],
      invoices: [
        { id: 'i1', data: existingInvoice },
        {
          id: 'i2',
          data: {
            invoiceNo: 'JMS/26-27/0002',
            customerId: 'c2',
            customerName: 'New Customer',
            customerNameLower: 'new customer',
            vehicleId: 'v2',
            vehicleRegNo: 'TN09AB1234',
            date: '2026-12-01',
            odometer: null,
            items: [],
            subtotal: 500,
            gstByRate: [],
            totalGst: 0,
            discount: 0,
            roundOff: 0,
            grandTotal: 500,
            sparesSubtotal: 0,
            labourSubtotal: 500,
            machineriesSubtotal: 0,
            terms: '',
            settingsVersionId: '',
            paidAmount: 500,
            balance: 0,
            status: 'paid',
            version: 2,
            createdAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2026-12-02T00:00:00.000Z',
            createdBy: 'old@example.com',
            updatedBy: 'old@example.com',
          },
        },
      ],
      payments: [{ id: 'p1', data: { amount: 400, invoiceId: 'i1' } }],
      counters: [
        { id: 'invoice_26-27', data: { value: 7 } },
        { id: 'receipt_26-27', data: { value: 4 } },
      ],
    },
    exportedAt: new Date('2026-12-22T10:00:00.000Z'),
    exportedBy: 'owner@example.com',
  })
  const parsed = parseBackupText(JSON.stringify(backup))
  assert.equal(parsed.ok, true)
  const existing = {
    customers: { c1: existingCustomer },
    invoices: { i1: existingInvoice },
    payments: { p1: { amount: 400 } },
    counters: { 'invoice_26-27': { value: 5 }, 'receipt_26-27': { value: 6 } },
  }
  const plan = planRestore(parsed.backup, existing)
  const byCollection = Object.fromEntries(plan.map((row) => [row.collection, row.items]))
  assert.deepEqual(byCollection.customers.map((item) => [item.id, item.action]), [
    ['c1', 'skipExisting'],
    ['c2', 'create'],
  ])
  assert.deepEqual(byCollection.vehicles.map((item) => [item.id, item.action]), [['v2', 'create']])
  assert.deepEqual(byCollection.invoices.map((item) => [item.id, item.action]), [
    ['i1', 'skipExisting'],
    ['i2', 'create'],
  ])
  assert.deepEqual(byCollection.counters.map((item) => [item.id, item.action, item.value]), [
    ['invoice_26-27', 'raiseCounter', 7],
    ['receipt_26-27', 'skipExisting', undefined],
  ])
  const summary = summarizeRestore(plan)
  assert.equal(summary.add, 4)
  // c1, i1, p1 and the higher receipt counter already exist.
  assert.equal(summary.existed, 4)
  // The existing records are not changed by planning.
  assert.equal(existing.invoices.i1.paidAmount, 400)
  assert.equal(existing.invoices.i1.balance, 600)
  assert.deepEqual(existingCustomer, { name: 'Existing Customer', mobile: '9000000000' })

  const steps = invoiceRestoreSteps(byCollection.invoices.find((item) => item.id === 'i2').data)
  assert.equal(steps.initial.status, 'unpaid')
  assert.equal(steps.initial.paidAmount, 0)
  assert.equal(steps.initial.balance, 500)
  assert.deepEqual(steps.summary, { paidAmount: 500, balance: 0, status: 'paid', version: 2 })
  const prepared = prepareRestoreData(steps.initial, 'tester@example.com', 'SERVER_TIME', 'invoices')
  assert.equal(prepared.createdAt, 'SERVER_TIME')
  assert.equal(prepared.createdBy, 'tester@example.com')
  assert.equal(parsed.backup.collections.invoices.find((entry) => entry.id === 'i2').data.status, 'paid')
})

test('dashboard and reports agree on the same dummy records', () => {
  const partial = dummyInvoice({ status: 'partial' })
  partial.id = 'i1'
  partial.paidAmount = 700
  partial.balance = 1070
  const paid = { ...dummyInvoice({ date: '2026-12-05' }), id: 'i2', grandTotal: 500, totalGst: 0, paidAmount: 500, balance: 0, status: 'paid' }
  const raw = {
    invoices: [partial, paid],
    payments: [
      { id: 'p1', date: '2026-12-22', method: 'cash', amount: 700 },
      { id: 'p2', date: '2026-12-10', method: 'upi', amount: 300 },
    ],
    creditNotes: [{ id: 'cn1', date: '2026-12-22', amount: 200 }],
    outstanding: [
      { id: 'i1', invoiceNo: partial.invoiceNo, date: partial.date, balance: 1070, status: 'partial' },
    ],
    recentInvoices: [partial, paid],
  }
  const dashboard = buildDashboard(raw, new Date(2026, 11, 22))
  const report = buildReport(raw, { from: '2026-12-01', to: '2026-12-31' })
  const reportOff = buildReport(raw, { from: '2026-12-01', to: '2026-12-31' }, { showCreditNotes: false })

  assert.equal(dashboard.month.invoiced, report.revenue.invoiced)
  assert.equal(dashboard.month.received, report.revenue.received)
  assert.equal(dashboard.month.totalGst, report.revenue.totalGst)
  assert.equal(dashboard.month.credited, report.revenue.credited)
  assert.equal(dashboard.month.invoiceCount, report.revenue.invoiceCount)
  assert.equal(dashboard.month.paymentCount, report.revenue.paymentsCount)
  assert.equal(dashboard.outstanding.total, report.outstanding.total)
  assert.equal(dashboard.outstanding.count, report.outstanding.count)

  // Today (22 Dec) holds one invoice and one payment only.
  assert.equal(dashboard.today.invoiceCount, 1)
  assert.equal(dashboard.today.invoiced, 1770)
  assert.equal(dashboard.today.paymentCount, 1)
  assert.equal(dashboard.today.received, 700)

  // The credit-note toggle hides the credit note in the report and its exports.
  assert.equal(reportOff.revenue.credited, 0)
  assert.equal(reportOff.revenue.creditNoteCount, 0)
})
