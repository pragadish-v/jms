// Invoice and payment receipt PDFs (Phase 9).
// Layout follows the estimate PDF: the same header, table, summary and footer
// come from src/pdf/estimate.js. Amounts come from the saved invoice document.

import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { makeQrDataUrl } from '../qr/generate.js'
import { buildUpiUri, cleanQrUrl } from '../qr/links.js'
import { formatDate, formatIndianNumber, amountInWords } from '../utils/format.js'
import { invoiceStatusLabel } from '../utils/invoices.js'
import { t } from '../i18n/index.js'
import {
  buildPdfRows,
  buildPdfSummary,
  drawHeader,
  loadFont,
  strong,
  fitOneLine,
  drawDocIcon,
  drawPersonIcon,
  drawCarIcon,
  drawPin,
  drawPhoneIcon,
} from './estimate.js'

const PAGE_W = 210
const M = 7
const CONTENT_W = PAGE_W - 2 * M

const CONTACT_H = 14
const CONTACT_Y = 289
const FOOTER_LINE_Y = 291
const FOOTER_TEXT_Y = 294
const BOTTOM = CONTACT_Y - 4

const NAVY = [17, 39, 90]
const BLUE = [37, 99, 235]
const LIGHT_BLUE = [219, 234, 254]
const PALE = [238, 244, 252]
const LINE = [30, 41, 59]
const SLATE = [30, 41, 59]
const MUTED = [51, 65, 85]
const DARK = [0, 0, 0]
const GREEN = [22, 122, 88]
let DENSITY = 'normal'

let COL = [9, 68, 22, 15, 24, 27, 21]
let LAYOUT = null
function computeLayout(estimate) {
  const billType = estimate && estimate.billType === 'non_gst' ? 'nongst' : 'gst'
  const bodyshop = round2(estimate && estimate.tinkeringSubtotal) > 0 || round2(estimate && estimate.paintingSubtotal) > 0
  if (bodyshop) {
    if (billType === 'gst') return { cols: [7.5, 73, 13.5, 10.5, 18, 18, 18, 18.5, 19], headers: ['Sl.', 'Name of Work / Description', 'HSN/SAC', 'Qty', 'Spares (Rs.)', 'Labour (Rs.)', 'Machineries (Rs.)', 'Tinkering/Paint (Rs.)', 'Amount (Rs.)'], bodyshop: true }
    return { cols: [8, 86, 11, 18, 18, 18, 18.5, 18.5], headers: ['Sl.', 'Name of Work / Description', 'Qty', 'Spares (Rs.)', 'Labour (Rs.)', 'Machineries (Rs.)', 'Tinkering/Paint (Rs.)', 'Amount (Rs.)'], bodyshop: true }
  }
  if (billType === 'gst') return { cols: [8, 82, 14, 12, 20, 20, 20, 20], headers: ['Sl.', 'Name of Work / Description', 'HSN/SAC', 'Qty', 'Spares (Rs.)', 'Labour (Rs.)', 'Machineries (Rs.)', 'Amount (Rs.)'], bodyshop: false }
  return { cols: [8, 96, 12, 20, 20, 20, 20], headers: ['Sl.', 'Name of Work / Description', 'Qty', 'Spares (Rs.)', 'Labour (Rs.)', 'Machineries (Rs.)', 'Amount (Rs.)'], bodyshop: false }
}
const rupee = '\u20B9'

const CATEGORY_LABELS = { spares: 'Spare Parts', labour: 'Labour', machineries: 'Machinery', tinkering: 'Tinkering', painting: 'Painting' }

function numberText(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return ''
  return formatIndianNumber(n, 2)
}

function round2(value) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0
}

function categoryLabel(value) {
  return CATEGORY_LABELS[String(value || '').toLowerCase()] || ''
}

function invoiceBalanceOf(invoice) {
  const inv = invoice || {}
  const total = round2(inv.grandTotal)
  const paid = round2(inv.paidAmount)
  if (inv.balance !== null && inv.balance !== undefined && inv.balance !== '') return round2(inv.balance)
  return round2(Math.max(0, total - paid))
}

function methodLabelOf(value) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  const key = `invoices.payment.method.${raw}`
  const text = t(key)
  return text === key ? raw : text
}

// Summary rows for an invoice PDF: tax breakdown, then Grand Total in the navy
// band, then Paid and Balance Due under the band. Pure and unit-tested.
export function buildInvoicePdfSummary(invoice) {
  const inv = invoice || {}
  const rows = buildPdfSummary(inv, {})
  const body = rows.filter((row) => !row.grand)
  const grandRow = rows.find((row) => row.grand)
  const grand = grandRow
    ? { label: grandRow.label, value: round2(grandRow.value) }
    : { label: 'Grand Total', value: round2(inv.grandTotal) }
  const balance = invoiceBalanceOf(inv)
  return {
    body,
    grand,
    extra: [
      { label: 'Paid', value: round2(inv.paidAmount), strong: false },
      { label: 'Balance Due', value: balance, strong: balance > 0 },
    ],
  }
}

function hasAmount(value) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
}

// Totals at the payment date. Old payments without the snapshot fall back to
// the current invoice totals.
function paymentPaidAfter(payment, invoice) {
  const p = payment || {}
  if (hasAmount(p.paidAfter)) return round2(p.paidAfter)
  return round2((invoice || {}).paidAmount)
}

function paymentBalanceAfter(payment, invoice) {
  const p = payment || {}
  if (hasAmount(p.balanceAfter)) return round2(p.balanceAfter)
  return invoiceBalanceOf(invoice)
}

// Rows for a payment receipt PDF. Pure and unit-tested.
export function buildReceiptPdfSummary(payment, invoice) {
  const inv = invoice || {}
  const paid = paymentPaidAfter(payment, inv)
  const balance = paymentBalanceAfter(payment, inv)
  return [
    { label: 'Invoice Total', value: round2(inv.grandTotal) },
    { label: 'Total Paid', value: paid },
    { label: 'Balance Due', value: balance, strong: balance > 0 },
  ]
}

// ----- Shared drawing helpers -----

function rowHeight(doc, font, row) {
  const compact = DENSITY === 'compact'
  doc.setFont(font, 'normal')
  if (row.type === 'group') {
    doc.setFontSize(compact ? 8.2 : 9)
    const lines = doc.splitTextToSize(row.heading || ' ', COL[1] + COL[2] - 4).length
    return Math.max(compact ? 4.0 : 4.6, lines * (compact ? 3.0 : 3.2) + 1.6)
  }
  doc.setFontSize(compact ? 7.2 : 8.0)
  const lines = doc.splitTextToSize(row.description || ' ', COL[1] - 3.2).length
  return Math.max(compact ? 3.6 : 4.2, lines * (compact ? 3.0 : 3.2) + 1.6)
}

function bodyFor(rows) {
  const compact = DENSITY === 'compact'
  const fs = compact ? 7.2 : 8.0
  return rows.map((row) => {
    if (row.type === 'group') {
      return [
        { content: String(row.number), styles: { fillColor: LIGHT_BLUE, textColor: NAVY, fontSize: compact ? 8.2 : 9, fontStyle: 'bold', halign: 'center' } },
        { content: row.heading, colSpan: COL.length - 2, styles: { fillColor: LIGHT_BLUE, textColor: NAVY, fontSize: compact ? 8.2 : 9, fontStyle: 'bold' } },
        { content: numberText(row.subtotal), styles: { fillColor: LIGHT_BLUE, textColor: NAVY, fontSize: compact ? 8.2 : 9, fontStyle: 'bold', halign: 'right' } },
      ]
    }
    const base = row.noCharge ? { textColor: MUTED, fontStyle: 'italic' } : {}
    const isGst = LAYOUT.headers.includes('HSN/SAC')
    const arr = new Array(COL.length).fill(null).map(() => ({ content: '', styles: { ...base } }))
    arr[0] = { content: '', styles: { ...base } }
    arr[1] = { content: row.description, styles: { ...base } }
    let idx = 2
    if (isGst) { arr[idx] = { content: row.hsn || '', styles: { ...base, halign: 'center' } }; idx += 1 }
    arr[idx] = { content: row.qty, styles: { ...base, halign: 'right' } }; idx += 1
    const catValues = [row.spares, row.labour, row.machineries]
    if (LAYOUT.bodyshop) catValues.push(row.tinkeringPaint)
    for (let c = 0; c < catValues.length; c += 1) {
      arr[idx + c] = { content: catValues[c], styles: { ...base, halign: 'right' } }
    }
    idx += catValues.length
    arr[idx] = { content: row.amount, styles: { ...base, halign: 'right' } }
    return arr
  })
}

function drawSlimHeader(doc, font, businessName, lineText) {
  doc.setFillColor(255, 255, 255)
  doc.rect(0, 0, PAGE_W, 12, 'F')
  doc.setDrawColor(...NAVY)
  doc.setLineWidth(0.6)
  doc.line(0, 12, PAGE_W, 12)
  doc.setFont(font, 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...NAVY)
  strong(doc, businessName, M, 8)
  doc.setFontSize(8)
  doc.setTextColor(...SLATE)
  doc.text(fitOneLine(doc, lineText, 90), PAGE_W - M, 8, { align: 'right' })
  doc.setTextColor(0, 0, 0)
  return 16
}

function drawTitleBar(doc, font, y, title, labels) {
  const bandH = Math.max(12, 5.2 + labels.length * 4.0)
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(...NAVY)
  doc.setLineWidth(1.2)
  doc.roundedRect(M, y, CONTENT_W, bandH, 2, 2, 'FD')

  drawDocIcon(doc, M + 5, y + bandH / 2 - 3)
  doc.setTextColor(...NAVY)
  doc.setFont(font, 'normal')
  doc.setFontSize(15)
  strong(doc, title, M + 15, y + bandH / 2 + 2.2)

  doc.setDrawColor(...NAVY)
  doc.setLineWidth(0.6)
  doc.line(M + 112, y + 3, M + 112, y + bandH - 3)

  const rowStep = 4.0
  let ly = y + bandH / 2 - ((labels.length - 1) * rowStep) / 2 + 1.0
  doc.setFont(font, 'normal')
  doc.setFontSize(8.0)
  labels.forEach(([label, value]) => {
    doc.setTextColor(...MUTED)
    doc.text(label, M + 117, ly)
    doc.setTextColor(...DARK)
    doc.text(fitOneLine(doc, String(value), 40), M + 147, ly)
    ly += rowStep
  })
  doc.setTextColor(0, 0, 0)
  return y + bandH + 2
}

function drawDetailsCards(doc, font, y, left, right) {
  const gap = 4
  const cardW = (CONTENT_W - gap) / 2
  const x2 = M + cardW + gap
  const labelX = 24
  const valueX = 27
  const valueW = cardW - valueX - 2
  const lineH = 3.7
  const firstY = 11.8
  const rowStep = 4.6

  doc.setFont(font, 'normal')
  doc.setFontSize(8.4)
  const makeRows = (pairs) => (pairs || []).slice(0, 4).map(([label, value]) => {
    const text = String(value == null ? '' : value).trim()
    return { label, lines: text ? doc.splitTextToSize(text, valueW).slice(0, 2) : [''] }
  })
  const leftRows = makeRows(left.rows)
  const rightRows = makeRows(right.rows)
  const baseOf = (rows) => {
    let base = firstY
    for (let i = 0; i < rows.length - 1; i += 1) {
      base += rowStep + Math.max(0, rows[i].lines.length - 1) * lineH
    }
    return base
  }
  const lastBottom = (rows) => (rows.length ? baseOf(rows) + Math.max(0, rows[rows.length - 1].lines.length - 1) * lineH : firstY)
  const h = Math.max(lastBottom(leftRows), lastBottom(rightRows)) + 2.0

  const card = (x) => {
    doc.setFillColor(255, 255, 255)
    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.35)
    doc.roundedRect(x, y, cardW, h, 2, 2, 'FD')
  }
  card(M)
  card(x2)

  const tab = (x, label, icon) => {
    doc.setFillColor(...NAVY)
    doc.roundedRect(x, y, 46, 7.5, 2, 2, 'F')
    doc.rect(x, y + 5.5, 46, 2, 'F')
    icon(doc, x + 4.5, y + 3.9)
    doc.setTextColor(255, 255, 255)
    doc.setFont(font, 'normal')
    doc.setFontSize(8.8)
    strong(doc, label, x + 8, y + 5)
    doc.setTextColor(0, 0, 0)
  }
  tab(M, left.title, drawPersonIcon)
  tab(x2, right.title, drawCarIcon)

  const drawRows = (x, rows) => {
    let base = firstY
    rows.forEach((row) => {
      doc.setFont(font, 'normal')
      doc.setFontSize(8.4)
      doc.setTextColor(...MUTED)
      doc.text(row.label, x + 3, y + base)
      doc.text(':', x + labelX, y + base)
      doc.setTextColor(...SLATE)
      row.lines.forEach((line, i) => doc.text(line, x + valueX, y + base + i * lineH))
      base += rowStep + Math.max(0, row.lines.length - 1) * lineH
    })
  }
  drawRows(M, leftRows)
  drawRows(x2, rightRows)

  return y + h + 5
}

function drawTableHeaderRow(doc, font, y, nonGst = false) {
  const compact = DENSITY === 'compact'
  const h = compact ? 6.0 : 6.6
  doc.setFillColor(255, 255, 255)
  doc.rect(M, y, CONTENT_W, h, 'F')
  doc.setDrawColor(...NAVY)
  doc.setLineWidth(0.6)
  doc.rect(M, y, CONTENT_W, h, 'S')
  doc.setFont(font, 'bold')
  doc.setFontSize(compact ? 7.8 : 8.4)
  doc.setTextColor(...NAVY)
  const headers = LAYOUT.headers
  let x = M
  headers.forEach((label, i) => {
    const align = i >= 2 && i !== 1 ? 'right' : i === 0 ? 'center' : 'left'
    const tx = align === 'right' ? x + COL[i] - 1.6 : align === 'center' ? x + COL[i] / 2 : x + 1.6
    doc.text(label, tx, y + h - 1.6, { align })
    x += COL[i]
  })
  doc.setTextColor(0, 0, 0)
  return y + h
}

function drawTableSlice(doc, font, slice, y) {
  const compact = DENSITY === 'compact'
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M, bottom: 0 },
    tableWidth: CONTENT_W,
    theme: 'grid',
    body: bodyFor(slice),
    styles: {
      font,
      fontSize: compact ? 7.2 : 8.0,
      cellPadding: { top: compact ? 0.6 : 0.9, right: 1.6, bottom: compact ? 0.6 : 0.9, left: 1.6 },
      lineColor: LINE,
      lineWidth: 0.25,
      textColor: DARK,
      overflow: 'linebreak',
      valign: 'middle',
    },
    columnStyles: COL.reduce((acc, w, i) => {
      acc[i] = { cellWidth: w, halign: i === 1 ? 'left' : i === 0 ? 'center' : 'right', textColor: i === 5 ? DARK : undefined, fontStyle: i === 5 ? 'bold' : undefined }
      return acc
    }, {}),
    rowPageBreak: 'avoid',
    showHead: 'never',
  })
}

function drawTable(doc, font, state, rows, reservedEnd) {
  state.y = drawTableHeaderRow(doc, font, state.y, Boolean(state.nonGst))
  if (rows.length === 0) return
  const heights = rows.map((row) => rowHeight(doc, font, row))
  let index = 0
  while (index < rows.length) {
    let available = BOTTOM - state.y
    let usedAll = 0
    let allFit = true
    for (let k = index; k < rows.length; k += 1) {
      usedAll += heights[k]
      if (usedAll > available) { allFit = false; break }
    }
    if (allFit && usedAll + reservedEnd <= available) {
      available = available - reservedEnd
    }
    const slice = []
    let used = 0
    while (index < rows.length) {
      if (used + heights[index] > available && slice.length > 0) break
      slice.push(rows[index])
      used += heights[index]
      index += 1
    }
    if (slice.length === 0) {
      slice.push(rows[index])
      used += heights[index]
      index += 1
    }
    drawTableSlice(doc, font, slice, state.y)
    state.y = doc.lastAutoTable.finalY
    if (index < rows.length) {
      doc.addPage()
      state.y = drawSlimHeader(doc, font, state.businessName, state.lineText)
      state.y = drawTableHeaderRow(doc, font, state.y, Boolean(state.nonGst))
    }
  }
  state.y += 4
}

const ROW_H = 4.6
const BAND_H = 6.0

function drawSummaryPanel(doc, font, x, y, width, body, grand, extra) {
  const extraRows = Array.isArray(extra) ? extra : []
  const height = body.length * ROW_H + BAND_H + extraRows.length * ROW_H
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.4)
  doc.roundedRect(x, y, width, height, 1.5, 1.5, 'FD')

  doc.setFont(font, 'bold')
  let ry = y + 4.4
  body.forEach((row) => {
    doc.setFontSize(8.6)
    doc.setTextColor(...DARK)
    doc.text(row.label, x + 3, ry)
    doc.setTextColor(...DARK)
    strong(doc, `${rupee} ${numberText(row.value)}`, x + width - 3, ry, { align: 'right' })
    doc.setFont(font, 'normal')
    doc.setDrawColor(148, 163, 184)
    doc.setLineWidth(0.25)
    doc.line(x + 1.5, ry + 2.1, x + width - 1.5, ry + 2.1)
    ry += ROW_H
  })

  const bandY = y + body.length * ROW_H
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(...NAVY)
  doc.setLineWidth(1.2)
  doc.roundedRect(x, bandY, width, BAND_H, 1.5, 1.5, 'FD')
  doc.setTextColor(...NAVY)
  doc.setFontSize(9.5)
  strong(doc, grand.label || 'Grand Total', x + 3, bandY + BAND_H - 3.2)
  doc.setFontSize(10.5)
  strong(doc, `${rupee} ${numberText(grand.value)}`, x + width - 3, bandY + BAND_H - 3.1, { align: 'right' })

  ry = bandY + BAND_H + 4.4
  extraRows.forEach((row) => {
    doc.setFont(font, 'bold')
    doc.setFontSize(8.6)
    doc.setTextColor(...DARK)
    doc.text(row.label, x + 3, ry)
    doc.setTextColor(...DARK)
    strong(doc, `${rupee} ${numberText(row.value)}`, x + width - 3, ry, { align: 'right' })
    doc.setFont(font, 'normal')
    doc.setDrawColor(148, 163, 184)
    doc.setLineWidth(0.25)
    doc.line(x + 1.5, ry + 2.1, x + width - 1.5, ry + 2.1)
    ry += ROW_H
  })

  doc.setTextColor(0, 0, 0)
  return height
}

function drawCheckBadge(doc, x, y) {
  doc.setFillColor(...BLUE)
  doc.circle(x, y, 2.1, 'F')
  doc.setDrawColor(255, 255, 255)
  doc.setLineWidth(0.55)
  doc.line(x - 1, y + 0.1, x - 0.3, y + 0.9)
  doc.line(x - 0.3, y + 0.9, x + 1.1, y - 0.9)
}

const TERMS_SIZE = 7.2
const TERMS_LINE_H = 3.0
const TERMS_NUM_W = 5.4
const TERMS_HEAD_H = 7.5

function termsLayout(doc, font, text, width, numbered = false) {
  const raw = String(text || '').replace(/\r\n?/g, '\n')
  const paragraphs = raw.split('\n').map((line) => line.trim()).filter(Boolean)
  if (paragraphs.length === 0) return []
  doc.setFont(font, 'normal')
  doc.setFontSize(TERMS_SIZE)
  const useNumbers = numbered && paragraphs.length > 1
  const lines = []
  paragraphs.forEach((paragraph, index) => {
    const clean = useNumbers ? paragraph.replace(/^\d+[.)]\s*/, '') : paragraph
    const num = useNumbers ? `${index + 1}.` : ''
    const textW = width - 7 - (num ? TERMS_NUM_W : 0)
    const wrapped = doc.splitTextToSize(clean, textW)
    wrapped.forEach((line, i) => lines.push({ num: i === 0 ? num : '', text: line }))
  })
  return lines
}

function termsHeight(doc, font, text, width, numbered = false) {
  const lines = termsLayout(doc, font, text, width, numbered)
  if (lines.length === 0) return 0
  return TERMS_HEAD_H + (lines.length - 1) * TERMS_LINE_H + 2.0
}

function drawTerms(doc, font, x, y, width, text, title, numbered = false) {
  const lines = termsLayout(doc, font, text, width, numbered)
  if (lines.length === 0) return 0
  const height = TERMS_HEAD_H + (lines.length - 1) * TERMS_LINE_H + 2.0
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.35)
  doc.roundedRect(x, y, width, height, 1.5, 1.5, 'S')
  drawCheckBadge(doc, x + 5, y + 5.5)
  doc.setTextColor(...NAVY)
  doc.setFont(font, 'normal')
  doc.setFontSize(9)
  strong(doc, title || 'Terms & Conditions', x + 9, y + 6.9)

  doc.setTextColor(...DARK)
  doc.setFont(font, 'normal')
  doc.setFontSize(TERMS_SIZE)
  let ty = y + TERMS_HEAD_H
  lines.forEach((line) => {
    if (line.num) doc.text(line.num, x + 3.5, ty)
    doc.text(line.text, x + 3.5 + (line.num ? TERMS_NUM_W : 0), ty)
    ty += TERMS_LINE_H
  })
  doc.setTextColor(0, 0, 0)
  return height
}

const UPI_H = 16
const SUMMARY_W = 96

function drawUpiCard(doc, font, x, y, width, height, upiImage, upiId, payable) {
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(...NAVY)
  doc.setLineWidth(0.65)
  doc.roundedRect(x, y, width, height, 2, 2, 'FD')
  doc.setLineWidth(0.35)
  doc.roundedRect(x + 1.2, y + 1.2, width - 2.4, height - 2.4, 1.6, 1.6, 'S')
  if (upiImage) {
    try {
      doc.addImage(upiImage, 'PNG', x + 3, y + 2, 18, 18)
    } catch {
      // Ignore a failed QR image.
    }
  }
  doc.setTextColor(...NAVY)
  doc.setFont(font, 'normal')
  doc.setFontSize(9.5)
  strong(doc, 'SCAN & PAY BY UPI', x + 24, y + 8)
  doc.setFontSize(7.0)
  doc.setTextColor(...MUTED)
  doc.text('Scan the QR code to pay', x + 24, y + 12.5)
  doc.setFillColor(255, 255, 255)
  doc.roundedRect(x + 24, y + 14.5, width - 27, 6.5, 3.2, 3.2, 'F')
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.3)
  doc.roundedRect(x + 24, y + 14.5, width - 27, 6.5, 3.2, 3.2, 'S')
  doc.setTextColor(...NAVY)
  doc.setFontSize(7.2)
  doc.text(fitOneLine(doc, upiId || '', width - 30), x + 24 + (width - 27) / 2, y + 19, { align: 'center' })
  if (payable !== null && payable !== undefined && payable !== '') {
    doc.setFillColor(...NAVY)
    doc.roundedRect(x + 24, y + height - 7, width - 27, 5.5, 2.7, 2.7, 'F')
    doc.setTextColor(255, 255, 255)
    doc.setFontSize(7.5)
    strong(doc, `Payable: ${rupee} ${numberText(payable)}`, x + 24 + (width - 27) / 2, y + height - 3.2, { align: 'center' })
  }
  doc.setTextColor(0, 0, 0)
}

function drawQrCard(doc, font, x, y, width, height, image, title) {
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.35)
  doc.roundedRect(x, y, width, height, 1.5, 1.5, 'S')
  if (image) {
    try {
      const qrSize = 18
      doc.addImage(image, 'PNG', x + (width - qrSize) / 2, y + 2.5, qrSize, qrSize)
    } catch {
      // Ignore a failed QR image.
    }
  }
  doc.setTextColor(...NAVY)
  doc.setFont(font, 'normal')
  doc.setFontSize(7.2)
  strong(doc, title, x + width / 2, y + height - 2, { align: 'center' })
  doc.setTextColor(0, 0, 0)
}

function drawStrip(doc, font, y, reviewImage, mapsImage, slogan) {
  const cardW = 42
  const cardH = 14
  const gap = 4
  const leftSlot = reviewImage ? cardW + gap : 0
  const rightSlot = mapsImage ? cardW + gap : 0
  const sloganW = CONTENT_W - leftSlot - rightSlot
  let cx = M
  if (reviewImage) {
    drawQrCard(doc, font, cx, y, cardW, cardH, reviewImage, 'Give Us a Review')
    cx += cardW + gap
  }
  if (slogan && sloganW > 20) {
    doc.setFont(font, 'normal')
    let size = 11
    let lines = []
    while (size >= 8) {
      doc.setFontSize(size)
      if (doc.getTextWidth(slogan) <= sloganW - 4) { lines = [slogan]; break }
      size -= 0.5
    }
    if (lines.length === 0) {
      size = 9.5
      doc.setFontSize(size)
      lines = doc.splitTextToSize(slogan, sloganW - 6)
      if (lines.length > 2) {
        lines = lines.slice(0, 2)
        lines[1] = `${lines[1].replace(/\s+\S*$/, '').trim()}...`
      }
    }
    doc.setTextColor(...NAVY)
    doc.setFontSize(size)
    const lineH = size * 0.44
    const blockH = (lines.length - 1) * lineH
    const firstY = y + cardH / 2 - blockH / 2 + size * 0.125
    lines.forEach((line, i) => {
      strong(doc, line, cx + sloganW / 2, firstY + i * lineH, { align: 'center' })
    })
    const lastLine = lines[lines.length - 1]
    const lastY = firstY + blockH
    const sw = doc.getTextWidth(lastLine)
    doc.setDrawColor(...GREEN)
    doc.setLineWidth(0.6)
    doc.line(cx + sloganW / 2 - sw / 2, lastY + 1.5, cx + sloganW / 2 + sw / 2, lastY + 1.5)
    doc.setTextColor(0, 0, 0)
  }
  cx += sloganW + gap
  if (mapsImage) {
    drawQrCard(doc, font, cx, y, cardW, cardH, mapsImage, 'Find Our Location')
  }
  return cardH
}

function categoryItems(doc, font, source, policies) {
  const showAll = Boolean(policies && policies.showCategorySubtotals)
  const spares = round2(source.sparesSubtotal)
  const labour = round2(source.labourSubtotal)
  const mach = round2(source.machineriesSubtotal)
  const tink = round2(source.tinkeringSubtotal)
  const paint = round2(source.paintingSubtotal)
  const items = [
    ['Spare Parts', spares],
    ['Labour', labour],
    ['Machinery', mach],
  ]
  if (showAll || tink !== 0) items.push(['Tinkering', tink])
  if (showAll || paint !== 0) items.push(['Painting', paint])
  return { items, visible: showAll || items.some(([, value]) => value !== 0) }
}

function ofWhichVisible(invoice, policies) {
  return categoryItems(null, null, invoice || {}, policies).visible
}

// One row for the three old categories, two rows when Tinkering/Painting are
// shown too, so long labels never run off the page.
function drawOfWhichStrip(doc, font, x, y, width, source, policies) {
  const { items, visible } = categoryItems(doc, font, source || {}, policies)
  if (!visible) return 0
  const twoRows = items.length > 3
  const h = twoRows ? 12 : 8
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.4)
  doc.roundedRect(x, y, width, h, 1.5, 1.5, 'FD')
  doc.setFont(font, 'bold')
  doc.setFontSize(9.5)
  doc.setTextColor(...DARK)
  doc.text('Of which:', x + 3, y + 5.6)
  const rows = twoRows ? [items.slice(0, 3), items.slice(3)] : [items]
  rows.forEach((row, ri) => {
    const baseY = y + 5.6 + ri * 5.2
    let cx = x + 24
    row.forEach(([label, value]) => {
      doc.setFont(font, 'bold')
      doc.setTextColor(...DARK)
      doc.text(`${label}:`, cx, baseY)
      cx += doc.getTextWidth(`${label}:`) + 1.5
      doc.text(`${rupee} ${numberText(value)}`, cx, baseY)
      cx += doc.getTextWidth(`${rupee} ${numberText(value)}`) + 8
    })
  })
  doc.setFont(font, 'normal')
  doc.setTextColor(0, 0, 0)
  return h
}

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

function drawFooters(doc, font, businessName, docNo) {
  const total = doc.getNumberOfPages()
  for (let i = 1; i <= total; i += 1) {
    doc.setPage(i)
    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.35)
    doc.line(M, FOOTER_LINE_Y, PAGE_W - M, FOOTER_LINE_Y)
    doc.setFont(font, 'normal')
    doc.setFontSize(7.6)
    doc.setTextColor(...SLATE)
    doc.text(`${docNo}  \u00b7  ${businessName}`, M, FOOTER_TEXT_Y)
    doc.text(`Page ${i} of ${total}`, PAGE_W - M, FOOTER_TEXT_Y, { align: 'right' })
    doc.setTextColor(0, 0, 0)
  }
}

async function makeQr(text) {
  if (!text) return ''
  try {
    return await makeQrDataUrl(text, 240)
  } catch {
    return ''
  }
}

// QR codes to draw on an invoice or receipt PDF. The UPI QR shows only when a
// balance is left (see config/businessDefaults.js). Pure and unit-tested.
export function invoiceQrFlags(qrConfig, balance) {
  const cfg = qrConfig || {}
  return {
    upi: Boolean(cfg.upi) && Number(balance) > 0,
    review: Boolean(cfg.review),
    maps: Boolean(cfg.maps),
  }
}

async function loadQrImages(qrConfig, payment, links, upiNote, upiAmount) {
  const qr = invoiceQrFlags(qrConfig, upiAmount)
  const upiUri = qr.upi
    ? buildUpiUri({ upiId: payment.upiId, payeeName: payment.payeeName, amount: upiAmount, note: upiNote })
    : ''
  const reviewUrl = qr.review ? cleanQrUrl(links.reviewUrl) : ''
  const mapsUrl = qr.maps ? cleanQrUrl(links.mapsUrl) : ''
  const [upiImage, reviewImage, mapsImage] = await Promise.all([
    makeQr(upiUri),
    makeQr(reviewUrl),
    makeQr(mapsUrl),
  ])
  return { upiImage, reviewImage, mapsImage }
}

function detailsFor(invoice, customer, vehicle) {
  const inv = invoice || {}
  const nonGst = inv.billType === 'non_gst'
  const customerName = (customer && customer.name) || inv.customerName || ''
  const customerMobile = (customer && customer.mobile) || ''
  const customerAddress = (customer && customer.address) || ''
  const customerGstin = nonGst ? '' : String(inv.customerGstin || (customer && customer.gstin) || '').trim().toUpperCase()
  const vehicleReg = (vehicle && vehicle.regNo) || inv.vehicleRegNo || ''
  const vehicleMake = vehicle ? [vehicle.make, vehicle.model].filter(Boolean).join(' ') : ''
  const kilometres = inv.odometer !== null && inv.odometer !== undefined && inv.odometer !== ''
    ? `${formatIndianNumber(inv.odometer, 0)} km`
    : '-'
  return {
    customerName,
    vehicleReg,
    left: {
      title: 'Customer Details',
      rows: [
        ['Name', customerName],
        ['Mobile', customerMobile],
        ...(customerGstin ? [['GSTIN', customerGstin]] : []),
        ['Address', customerAddress],
      ],
    },
    right: {
      title: 'Vehicle Details',
      rows: [
        ['Reg. No.', vehicleReg],
        ['Make & Model', vehicleMake],
        ['Kilometres', kilometres],
      ],
    },
  }
}

// ----- Invoice PDF -----

export async function generateInvoicePdf(invoice, settings, customer, vehicle) {
  const inv = invoice || {}
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const font = await loadFont(doc)

  const profile = (settings && settings.profile) || {}
  const policies = (settings && settings.policies) || {}
  const payment = (settings && settings.payment) || {}
  const links = (settings && settings.links) || {}
  const businessName = profile.businessName || 'JMS CAR SERVICE'
  const documentSettings = (settings && settings.documents && settings.documents.invoice) || {}
  const qrConfig = documentSettings.qr || {}

  const balance = invoiceBalanceOf(inv)
  const { upiImage, reviewImage, mapsImage } = await loadQrImages(qrConfig, payment, links, inv.invoiceNo, balance)

  const details = detailsFor(inv, customer, vehicle)
  const rows = buildPdfRows(inv)
  DENSITY = rows.length > 30 ? 'compact' : 'normal'
  LAYOUT = computeLayout(inv)
  COL = LAYOUT.cols
  const summary = buildInvoicePdfSummary(inv)
  // Terms come from the invoice copy only. A saved invoice never picks up later
  // policy changes; new invoices copy the saved terms when they are created.
  const termsText = String(inv.terms || '').trim()
  const slogan = String(policies.invoiceFooterMessage || policies.footerSlogan || 'Drive Safe... Always!').trim()

  const nonGst = inv.billType === 'non_gst'
  const state = {
    y: 0,
    businessName,
    nonGst,
    lineText: [inv.invoiceNo, details.customerName, details.vehicleReg].filter(Boolean).join('  \u00b7  '),
  }

  const summaryH = summary.body.length * ROW_H + BAND_H + summary.extra.length * ROW_H
  const showUpi = Boolean(upiImage)
  const showStrip = Boolean(reviewImage || mapsImage || slogan)
  const showOfWhich = ofWhichVisible(inv, policies)
  const termsH = termsHeight(doc, font, termsText, CONTENT_W, true)
  const ofWhichH = showOfWhich ? (categoryItems(null, null, inv, policies).items.length > 3 ? 7 : 5) : 0
  const stripH = showStrip ? 14 : 0
  const endBlockH = 46 + (showOfWhich ? 3 + ofWhichH : 0) + 4
  const reservedEnd = Math.min(120, Math.max(summaryH + 12, endBlockH))

  const header = await drawHeader(doc, settings, nonGst ? 'nongst-invoice' : 'invoice')
  state.y = header.bottomY
  const titleLabels = [
    ['Invoice No.', inv.invoiceNo || '\u2014'],
    ['Date', formatDate(inv.date) || '\u2014'],
    ['Status', invoiceStatusLabel(inv.status || 'unpaid')],
  ]
  if (nonGst) titleLabels.push(['Bill type', 'Non-GST'])
  state.y = drawTitleBar(doc, font, state.y, nonGst ? 'INVOICE' : 'TAX INVOICE', titleLabels)
  state.y = drawDetailsCards(doc, font, state.y, details.left, details.right)
  drawTable(doc, font, state, rows, reservedEnd)

  // Unified final footer: 3 zones across the page width.
  const zone1W = 64
  const zone2W = 68
  const zone3W = 64
  const zone1X = M
  const zone2X = M + zone1W
  const zone3X = M + zone1W + zone2W
  const qrCardH = 24
  const footerH = Math.max(termsH > 0 ? termsH : 0, qrCardH, summaryH)
  let y = state.y
  const ensure = (needed) => {
    if (y + needed > BOTTOM) {
      doc.addPage()
      state.y = drawSlimHeader(doc, font, businessName, state.lineText)
      y = state.y
    }
  }
  if (showOfWhich) {
    const stripH = categoryItems(null, null, inv, policies).items.length > 3 ? 7 : 5
    ensure(2.5 + stripH)
    y += 2.5
    drawOfWhichStrip(doc, font, M, y, CONTENT_W, inv, policies)
    y += stripH + 2
  }
  ensure(footerH + 2)
  const footerY = y
  // Zone 1: Terms & Conditions.
  if (termsH > 0) {
    drawTerms(doc, font, zone1X, footerY, zone1W, termsText, 'Terms & Conditions', true)
  }
  // Zone 2: Payment & Review QR cards side by side.
  if (showUpi) {
    drawUpiCard(doc, font, zone2X, footerY, 42, UPI_H, upiImage, payment.upiId, balance)
  }
  if (showStrip && reviewImage) {
    drawQrCard(doc, font, zone2X + 44, footerY, 24, qrCardH, reviewImage, 'Rate Us on Google')
  } else if (showStrip && mapsImage) {
    drawQrCard(doc, font, zone2X + 44, footerY, 24, qrCardH, mapsImage, 'Find Our Location')
  }
  // Zone 3: Totals + amount in words + signature.
  drawSummaryPanel(doc, font, zone3X, footerY, zone3W, summary.body, summary.grand, summary.extra)
  let ty = footerY + summaryH + 2
  if (inv.grandTotal) {
    doc.setFont(font, 'italic')
    doc.setFontSize(6.5)
    doc.setTextColor(...MUTED)
    doc.text(fitOneLine(doc, amountInWords(round2(inv.grandTotal)), zone3W), zone3X, ty)
    doc.setTextColor(0, 0, 0)
    ty += 4
  }
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.3)
  doc.line(zone3X + 6, ty + 6, zone3X + zone3W - 2, ty + 6)
  doc.setFont(font, 'normal')
  doc.setFontSize(6.5)
  doc.setTextColor(...SLATE)
  doc.text('For JMS CAR SERVICE - Authorized Signatory', zone3X + zone3W - 2, ty + 10, { align: 'right' })
  doc.setTextColor(0, 0, 0)
  y = footerY + footerH + 2
  state.y = y

  drawContactBar(doc, font, businessName, profile)
  drawFooters(doc, font, businessName, inv.invoiceNo || 'Invoice')
  return doc.output('blob')
}

// ----- Payment receipt PDF -----

export async function generateReceiptPdf(paymentRecord, invoice, settings, customer, vehicle) {
  const p = paymentRecord || {}
  const inv = invoice || {}
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const font = await loadFont(doc)

  const profile = (settings && settings.profile) || {}
  const policies = (settings && settings.policies) || {}
  const payment = (settings && settings.payment) || {}
  const links = (settings && settings.links) || {}
  const businessName = profile.businessName || 'JMS CAR SERVICE'
  const documentSettings = (settings && settings.documents && settings.documents.paymentReceipt) || {}
  const qrConfig = documentSettings.qr || {}

  const balance = paymentBalanceAfter(p, inv)
  const { upiImage, reviewImage, mapsImage } = await loadQrImages(
    qrConfig,
    payment,
    links,
    p.receiptNo || inv.invoiceNo,
    balance,
  )

  const details = detailsFor(inv, customer, vehicle)
  const summaryRows = buildReceiptPdfSummary(p, inv)
  const grand = { label: 'Amount Received', value: round2(p.amount) }
  const noteText = String(policies.paymentReceiptFooter || policies.receiptFooter || '').trim()
  const slogan = String(policies.footerSlogan || 'Drive Safe... Always!').trim()

  const state = {
    y: 0,
    businessName,
    lineText: [p.receiptNo, details.customerName, details.vehicleReg].filter(Boolean).join('  \u00b7  '),
  }

  const summaryH = summaryRows.length * ROW_H + BAND_H
  const reservedEnd = summaryH + 12 + 26

  const header = await drawHeader(doc, settings, 'paymentReceipt')
  state.y = header.bottomY
  state.y = drawTitleBar(doc, font, state.y, 'PAYMENT RECEIPT', [
    ['Receipt No.', p.receiptNo || '\u2014'],
    ['Date', formatDate(p.date) || '\u2014'],
    ['Invoice No.', inv.invoiceNo || '\u2014'],
  ])
  state.y = drawDetailsCards(doc, font, state.y, details.left, details.right)

  // Amount band.
  {
    const bandY = state.y
    const bandH = 22
    doc.setFillColor(...PALE)
    doc.setDrawColor(...LIGHT_BLUE)
    doc.setLineWidth(0.4)
    doc.roundedRect(M, bandY, CONTENT_W, bandH, 2, 2, 'FD')
    doc.setFont(font, 'normal')
    doc.setFontSize(9)
    doc.setTextColor(...MUTED)
    doc.text('Amount Received', M + 5, bandY + 8)
    doc.setFontSize(18)
    doc.setTextColor(...NAVY)
    strong(doc, `${rupee} ${numberText(p.amount)}`, M + 5, bandY + 17)

    const methodLabel = methodLabelOf(p.method)
    doc.setFont(font, 'normal')
    doc.setFontSize(9)
    doc.setTextColor(...SLATE)
    if (methodLabel) {
      doc.text(fitOneLine(doc, `Paid by ${methodLabel}`, CONTENT_W - 10), M + CONTENT_W - 5, bandY + 9, { align: 'right' })
    }
    if (p.notes) {
      doc.setFontSize(8)
      doc.setTextColor(...MUTED)
      doc.text(fitOneLine(doc, `Note: ${p.notes}`, CONTENT_W - 10), M + CONTENT_W - 5, bandY + 15, { align: 'right' })
    }
    doc.setTextColor(0, 0, 0)
    state.y = bandY + bandH + 5
  }

  // End block: UPI beside summary, then the note and the QR strip.
  const leftColW = CONTENT_W - SUMMARY_W - 6
  const noteH = termsHeight(doc, font, noteText, CONTENT_W, false)
  const showUpi = Boolean(upiImage)
  const showStrip = Boolean(reviewImage || mapsImage || slogan)
  const rowAH = Math.max(showUpi ? UPI_H : 0, summaryH)
  let y = state.y
  const ensure = (needed) => {
    if (y + needed > BOTTOM) {
      doc.addPage()
      state.y = drawSlimHeader(doc, font, businessName, state.lineText)
      y = state.y
    }
  }
  ensure(rowAH)
  if (showUpi) drawUpiCard(doc, font, M, y, leftColW, UPI_H, upiImage, payment.upiId, balance)
  drawSummaryPanel(doc, font, M + CONTENT_W - SUMMARY_W, y, SUMMARY_W, summaryRows, grand, [])
  y += rowAH
  if (noteH > 0) {
    ensure(4 + noteH)
    y += 4
    drawTerms(doc, font, M, y, CONTENT_W, noteText, 'Note', false)
    y += noteH
  }
  if (showStrip) {
    ensure(3 + 14)
    y += 3
    drawStrip(doc, font, y, reviewImage, mapsImage, slogan)
    y += 14
  }
  state.y = y

  drawContactBar(doc, font, businessName, profile)
  drawFooters(doc, font, businessName, p.receiptNo || inv.invoiceNo || 'Receipt')
  return doc.output('blob')
}
