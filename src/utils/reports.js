// Report helpers: date ranges, summaries, Excel export. Pure functions, unit-tested.
// All figures come from saved invoices, payments and credit notes.

import { formatIndianNumber } from './format.js'
import { invoiceStatusLabel, invoiceTaxRows } from './invoices.js'
import { buildXlsx, XLSX_STYLES } from './xlsx.js'
import { t } from '../i18n/index.js'

export const REPORT_PRESETS = ['thisMonth', 'lastMonth', 'thisFY', 'custom']
export const METHOD_ORDER = ['cash', 'upi', 'card', 'bank', 'cheque', 'other']
export const REPORT_BILL_TYPES = ['', 'gst', 'non_gst']
export const REPORT_PAYMENT_STATUSES = ['', 'unpaid', 'partial', 'paid']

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

// GST summary from saved invoices: one row per GST rate, split into CGST,
// SGST and IGST. Old invoices without a tax treatment show in the GST column.
export function summarizeTax(invoices = []) {
  const map = new Map()
  for (const invoice of Array.isArray(invoices) ? invoices : []) {
    if (!invoice) continue
    const treatment =
      invoice.taxTreatment === 'igst'
        ? 'igst'
        : invoice.taxTreatment === 'cgst_sgst'
          ? 'cgst_sgst'
          : 'gst'
    const rates = Array.isArray(invoice.gstByRate) ? invoice.gstByRate : []
    for (const rate of rates) {
      if (!rate) continue
      const percent = Number(rate.percent) || 0
      const amount = r2(rate.amount)
      if (!amount) continue
      const entry = map.get(percent) || { percent, cgst: 0, sgst: 0, igst: 0, gst: 0, total: 0 }
      if (treatment === 'igst') {
        entry.igst = r2(entry.igst + amount)
      } else if (treatment === 'cgst_sgst') {
        const half = r2(amount / 2)
        entry.cgst = r2(entry.cgst + half)
        entry.sgst = r2(entry.sgst + (amount - half))
      } else {
        entry.gst = r2(entry.gst + amount)
      }
      entry.total = r2(entry.total + amount)
      map.set(percent, entry)
    }
  }
  const rows = [...map.values()].sort((a, b) => a.percent - b.percent)
  const totals = { cgst: 0, sgst: 0, igst: 0, gst: 0, total: 0 }
  for (const row of rows) {
    totals.cgst = r2(totals.cgst + row.cgst)
    totals.sgst = r2(totals.sgst + row.sgst)
    totals.igst = r2(totals.igst + row.igst)
    totals.gst = r2(totals.gst + row.gst)
    totals.total = r2(totals.total + row.total)
  }
  return { rows, totals }
}

// One detail row per invoice for the auditor Excel file. Taxable value is the
// total minus GST and round-off, so it matches the saved invoice.
export function summarizeInvoiceDetails(invoices = [], gstinById = {}) {
  const rows = (Array.isArray(invoices) ? invoices : []).filter(Boolean).map((invoice) => {
    const taxRows = invoiceTaxRows(invoice.gstByRate, invoice.taxTreatment)
    const tax = { cgst: 0, sgst: 0, igst: 0, gst: 0 }
    for (const row of taxRows) {
      if (row && Object.prototype.hasOwnProperty.call(tax, row.kind)) {
        tax[row.kind] = r2(tax[row.kind] + (Number(row.amount) || 0))
      }
    }
    const rates = (Array.isArray(invoice.gstByRate) ? invoice.gstByRate : [])
      .map((rate) => Number(rate && rate.percent))
      .filter((percent) => Number.isFinite(percent) && percent > 0)
    const rateText = [...new Set(rates)]
      .sort((a, b) => a - b)
      .map((percent) => `${percent}%`)
      .join(', ')
    const grandTotal = r2(invoice.grandTotal)
    const totalGst = r2(invoice.totalGst)
    const roundOff = r2(invoice.roundOff)
    const customerId = String(invoice.customerId || '')
    const gstin = String(
      invoice.customerGstin || (gstinById && gstinById[customerId]) || '',
    )
      .trim()
      .toUpperCase()
    return {
      id: invoice.id || '',
      invoiceNo: invoice.invoiceNo || '',
      date: invoice.date || '',
      customerName: invoice.customerName || '',
      gstin,
      vehicleRegNo: invoice.vehicleRegNo || '',
      billType: invoice.billType === 'non_gst' ? 'non_gst' : 'gst',
      taxable: r2(grandTotal - totalGst - roundOff),
      rateText,
      cgst: tax.cgst,
      sgst: tax.sgst,
      igst: tax.igst,
      gst: tax.gst,
      roundOff,
      grandTotal,
      paidAmount: r2(invoice.paidAmount),
      balance: r2(invoice.balance),
      status: invoice.status || 'unpaid',
    }
  })
  return rows.sort(
    (a, b) =>
      String(a.date).localeCompare(String(b.date)) ||
      String(a.invoiceNo).localeCompare(String(b.invoiceNo)),
  )
}

// Credit notes in the period, for the Excel file.
export function summarizeCreditNoteList(creditNotes = []) {
  return (Array.isArray(creditNotes) ? creditNotes : [])
    .filter(Boolean)
    .map((note) => ({
      id: note.id || '',
      creditNoteNo: note.creditNoteNo || '',
      date: note.date || '',
      invoiceNo: note.invoiceNo || '',
      customerName: note.customerName || '',
      amount: r2(note.amount),
      reason: note.reason || '',
    }))
    .sort(
      (a, b) =>
        String(a.date).localeCompare(String(b.date)) ||
        String(a.creditNoteNo).localeCompare(String(b.creditNoteNo)),
    )
}

// Category subtotals across the filtered invoices, in the shared billing order.
export function summarizeCategories(invoices = []) {
  const order = ['spares', 'labour', 'machineries', 'tinkering', 'painting']
  const field = {
    spares: 'sparesSubtotal',
    labour: 'labourSubtotal',
    machineries: 'machineriesSubtotal',
    tinkering: 'tinkeringSubtotal',
    painting: 'paintingSubtotal',
  }
  const totals = {}
  for (const category of order) totals[category] = 0
  for (const invoice of Array.isArray(invoices) ? invoices : []) {
    for (const category of order) {
      totals[category] += num(invoice && invoice[field[category]])
    }
  }
  return order.map((category) => ({ category, amount: r2(totals[category]) }))
}

export function billTypeLabel(type) {
  const key = `reports.billType.${type === 'non_gst' ? 'non_gst' : 'gst'}`
  const text = t(key)
  return text === key ? type : text
}

// GST and non-GST bills counted and summed separately. An invoice without a
// billType is a GST bill (old records and the current default).
export function summarizeBillTypes(invoices = []) {
  const rows = {
    gst: { billType: 'gst', count: 0, invoiced: 0, totalGst: 0 },
    non_gst: { billType: 'non_gst', count: 0, invoiced: 0, totalGst: 0 },
  }
  for (const invoice of Array.isArray(invoices) ? invoices : []) {
    if (!invoice) continue
    const row = rows[invoice.billType === 'non_gst' ? 'non_gst' : 'gst']
    row.count += 1
    row.invoiced = r2(row.invoiced + num(invoice.grandTotal))
    row.totalGst = r2(row.totalGst + num(invoice.totalGst))
  }
  return [rows.gst, rows.non_gst]
}

// Report filters for bill type (GST / non-GST) and payment status.
export function normalizeReportFilters({ billType = '', status = '' } = {}) {
  return {
    billType: REPORT_BILL_TYPES.includes(billType) ? billType : '',
    status: REPORT_PAYMENT_STATUSES.includes(status) ? status : '',
  }
}

// Saved invoice status, with a fallback for old invoices that have no status.
export function invoiceReportStatus(invoice) {
  const saved = String((invoice && invoice.status) || '').trim()
  if (saved && REPORT_PAYMENT_STATUSES.includes(saved)) return saved
  const balance = num(invoice && invoice.balance)
  const paid = num(invoice && invoice.paidAmount)
  if (balance <= 0) return 'paid'
  if (paid > 0) return 'partial'
  return 'unpaid'
}

// Keep only invoices that match the chosen bill type and payment status.
export function filterInvoicesForReport(invoices = [], filters = {}) {
  const { billType, status } = normalizeReportFilters(filters)
  return (Array.isArray(invoices) ? invoices : []).filter((invoice) => {
    if (!invoice) return false
    const type = invoice.billType === 'non_gst' ? 'non_gst' : 'gst'
    if (billType && type !== billType) return false
    if (status && invoiceReportStatus(invoice) !== status) return false
    return true
  })
}

// Labels shown in the report screen, PDF and Excel for the active filters.
export function reportFilterLabels(billType = '', status = '') {
  const filters = normalizeReportFilters({ billType, status })
  return {
    billType: filters.billType ? billTypeLabel(filters.billType) : t('reports.filter.allBills'),
    status: filters.status ? invoiceStatusLabel(filters.status) : t('reports.filter.allStatuses'),
  }
}

// Build the full report from raw records. Paid, received and credited values
// are filtered to the date range. Outstanding uses all open invoices.
// When showCreditNotes is false, credit notes are left out of the report and
// its exported files, so the screen, PDF and Excel all show the same figures.
export function buildReport(
  { invoices = [], payments = [], creditNotes = [], outstanding = [], customers = [] } = {},
  { from = '', to = '' } = {},
  { showCreditNotes = true, billType = '', status = '' } = {},
) {
  const filters = normalizeReportFilters({ billType, status })
  const rangeInvoices = filterByDate(invoices, from, to)
  const filteredInvoices = filterInvoicesForReport(rangeInvoices, filters)
  const rangePayments = filterByDate(payments, from, to)
  const rangeCredits = showCreditNotes !== false ? filterByDate(creditNotes, from, to) : []
  const gstinById = {}
  for (const customer of Array.isArray(customers) ? customers : []) {
    if (customer && customer.id) gstinById[customer.id] = customer.gstin || ''
  }
  return {
    from,
    to,
    billType: filters.billType,
    status: filters.status,
    showCreditNotes: showCreditNotes !== false,
    revenue: summarizeRevenue({
      invoices: filteredInvoices,
      payments: rangePayments,
      creditNotes: rangeCredits,
    }),
    invoiceDetails: summarizeInvoiceDetails(filteredInvoices, gstinById),
    billTypes: summarizeBillTypes(filteredInvoices),
    categories: summarizeCategories(filteredInvoices),
    tax: summarizeTax(filteredInvoices),
    creditNoteList: showCreditNotes !== false ? summarizeCreditNoteList(rangeCredits) : [],
    methods: summarizeByMethod(rangePayments),
    outstanding: summarizeOutstanding(outstanding),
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
  const filterLabels = reportFilterLabels(data.billType, data.status)
  rows.push([cell(t('reports.billType'), S.bold), cell(filterLabels.billType)])
  rows.push([cell(t('reports.paymentStatus'), S.bold), cell(filterLabels.status)])
  rows.push({ cells: [cell(t('reports.auditorNote'), S.wrap)], span: true })
  rows.push({ cells: [cell(t('reports.filterNote'), S.wrap)], span: true })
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

  const billTypes = Array.isArray(data.billTypes) ? data.billTypes : []
  if (billTypes.length > 0) {
    rows.push(headRow([
      t('reports.billType'),
      t('reports.count'),
      `${t('reports.invoiced')} (\u20B9)`,
      `${t('reports.gst')} (\u20B9)`,
    ]))
    for (const row of billTypes) {
      rows.push([
        cell(billTypeLabel(row.billType)),
        count(row.count),
        money(row.invoiced),
        money(row.totalGst),
      ])
    }
    rows.push([])
  }

  const categories = (Array.isArray(data.categories) ? data.categories : []).filter((row) => row && row.amount !== 0)
  if (categories.length > 0) {
    rows.push(banner(t('reports.categories')))
    rows.push(headRow([t('reports.category'), `${t('reports.amount')} (\u20B9)`]))
    for (const row of categories) {
      rows.push([cell(t(`settings.services.categoryValue.${row.category}`)), money(row.amount)])
    }
    rows.push([])
  }

  const invoiceDetails = Array.isArray(data.invoiceDetails) ? data.invoiceDetails : []
  rows.push(banner(t('reports.invoiceDetails')))
  rows.push(headRow([
    t('reports.invoiceNo'),
    t('reports.date'),
    t('reports.customer'),
    t('reports.gstin'),
    t('reports.vehicle'),
    t('reports.billType'),
    t('reports.taxable'),
    t('reports.rate'),
    t('reports.cgst'),
    t('reports.sgst'),
    t('reports.igst'),
    t('reports.gstShort'),
    t('reports.roundOff'),
    t('reports.total'),
    t('reports.paid'),
    t('reports.balance'),
    t('reports.paymentStatus'),
  ]))
  if (invoiceDetails.length === 0) rows.push([cell(t('reports.noInvoiceDetails'))])
  for (const row of invoiceDetails) {
    rows.push([
      cell(row.invoiceNo),
      cell(row.date),
      cell(row.customerName, S.wrap),
      cell(row.gstin),
      cell(row.vehicleRegNo),
      cell(billTypeLabel(row.billType)),
      money(row.taxable),
      cell(row.rateText),
      money(row.cgst),
      money(row.sgst),
      money(row.igst),
      money(row.gst),
      money(row.roundOff),
      money(row.grandTotal),
      money(row.paidAmount),
      money(row.balance),
      cell(invoiceStatusLabel(row.status)),
    ])
  }
  rows.push([])

  const tax = data.tax || { rows: [], totals: { cgst: 0, sgst: 0, igst: 0, gst: 0, total: 0 } }
  const taxRows = Array.isArray(tax.rows) ? tax.rows : []
  const taxTotals = tax.totals || { cgst: 0, sgst: 0, igst: 0, gst: 0, total: 0 }
  rows.push(banner(t('reports.taxSummary')))
  rows.push(headRow([
    t('reports.rate'),
    t('reports.cgst'),
    t('reports.sgst'),
    t('reports.igst'),
    t('reports.gstShort'),
    t('reports.total'),
  ]))
  if (taxRows.length === 0) rows.push([cell(t('reports.taxSummaryEmpty'))])
  for (const row of taxRows) {
    rows.push([
      cell(`${row.percent}%`),
      money(row.cgst),
      money(row.sgst),
      money(row.igst),
      money(row.gst),
      money(row.total),
    ])
  }
  if (taxRows.length > 0) {
    rows.push([
      cell(t('reports.total'), S.bold),
      money(taxTotals.cgst),
      money(taxTotals.sgst),
      money(taxTotals.igst),
      money(taxTotals.gst),
      money(taxTotals.total),
    ])
  }
  rows.push([])

  if (data.showCreditNotes !== false) {
    const creditNoteList = Array.isArray(data.creditNoteList) ? data.creditNoteList : []
    rows.push(banner(t('reports.credited')))
    rows.push(headRow([
      t('reports.creditNoteNo'),
      t('reports.date'),
      t('reports.invoiceNo'),
      t('reports.customer'),
      t('reports.amount'),
      t('reports.reason'),
    ]))
    if (creditNoteList.length === 0) rows.push([cell(t('reports.noCreditNotes'))])
    for (const note of creditNoteList) {
      rows.push([
        cell(note.creditNoteNo),
        cell(note.date),
        cell(note.invoiceNo),
        cell(note.customerName, S.wrap),
        money(note.amount),
        cell(note.reason, S.wrap),
      ])
    }
    rows.push([])
  }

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

  return buildXlsx({
    sheetName: t('reports.pdfTitle'),
    cols: [18, 12, 26, 20, 16, 13, 14, 12, 11, 11, 11, 11, 11, 14, 14, 14, 13],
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

// Indian financial year helpers. The Indian financial year runs from April to
// March. January 2027 belongs to FY 2026-27.
export function indianFinancialYearStart(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return new Date().getFullYear()
  return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1
}

export function indianFinancialYearLabel(start) {
  const s = Number(start)
  return `${s}-${String(s + 1).slice(-2)}`
}

export function gstMonthRange(fyStart, month) {
  const start = Number(fyStart)
  const m = Number(month)
  const calendarYear = m >= 4 ? start : start + 1
  const mm = String(m).padStart(2, '0')
  const lastDay = new Date(calendarYear, m, 0).getDate()
  const from = `${calendarYear}-${mm}-01`
  const to = `${calendarYear}-${mm}-${String(lastDay).padStart(2, '0')}`
  return { from, to }
}

export function financialYearStartsFromInvoices(invoices, now = new Date()) {
  const set = new Set()
  set.add(indianFinancialYearStart(now))
  for (const inv of Array.isArray(invoices) ? invoices : []) {
    if (!inv || inv.billType !== 'gst') continue
    const text = String(inv.date || '').trim()
    const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (!match) continue
    const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    if (Number.isNaN(d.getTime())) continue
    set.add(indianFinancialYearStart(d))
  }
  return Array.from(set).sort((a, b) => b - a)
}

export function gstInvoicesInPeriod(invoices, from, to) {
  return (Array.isArray(invoices) ? invoices : []).filter((inv) => {
    if (!inv || inv.billType !== 'gst') return false
    return inDateRange(inv.date, from, to)
  })
}

// Aliases for compatibility with other callers and tests.
export const currentIndianFinancialYear = indianFinancialYearStart
export const getIndianFinancialYear = indianFinancialYearStart
export const financialYearForDate = indianFinancialYearStart
export const buildGstMonthRange = gstMonthRange
export const gstDateRangeForMonth = gstMonthRange
