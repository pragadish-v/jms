// Report PDF (Phase 10). Same layout as the invoice and receipt PDFs: paper
// header, navy title band, tables with navy heads, bottom contact bar and
// footer. Bodies: summary, tax, payments by method and outstanding invoices.

import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  loadFont,
  strong,
  fitOneLine,
  drawPhoneIcon,
  drawPin,
} from './estimate.js'
import { imageAspect, makeQr } from './primitives.js'
import { cleanQrUrl } from '../qr/links.js'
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
  return { content: text, styles: { halign: 'right', textColor: NAVY, fontStyle: 'bold', ...(extra || {}) } }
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

// Same three-column shop banner and title strip as the invoice PDF: logo on
// the left, shop details in the centre, Maps QR on the right, then the title
// strip (#f2f2f2) inside the same outer border.
async function drawShopHeader(doc, font, settings, title, metaText) {
  const profile = (settings && settings.profile) || {}
  const logo = (settings && settings.logo) || ''
  const links = (settings && settings.links) || {}
  const PT = 0.3527777778
  const headerTop = 8
  const bannerH = 25
  const titleH = 7
  const headerPadX = 3
  const textX = M + headerPadX
  const rightEdgeX = PAGE_W - M - headerPadX
  const logoSize = 38
  const logoX = textX
  const centerX = textX + logoSize + 3
  const mapsSize = 18
  const mapsX = rightEdgeX - mapsSize
  const mapsY = headerTop + (bannerH - mapsSize) / 2

  const mapsUrl = cleanQrUrl(links.mapsUrl)
  const mapsImage = mapsUrl ? await makeQr(mapsUrl, 240) : ''
  const textMaxW = (mapsImage ? mapsX - 3 : rightEdgeX) - centerX

  const fitLine = (value, maxW, size, minSize) => {
    const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim()
    if (!text) return { text: '', size, width: 0 }
    doc.setFont(font, 'normal')
    let fs = size
    while (fs > minSize) {
      doc.setFontSize(fs)
      if (doc.getTextWidth(text) <= maxW) break
      fs = Math.round((fs - 0.25) * 100) / 100
    }
    doc.setFontSize(fs)
    let out = text
    if (doc.getTextWidth(out) > maxW) {
      while (out.length > 1 && doc.getTextWidth(`${out}\u2026`) > maxW) out = out.slice(0, -1)
      out = `${out}\u2026`
    }
    return { text: out, size: fs, width: doc.getTextWidth(out) + 0.2 }
  }

  doc.setFillColor(255, 255, 255)
  doc.rect(M, headerTop, CONTENT_W, bannerH, 'F')

  if (logo) {
    const logoAspect = await imageAspect(logo)
    const aspect = logoAspect && logoAspect > 0 ? logoAspect : 1
    let drawW = logoSize
    let drawH = logoSize / aspect
    if (drawH > bannerH - 2) {
      drawH = bannerH - 2
      drawW = drawH * aspect
    }
    const lx = logoX + (logoSize - drawW) / 2
    const ly = headerTop + (bannerH - drawH) / 2
    try {
      const mime = String(logo).match(/^data:(image\/[a-z+]+);/i)
      const fmt = mime && /png/i.test(mime[1]) ? 'PNG' : mime && /webp/i.test(mime[1]) ? 'WEBP' : 'JPEG'
      doc.addImage(logo, fmt, lx, ly, drawW, drawH)
    } catch {
      // Ignore a broken logo.
    }
  }

  if (mapsImage) {
    try {
      doc.addImage(mapsImage, 'PNG', mapsX, mapsY, mapsSize, mapsSize)
    } catch {
      // Ignore a failed QR image.
    }
    doc.setFont(font, 'normal')
    doc.setFontSize(6)
    doc.setTextColor(0, 0, 0)
    const mapsLabel = 'Find Us on Maps'
    strong(doc, mapsLabel, mapsX + mapsSize / 2, headerTop + bannerH - 1.5, { align: 'center' })
  }

  const drawBannerLine = (value, size, bold, baseline) => {
    const fit = fitLine(value, textMaxW, size, Math.max(5.8, size - 4))
    if (!fit.text) return
    doc.setFont(font, 'normal')
    doc.setFontSize(fit.size)
    doc.setTextColor(0, 0, 0)
    if (bold) strong(doc, fit.text, centerX, baseline)
    else doc.text(fit.text, centerX, baseline)
  }

  drawBannerLine(String(profile.businessName || t('app.name')).trim(), 14, true, headerTop + 6.5)
  const subtitle = profile.showExtraHeaderLine ? String(profile.extraHeaderLine || '').trim() : ''
  if (subtitle) drawBannerLine(subtitle, 8, true, headerTop + 11)
  const shopAddress = String(profile.address || '').trim()
  if (shopAddress) drawBannerLine(shopAddress, 7.5, false, headerTop + 15.2)
  const shopPhone = String(profile.phone || '').trim()
  const shopEmail = String(profile.email || '').trim()
  const contactLine = [shopPhone ? `Phone: ${shopPhone}` : '', shopEmail ? `Email: ${shopEmail}` : ''].filter(Boolean).join('  |  ')
  if (contactLine) drawBannerLine(contactLine, 7.5, false, headerTop + 19.2)

  const gstin = String(profile.gstin || '').trim().toUpperCase()
  const regName = String(profile.tradeName || profile.legalName || '').trim().replace(/MAINTANCE/gi, 'MAINTENANCE')
  if (gstin) {
    const gstText = `GSTIN: ${gstin}`
    doc.setFont(font, 'normal')
    doc.setFontSize(7.5)
    const gstW = doc.getTextWidth(gstText) + 0.3
    doc.setTextColor(0, 0, 0)
    strong(doc, gstText, centerX, headerTop + 23.2)
    if (regName) {
      const regX = centerX + gstW + 4
      const regMaxW = (mapsImage ? mapsX - 3 : rightEdgeX) - regX
      const regFit = fitLine(`Reg. Name: ${regName}`, regMaxW, 7.5, 5.8)
      if (regFit.text) {
        doc.setFontSize(regFit.size)
        doc.setTextColor(0, 0, 0)
        doc.text(regFit.text, regX, headerTop + 23.2)
      }
    }
  }

  const titleTop = headerTop + bannerH
  doc.setFillColor(242, 242, 242)
  doc.rect(M, titleTop, CONTENT_W, titleH, 'F')
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.4)
  doc.rect(M, headerTop, CONTENT_W, bannerH + titleH, 'S')
  doc.line(M, titleTop, M + CONTENT_W, titleTop)
  doc.setFont(font, 'normal')
  doc.setFontSize(10)
  doc.setTextColor(0, 0, 0)
  strong(doc, title, textX, titleTop + titleH / 2 + PT * 10 * 0.34)
  const titleW = doc.getTextWidth(title) + 0.3
  const metaFit = fitLine(metaText, rightEdgeX - (textX + titleW + 8), 8, 6)
  if (metaFit.text) {
    doc.setFontSize(metaFit.size)
    doc.setTextColor(0, 0, 0)
    strong(doc, metaFit.text, rightEdgeX, titleTop + titleH / 2 + PT * metaFit.size * 0.34, { align: 'right' })
  }
  doc.setTextColor(0, 0, 0)
  return headerTop + bannerH + titleH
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
  const profile = (settings && settings.profile) || {}
  const businessName = profile.businessName || t('app.name')

  const fromText = formatDate(data.from) || textOrDash(data.from)
  const toText = formatDate(data.to) || textOrDash(data.to)
  const lineText = [t('nav.reports'), `${fromText} to ${toText}`].join('  \u00b7  ')

  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const font = await loadFont(doc)

  const filterLabels = reportFilterLabels(data.billType, data.status)
  const metaText = `${t('reports.from')}: ${fromText}  |  ${t('reports.to')}: ${toText}`
  let y = (await drawShopHeader(doc, font, settings, t('reports.pdfTitle'), metaText)) + 3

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
  drawNote(`${t('reports.generated')}: ${data.generatedAt || '\u2014'}`)
  drawNote(t('reports.auditorNote'))
  if (data.billType) drawNote(`${t('reports.billType')}: ${filterLabels.billType}`)
  if (data.status) drawNote(`${t('reports.paymentStatus')}: ${filterLabels.status}`)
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
      styles: { ...TABLE_STYLES, font, overflow: 'linebreak' },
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
    { 0: { cellWidth: 126 }, 1: { cellWidth: 60, ...right } },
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

  if (y + 14 > CONTACT_Y) {
    doc.addPage()
    y = drawSlimHeader(doc, font, businessName, lineText)
  }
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
