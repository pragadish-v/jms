import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDashboard } from '../src/utils/dashboard.js'

const raw = {
  invoices: [
    { id: 'i1', date: '2026-12-22', grandTotal: 1180, totalGst: 180, paidAmount: 400, balance: 780 },
    { id: 'i2', date: '2026-12-22', grandTotal: 500, totalGst: 0, paidAmount: 500, balance: 0 },
    { id: 'i3', date: '2026-12-05', grandTotal: 2000, totalGst: 200, paidAmount: 0, balance: 2000 },
  ],
  payments: [
    { id: 'p1', date: '2026-12-22', method: 'cash', amount: 900 },
    { id: 'p2', date: '2026-12-10', method: 'upi', amount: 500 },
  ],
  creditNotes: [{ id: 'c1', date: '2026-12-22', amount: 100 }],
  outstanding: [
    { id: 'i3', invoiceNo: 'JMS/3', balance: 2000, date: '2026-12-05', status: 'unpaid' },
    { id: 'i1', invoiceNo: 'JMS/1', balance: 780, date: '2026-12-22', status: 'partial' },
    { id: 'i2', invoiceNo: 'JMS/2', balance: 0, date: '2026-12-22', status: 'paid' },
  ],
  parts: [
    { id: 'p1', name: 'Oil filter', qty: 10, minQty: 2, purchasePrice: 100, sellingPrice: 150 },
    { id: 'p2', name: 'Brake pad', qty: 1, minQty: 2, purchasePrice: 500, sellingPrice: 800 },
  ],
  recentInvoices: [
    { id: 'i2', invoiceNo: 'JMS/2', customerName: 'Ravi', date: '2026-12-22', grandTotal: 500, status: 'paid' },
    { id: 'i1', invoiceNo: 'JMS/1', customerName: 'Kumar', date: '2026-12-22', grandTotal: 1180, status: 'partial' },
    { id: 'i3', invoiceNo: 'JMS/3', customerName: 'Anbu', date: '2026-12-05', grandTotal: 2000, status: 'unpaid' },
    { id: 'i4', invoiceNo: 'JMS/4', customerName: 'Siva', date: '2026-12-04', grandTotal: 100, status: 'paid' },
    { id: 'i5', invoiceNo: 'JMS/5', customerName: 'Mani', date: '2026-12-03', grandTotal: 100, status: 'paid' },
    { id: 'i6', invoiceNo: 'JMS/6', customerName: 'Raj', date: '2026-12-02', grandTotal: 100, status: 'paid' },
  ],
}

const board = buildDashboard(raw, new Date(2026, 11, 22))

test('dashboard today counts only records dated today', () => {
  assert.equal(board.today.date, '2026-12-22')
  assert.equal(board.today.invoiceCount, 2)
  assert.equal(board.today.invoiced, 1680)
  assert.equal(board.today.paymentCount, 1)
  assert.equal(board.today.received, 900)
})

test('dashboard month totals match the report helpers', () => {
  assert.equal(board.month.invoiceCount, 3)
  assert.equal(board.month.invoiced, 3680)
  assert.equal(board.month.paymentCount, 2)
  assert.equal(board.month.received, 1400)
  assert.equal(board.month.totalGst, 380)
  assert.equal(board.month.credited, 100)
})

test('dashboard outstanding and stock use the same rules as reports', () => {
  assert.equal(board.outstanding.count, 2)
  assert.equal(board.outstanding.total, 2780)
  assert.equal(board.outstanding.rows[0].invoiceNo, 'JMS/3')
  assert.equal(board.stock.partCount, 2)
  assert.equal(board.stock.lowCount, 1)
  assert.equal(board.stock.low[0].name, 'Brake pad')
})

test('dashboard keeps at most five recent invoices', () => {
  assert.equal(board.recent.length, 5)
  assert.equal(board.recent[0].invoiceNo, 'JMS/2')
  assert.equal(board.recent[0].grandTotal, 500)
})

test('dashboard handles empty data', () => {
  const empty = buildDashboard({}, new Date(2026, 11, 22))
  assert.equal(empty.today.invoiceCount, 0)
  assert.equal(empty.today.invoiced, 0)
  assert.equal(empty.month.received, 0)
  assert.equal(empty.outstanding.total, 0)
  assert.equal(empty.stock.lowCount, 0)
  assert.deepEqual(empty.recent, [])
})
