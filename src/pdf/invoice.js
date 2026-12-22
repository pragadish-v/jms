// Invoice and payment receipt PDFs (Phase 9).
// Layout follows the estimate PDF: the same header, table, summary and footer
// come from src/pdf/estimate.js. Amounts come from the saved invoice document.

import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { makeQrDataUrl } from '../qr/generate.js'
import { buildUpiUri, cleanQrUrl } from '../qr/links.js'
import { formatDate, formatIndianNumber } from '../utils/format.js'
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
const M = 12
const CONTENT_W = PAGE_W - 2 * M

const CONTACT_H = 14
const CONTACT_Y = 265
const FOOTER_LINE_Y = 283
const FOOTER_TEXT_Y = 287
const BOTTOM = CONTACT_Y - 4

const NAVY = [17, 39, 90]
const BLUE = [37, 99, 235]
const LIGHT_BLUE = [219, 234, 254]
const PALE = [238, 244, 252]
const LINE = [203, 213, 225]
const SLATE = [51, 65, 85]
const MUTED = [100, 116, 139]
const GREEN = [22, 122, 88]

const COL = [9, 68, 22, 15, 24, 27, 21]
const rupee = '\u20B9'

const CATEGORY_LABELS = { spares: 'Spares', labour: 'Labour', machineries: 'Machineries' }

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

// Rows for a payment receipt PDF. Pure and unit-tested.
export function buildReceiptPdfSummary(payment, invoice) {
  const inv = invoice || {}
  const balance = invoiceBalanceOf(inv)
  return [
    { label: 'Invoice Total', value: round2(inv.grandTotal) },
    { label: 'Total Paid', value: round2(inv.paidAmount) },
    { label: 'Balance Due', value: balance, strong: balance > 0 },
  ]
}

// ----- Shared drawing helpers -----

function rowHeight(doc, font, row) {
  doc.setFont(font, 'normal')
  if (row.type === 'group') {
    doc.setFontSize(9)
    const lines = doc.splitTextToSize(row.heading || ' ', COL[1] + COL[2] - 4).length
    return Math.max(5.8, lines * 3.6 + 2.3)
  }
  doc.setFontSize(8.5)
  const lines = doc.splitTextToSize(row.description || ' ', COL[1] - 3.2).length
  return Math.max(5.8, lines * 3.6 + 2.3)
}

function bodyFor(rows) {
  return rows.map((row) => {
    if (row.type === 'group') {
      return [
        { content: String(row.number), styles: { fillColor: LIGHT_BLUE, textColor: NAVY, fontSize: 9, halign: 'center' } },
        { content: row.heading, colSpan: 2, styles: { fillColor: LIGHT_BLUE, textColor: NAVY, fontSize: 9 } },
        { content: '', styles: { fillColor: LIGHT_BLUE } },
        { content: '', styles: { fillColor: LIGHT_BLUE } },
        { content: numberText(row.subtotal), styles: { fillColor: LIGHT_BLUE, textColor: NAVY, fontSize: 9, halign: 'right' } },
        { content: '', styles: { fillColor: LIGHT_BLUE } },
      ]
    }
    const base = row.noCharge ? { textColor: MUTED } : {}
    return [
      { content: '', styles: base },
      { content: row.description, styles: base },
      { content: row.category, styles: { ...base, halign: 'center' } },
      { content: row.qty, styles: { ...base, halign: 'right' } },
      { content: row.rate, styles: { ...base, halign: 'right' } },
      { content: row.amount, styles: { ...base, halign: 'right' } },
      { content: row.gst, styles: { ...base, halign: 'right' } },
    ]
  })
}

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

function drawTitleBar(doc, font, y, title, labels) {
  doc.setFillColor(...NAVY)
  doc.roundedRect(M, y, CONTENT_W, 16, 2, 2, 'F')

  drawDocIcon(doc, M + 5, y + 5)
  doc.setTextColor(255, 255, 255)
  doc.setFont(font, 'normal')
  doc.setFontSize(16.5)
  strong(doc, title, M + 15, y + 12.4)

  doc.setDrawColor(120, 145, 200)
  doc.setLineWidth(0.4)
  doc.line(M + 112, y + 4, M + 112, y + 15)

  let ly = y + 6.6
  doc.setFontSize(8.2)
  labels.forEach(([label, value]) => {
    doc.setTextColor(190, 208, 240)
    doc.text(label, M + 117, ly)
    doc.setTextColor(255, 255, 255)
    doc.text(fitOneLine(doc, String(value), 40), M + 147, ly)
    ly += 4.5
  })
  doc.setTextColor(0, 0, 0)
  return y + 18
}

function drawDetailsCards(doc, font, y, left, right) {
  const h = 26
  const gap = 4
  const cardW = (CONTENT_W - gap) / 2
  const x2 = M + cardW + gap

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

  const row = (x, label, value, rowY) => {
    doc.setFont(font, 'normal')
    doc.setFontSize(8.6)
    doc.setTextColor(...MUTED)
    doc.text(label, x + 3, rowY)
    doc.text(':', x + 24, rowY)
    doc.setTextColor(...SLATE)
    doc.text(fitOneLine(doc, value, cardW - 28), x + 27, rowY)
  }

  left.rows.slice(0, 3).forEach(([label, value], i) => row(M, label, value, y + 13 + i * 5))
  right.rows.slice(0, 3).forEach(([label, value], i) => row(x2, label, value, y + 13 + i * 5))

  return y + h + 5
}

function drawTableHeaderRow(doc, font, y) {
  doc.setFillColor(...NAVY)
  doc.rect(M, y, CONTENT_W, 7.5, 'F')
  doc.setFont(font, 'normal')
  doc.setFontSize(8.6)
  doc.setTextColor(255, 255, 255)
  const headers = ['#', 'Description', 'Category', 'Qty', `Rate (${rupee})`, `Amount (${rupee})`, 'GST (%)']
  let x = M
  headers.forEach((label, i) => {
    const align = i >= 3 ? 'right' : i === 0 ? 'center' : 'left'
    const tx = align === 'right' ? x + COL[i] - 1.6 : align === 'center' ? x + COL[i] / 2 : x + 1.6
    doc.text(label, tx, y + 5, { align })
    x += COL[i]
  })
  return y + 7.5
}

function drawTableSlice(doc, font, slice, y) {
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M, bottom: 0 },
    tableWidth: CONTENT_W,
    theme: 'grid',
    body: bodyFor(slice),
    styles: {
      font,
      fontSize: 8.5,
      cellPadding: { top: 1.2, right: 1.6, bottom: 1.2, left: 1.6 },
      lineColor: [241, 245, 249],
      lineWidth: 0.15,
      textColor: SLATE,
      overflow: 'linebreak',
      valign: 'middle',
    },
    columnStyles: {
      0: { cellWidth: COL[0], halign: 'center' },
      1: { cellWidth: COL[1], halign: 'left' },
      2: { cellWidth: COL[2], halign: 'center' },
      3: { cellWidth: COL[3], halign: 'right' },
      4: { cellWidth: COL[4], halign: 'right' },
      5: { cellWidth: COL[5], halign: 'right' },
      6: { cellWidth: COL[6], halign: 'right' },
    },
    rowPageBreak: 'avoid',
    showHead: 'never',
  })
}

function drawTable(doc, font, state, rows, reservedEnd) {
  state.y = drawTableHeaderRow(doc, font, state.y)
  if (rows.length === 0) return
  const heights = rows.map((row) => rowHeight(doc, font, row))
  let index = 0
  while (index < rows.length) {
    const available = BOTTOM - reservedEnd - state.y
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
      state.y = drawTableHeaderRow(doc, font, state.y)
    }
  }
  state.y += 4
}

const ROW_H = 5.8
const BAND_H = 8.0

function drawSummaryPanel(doc, font, x, y, width, body, grand, extra) {
  const extraRows = Array.isArray(extra) ? extra : []
  const height = body.length * ROW_H + BAND_H + extraRows.length * ROW_H
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.4)
  doc.roundedRect(x, y, width, height, 1.5, 1.5, 'FD')

  doc.setFont(font, 'normal')
  let ry = y + 4.4
  body.forEach((row) => {
    doc.setFontSize(8.6)
    doc.setTextColor(...SLATE)
    doc.text(row.label, x + 3, ry)
    doc.setTextColor(...NAVY)
    doc.text(`${rupee} ${numberText(row.value)}`, x + width - 3, ry, { align: 'right' })
    doc.setDrawColor(226, 232, 240)
    doc.setLineWidth(0.2)
    doc.line(x + 1.5, ry + 2.1, x + width - 1.5, ry + 2.1)
    ry += ROW_H
  })

  const bandY = y + body.length * ROW_H
  doc.setFillColor(...NAVY)
  doc.roundedRect(x, bandY, width, BAND_H, 1.5, 1.5, 'F')
  doc.rect(x, bandY, width, 2, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFontSize(9.5)
  strong(doc, grand.label || 'Grand Total', x + 3, bandY + BAND_H - 3.2)
  doc.setFontSize(10.5)
  strong(doc, `${rupee} ${numberText(grand.value)}`, x + width - 3, bandY + BAND_H - 3.1, { align: 'right' })

  ry = bandY + BAND_H + 4.4
  extraRows.forEach((row) => {
    doc.setFont(font, 'normal')
    doc.setFontSize(8.6)
    doc.setTextColor(...SLATE)
    doc.text(row.label, x + 3, ry)
    if (row.strong) {
      doc.setFont(font, 'bold')
      doc.setTextColor(...NAVY)
    } else {
      doc.setTextColor(...NAVY)
    }
    doc.text(`${rupee} ${numberText(row.value)}`, x + width - 3, ry, { align: 'right' })
    doc.setFont(font, 'normal')
    doc.setDrawColor(226, 232, 240)
    doc.setLineWidth(0.2)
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

function termsHeight(doc, text, width) {
  if (!text) return 0
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.6)
  const lines = doc.splitTextToSize(text, width - 7)
  return 11.0 + lines.length * 3.0 + 2
}

function drawTerms(doc, font, x, y, width, text, title) {
  if (!text) return 0
  doc.setFont(font, 'normal')
  doc.setFontSize(7.6)
  const lines = doc.splitTextToSize(text, width - 7)
  const height = 11.0 + lines.length * 3.0 + 2
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.35)
  doc.roundedRect(x, y, width, height, 1.5, 1.5, 'S')
  drawCheckBadge(doc, x + 5, y + 5.5)
  doc.setTextColor(...NAVY)
  doc.setFontSize(9)
  strong(doc, title || 'Terms & Conditions', x + 9, y + 6.9)

  doc.setTextColor(...SLATE)
  doc.setFontSize(7.6)
  let ty = y + 13
  lines.forEach((line, i) => {
    const prefix = lines.length > 1 ? `${i + 1}. ` : ''
    doc.text(`${prefix}${line}`.trim(), x + 3.5, ty)
    ty += 3.0
  })
  doc.setTextColor(0, 0, 0)
  return height
}

const UPI_H = 26
const SUMMARY_W = 96

function drawUpiCard(doc, font, x, y, width, height, upiImage, upiId) {
  doc.setFillColor(...PALE)
  doc.setDrawColor(...LIGHT_BLUE)
  doc.setLineWidth(0.4)
  doc.roundedRect(x, y, width, height, 2, 2, 'FD')
  if (upiImage) {
    try {
      doc.addImage(upiImage, 'PNG', x + 3, y + 3, 22, 22)
    } catch {
      // Ignore a failed QR image.
    }
  }
  doc.setTextColor(...NAVY)
  doc.setFont(font, 'normal')
  doc.setFontSize(10)
  strong(doc, 'Pay by UPI', x + 28, y + 9)
  doc.setFontSize(7.4)
  doc.setTextColor(...MUTED)
  doc.text('Scan the QR code to pay', x + 28, y + 14)
  doc.setFillColor(255, 255, 255)
  doc.roundedRect(x + 28, y + 17, width - 31, 7.5, 3.6, 3.6, 'F')
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.3)
  doc.roundedRect(x + 28, y + 17, width - 31, 7.5, 3.6, 3.6, 'S')
  doc.setTextColor(...NAVY)
  doc.setFontSize(7.6)
  doc.text(fitOneLine(doc, upiId || '', width - 35), x + 28 + (width - 31) / 2, y + 22, { align: 'center' })
  doc.setTextColor(0, 0, 0)
}

function drawQrCard(doc, font, x, y, width, height, image, title) {
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.35)
  doc.roundedRect(x, y, width, height, 1.5, 1.5, 'S')
  if (image) {
    try {
      const qrSize = 20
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
  const cardH = 27
  const gap = 4
  const leftSlot = reviewImage ? cardW + gap : 0
  const rightSlot = mapsImage ? cardW + gap : 0
  const sloganW = CONTENT_W - leftSlot - rightSlot
  let cx = M
  if (reviewImage) {
    drawQrCard(doc, font, cx, y, cardW, cardH, reviewImage, 'Rate Us on Google')
    cx += cardW + gap
  }
  if (slogan) {
    doc.setTextColor(...NAVY)
    doc.setFont(font, 'normal')
    doc.setFontSize(11)
    strong(doc, slogan, cx + sloganW / 2, y + cardH / 2, { align: 'center' })
    doc.setDrawColor(...GREEN)
    doc.setLineWidth(0.6)
    const sw = doc.getTextWidth(slogan)
    doc.line(cx + sloganW / 2 - sw / 2, y + cardH / 2 + 1.6, cx + sloganW / 2 + sw / 2, y + cardH / 2 + 1.6)
    doc.setTextColor(0, 0, 0)
  }
  cx += sloganW + gap
  if (mapsImage) {
    drawQrCard(doc, font, cx, y, cardW, cardH, mapsImage, 'Find Us on Maps')
  }
  return cardH
}

function drawOfWhichStrip(doc, font, x, y, width, invoice, policies) {
  const spares = round2(invoice.sparesSubtotal)
  const labour = round2(invoice.labourSubtotal)
  const mach = round2(invoice.machineriesSubtotal)
  const show = Boolean(policies.showCategorySubtotals) || spares !== 0 || labour !== 0 || mach !== 0
  if (!show) return 0
  const h = 7
  doc.setFillColor(241, 245, 249)
  doc.roundedRect(x, y, width, h, 1.5, 1.5, 'F')
  doc.setFont(font, 'normal')
  doc.setFontSize(7.6)
  doc.setTextColor(...MUTED)
  doc.text('Of which:', x + 3, y + 4.6)
  let cx = x + 22
  const items = [
    ['Spares', spares],
    ['Labour', labour],
    ['Machineries', mach],
  ]
  items.forEach(([label, value]) => {
    doc.setTextColor(...MUTED)
    doc.text(`${label}:`, cx, y + 4.6)
    cx += doc.getTextWidth(`${label}:`) + 1.5
    doc.setTextColor(...SLATE)
    doc.text(`${rupee} ${numberText(value)}`, cx, y + 4.6)
    cx += doc.getTextWidth(`${rupee} ${numberText(value)}`) + 6
  })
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
    doc.setLineWidth(0.3)
    doc.line(M, FOOTER_LINE_Y, PAGE_W - M, FOOTER_LINE_Y)
    doc.setFont(font, 'normal')
    doc.setFontSize(7.6)
    doc.setTextColor(...MUTED)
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
  const customerName = (customer && customer.name) || inv.customerName || ''
  const customerMobile = (customer && customer.mobile) || ''
  const customerAddress = (customer && customer.address) || ''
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
  const summary = buildInvoicePdfSummary(inv)
  const termsText = String(inv.terms || policies.salesInvoiceTerms || '').trim()
  const slogan = String(policies.footerSlogan || 'Drive Safe... Always!').trim()

  const state = {
    y: 0,
    businessName,
    lineText: [inv.invoiceNo, details.customerName, details.vehicleReg].filter(Boolean).join('  \u00b7  '),
  }

  const summaryH = summary.body.length * ROW_H + BAND_H + summary.extra.length * ROW_H
  const reservedEnd = summaryH + 12

  const header = await drawHeader(doc, settings, 'invoice')
  state.y = header.bottomY
  state.y = drawTitleBar(doc, font, state.y, 'TAX INVOICE', [
    ['Invoice No.', inv.invoiceNo || '\u2014'],
    ['Date', formatDate(inv.date) || '\u2014'],
    ['Status', invoiceStatusLabel(inv.status || 'unpaid')],
  ])
  state.y = drawDetailsCards(doc, font, state.y, details.left, details.right)
  drawTable(doc, font, state, rows, reservedEnd)

  // End block: UPI and terms on the left, summary on the right, QR strip below.
  const leftColW = CONTENT_W - SUMMARY_W - 6
  const termsH = termsHeight(doc, termsText, leftColW)
  const showUpi = Boolean(upiImage)
  const leftColH = (showUpi ? UPI_H : 0) + (termsH > 0 ? (showUpi ? 6 : 0) + termsH : 0)
  const stripH = 27
  const rightColH = summaryH + 9
  const totalH = Math.max(leftColH, rightColH) + 2 + stripH
  if (state.y + totalH > CONTACT_Y) {
    doc.addPage()
    state.y = drawSlimHeader(doc, font, businessName, state.lineText)
  }
  {
    const y = state.y
    if (showUpi) drawUpiCard(doc, font, M, y, leftColW, UPI_H, upiImage, payment.upiId)
    if (termsText) drawTerms(doc, font, M, y + (showUpi ? UPI_H + 6 : 0), leftColW, termsText)
    const sx = M + CONTENT_W - SUMMARY_W
    drawSummaryPanel(doc, font, sx, y, SUMMARY_W, summary.body, summary.grand, summary.extra)
    drawOfWhichStrip(doc, font, sx, y + summaryH + 2, SUMMARY_W, inv, policies)
    const bottomY = y + Math.max(leftColH, rightColH) + 2
    drawStrip(doc, font, bottomY, reviewImage, mapsImage, slogan)
    state.y = bottomY + stripH + 4
  }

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

  const balance = invoiceBalanceOf(inv)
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

  // End block: UPI and note on the left, summary on the right, QR strip below.
  const leftColW = CONTENT_W - SUMMARY_W - 6
  const noteH = termsHeight(doc, noteText, leftColW)
  const showUpi = Boolean(upiImage)
  const leftColH = (showUpi ? UPI_H : 0) + (noteH > 0 ? (showUpi ? 6 : 0) + noteH : 0)
  const stripH = 27
  const totalH = Math.max(leftColH, summaryH) + 2 + stripH
  if (state.y + totalH > CONTACT_Y) {
    doc.addPage()
    state.y = drawSlimHeader(doc, font, businessName, state.lineText)
  }
  {
    const y = state.y
    if (showUpi) drawUpiCard(doc, font, M, y, leftColW, UPI_H, upiImage, payment.upiId)
    if (noteText) drawTerms(doc, font, M, y + (showUpi ? UPI_H + 6 : 0), leftColW, noteText, 'Note')
    drawSummaryPanel(doc, font, M + CONTENT_W - SUMMARY_W, y, SUMMARY_W, summaryRows, grand, [])
    const bottomY = y + Math.max(leftColH, summaryH) + 2
    drawStrip(doc, font, bottomY, reviewImage, mapsImage, slogan)
    state.y = bottomY + stripH + 4
  }

  drawContactBar(doc, font, businessName, profile)
  drawFooters(doc, font, businessName, p.receiptNo || inv.invoiceNo || 'Receipt')
  return doc.output('blob')
}
