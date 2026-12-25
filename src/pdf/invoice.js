// Invoice and payment receipt PDF entry points.
// Invoice PDFs use the shared master layout in src/pdf/core.js. The payment
// receipt keeps its own compact layout and reuses the paper header and
// primitives from src/pdf/estimate.js.

import { jsPDF } from 'jspdf'
import { formatDate, formatIndianNumber } from '../utils/format.js'
import { t } from '../i18n/index.js'
import { buildUpiUri, cleanQrUrl } from '../qr/links.js'
import { buildPdfSummary, generateDocumentPdf, invoiceQrFlags } from './core.js'
import { strong, fitOneLine, makeQr } from './primitives.js'
import {
  drawHeader,
  loadFont,
  drawDocIcon,
  drawPersonIcon,
  drawCarIcon,
  drawPin,
  drawPhoneIcon,
} from './estimate.js'

export { invoiceQrFlags }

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

const rupee = '\u20B9'

function numberText(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return ''
  return formatIndianNumber(n, 2)
}

function round2(value) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0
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

// Summary rows for an invoice PDF: tax breakdown, then Grand Total, then Paid
// and Balance Due. Pure and unit-tested (tests/share.test.js).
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

// ----- Invoice PDF (shared master layout) -----

export async function generateInvoicePdf(invoice, settings, customer, vehicle, debug) {
  return generateDocumentPdf('invoice', invoice || {}, settings, customer, vehicle, debug)
}

// ----- Payment receipt drawing helpers -----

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
    doc.setDrawColor(...BLUE)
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

async function loadQrImages(qrConfig, payment, links, upiNote, upiAmount) {
  const qr = invoiceQrFlags(qrConfig, upiAmount)
  const upiUri = qr.upi
    ? buildUpiUri({ upiId: payment.upiId, payeeName: payment.payeeName, amount: upiAmount, note: upiNote })
    : ''
  const reviewUrl = qr.review ? cleanQrUrl(links.reviewUrl) : ''
  const mapsUrl = qr.maps ? cleanQrUrl(links.mapsUrl) : ''
  const [upiImage, reviewImage, mapsImage] = await Promise.all([
    makeQr(upiUri, 240),
    makeQr(reviewUrl, 240),
    makeQr(mapsUrl, 240),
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
