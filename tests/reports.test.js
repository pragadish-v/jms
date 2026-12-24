import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import {
  toDateInput,
  rangeForPreset,
  rangeIsValid,
  inDateRange,
  summarizeRevenue,
  summarizeByMethod,
  summarizeOutstanding,
  summarizeStock,
  summarizeTax,
  summarizeBillTypes,
  summarizeInvoiceDetails,
  summarizeCreditNoteList,
  buildReport,
  buildReportXlsx,
  countText,
  reportFilename,
} from '../src/utils/reports.js'

test('rangeForPreset gives month and financial year ranges', () => {
  const today = new Date(2026, 11, 22) // 22-Dec-2026
  assert.deepEqual(rangeForPreset('thisMonth', today), { from: '2026-12-01', to: '2026-12-31' })
  assert.deepEqual(rangeForPreset('lastMonth', today), { from: '2026-11-01', to: '2026-11-30' })
  assert.deepEqual(rangeForPreset('thisFY', today), { from: '2026-04-01', to: '2027-03-31' })
  const jan = new Date(2026, 0, 15) // 15-Jan-2026 belongs to FY 2025-26
  assert.deepEqual(rangeForPreset('thisFY', jan), { from: '2025-04-01', to: '2026-03-31' })
})

test('rangeIsValid and inDateRange compare YYYY-MM-DD strings', () => {
  assert.equal(rangeIsValid('2026-12-01', '2026-12-31'), true)
  assert.equal(rangeIsValid('2026-12-31', '2026-12-01'), false)
  assert.equal(rangeIsValid('', '2026-12-31'), false)
  assert.equal(rangeIsValid('22-12-2026', '2026-12-31'), false)
  assert.equal(inDateRange('2026-12-15', '2026-12-01', '2026-12-31'), true)
  assert.equal(inDateRange('2026-11-30', '2026-12-01', '2026-12-31'), false)
  assert.equal(inDateRange('', '2026-12-01', '2026-12-31'), false)
  assert.equal(toDateInput(new Date(2026, 0, 5)), '2026-01-05')
})

test('summarizeRevenue adds invoices, payments and credit notes', () => {
  const revenue = summarizeRevenue({
    invoices: [
      { grandTotal: 1180, totalGst: 180, discount: 0, paidAmount: 400, balance: 780 },
      { grandTotal: 500, totalGst: 0, discount: 50, paidAmount: 500, balance: 0 },
    ],
    payments: [{ amount: 400 }, { amount: 500 }],
    creditNotes: [{ amount: 100 }],
  })
  assert.equal(revenue.invoiceCount, 2)
  assert.equal(revenue.invoiced, 1680)
  assert.equal(revenue.totalGst, 180)
  assert.equal(revenue.discount, 50)
  assert.equal(revenue.received, 900)
  assert.equal(revenue.paymentsCount, 2)
  assert.equal(revenue.credited, 100)
  assert.equal(revenue.balance, 780)
})

test('summarizeByMethod groups payments and sorts by amount', () => {
  const rows = summarizeByMethod([
    { method: 'cash', amount: 100 },
    { method: 'upi', amount: 400 },
    { method: 'cash', amount: 150 },
  ])
  assert.equal(rows[0].method, 'upi')
  assert.equal(rows[0].amount, 400)
  assert.equal(rows[1].method, 'cash')
  assert.equal(rows[1].count, 2)
  assert.equal(rows[1].amount, 250)
})

test('summarizeOutstanding keeps only invoices with a balance, highest first', () => {
  const out = summarizeOutstanding([
    { id: 'a', invoiceNo: 'JMS/1', balance: 100, status: 'partial' },
    { id: 'b', invoiceNo: 'JMS/2', balance: 0, status: 'paid' },
    { id: 'c', invoiceNo: 'JMS/3', balance: 500, status: 'unpaid' },
  ])
  assert.equal(out.count, 2)
  assert.equal(out.total, 600)
  assert.equal(out.rows[0].invoiceNo, 'JMS/3')
  assert.equal(out.rows[1].invoiceNo, 'JMS/1')
})

test('summarizeStock adds stock value and lists low-stock parts', () => {
  const stock = summarizeStock([
    { id: 'p1', name: 'Oil filter', qty: 10, minQty: 2, purchasePrice: 100, sellingPrice: 150 },
    { id: 'p2', name: 'Brake pad', qty: 1, minQty: 2, purchasePrice: 500, sellingPrice: 800 },
    { id: 'p3', name: 'Wiper', qty: 0, minQty: 0, purchasePrice: 200, sellingPrice: 300 },
  ])
  assert.equal(stock.partCount, 3)
  assert.equal(stock.totalQty, 11)
  assert.equal(stock.purchaseValue, 1500)
  assert.equal(stock.sellingValue, 2300)
  assert.equal(stock.lowCount, 2)
  assert.equal(stock.low[0].name, 'Wiper')
  assert.equal(stock.low[1].name, 'Brake pad')
})

test('buildReport filters dated records and keeps all open invoices', () => {
  const report = buildReport(
    {
      invoices: [
        { date: '2026-12-05', grandTotal: 1000, balance: 600, paidAmount: 400 },
        { date: '2026-11-25', grandTotal: 2000, balance: 0, paidAmount: 2000 },
      ],
      payments: [
        { date: '2026-12-06', method: 'cash', amount: 400 },
        { date: '2026-11-26', method: 'upi', amount: 2000 },
      ],
      creditNotes: [{ date: '2026-12-07', amount: 50 }],
      outstanding: [{ id: 'x', invoiceNo: 'JMS/9', balance: 600, date: '2026-10-01' }],
      parts: [{ name: 'Oil', qty: 2, minQty: 0, purchasePrice: 100, sellingPrice: 150 }],
    },
    { from: '2026-12-01', to: '2026-12-31' },
  )
  assert.equal(report.revenue.invoiceCount, 1)
  assert.equal(report.revenue.invoiced, 1000)
  assert.equal(report.revenue.received, 400)
  assert.equal(report.revenue.credited, 50)
  assert.equal(report.methods.length, 1)
  assert.equal(report.methods[0].method, 'cash')
  assert.equal(report.outstanding.count, 1)
  assert.equal(report.outstanding.total, 600)
  assert.equal(report.stock.partCount, 1)
})

test('buildReport leaves out credit notes when showCreditNotes is false and marks the report', () => {
  const raw = {
    invoices: [{ date: '2026-12-05', grandTotal: 1000, balance: 1000 }],
    payments: [],
    creditNotes: [{ date: '2026-12-07', amount: 50 }],
  }
  const shown = buildReport(raw, { from: '2026-12-01', to: '2026-12-31' })
  const hidden = buildReport(raw, { from: '2026-12-01', to: '2026-12-31' }, { showCreditNotes: false })
  assert.equal(shown.showCreditNotes, true)
  assert.equal(shown.revenue.credited, 50)
  assert.equal(hidden.showCreditNotes, false)
  assert.equal(hidden.revenue.credited, 0)
  assert.equal(hidden.revenue.creditNoteCount, 0)
})

test('buildReportXlsx follows the showCreditNotes flag', () => {
  const base = buildReport(
    {
      invoices: [{ date: '2026-12-05', grandTotal: 1000 }],
      creditNotes: [{ date: '2026-12-07', amount: 50 }],
    },
    { from: '2026-12-01', to: '2026-12-31' },
  )
  const withNotes = new TextDecoder().decode(unzipSync(buildReportXlsx(base))['xl/worksheets/sheet1.xml'])
  const withoutNotes = new TextDecoder().decode(
    unzipSync(buildReportXlsx({ ...base, showCreditNotes: false }))['xl/worksheets/sheet1.xml'],
  )
  assert.match(withNotes, /Credit notes/)
  assert.doesNotMatch(withoutNotes, /Credit notes/)
})

test('summarizeBillTypes counts and sums GST and non-GST bills separately', () => {
  const rows = summarizeBillTypes([
    { billType: 'gst', grandTotal: 1180, totalGst: 180 },
    { grandTotal: 500, totalGst: 0 },
    { billType: 'non_gst', grandTotal: 300, totalGst: 0 },
  ])
  const gst = rows.find((row) => row.billType === 'gst')
  const nonGst = rows.find((row) => row.billType === 'non_gst')
  assert.equal(gst.count, 2)
  assert.equal(gst.invoiced, 1680)
  assert.equal(gst.totalGst, 180)
  assert.equal(nonGst.count, 1)
  assert.equal(nonGst.invoiced, 300)
  assert.equal(nonGst.totalGst, 0)
})

test('summarizeTax groups GST by rate and tax type', () => {
  const tax = summarizeTax([
    { taxTreatment: 'cgst_sgst', gstByRate: [{ percent: 18, amount: 180 }] },
    { taxTreatment: 'igst', gstByRate: [{ percent: 18, amount: 180 }] },
    { gstByRate: [{ percent: 5, amount: 50 }] },
  ])
  const row18 = tax.rows.find((row) => row.percent === 18)
  assert.equal(row18.cgst, 90)
  assert.equal(row18.sgst, 90)
  assert.equal(row18.igst, 180)
  assert.equal(row18.total, 360)
  const row5 = tax.rows.find((row) => row.percent === 5)
  assert.equal(row5.gst, 50)
  assert.equal(tax.totals.cgst, 90)
  assert.equal(tax.totals.sgst, 90)
  assert.equal(tax.totals.igst, 180)
  assert.equal(tax.totals.gst, 50)
  assert.equal(tax.totals.total, 410)
  assert.deepEqual(tax.rows.map((row) => row.percent), [5, 18])
})

test('summarizeInvoiceDetails lists taxable value, GSTIN, tax split and status', () => {
  const rows = summarizeInvoiceDetails(
    [
      {
        id: 'i1', invoiceNo: 'JMS/26-27/0001', date: '2026-12-05', customerId: 'c1', customerName: 'Ravi',
        vehicleRegNo: 'TN01AB1234', taxTreatment: 'cgst_sgst', gstByRate: [{ percent: 18, amount: 180 }],
        grandTotal: 1182, totalGst: 180, roundOff: 2, paidAmount: 400, balance: 782, status: 'partial',
      },
      {
        id: 'i2', invoiceNo: 'JMS/26-27/0002', date: '2026-12-04', customerId: 'c2', customerName: 'Asha',
        customerGstin: '33akqpk7046l2zn', billType: 'non_gst', grandTotal: 500, totalGst: 0, roundOff: 0,
        paidAmount: 500, balance: 0, status: 'paid',
      },
    ],
    { c1: '33AAAAA0000A1Z5', c2: '' },
  )
  assert.equal(rows[0].id, 'i2')
  const cgstInvoice = rows.find((row) => row.id === 'i1')
  assert.equal(cgstInvoice.gstin, '33AAAAA0000A1Z5')
  assert.equal(cgstInvoice.taxable, 1000)
  assert.equal(cgstInvoice.cgst, 90)
  assert.equal(cgstInvoice.sgst, 90)
  assert.equal(cgstInvoice.rateText, '18%')
  assert.equal(cgstInvoice.billType, 'gst')
  assert.equal(cgstInvoice.status, 'partial')
  const nonGstInvoice = rows.find((row) => row.id === 'i2')
  assert.equal(nonGstInvoice.billType, 'non_gst')
  assert.equal(nonGstInvoice.gstin, '33AKQPK7046L2ZN')
  assert.equal(nonGstInvoice.taxable, 500)
})

test('summarizeCreditNoteList sorts credit notes and keeps reason text', () => {
  const rows = summarizeCreditNoteList([
    { id: 'n2', creditNoteNo: 'CN/2', date: '2026-12-09', amount: '25.5', reason: 'Late fee' },
    { id: 'n1', creditNoteNo: 'CN/1', date: '2026-12-07', amount: 50, reason: 'Rate difference' },
  ])
  assert.deepEqual(rows.map((row) => row.id), ['n1', 'n2'])
  assert.equal(rows[1].amount, 25.5)
})

test('buildReportXlsx adds invoice details, tax summary and credit notes sections', () => {
  const report = buildReport(
    {
      invoices: [
        {
          id: 'i1', invoiceNo: 'JMS/26-27/0007', date: '2026-12-05', customerId: 'c1', customerName: 'Ravi',
          vehicleRegNo: 'TN01AB1234', taxTreatment: 'cgst_sgst', gstByRate: [{ percent: 18, amount: 180 }],
          grandTotal: 1180, totalGst: 180, paidAmount: 400, balance: 780, status: 'partial',
        },
      ],
      creditNotes: [
        { id: 'n1', creditNoteNo: 'CN/26-27/0001', date: '2026-12-07', invoiceNo: 'JMS/26-27/0007', customerName: 'Ravi', amount: 50, reason: 'Rate difference' },
      ],
      customers: [{ id: 'c1', name: 'Ravi', gstin: '33akqpk7046l2zn' }],
    },
    { from: '2026-12-01', to: '2026-12-31' },
  )
  assert.equal(report.invoiceDetails.length, 1)
  assert.equal(report.invoiceDetails[0].gstin, '33AKQPK7046L2ZN')
  assert.equal(report.creditNoteList.length, 1)
  assert.equal(report.tax.totals.cgst, 90)
  const sheet = new TextDecoder().decode(unzipSync(buildReportXlsx(report))['xl/worksheets/sheet1.xml'])
  assert.match(sheet, /33AKQPK7046L2ZN/)
  assert.match(sheet, /JMS\/26-27\/0007/)
  assert.match(sheet, /CN\/26-27\/0001/)
  assert.match(sheet, /Rate difference/)
  assert.match(sheet, /<v>90<\/v>/)
  assert.match(sheet, /reports\.invoiceDetails|Invoice details/)
  assert.match(sheet, /reports\.taxSummary|Tax summary/)
})

test('buildReport filters invoices by bill type and payment status', () => {
  const raw = {
    invoices: [
      {
        id: 'g1', date: '2026-12-05', billType: 'gst', status: 'unpaid', taxTreatment: 'cgst_sgst',
        gstByRate: [{ percent: 18, amount: 180 }], grandTotal: 1180, totalGst: 180,
        paidAmount: 0, balance: 1180,
      },
      {
        id: 'g2', date: '2026-12-06', billType: 'gst', status: 'partial', taxTreatment: 'cgst_sgst',
        gstByRate: [{ percent: 18, amount: 180 }], grandTotal: 1180, totalGst: 180,
        paidAmount: 400, balance: 780,
      },
      { id: 'n1', date: '2026-12-07', billType: 'non_gst', status: 'paid', grandTotal: 500, totalGst: 0, paidAmount: 500, balance: 0 },
    ],
    payments: [{ date: '2026-12-08', method: 'cash', amount: 900 }],
    creditNotes: [{ date: '2026-12-09', amount: 50 }],
  }
  const range = { from: '2026-12-01', to: '2026-12-31' }

  const nonGst = buildReport(raw, range, { billType: 'non_gst' })
  assert.equal(nonGst.billType, 'non_gst')
  assert.equal(nonGst.revenue.invoiceCount, 1)
  assert.equal(nonGst.revenue.invoiced, 500)
  assert.equal(nonGst.invoiceDetails.length, 1)
  assert.equal(nonGst.invoiceDetails[0].id, 'n1')
  assert.equal(nonGst.tax.rows.length, 0)
  assert.equal(nonGst.revenue.received, 900)
  assert.equal(nonGst.creditNoteList.length, 1)

  const unpaid = buildReport(raw, range, { status: 'unpaid' })
  assert.equal(unpaid.status, 'unpaid')
  assert.equal(unpaid.revenue.invoiceCount, 1)
  assert.equal(unpaid.invoiceDetails[0].id, 'g1')
  assert.equal(unpaid.revenue.invoiced, 1180)

  const gstPartial = buildReport(raw, range, { billType: 'gst', status: 'partial' })
  assert.equal(gstPartial.invoiceDetails.length, 1)
  assert.equal(gstPartial.invoiceDetails[0].id, 'g2')
  assert.equal(gstPartial.tax.totals.cgst, 90)

  // Unknown filter values fall back to showing all records.
  const all = buildReport(raw, range, { billType: 'bad', status: 'bad' })
  assert.equal(all.billType, '')
  assert.equal(all.status, '')
  assert.equal(all.invoiceDetails.length, 3)
})

test('buildReportXlsx writes the active filters and the auditor note', () => {
  const report = buildReport(
    {
      invoices: [
        { id: 'g1', date: '2026-12-05', billType: 'gst', status: 'partial', grandTotal: 1180, totalGst: 180 },
      ],
    },
    { from: '2026-12-01', to: '2026-12-31' },
    { billType: 'gst', status: 'partial' },
  )
  const sheet = new TextDecoder().decode(unzipSync(buildReportXlsx(report))['xl/worksheets/sheet1.xml'])
  assert.match(sheet, /Bill type/)
  assert.match(sheet, /Payment status/)
  assert.match(sheet, />GST</)
  assert.match(sheet, /Partly paid/)
  assert.match(sheet, /not a GST return/)
  assert.match(sheet, /not a GST return/)
  assert.match(sheet, /Payments, credit notes, outstanding invoices and stock show the full period/)
})

test('filtered report totals, tax and bill split stay consistent', () => {
  const raw = {
    invoices: [
      {
        id: 'g1', invoiceNo: 'JMS/26-27/0001', date: '2026-12-02', billType: 'gst', status: 'paid',
        taxTreatment: 'cgst_sgst', gstByRate: [{ percent: 18, amount: 180 }],
        grandTotal: 1180, totalGst: 180, discount: 0, roundOff: 0, paidAmount: 1180, balance: 0,
      },
      {
        id: 'g2', invoiceNo: 'JMS/26-27/0002', date: '2026-12-03', billType: 'gst', status: 'partial',
        taxTreatment: 'igst', gstByRate: [{ percent: 12, amount: 120 }],
        grandTotal: 1120, totalGst: 120, discount: 0, roundOff: 0, paidAmount: 200, balance: 920,
      },
      {
        id: 'g3', invoiceNo: 'JMS/26-27/0003', date: '2026-12-04', billType: 'gst', status: 'unpaid',
        taxTreatment: 'cgst_sgst', gstByRate: [{ percent: 5, amount: 25 }, { percent: 12, amount: 60 }],
        grandTotal: 1085, totalGst: 85, discount: 0, roundOff: 0, paidAmount: 0, balance: 1085,
      },
      {
        id: 'n1', invoiceNo: 'NGST/26-27/0001', date: '2026-12-05', billType: 'non_gst', status: 'paid',
        grandTotal: 500, totalGst: 0, discount: 0, roundOff: 0, paidAmount: 500, balance: 0,
      },
      { id: 'old', invoiceNo: 'JMS/26-27/0004', date: '2026-11-30', billType: 'gst', status: 'unpaid', grandTotal: 999, totalGst: 99, paidAmount: 0, balance: 999 },
    ],
    payments: [{ date: '2026-12-03', method: 'cash', amount: 1380 }],
    creditNotes: [],
  }
  const range = { from: '2026-12-01', to: '2026-12-31' }
  const all = buildReport(raw, range)
  assert.equal(all.revenue.invoiceCount, 4)
  assert.equal(all.revenue.invoiced, 3885)
  assert.equal(all.revenue.totalGst, 385)
  assert.equal(all.tax.totals.total, all.revenue.totalGst)
  assert.equal(all.billTypes.reduce((sum, row) => sum + row.invoiced, 0), all.revenue.invoiced)
  assert.equal(all.billTypes.reduce((sum, row) => sum + row.count, 0), all.revenue.invoiceCount)
  assert.equal(all.invoiceDetails.length, all.revenue.invoiceCount)
  assert.equal(all.invoiceDetails.reduce((sum, row) => sum + row.grandTotal, 0), all.revenue.invoiced)
  assert.equal(all.invoiceDetails.reduce((sum, row) => sum + row.balance, 0), all.revenue.balance)
  const tax18 = all.tax.rows.find((row) => row.percent === 18)
  assert.equal(tax18.cgst, 90)
  assert.equal(tax18.sgst, 90)
  const tax12 = all.tax.rows.find((row) => row.percent === 12)
  assert.equal(tax12.igst, 120)
  assert.equal(tax12.cgst, 30)
  assert.equal(tax12.sgst, 30)
  assert.equal(tax12.total, 180)

  const paid = buildReport(raw, range, { status: 'paid' })
  assert.equal(paid.invoiceDetails.length, 2)
  assert.equal(paid.revenue.invoiced, 1680)
  assert.equal(paid.revenue.totalGst, 180)
  assert.ok(paid.invoiceDetails.every((row) => row.status === 'paid'))
  const unpaid = buildReport(raw, range, { status: 'unpaid' })
  assert.equal(unpaid.invoiceDetails.length, 1)
  assert.equal(unpaid.invoiceDetails[0].id, 'g3')
  assert.equal(unpaid.revenue.totalGst, 85)
  const nonGst = buildReport(raw, range, { billType: 'non_gst' })
  assert.equal(nonGst.invoiceDetails.length, 1)
  assert.equal(nonGst.revenue.invoiced, 500)
  assert.equal(nonGst.revenue.totalGst, 0)
  assert.equal(nonGst.tax.rows.length, 0)
  assert.equal(nonGst.billTypes.find((row) => row.billType === 'non_gst').count, 1)
  assert.equal(nonGst.billTypes.find((row) => row.billType === 'gst').count, 0)
})

test('countText uses the singular form for one item', () => {
  assert.equal(countText('reports.invoiceCount', 1), '1 invoice')
  assert.equal(countText('reports.invoiceCount', 2), '2 invoices')
  assert.equal(countText('reports.outstandingTotal', 1, { total: '₹ 10.00' }), '1 invoice with a balance. Total due: ₹ 10.00')
})

test('buildReportXlsx makes a valid zip with the report sections', async () => {
  const report = buildReport(
    {
      invoices: [{ date: '2026-12-05', grandTotal: 1180, totalGst: 180, balance: 780, paidAmount: 400 }],
      payments: [{ date: '2026-12-06', method: 'cash', amount: 400 }],
      creditNotes: [],
      outstanding: [{ id: 'x', invoiceNo: 'JMS/26-27/0001', customerName: 'Ravi', vehicleRegNo: 'TN01AB1234', date: '2026-12-05', grandTotal: 1180, paidAmount: 400, balance: 780 }],
      parts: [{ name: 'Brake pad', qty: 1, minQty: 2, purchasePrice: 500, sellingPrice: 800 }],
    },
    { from: '2026-12-01', to: '2026-12-31' },
  )
  const bytes = buildReportXlsx({ ...report, generatedAt: '22-Dec-2026 10:00', businessName: 'JMS CAR SERVICE' })
  assert.equal(bytes[0], 0x50)
  assert.equal(bytes[1], 0x4b)
  const files = unzipSync(bytes)
  assert.ok(files['xl/worksheets/sheet1.xml'])
  const sheet = new TextDecoder().decode(files['xl/worksheets/sheet1.xml'])
  assert.match(sheet, /JMS CAR SERVICE/)
  assert.match(sheet, /Outstanding invoices/)
  assert.match(sheet, /JMS\/26-27\/0001/)
  assert.match(sheet, /Brake pad/)
  const styles = new TextDecoder().decode(files['xl/styles.xml'])
  assert.match(styles, /#,##0\.00|numFmtId="4"/)
})

test('reportFilename is safe for both formats', () => {
  assert.equal(reportFilename('2026-12-01', '2026-12-31', 'csv'), 'jms-report-2026-12-01-to-2026-12-31.csv')
  assert.equal(reportFilename('bad/name', 'x', 'pdf'), 'jms-report-badname-to-x.pdf')
})

test('report category totals include tinkering and painting for filtered invoices', () => {
  const report = buildReport(
    {
      invoices: [
        { date: '2026-12-05', billType: 'gst', grandTotal: 1180, sparesSubtotal: 0, labourSubtotal: 0, machineriesSubtotal: 0, tinkeringSubtotal: 400, paintingSubtotal: 600 },
        { date: '2026-12-06', billType: 'non_gst', grandTotal: 500, sparesSubtotal: 500, labourSubtotal: 0, machineriesSubtotal: 0, tinkeringSubtotal: 0, paintingSubtotal: 0 },
      ],
    },
    { from: '2026-12-01', to: '2026-12-31' },
    { billType: 'gst' },
  )
  const byCategory = Object.fromEntries(report.categories.map((row) => [row.category, row.amount]))
  assert.equal(byCategory.tinkering, 400)
  assert.equal(byCategory.painting, 600)
  assert.equal(byCategory.spares, 0)
  const sheet = new TextDecoder().decode(unzipSync(buildReportXlsx(report))['xl/worksheets/sheet1.xml'])
  assert.match(sheet, /Tinkering/)
  assert.match(sheet, /Painting/)
  assert.match(sheet, /Category totals/)
})
