// Report helpers: date ranges, summaries, Excel export. Pure functions, unit-tested.
// All figures come from saved invoices, payments, credit notes and parts.

import { formatIndianNumber } from './format.js'
import { isLowStock } from './parts.js'
import { buildXlsx, XLSX_STYLES } from './xlsx.js'
import { t } from '../i18n/index.js'

export const REPORT_PRESETS = ['thisMonth', 'lastMonth', 'thisFY', 'custom']
export const METHOD_ORDER = ['cash', 'upi', 'card', 'bank', 'cheque', 'other']

const r2 = (value) => Math.round((Number(value) || 0) * 100) / 100
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0)

// Local date as YYYY-MM-DD, the same form saved in invoice, payment and
// credit note date fields.
export function toDateInput(value) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

// Date range for a preset. The financial year starts in April.
export function rangeForPreset(preset, today = new Date()) {
  const date = today instanceof Date ? today : new Date(today)
  const year = date.getFullYear()
  const month = date.getMonth()
  if (preset === 'lastMonth') {
    return {
      from: toDateInput(new Date(year, month - 1, 1)),
      to: toDateInput(new Date(year, month, 0)),
    }
  }
  if (preset === 'thisFY') {
    const startYear = month + 1 >= 4 ? year : year - 1
    return { from: `${startYear}-04-01`, to: `${startYear + 1}-03-31` }
  }
  return {
    from: toDateInput(new Date(year, month, 1)),
    to: toDateInput(new Date(year, month + 1, 0)),
  }
}

export function isValidDateText(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '').trim())
}

export function rangeIsValid(from, to) {
  return isValidDateText(from) && isValidDateText(to) && from <= to
}

export function inDateRange(dateText, from, to) {
  const value = String(dateText || '').trim()
  if (!value) return false
  if (from && value < from) return false
  if (to && value > to) return false
  return true
}

export function filterByDate(items, from, to) {
  return (Array.isArray(items) ? items : []).filter((item) => inDateRange(item && item.date, from, to))
}

export function summarizeRevenue({ invoices = [], payments = [], creditNotes = [] } = {}) {
  let invoiced = 0
  let totalGst = 0
  let discount = 0
  let paidOnInvoices = 0
  let balance = 0
  for (const invoice of invoices) {
    invoiced += num(invoice && invoice.grandTotal)
    totalGst += num(invoice && invoice.totalGst)
    discount += num(invoice && invoice.discount)
    paidOnInvoices += num(invoice && invoice.paidAmount)
    balance += num(invoice && invoice.balance)
  }
  let received = 0
  for (const payment of payments) received += num(payment && payment.amount)
  let credited = 0
  for (const credit of creditNotes) credited += num(credit && credit.amount)
  return {
    invoiceCount: invoices.length,
    invoiced: r2(invoiced),
    totalGst: r2(totalGst),
    discount: r2(discount),
    paidOnInvoices: r2(paidOnInvoices),
    paymentsCount: payments.length,
    received: r2(received),
    creditNoteCount: creditNotes.length,
    credited: r2(credited),
    balance: r2(balance),
  }
}

export function paymentMethodLabel(method) {
  const raw = String(method || '').trim()
  if (!raw) return ''
  const key = `invoices.payment.method.${raw}`
  const text = t(key)
  return text === key ? raw : text
}

export function summarizeByMethod(payments = [], methods = METHOD_ORDER) {
  const map = new Map()
  for (const payment of payments) {
    const method = String((payment && payment.method) || 'other')
    const row = map.get(method) || { method, count: 0, amount: 0 }
    row.count += 1
    row.amount = r2(row.amount + num(payment && payment.amount))
    map.set(method, row)
  }
  const order = Array.isArray(methods) ? methods : METHOD_ORDER
  return [...map.values()].sort((a, b) => {
    if (b.amount !== a.amount) return b.amount - a.amount
    const ai = order.indexOf(a.method)
    const bi = order.indexOf(b.method)
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi) || a.method.localeCompare(b.method)
  })
}

// Invoices with money still pending. Sorted by the highest balance first.
export function summarizeOutstanding(invoices = []) {
  const rows = (Array.isArray(invoices) ? invoices : [])
    .filter((invoice) => invoice && num(invoice.balance) > 0)
    .map((invoice) => ({
      id: invoice.id || '',
      invoiceNo: invoice.invoiceNo || '',
      customerName: invoice.customerName || '',
      vehicleRegNo: invoice.vehicleRegNo || '',
      date: invoice.date || '',
      grandTotal: r2(invoice.grandTotal),
      paidAmount: r2(invoice.paidAmount),
      balance: r2(invoice.balance),
      status: invoice.status || 'unpaid',
    }))
    .sort((a, b) => b.balance - a.balance || String(a.invoiceNo).localeCompare(String(b.invoiceNo)))
  const total = r2(rows.reduce((sum, row) => sum + row.balance, 0))
  return { count: rows.length, total, rows }
}

// Stock in hand from the parts list. Low-stock rule comes from parts.js.
export function summarizeStock(parts = []) {
  let purchaseValue = 0
  let sellingValue = 0
  let totalQty = 0
  const low = []
  for (const part of Array.isArray(parts) ? parts : []) {
    if (!part) continue
    const qty = num(part.qty)
    const minQty = num(part.minQty)
    const purchasePrice = num(part.purchasePrice)
    const sellingPrice = num(part.sellingPrice)
    totalQty += qty
    purchaseValue += qty * purchasePrice
    sellingValue += qty * sellingPrice
    if (isLowStock(part)) {
      low.push({
        id: part.id || '',
        name: part.name || '',
        qty,
        minQty,
        purchasePrice: r2(purchasePrice),
        sellingPrice: r2(sellingPrice),
      })
    }
  }
  low.sort((a, b) => a.qty - b.qty || a.name.localeCompare(b.name))
  return {
    partCount: Array.isArray(parts) ? parts.length : 0,
    totalQty,
    purchaseValue: r2(purchaseValue),
    sellingValue: r2(sellingValue),
    lowCount: low.length,
    low,
  }
}

// Build the full report from raw records. Paid, received and credited values
// are filtered to the date range. Outstanding uses all open invoices.
// When showCreditNotes is false, credit notes are left out of the report and
// its exported files, so the screen, PDF and Excel all show the same figures.
export function buildReport(
  { invoices = [], payments = [], creditNotes = [], outstanding = [], parts = [] } = {},
  { from = '', to = '' } = {},
  { showCreditNotes = true } = {},
) {
  const rangeInvoices = filterByDate(invoices, from, to)
  const rangePayments = filterByDate(payments, from, to)
  const rangeCredits = showCreditNotes !== false ? filterByDate(creditNotes, from, to) : []
  return {
    from,
    to,
    showCreditNotes: showCreditNotes !== false,
    revenue: summarizeRevenue({
      invoices: rangeInvoices,
      payments: rangePayments,
      creditNotes: rangeCredits,
    }),
    methods: summarizeByMethod(rangePayments),
    outstanding: summarizeOutstanding(outstanding),
    stock: summarizeStock(parts),
  }
}

// Count label with a singular form for one item.
export function countText(key, count, vars) {
  const n = Number(count) || 0
  const oneKey = `${key}One`
  return t(n === 1 ? oneKey : key, { count: n, ...(vars || {}) })
}

// Report as an Excel file with set column widths and plain numbers, so it opens
// neat and ready to filter or sum.
export function buildReportXlsx(report) {
  const data = report || {}
  const revenue = data.revenue || {}
  const methods = Array.isArray(data.methods) ? data.methods : []
  const outstanding = data.outstanding || { count: 0, total: 0, rows: [] }
  const stock = data.stock || { partCount: 0, lowCount: 0, low: [], purchaseValue: 0, sellingValue: 0 }
  const businessName = data.businessName || t('app.name')
  const S = XLSX_STYLES
  const cell = (v, s = S.default) => ({ v, s })
  const banner = (text, s = S.section) => ({ cells: [cell(text, s)], span: true })
  const headRow = (labels) => labels.map((label) => cell(label, S.header))
  const money = (value) => cell(Math.round((Number(value) || 0) * 100) / 100, S.money)
  const count = (value) => cell(Number(value) || 0, S.right)

  const rows = []
  rows.push(banner(`${businessName} - ${t('reports.csvTitle')}`, S.title))
  rows.push([cell(t('reports.period'), S.bold), cell(`${data.from} to ${data.to}`)])
  if (data.generatedAt) rows.push([cell(t('reports.generated'), S.bold), cell(data.generatedAt)])
  if (data.generatedBy) rows.push([cell(t('reports.generatedBy'), S.bold), cell(data.generatedBy)])
  rows.push([])

  rows.push(banner(t('reports.summary')))
  rows.push(headRow([t('reports.item'), `${t('reports.amount')} (${'\u20B9'})`, t('reports.count')]))
  rows.push([cell(t('reports.invoiced')), money(revenue.invoiced), count(revenue.invoiceCount)])
  rows.push([cell(t('reports.gst')), money(revenue.totalGst)])
  rows.push([cell(t('reports.discount')), money(revenue.discount)])
  rows.push([cell(t('reports.received')), money(revenue.received), count(revenue.paymentsCount)])
  if (data.showCreditNotes !== false) {
    rows.push([cell(t('reports.credited')), money(revenue.credited), count(revenue.creditNoteCount)])
  }
  rows.push([cell(t('reports.outstandingInPeriod')), money(revenue.balance)])
  rows.push([cell(t('reports.outstanding')), money(outstanding.total), count(outstanding.count)])
  rows.push([])

  rows.push(banner(t('reports.byMethod')))
  rows.push(headRow([t('reports.method'), t('reports.count'), t('reports.amount')]))
  if (methods.length === 0) rows.push([cell(t('reports.noPayments'))])
  for (const row of methods) {
    rows.push([cell(paymentMethodLabel(row.method)), count(row.count), money(row.amount)])
  }
  rows.push([])

  rows.push(banner(t('reports.outstandingTitle')))
  rows.push(headRow([
    t('reports.invoiceNo'),
    t('reports.date'),
    t('reports.customer'),
    t('reports.vehicle'),
    t('reports.total'),
    t('reports.paid'),
    t('reports.balance'),
  ]))
  if (outstanding.rows.length === 0) rows.push([cell(t('reports.outstandingEmpty'))])
  for (const row of outstanding.rows) {
    rows.push([
      cell(row.invoiceNo),
      cell(row.date),
      cell(row.customerName, S.wrap),
      cell(row.vehicleRegNo),
      money(row.grandTotal),
      money(row.paidAmount),
      money(row.balance),
    ])
  }
  if (outstanding.rows.length > 0) {
    rows.push([
      cell(`Total due (${countText('reports.invoiceCount', outstanding.count)})`, S.bold),
      cell(''),
      cell(''),
      cell(''),
      cell(''),
      cell(''),
      money(outstanding.total),
    ])
  }
  rows.push([])

  rows.push(banner(t('reports.stockTitle')))
  rows.push(headRow([t('reports.item'), t('reports.value')]))
  rows.push([cell(t('reports.parts')), count(stock.partCount)])
  rows.push([cell(t('reports.lowStock')), count(stock.lowCount)])
  rows.push([cell(t('reports.stockCost')), money(stock.purchaseValue)])
  rows.push([cell(t('reports.stockSelling')), money(stock.sellingValue)])
  rows.push([])

  rows.push(banner(t('reports.lowStock')))
  rows.push(headRow([t('reports.part'), t('reports.qty'), t('reports.minQty'), t('reports.price')]))
  if (stock.low.length === 0) rows.push([cell(t('reports.lowStockEmpty'))])
  for (const part of stock.low) {
    rows.push([cell(part.name), count(part.qty), count(part.minQty), money(part.sellingPrice)])
  }

  return buildXlsx({
    sheetName: t('reports.pdfTitle'),
    cols: [42, 16, 26, 16, 15, 15, 15],
    rows,
  })
}

export function reportFilename(from, to, ext) {
  const clean = (value, fallback) => String(value || '').replace(/[^0-9A-Za-z-]/g, '') || fallback
  return `jms-report-${clean(from, 'start')}-to-${clean(to, 'end')}.${ext}`
}

// Amount text with the rupee symbol, used on the report PDF. The PDF font has
// the rupee glyph, the same as on the invoice and receipt PDFs.
export function reportAmountText(value) {
  return `\u20B9 ${formatIndianNumber(Number(value) || 0, 2)}`
}
