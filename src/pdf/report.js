// Report PDF (Phase 10). Same layout as the invoice and receipt PDFs: paper
// header, navy title band, tables with navy heads, bottom contact bar and
// footer. Bodies: summary, payments by method, outstanding invoices, stock.

import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  drawHeader,
  loadFont,
  strong,
  fitOneLine,
  drawDocIcon,
  drawPhoneIcon,
  drawPin,
} from './estimate.js'
import { formatDate, formatIndianNumber } from '../utils/format.js'
import { billTypeLabel, countText, paymentMethodLabel, reportAmountText, reportFilterLabels } from '../utils/reports.js'
import { t } from '../i18n/index.js'

const PAGE_W = 210
const PAGE_H = 297
const M = 12
const CONTENT_W = PAGE_W - 2 * M

const CONTACT_H = 14
const CONTACT_Y = 265
const FOOTER_LINE_Y = 283
const FOOTER_TEXT_Y = 287
const SAFE_BOTTOM = CONTACT_Y - 4
const BOTTOM_MARGIN = PAGE_H - SAFE_BOTTOM
// Room a section title needs with its table head and at least one row.
const SECTION_RESERVE = 28

const NAVY = [17, 39, 90]
const SLATE = [51, 65, 85]
const MUTED = [100, 116, 139]
const LINE = [203, 213, 225]
const PALE_ROW = [241, 245, 249]
const STRIPE_ROW = [248, 250, 252]

const rupee = '\u20B9'

const TABLE_STYLES = {
  fontSize: 8.6,
  cellPadding: { top: 1.6, right: 1.5, bottom: 1.6, left: 1.5 },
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

function headRight(text) {
  return { content: text, styles: { halign: 'right' } }
}

// Right-aligned value cell with navy text so the figures stand out.
function valueCell(text, extra) {
  return { content: text, styles: { halign: 'right', textColor: NAVY, ...(extra || {}) } }
}

// Same slim header as the invoice PDF, used on every page after the first.
function drawSlimHeader(doc, font, businessName, lineText) {
  doc.setFillColor(...NAVY)
  doc.rect(0, 0, PAGE_W, 14, 'F')
  doc.setFont(font, 'normal')
  doc.setFontSize(9)
  doc.setTextColor(255, 255, 255)
  strong(doc, businessName, M, 9)
  doc.setFontSize(8)
  doc.text(fitOneLine(doc, lineText, 90), PAGE_W - M, 9, { align: 'right' })
  doc.setTextColor(0, 0, 0)
  return 20
}

// Navy title band: document icon, title, then the date labels on the right.
// The band grows with the rows so the last row never touches the edge.
function drawTitleBar(doc, font, y, title, labels) {
  const bandH = Math.max(16, 6.8 + labels.length * 4.4)
  doc.setFillColor(...NAVY)
  doc.roundedRect(M, y, CONTENT_W, bandH, 2, 2, 'F')

  drawDocIcon(doc, M + 5, y + bandH / 2 - 3)
  doc.setTextColor(255, 255, 255)
  doc.setFont(font, 'normal')
  doc.setFontSize(16.5)
  strong(doc, title, M + 15, y + bandH / 2 + 2.6)

  doc.setDrawColor(120, 145, 200)
  doc.setLineWidth(0.4)
  doc.line(M + 112, y + 4, M + 112, y + bandH - 4)

  const rowStep = 4.4
  let ly = y + bandH / 2 - ((labels.length - 1) * rowStep) / 2 + 1.1
  doc.setFontSize(8.2)
  labels.forEach(([label, value]) => {
    doc.setTextColor(190, 208, 240)
    doc.text(label, M + 117, ly)
    doc.setTextColor(255, 255, 255)
    doc.text(fitOneLine(doc, String(value), 40), M + 147, ly)
    ly += rowStep
  })
  doc.setTextColor(0, 0, 0)
  return y + bandH + 3
}

// Navy contact bar above the footer, the same as on the invoice and receipt.
function drawContactBar(doc, font, businessName, profile) {
  doc.setFillColor(...NAVY)
  doc.rect(0, CONTACT_Y, PAGE_W, CONTACT_H, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont(font, 'normal')
  doc.setFontSize(8.6)
  let x = M
  if (profile.phone) {
    drawPhoneIcon(doc, x + 1.5, CONTACT_Y + 8.4)
    doc.text(String(profile.phone), x + 4.5, CONTACT_Y + 8.6)
    x += 4.5 + doc.getTextWidth(String(profile.phone)) + 7
  }
  if (profile.address) {
    drawPin(doc, x + 1.5, CONTACT_Y + 8.4)
    doc.text(fitOneLine(doc, profile.address, 92), x + 4.5, CONTACT_Y + 8.6)
  }
  strong(doc, businessName.toUpperCase(), PAGE_W - M, CONTACT_Y + 8.6, { align: 'right' })
}

export async function generateReportPdf(report, settings) {
  const data = report || {}
  const revenue = data.revenue || {}
  const methods = Array.isArray(data.methods) ? data.methods : []
  const billTypes = Array.isArray(data.billTypes) ? data.billTypes : []
  const outstanding = data.outstanding || { count: 0, total: 0, rows: [] }
  const stock = data.stock || { partCount: 0, lowCount: 0, low: [], purchaseValue: 0, sellingValue: 0 }
  const profile = (settings && settings.profile) || {}
  const businessName = profile.businessName || t('app.name')

  const fromText = formatDate(data.from) || textOrDash(data.from)
  const toText = formatDate(data.to) || textOrDash(data.to)
  const lineText = [t('nav.reports'), `${fromText} to ${toText}`].join('  \u00b7  ')

  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const font = await loadFont(doc)

  const header = await drawHeader(doc, settings, 'invoice')
  let y = header.bottomY

  const filterLabels = reportFilterLabels(data.billType, data.status)
  const labelRows = [
    [t('reports.from'), fromText],
    [t('reports.to'), toText],
    [t('reports.generated'), data.generatedAt || '\u2014'],
  ]
  if (data.billType) labelRows.push([t('reports.billType'), filterLabels.billType])
  if (data.status) labelRows.push([t('reports.paymentStatus'), filterLabels.status])
  y = drawTitleBar(doc, font, y, t('reports.pdfTitle'), labelRows) + 1

  // Clear note so the file is not treated as a GST return or filing. With a
  // bill type or status filter, also say which figures cover the full period.
  doc.setFont(font, 'normal')
  doc.setFontSize(7.4)
  doc.setTextColor(...MUTED)
  let noteY = y + 2.2
  const drawNote = (text) => {
    const lines = doc.splitTextToSize(text, CONTENT_W)
    doc.text(lines, M, noteY)
    noteY += lines.length * 3.4
  }
  drawNote(t('reports.auditorNote'))
  if (data.billType || data.status) drawNote(t('reports.filterNote'))
  doc.setTextColor(0, 0, 0)
  y = noteY + 2

  const ensureSpace = (needed) => {
    if (y + needed > SAFE_BOTTOM) {
      doc.addPage()
      y = drawSlimHeader(doc, font, businessName, lineText)
    }
  }

  const sectionTitle = (text) => {
    ensureSpace(SECTION_RESERVE)
    doc.setFont(font, 'normal')
    doc.setFontSize(10.5)
    doc.setTextColor(...NAVY)
    strong(doc, text, M, y + 3)
    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.3)
    doc.line(M, y + 5, M + CONTENT_W, y + 5)
    doc.setTextColor(0, 0, 0)
    y += 7
  }

  const table = (head, body, columnStyles) => {
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, top: 20, bottom: BOTTOM_MARGIN },
      tableWidth: CONTENT_W,
      theme: 'grid',
      head: [head],
      body,
      styles: { ...TABLE_STYLES, font },
      headStyles: { ...HEAD_STYLES, font },
      alternateRowStyles: { fillColor: STRIPE_ROW },
      columnStyles: columnStyles || {},
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      willDrawPage: (page) => {
        if (page.pageNumber > 1) drawSlimHeader(doc, font, businessName, lineText)
      },
    })
    y = doc.lastAutoTable.finalY + 4.5
  }

  const right = { halign: 'right' }

  // Short tables stay on one page with their title. Long lists (outstanding
  // invoices) can flow to the next page with the table head repeated.
  const section = (title, head, body, columnStyles) => {
    const rows = Math.max(1, body.length)
    const estimate = 6 + 8 + rows * 6.4 + 5
    ensureSpace(estimate <= 150 ? estimate : SECTION_RESERVE)
    sectionTitle(title)
    table(head, body, columnStyles)
  }

  // Summary.
  section(
    t('reports.summary'),
    [t('reports.item'), headRight(t('reports.value'))],
    [
      [t('reports.invoiced'), valueCell(`${reportAmountText(revenue.invoiced)}  (${countText('reports.invoiceCount', revenue.invoiceCount || 0)})`)],
      [t('reports.gst'), valueCell(reportAmountText(revenue.totalGst))],
      ...billTypes.map((row) => [
        `${billTypeLabel(row.billType)}  (${countText('reports.invoiceCount', row.count || 0)})`,
        valueCell(reportAmountText(row.invoiced)),
      ]),
      [t('reports.discount'), valueCell(reportAmountText(revenue.discount))],
      [t('reports.received'), valueCell(`${reportAmountText(revenue.received)}  (${countText('reports.paymentCount', revenue.paymentsCount || 0)})`)],
      ...(data.showCreditNotes === false
        ? []
        : [[t('reports.credited'), valueCell(`${reportAmountText(revenue.credited)}  (${countText('reports.creditNoteCount', revenue.creditNoteCount || 0)})`)]]),
      [t('reports.outstandingInPeriod'), valueCell(reportAmountText(revenue.balance))],
      [
        { content: t('reports.outstanding'), styles: { fillColor: PALE_ROW, textColor: NAVY } },
        valueCell(`${reportAmountText(outstanding.total)}  (${countText('reports.invoiceCount', outstanding.count || 0)})`, { fillColor: PALE_ROW }),
      ],
    ],
    { 0: { cellWidth: 126 }, 1: right },
  )

  // Tax summary by rate, the same rows as the Reports screen and Excel.
  const tax = data.tax || { rows: [], totals: { cgst: 0, sgst: 0, igst: 0, gst: 0, total: 0 } }
  const taxRows = Array.isArray(tax.rows) ? tax.rows : []
  const taxTotals = tax.totals || { cgst: 0, sgst: 0, igst: 0, gst: 0, total: 0 }
  section(
    t('reports.taxSummary'),
    [
      t('reports.rate'),
      headRight(t('reports.cgst')),
      headRight(t('reports.sgst')),
      headRight(t('reports.igst')),
      headRight(t('reports.total')),
    ],
    taxRows.length === 0
      ? [emptyRow(t('reports.taxSummaryEmpty'), 5)]
      : [
          ...taxRows.map((row) => [
            `${row.percent}%`,
            valueCell(reportAmountText(row.cgst)),
            valueCell(reportAmountText(row.sgst)),
            valueCell(reportAmountText(row.igst)),
            valueCell(reportAmountText(row.total)),
          ]),
          [
            { content: t('reports.total'), styles: { fillColor: PALE_ROW, textColor: NAVY } },
            valueCell(reportAmountText(taxTotals.cgst), { fillColor: PALE_ROW }),
            valueCell(reportAmountText(taxTotals.sgst), { fillColor: PALE_ROW }),
            valueCell(reportAmountText(taxTotals.igst), { fillColor: PALE_ROW }),
            valueCell(reportAmountText(taxTotals.total), { fillColor: PALE_ROW }),
          ],
        ],
    { 0: { cellWidth: 42 }, 1: { cellWidth: 36, ...right }, 2: { cellWidth: 36, ...right }, 3: { cellWidth: 36, ...right }, 4: { cellWidth: 36, ...right } },
  )

  // Payments by method.
  section(
    t('reports.byMethod'),
    [t('reports.method'), headRight(t('reports.count')), headRight(t('reports.amount'))],
    methods.length === 0
      ? [emptyRow(t('reports.noPayments'), 3)]
      : methods.map((row) => [
        paymentMethodLabel(row.method),
        valueCell(String(row.count), { textColor: SLATE }),
        valueCell(reportAmountText(row.amount)),
      ]),
    { 0: { cellWidth: 100 }, 1: { cellWidth: 32, ...right }, 2: right },
  )

  // Outstanding invoices. Widths keep the date and the registration number on
  // one line and leave a wide customer column.
  const outstandingBody = outstanding.rows.length === 0
    ? [emptyRow(t('reports.outstandingEmpty'), 7)]
    : outstanding.rows.map((row) => [
      textOrDash(row.invoiceNo),
      formatDate(row.date) || textOrDash(row.date),
      textOrDash(row.customerName),
      textOrDash(row.vehicleRegNo),
      valueCell(reportAmountText(row.grandTotal)),
      valueCell(reportAmountText(row.paidAmount)),
      valueCell(reportAmountText(row.balance)),
    ])
  section(
    t('reports.outstandingTitle'),
    [
      t('reports.invoiceNo'),
      t('reports.date'),
      t('reports.customer'),
      t('reports.vehicle'),
      headRight(t('reports.total')),
      headRight(t('reports.paid')),
      headRight(t('reports.balance')),
    ],
    outstandingBody,
    {
      0: { cellWidth: 30 },
      1: { cellWidth: 22 },
      2: { cellWidth: 43 },
      3: { cellWidth: 23 },
      4: { cellWidth: 23, ...right },
      5: { cellWidth: 22, ...right },
      6: { cellWidth: 23, ...right },
    },
  )
  if (outstanding.count > 0) {
    ensureSpace(9)
    doc.setFillColor(...PALE_ROW)
    doc.roundedRect(M, y - 1, CONTENT_W, 7.5, 1.5, 1.5, 'F')
    doc.setFont(font, 'normal')
    doc.setFontSize(8.8)
    doc.setTextColor(...NAVY)
    strong(doc, countText('reports.outstandingTotal', outstanding.count, { total: reportAmountText(outstanding.total) }), M + 3, y + 3.8)
    doc.setTextColor(0, 0, 0)
    y += 9
  }

  // Stock in hand.
  section(
    t('reports.stockTitle'),
    [t('reports.item'), headRight(t('reports.value'))],
    [
      [t('reports.parts'), valueCell(String(stock.partCount || 0), { textColor: SLATE })],
      [t('reports.lowStock'), valueCell(String(stock.lowCount || 0), { textColor: SLATE })],
      [t('reports.stockCost'), valueCell(reportAmountText(stock.purchaseValue))],
      [t('reports.stockSelling'), valueCell(reportAmountText(stock.sellingValue))],
    ],
    { 0: { cellWidth: 126 }, 1: right },
  )

  section(
    t('reports.lowStock'),
    [
      t('reports.part'),
      headRight(t('reports.qty')),
      headRight(t('reports.minQty')),
      headRight(t('reports.price')),
    ],
    stock.low.length === 0
      ? [emptyRow(t('reports.lowStockEmpty'), 4)]
      : stock.low.map((part) => [
        textOrDash(part.name),
        valueCell(String(part.qty), { textColor: SLATE }),
        valueCell(String(part.minQty), { textColor: SLATE }),
        valueCell(`${rupee} ${formatIndianNumber(Number(part.sellingPrice || 0), 2)}`),
      ]),
    { 0: { cellWidth: 108 }, 1: { cellWidth: 25, ...right }, 2: { cellWidth: 24, ...right }, 3: right },
  )

  drawContactBar(doc, font, businessName, profile)

  // Footer on every page. The generated time is in the title band, so the
  // footer keeps two short sides and never runs into itself.
  const total = doc.getNumberOfPages()
  for (let i = 1; i <= total; i += 1) {
    doc.setPage(i)
    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.3)
    doc.line(M, FOOTER_LINE_Y, PAGE_W - M, FOOTER_LINE_Y)
    doc.setFont(font, 'normal')
    doc.setFontSize(7.6)
    doc.setTextColor(...MUTED)
    const leftText = `${businessName}  \u00b7  ${t('nav.reports')}  \u00b7  ${fromText} to ${toText}`
    doc.text(fitOneLine(doc, leftText, 150), M, FOOTER_TEXT_Y)
    doc.text(`Page ${i} of ${total}`, PAGE_W - M, FOOTER_TEXT_Y, { align: 'right' })
    doc.setTextColor(0, 0, 0)
  }

  return doc.output('blob')
}
