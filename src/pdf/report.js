// Report PDF (Phase 10). Same paper header as the other documents, then
// summary, payments by method, outstanding invoices and stock in hand.

import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { drawHeader, loadFont, strong } from './estimate.js'
import { formatDate } from '../utils/format.js'
import { paymentMethodLabel, reportAmountText } from '../utils/reports.js'
import { t } from '../i18n/index.js'

const PAGE_W = 210
const PAGE_H = 297
const M = 12
const CONTENT_W = PAGE_W - 2 * M
const FOOTER_LINE_Y = 283
const FOOTER_TEXT_Y = 287
const SAFE_BOTTOM = 272

const NAVY = [17, 39, 90]
const SLATE = [51, 65, 85]
const MUTED = [100, 116, 139]
const LINE = [203, 213, 225]

const rupee = '\u20B9'

const TABLE_STYLES = {
  fontSize: 8.6,
  cellPadding: { top: 1.4, right: 1.8, bottom: 1.4, left: 1.8 },
  lineColor: [226, 232, 240],
  lineWidth: 0.15,
  textColor: SLATE,
  valign: 'middle',
}

const HEAD_STYLES = {
  fillColor: NAVY,
  textColor: [255, 255, 255],
  fontStyle: 'normal',
  fontSize: 8.6,
}

function textOrDash(value) {
  const text = String(value == null ? '' : value).trim()
  return text || '\u2014'
}

function emptyRow(text, colspan) {
  return [{ content: text, colSpan: colspan, styles: { textColor: MUTED, halign: 'center' } }]
}

export async function generateReportPdf(report, settings) {
  const data = report || {}
  const revenue = data.revenue || {}
  const methods = Array.isArray(data.methods) ? data.methods : []
  const outstanding = data.outstanding || { count: 0, total: 0, rows: [] }
  const stock = data.stock || { partCount: 0, lowCount: 0, low: [], purchaseValue: 0, sellingValue: 0 }
  const businessName = (settings && settings.profile && settings.profile.businessName) || t('app.name')

  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const font = await loadFont(doc)

  const header = await drawHeader(doc, settings, 'other')
  let y = header.bottomY

  // Title bar.
  doc.setFillColor(...NAVY)
  doc.roundedRect(M, y, CONTENT_W, 16, 2, 2, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont(font, 'normal')
  doc.setFontSize(15)
  strong(doc, t('reports.pdfTitle'), M + 5, y + 10.6)

  doc.setDrawColor(120, 145, 200)
  doc.setLineWidth(0.4)
  doc.line(M + 112, y + 4, M + 112, y + 15)
  const labels = [
    [t('reports.from'), formatDate(data.from) || textOrDash(data.from)],
    [t('reports.to'), formatDate(data.to) || textOrDash(data.to)],
    [t('reports.generated'), data.generatedAt || '\u2014'],
  ]
  let ly = y + 6.4
  doc.setFontSize(8)
  labels.forEach(([label, value]) => {
    doc.setTextColor(190, 208, 240)
    doc.text(label, M + 116, ly)
    doc.setTextColor(255, 255, 255)
    doc.text(String(value), M + 140, ly)
    ly += 4.4
  })
  doc.setTextColor(0, 0, 0)
  y += 22

  const ensureSpace = (needed) => {
    if (y + needed > SAFE_BOTTOM) {
      doc.addPage()
      y = 20
    }
  }

  const sectionTitle = (text) => {
    ensureSpace(16)
    doc.setFont(font, 'bold')
    doc.setFontSize(10.5)
    doc.setTextColor(...NAVY)
    doc.text(text, M, y + 3)
    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.3)
    doc.line(M, y + 5, M + CONTENT_W, y + 5)
    doc.setFont(font, 'normal')
    doc.setTextColor(0, 0, 0)
    y += 8
  }

  const table = (head, body, columnStyles) => {
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, bottom: 18 },
      tableWidth: CONTENT_W,
      theme: 'grid',
      head: [head],
      body,
      styles: { ...TABLE_STYLES, font },
      headStyles: { ...HEAD_STYLES, font },
      columnStyles: columnStyles || {},
      rowPageBreak: 'avoid',
    })
    y = doc.lastAutoTable.finalY + 6
  }

  const right = { halign: 'right' }

  // Summary.
  sectionTitle(t('reports.summary'))
  table(
    [t('reports.item'), t('reports.value')],
    [
      [t('reports.invoiced'), `${reportAmountText(revenue.invoiced)}  (${t('reports.invoiceCount', { count: revenue.invoiceCount || 0 })})`],
      [t('reports.gst'), reportAmountText(revenue.totalGst)],
      [t('reports.discount'), reportAmountText(revenue.discount)],
      [t('reports.received'), `${reportAmountText(revenue.received)}  (${t('reports.paymentCount', { count: revenue.paymentsCount || 0 })})`],
      [t('reports.credited'), `${reportAmountText(revenue.credited)}  (${t('reports.creditNoteCount', { count: revenue.creditNoteCount || 0 })})`],
      [t('reports.outstandingInPeriod'), reportAmountText(revenue.balance)],
      [t('reports.outstanding'), `${reportAmountText(outstanding.total)}  (${t('reports.invoiceCount', { count: outstanding.count || 0 })})`],
    ],
    { 0: { cellWidth: 110 }, 1: right },
  )

  // Payments by method.
  sectionTitle(t('reports.byMethod'))
  table(
    [t('reports.method'), t('reports.count'), t('reports.amount')],
    methods.length === 0
      ? [emptyRow(t('reports.noPayments'), 3)]
      : methods.map((row) => [paymentMethodLabel(row.method), String(row.count), reportAmountText(row.amount)]),
    { 0: { cellWidth: 100 }, 1: right, 2: right },
  )

  // Outstanding invoices.
  sectionTitle(t('reports.outstandingTitle'))
  const outstandingBody = outstanding.rows.length === 0
    ? [emptyRow(t('reports.outstandingEmpty'), 7)]
    : outstanding.rows.map((row) => [
      textOrDash(row.invoiceNo),
      formatDate(row.date) || textOrDash(row.date),
      textOrDash(row.customerName),
      textOrDash(row.vehicleRegNo),
      reportAmountText(row.grandTotal),
      reportAmountText(row.paidAmount),
      reportAmountText(row.balance),
    ])
  table(
    [
      t('reports.invoiceNo'),
      t('reports.date'),
      t('reports.customer'),
      t('reports.vehicle'),
      t('reports.total'),
      t('reports.paid'),
      t('reports.balance'),
    ],
    outstandingBody,
    {
      0: { cellWidth: 27 },
      1: { cellWidth: 18 },
      3: { cellWidth: 21 },
      4: right,
      5: right,
      6: right,
    },
  )
  if (outstanding.count > 0) {
    ensureSpace(8)
    doc.setFont(font, 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...MUTED)
    doc.text(t('reports.outstandingTotal', { count: outstanding.count, total: reportAmountText(outstanding.total) }), M, y)
    doc.setTextColor(0, 0, 0)
    y += 6
  }

  // Stock in hand.
  sectionTitle(t('reports.stockTitle'))
  table(
    [t('reports.item'), t('reports.value')],
    [
      [t('reports.parts'), String(stock.partCount || 0)],
      [t('reports.lowStock'), String(stock.lowCount || 0)],
      [t('reports.stockCost'), reportAmountText(stock.purchaseValue)],
      [t('reports.stockSelling'), reportAmountText(stock.sellingValue)],
    ],
    { 0: { cellWidth: 110 }, 1: right },
  )

  sectionTitle(t('reports.lowStock'))
  table(
    [t('reports.part'), t('reports.qty'), t('reports.minQty'), t('reports.price')],
    stock.low.length === 0
      ? [emptyRow(t('reports.lowStockEmpty'), 4)]
      : stock.low.map((part) => [
        textOrDash(part.name),
        String(part.qty),
        String(part.minQty),
        `${rupee} ${Number(part.sellingPrice || 0).toFixed(2)}`,
      ]),
    { 0: { cellWidth: 110 }, 1: right, 2: right, 3: right },
  )

  // Footer on every page.
  const total = doc.getNumberOfPages()
  for (let i = 1; i <= total; i += 1) {
    doc.setPage(i)
    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.3)
    doc.line(M, FOOTER_LINE_Y, PAGE_W - M, FOOTER_LINE_Y)
    doc.setFont(font, 'normal')
    doc.setFontSize(7.6)
    doc.setTextColor(...MUTED)
    const leftText = `${businessName}  \u00b7  ${t('nav.reports')}  \u00b7  ${data.from || ''} to ${data.to || ''}`
    doc.text(leftText, M, FOOTER_TEXT_Y)
    doc.text(`Page ${i} of ${total}`, PAGE_W - M, FOOTER_TEXT_Y, { align: 'right' })
    if (data.generatedAt) {
      doc.text(String(data.generatedAt), PAGE_W / 2, FOOTER_TEXT_Y, { align: 'center' })
    }
    doc.setTextColor(0, 0, 0)
  }

  return doc.output('blob')
}
