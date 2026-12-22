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
  buildReport,
  csvCell,
  buildReportCsv,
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

test('csvCell escapes quotes, commas and formula-like text', () => {
  assert.equal(csvCell('Ravi Kumar'), 'Ravi Kumar')
  assert.equal(csvCell('Ravi, Kumar'), '"Ravi, Kumar"')
  assert.equal(csvCell('Say "hi"'), '"Say ""hi"""')
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)")
  assert.equal(csvCell(null), '')
})

test('buildReportCsv has all sections and plain amounts', () => {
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
  const csv = buildReportCsv({ ...report, generatedAt: '22-Dec-2026 10:00', businessName: 'JMS CAR SERVICE' })
  assert.match(csv, /JMS CAR SERVICE/)
  assert.match(csv, /1180\.00/)
  assert.match(csv, /Cash,1,400\.00/)
  assert.match(csv, /JMS\/26-27\/0001/)
  assert.match(csv, /Brake pad,1,2,800\.00/)
  assert.equal(csv.includes('Rs '), false)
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
