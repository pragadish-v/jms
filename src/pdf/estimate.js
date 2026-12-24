import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { makeQrDataUrl } from '../qr/generate.js'
import { buildQrPayloads } from '../qr/links.js'
import { formatDate, formatIndianNumber } from '../utils/format.js'
import { isNoChargeLine } from '../utils/estimates.js'

// A4 portrait, millimetres.
const PAGE_W = 210
const PAGE_H = 297
const M = 7
const CONTENT_W = PAGE_W - 2 * M

const CONTACT_H = 14
const CONTACT_Y = 289
const FOOTER_LINE_Y = 291
const FOOTER_TEXT_Y = 294
const BOTTOM = CONTACT_Y - 4 // content must end here

const NAVY = [17, 39, 90]
const BLUE = [37, 99, 235]
const LIGHT_BLUE = [219, 234, 254]
const PALE = [238, 244, 252]
const LINE = [30, 41, 59]
const SLATE = [30, 41, 59]
const MUTED = [51, 65, 85]
const DARK = [0, 0, 0]
let DENSITY = 'normal'
const GREEN = [22, 122, 88]

let COL = [9, 68, 22, 15, 24, 27, 21]
let LAYOUT = null

function computeLayout(estimate) {
  const billType = estimate && estimate.billType === 'non_gst' ? 'nongst' : 'gst'
  const bodyshop = round2(estimate && estimate.tinkeringSubtotal) > 0 || round2(estimate && estimate.paintingSubtotal) > 0
  if (bodyshop) {
    if (billType === 'gst') {
      return { cols: [7.5, 73, 13.5, 10.5, 18, 18, 18, 18.5, 19], headers: ['Sl.', 'Name of Work / Description', 'HSN/SAC', 'Qty', 'Spares (Rs.)', 'Labour (Rs.)', 'Machineries (Rs.)', 'Tinkering/Paint (Rs.)', 'Amount (Rs.)'], bodyshop: true }
    }
    return { cols: [8, 86, 11, 18, 18, 18, 18.5, 18.5], headers: ['Sl.', 'Name of Work / Description', 'Qty', 'Spares (Rs.)', 'Labour (Rs.)', 'Machineries (Rs.)', 'Tinkering/Paint (Rs.)', 'Amount (Rs.)'], bodyshop: true }
  }
  if (billType === 'gst') {
    return { cols: [8, 82, 14, 12, 20, 20, 20, 20], headers: ['Sl.', 'Name of Work / Description', 'HSN/SAC', 'Qty', 'Spares (Rs.)', 'Labour (Rs.)', 'Machineries (Rs.)', 'Amount (Rs.)'], bodyshop: false }
  }
  return { cols: [8, 96, 12, 20, 20, 20, 20], headers: ['Sl.', 'Name of Work / Description', 'Qty', 'Spares (Rs.)', 'Labour (Rs.)', 'Machineries (Rs.)', 'Amount (Rs.)'], bodyshop: false }
}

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

const CATEGORY_LABELS = { spares: 'Spare Parts', labour: 'Labour', machineries: 'Machinery', tinkering: 'Tinkering', painting: 'Painting' }

function categoryLabel(value) {
  const key = String(value || '').toLowerCase()
  return CATEGORY_LABELS[key] || ''
}

// Rows for the item table. Group headings carry the group number in the #
// column and the group subtotal in the Amount column. No-charge lines show "Incl.".
export function buildPdfRows(estimate) {
  const rows = []
  const nonGst = Boolean(estimate && estimate.billType === 'non_gst')
  const groups = Array.isArray(estimate && estimate.items) ? estimate.items : []
  let number = 0
  for (const group of groups) {
    const lines = Array.isArray(group && group.lines) ? group.lines : []
    if (lines.length === 0) continue
    number += 1
    const total = lines.reduce((sum, line) => sum + (Number(line && line.amount) || 0), 0)
    const subtotal = group && typeof group.subtotal === 'number' ? group.subtotal : total
    const rawHeading = String((group && group.heading) || '').trim()
    rows.push({ type: 'group', number, heading: rawHeading, subtotal: round2(subtotal) })
    for (const line of lines) {
      const noCharge = isNoChargeLine(line)
      rows.push({
        type: 'line',
        description: String(line.description || ''),
        category: categoryLabel(line.category),
        qty: numberText(line.qty),
        rate: noCharge ? 'Incl.' : line.rate === '' || line.rate == null ? '' : numberText(line.rate),
        amount: noCharge ? 'Incl.' : line.amount == null || line.amount === '' ? '' : numberText(line.amount),
        gst: nonGst || noCharge || line.gstPercent == null ? '' : `${Number(line.gstPercent)}%`,
        hsn: String(line && (line.hsnSac || line.hsn) || ''),
        spares: noCharge ? 'Incl.' : (String(line.category || '').toLowerCase().includes('spar') ? (line.amount == null || line.amount === '' ? '' : numberText(line.amount)) : ''),
        labour: noCharge ? 'Incl.' : (String(line.category || '').toLowerCase().includes('lab') ? (line.amount == null || line.amount === '' ? '' : numberText(line.amount)) : ''),
        machineries: noCharge ? 'Incl.' : (String(line.category || '').toLowerCase().includes('mach') ? (line.amount == null || line.amount === '' ? '' : numberText(line.amount)) : ''),
        tinkeringPaint: noCharge ? 'Incl.' : (String(line.category || '').toLowerCase().includes('tink') || String(line.category || '').toLowerCase().includes('paint') ? (line.amount == null || line.amount === '' ? '' : numberText(line.amount)) : ''),
        noCharge,
      })
    }
  }
  return rows
}

// Summary rows in order. Discount and Round Off only when not zero. Category
// subtotals are rendered as a separate strip below the box.
export function buildPdfSummary(estimate, settings) {
  const e = estimate || {}
  const nonGst = e.billType === 'non_gst'
  const rates = nonGst
    ? []
    : Array.isArray(e.gstByRate)
      ? e.gstByRate.filter((r) => r && Number.isFinite(Number(r.amount)))
      : []
  const rows = [{ label: nonGst ? 'Subtotal' : 'Subtotal (Before Tax)', value: round2(e.subtotal) }]
  const treatment = e.taxTreatment === 'igst' || e.taxTreatment === 'cgst_sgst' ? e.taxTreatment : ''
  for (const rate of rates) {
    const percent = Number(rate.percent)
    const amount = round2(rate.amount)
    if (treatment === 'cgst_sgst') {
      const half = Math.round((percent / 2) * 100) / 100
      const first = round2(amount / 2)
      const second = round2(amount - first)
      rows.push({ label: `CGST (${half}%)`, value: first })
      rows.push({ label: `SGST (${half}%)`, value: second })
    } else if (treatment === 'igst') {
      rows.push({ label: `IGST (${percent}%)`, value: amount })
    } else {
      rows.push({ label: `GST (${percent}%)`, value: amount })
    }
  }
  const discount = round2(e.discount)
  if (discount !== 0) rows.push({ label: 'Discount', value: discount })
  const roundOff = round2(e.roundOff)
  if (roundOff !== 0) rows.push({ label: 'Round Off', value: roundOff })
  rows.push({ label: 'Grand Total', value: round2(e.grandTotal), grand: true })
  return rows
}

async function loadFont(doc) {
  try {
    const res = await fetch('/fonts/NotoSans-Regular.ttf')
    if (!res.ok) throw new Error('font fetch failed')
    const buffer = await res.arrayBuffer()
    const bytes = new Uint8Array(buffer)
    let binary = ''
    const chunk = 0x8000
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
    }
    doc.addFileToVFS('NotoSans-Regular.ttf', btoa(binary))
    doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'normal')
    doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'bold')
    return 'NotoSans'
  } catch {
    return 'helvetica'
  }
}

function strong(doc, text, x, y, options) {
  doc.text(text, x, y, options)
  doc.text(text, x + 0.18, y, options)
}

function fitOneLine(doc, text, width) {
  return (wrapLines(doc, text, width, 1)[0]) || ''
}

function wrapLines(doc, text, width, maxLines) {
  const value = String(text || '').replace(/\s+/g, ' ').trim()
  if (!value) return []
  let lines = doc.splitTextToSize(value, width)
  if (maxLines && lines.length > maxLines) {
    lines = lines.slice(0, maxLines)
    const last = lines[maxLines - 1]
    lines[maxLines - 1] = `${last.replace(/\s+\S*$/, '').trim()}...`
  }
  return lines
}

async function imageAspect(dataUrl) {
  if (typeof Image === 'undefined') return 1
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1)
    img.onerror = () => resolve(1)
    img.src = dataUrl
  })
}

function drawPin(doc, x, y, size = 3.5) {
  const r = size * 0.32
  doc.setFillColor(...BLUE)
  doc.circle(x, y - r * 0.6, r, 'F')
  doc.triangle(x - r, y - r * 0.3, x + r, y - r * 0.3, x, y + r * 1.6, 'F')
  doc.setFillColor(255, 255, 255)
  doc.circle(x, y - r * 0.6, r * 0.36, 'F')
}

function drawPhoneIcon(doc, x, y, size = 3.5) {
  const w = size * 0.5
  const h = size * 0.85
  doc.setFillColor(...BLUE)
  doc.roundedRect(x - w / 2, y - h / 2, w, h, w * 0.25, w * 0.25, 'F')
  doc.setFillColor(255, 255, 255)
  doc.rect(x - w * 0.25, y - h * 0.2, w * 0.5, h * 0.5, 'F')
}

function drawMailIcon(doc, x, y, size = 3.5) {
  const w = size * 0.85
  const h = size * 0.6
  doc.setDrawColor(...BLUE)
  doc.setLineWidth(0.35)
  doc.rect(x - w / 2, y - h / 2, w, h)
  doc.line(x - w / 2, y - h / 2, x, y + h / 2 - 0.2)
  doc.line(x + w / 2, y - h / 2, x, y + h / 2 - 0.2)
}

function drawDocIcon(doc, x, y) {
  doc.setFillColor(255, 255, 255)
  doc.roundedRect(x, y, 7, 9, 1, 1, 'F')
  doc.setDrawColor(...NAVY)
  doc.setLineWidth(0.35)
  for (let i = 0; i < 4; i += 1) doc.line(x + 1.4, y + 2 + i * 1.6, x + 5.6, y + 2 + i * 1.6)
}

function drawPersonIcon(doc, x, y) {
  doc.setFillColor(255, 255, 255)
  doc.circle(x, y - 1.4, 0.9, 'F')
  doc.ellipse(x, y + 0.9, 1.7, 1.4, 'F')
}

function drawCarIcon(doc, x, y) {
  doc.setFillColor(255, 255, 255)
  doc.roundedRect(x - 2.4, y - 0.2, 4.8, 1.9, 0.6, 0.6, 'F')
  doc.roundedRect(x - 1.6, y - 1.7, 3.2, 1.8, 0.8, 0.8, 'F')
  doc.setFillColor(...NAVY)
  doc.circle(x - 1.4, y + 1.9, 0.55, 'F')
  doc.circle(x + 1.4, y + 1.9, 0.55, 'F')
}

function drawCheckBadge(doc, x, y) {
  doc.setFillColor(...BLUE)
  doc.circle(x, y, 2.1, 'F')
  doc.setDrawColor(255, 255, 255)
  doc.setLineWidth(0.55)
  doc.line(x - 1, y + 0.1, x - 0.3, y + 0.9)
  doc.line(x - 0.3, y + 0.9, x + 1.1, y - 0.9)
}

export async function drawHeader(doc, settings, documentType) {
  const profile = (settings && settings.profile) || {}
  const logo = (settings && settings.logo) || ''

  const fontList = typeof doc.getFontList === 'function' ? doc.getFontList() : {}
  const font = fontList && fontList['NotoSans'] ? 'NotoSans' : 'helvetica'

  const type = String(documentType || 'estimate').toLowerCase()
  const isNonGstInvoice = type === 'nongst-invoice'
  const isInvoiceLike = type.includes('invoice') || type.includes('receipt') || type.includes('tax')

  const gstinText = String(profile.gstin || '').trim().toUpperCase()
  const showGstin = isNonGstInvoice
    ? false
    : isInvoiceLike
      ? Boolean(gstinText)
      : (Boolean(profile.showGstinOnEstimates) && Boolean(gstinText))

  const regName = String(profile.tradeName || profile.legalName || '').trim()

  const boxes = []
  const addBox = (box) => boxes.push(box)
  const PT = 0.3527777778

  // Logo slot (left).
  const logoBox = { id: 'logo', x: 7, y: 8, w: 30, h: 16, truncated: false }
  addBox(logoBox)
  const logoAspect = logo ? await imageAspect(logo) : 1
  if (logo) {
    let w = 30
    let h = 16
    if (logoAspect > 1) h = 30 / logoAspect
    else w = 16 * logoAspect
    try {
      const mime = String(logo).match(/^data:(image\/[a-z+]+);/i)
      const fmt = mime && /png/i.test(mime[1]) ? 'PNG' : mime && /webp/i.test(mime[1]) ? 'WEBP' : 'JPEG'
      doc.addImage(logo, fmt, 7 + (30 - w) / 2, 8 + (16 - h) / 2, w, h)
    } catch {
      // Ignore a broken logo.
    }
  }

  // Vertical navy bar between the logo and the name.
  doc.setDrawColor(...NAVY)
  doc.setLineWidth(0.8)
  doc.line(43, 7.5, 43, 23.5)
  addBox({ id: 'divider', x: 42.6, y: 7.5, w: 0.8, h: 16, truncated: false })

  const textX = 48
  const textMaxW = 87

  // Business name.
  doc.setTextColor(...NAVY)
  doc.setFont(font, 'normal')
  doc.setFontSize(18)
  const rawName = String(profile.businessName || 'JMS CAR SERVICE').trim()
  const nameText = fitOneLine(doc, rawName, textMaxW)
  const nameTruncated = nameText.endsWith('...') || (rawName.length > 0 && nameText.replace(/\.\.\.$/, '').trim().length < rawName.length)
  const nameW = Math.min(doc.getTextWidth(nameText), textMaxW)
  addBox({ id: 'businessName', x: textX, y: 13 - 18 * PT * 0.8, w: nameW, h: 18 * PT * 1.0, truncated: nameTruncated })
  strong(doc, nameText, textX, 13)

  // Contact rows under the name: address, phone, email.
  doc.setFont(font, 'normal')
  doc.setFontSize(9.2)
  doc.setTextColor(...SLATE)
  const iconSize = 3.8
  const iconX = textX + 1.5
  const rowTextX = textX + 5.5
  const rowMaxW = textMaxW - 5.5
  const rowLineH = 3.4
  let rowY = 17.5
  let lastBaseline = 13

  if (profile.address) {
    const addrLines = wrapLines(doc, String(profile.address).trim(), rowMaxW, 2)
    const addrTrunc = addrLines.some((l) => String(l).endsWith('...'))
    drawPin(doc, iconX, rowY - 0.4, iconSize)
    addrLines.forEach((l, i) => doc.text(l, rowTextX, rowY + i * rowLineH))
    addBox({
      id: 'contactRow1Text',
      x: rowTextX,
      y: rowY - 9.2 * PT * 0.8,
      w: rowMaxW,
      h: (addrLines.length - 1) * rowLineH + 9.2 * PT * 1.1,
      truncated: addrTrunc,
    })
    lastBaseline = rowY + (addrLines.length - 1) * rowLineH
    rowY += (addrLines.length - 1) * rowLineH + 4.2
  }

  if (profile.phone) {
    drawPhoneIcon(doc, iconX, rowY - 0.4, iconSize)
    const phoneText = String(profile.phone)
    doc.text(phoneText, rowTextX, rowY)
    addBox({ id: 'contactRow2Text', x: rowTextX, y: rowY - 9.2 * PT * 0.8, w: doc.getTextWidth(phoneText), h: 9.2 * PT * 1.1, truncated: false })
    lastBaseline = rowY
    rowY += 4.2
  }

  if (profile.email) {
    const emailLines = wrapLines(doc, String(profile.email).trim(), rowMaxW, 2)
    const emailTrunc = emailLines.some((l) => String(l).endsWith('...'))
    drawMailIcon(doc, iconX, rowY - 0.4, iconSize)
    emailLines.forEach((l, i) => doc.text(l, rowTextX, rowY + i * rowLineH))
    addBox({
      id: 'contactRow3Text',
      x: rowTextX,
      y: rowY - 9.2 * PT * 0.8,
      w: rowMaxW,
      h: (emailLines.length - 1) * rowLineH + 9.2 * PT * 1.1,
      truncated: emailTrunc,
    })
    lastBaseline = rowY + (emailLines.length - 1) * rowLineH
    rowY += (emailLines.length - 1) * rowLineH + 4.2
  }

  // Optional extra header line under the contact rows.
  const extraLine = profile.showExtraHeaderLine ? String(profile.extraHeaderLine || '').trim() : ''
  if (extraLine) {
    doc.setFont(font, 'normal')
    doc.setFontSize(8.6)
    doc.setTextColor(...NAVY)
    const extraLines = wrapLines(doc, extraLine, rowMaxW)
    const extraLineH = 3.9
    extraLines.forEach((l, i) => strong(doc, l, rowTextX, rowY + i * extraLineH))
    const extraW = Math.min(rowMaxW, Math.max(...extraLines.map((l) => doc.getTextWidth(l))))
    addBox({
      id: 'extraHeaderLine',
      x: rowTextX,
      y: rowY - 8.6 * PT * 0.8,
      w: extraW,
      h: (extraLines.length - 1) * extraLineH + 8.6 * PT * 1.1,
      truncated: false,
    })
    lastBaseline = rowY + (extraLines.length - 1) * extraLineH
    rowY += (extraLines.length - 1) * extraLineH + 4.2
  }

  // GSTIN card on the right: navy GSTIN pill, number, rule, registered name.
  const cardX = 145
  const cardW = 58
  const cardY = 7
  let cardBottom = 0
  if (showGstin) {
    const cardCentre = cardX + cardW / 2
    const regLines = regName ? wrapLines(doc, regName, cardW - 8, 2) : []
    const regTrunc = regLines.some((l) => String(l).endsWith('...'))
    const cardH = regLines.length > 0 ? 22 + (regLines.length - 1) * 3.4 : 16
    doc.setFillColor(233, 241, 254)
    doc.setDrawColor(...LIGHT_BLUE)
    doc.setLineWidth(0.25)
    doc.roundedRect(cardX, cardY, cardW, cardH, 2.5, 2.5, 'FD')

    const pillW = 26
    const pillH = 5
    const pillX = cardCentre - pillW / 2
    const pillY = cardY + 3.6
    doc.setFillColor(...NAVY)
    doc.roundedRect(pillX, pillY, pillW, pillH, 2.5, 2.5, 'F')
    doc.setTextColor(255, 255, 255)
    doc.setFont(font, 'normal')
    doc.setFontSize(8.4)
    const pillTextW = doc.getTextWidth('GSTIN')
    strong(doc, 'GSTIN', cardCentre - pillTextW / 2, pillY + 3.5)
    addBox({ id: 'gstinPill', x: pillX, y: pillY, w: pillW, h: pillH, truncated: false })

    doc.setTextColor(...NAVY)
    doc.setFontSize(12.5)
    const gstText = fitOneLine(doc, gstinText, cardW - 8)
    const gstW = doc.getTextWidth(gstText)
    const gstBaseline = cardY + 13
    strong(doc, gstText, cardCentre - gstW / 2, gstBaseline)
    addBox({ id: 'gstin', x: cardCentre - gstW / 2, y: gstBaseline - 12.5 * PT * 0.8, w: gstW, h: 12.5 * PT * 1.1, truncated: false })

    doc.setDrawColor(...NAVY)
    doc.setLineWidth(0.35)
    doc.line(cardX + 5, cardY + 16.6, cardX + cardW - 5, cardY + 16.6)

    if (regLines.length > 0) {
      doc.setFont(font, 'normal')
      doc.setFontSize(7.2)
      doc.setTextColor(...MUTED)
      const regLabel = 'Reg. name:'
      const regLabelW = doc.getTextWidth(regLabel)
      doc.text(regLabel, cardCentre - regLabelW / 2, cardY + 14.5)

      doc.setTextColor(...NAVY)
      doc.setFontSize(8.2)
      const regFirst = cardY + 17
      const regMaxW = cardW - 8
      regLines.forEach((l, i) => strong(doc, l, cardCentre - doc.getTextWidth(l) / 2, regFirst + i * 3.4))
      addBox({
        id: 'registeredName',
        x: cardCentre - Math.min(regMaxW, Math.max(...regLines.map((l) => doc.getTextWidth(l)))) / 2,
        y: regFirst - 8.2 * PT * 0.8,
        w: Math.min(regMaxW, Math.max(...regLines.map((l) => doc.getTextWidth(l)))),
        h: (regLines.length - 1) * 4.0 + 8.2 * PT * 1.1,
        truncated: regTrunc,
      })
    }
    cardBottom = cardY + cardH
  }

  // Full-width navy rule under the header.
  const ruleY = Math.max(lastBaseline + 2.5, cardBottom + 2.0)
  doc.setDrawColor(...NAVY)
  doc.setLineWidth(0.5)
  doc.line(7, ruleY, 203, ruleY)
  addBox({ id: 'rule', x: 7, y: ruleY - 0.25, w: 196, h: 0.5, truncated: false })

  doc.setTextColor(0, 0, 0)
  return { boxes, bottomY: ruleY + 5 }
}


export async function generateEstimatePdf(estimate, settings, customer, vehicle) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const font = await loadFont(doc)

  const profile = (settings && settings.profile) || {}
  const policies = (settings && settings.policies) || {}
  const payment = (settings && settings.payment) || {}
  const businessName = profile.businessName || 'JMS CAR SERVICE'

  const qr = buildQrPayloads(settings)
  const [upiImage, reviewImage, mapsImage] = await Promise.all([
    qr.upi ? makeQrDataUrl(qr.upi, 240) : Promise.resolve(''),
    qr.review ? makeQrDataUrl(qr.review, 240) : Promise.resolve(''),
    qr.maps ? makeQrDataUrl(qr.maps, 240) : Promise.resolve(''),
  ])

  const logo = (settings && settings.logo) || ''
  const logoAspect = logo ? await imageAspect(logo) : 1

  const summary = buildPdfSummary(estimate, settings)
  const rows = buildPdfRows(estimate)
  DENSITY = rows.length > 30 ? 'compact' : 'normal'
  LAYOUT = computeLayout(estimate)
  COL = LAYOUT.cols
  const termsText = String(estimate.terms || policies.estimateFooter || policies.quotationFooter || '').trim()

  const customerName = (customer && customer.name) || estimate.customerName || ''
  const customerMobile = (customer && customer.mobile) || ''
  const customerAddress = (customer && customer.address) || ''
  const vehicleReg = (vehicle && vehicle.regNo) || estimate.vehicleRegNo || ''
  const vehicleMake = vehicle ? [vehicle.make, vehicle.model].filter(Boolean).join(' ') : ''
  const kilometres = estimate.odometer != null && estimate.odometer !== '' ? `${formatIndianNumber(estimate.odometer, 0)} km` : '-'

  const state = { y: 0 }

  function drawSlimHeader() {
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
    const line = [estimate.estimateNo, customerName, vehicleReg].filter(Boolean).join('  ·  ')
    doc.text(fitOneLine(doc, line, 90), PAGE_W - M, 8, { align: 'right' })
    doc.setTextColor(0, 0, 0)
    state.y = 16
  }

  function drawTitleBar() {
    const y = state.y
    const labels = [
      ['Estimate No.', estimate.estimateNo || '\u2014'],
      ['Date', formatDate(estimate.date) || '\u2014'],
      ['Valid Till', formatDate(estimate.validTill) || '\u2014'],
    ]
    const bandH = Math.max(14, 6.0 + labels.length * 4.0)
    doc.setFillColor(255, 255, 255)
    doc.setDrawColor(...NAVY)
    doc.setLineWidth(1.2)
    doc.roundedRect(M, y, CONTENT_W, bandH, 2, 2, 'FD')

    drawDocIcon(doc, M + 5, y + bandH / 2 - 3)
    doc.setTextColor(...NAVY)
    doc.setFont(font, 'normal')
    doc.setFontSize(15)
    strong(doc, 'ESTIMATE / QUOTATION', M + 15, y + bandH / 2 + 2.2)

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
    state.y = y + bandH + 2
  }

  function drawDetailsCards() {
    const y = state.y
    const gap = 4
    const cardW = (CONTENT_W - gap) / 2
    const x2 = M + cardW + gap
    const labelX = 24
    const valueX = 27
    const valueW = cardW - valueX - 2
    const lineH = 3.9
    const firstY = 12.6
    const rowStep = 5.0

    doc.setFont(font, 'normal')
    doc.setFontSize(8.4)
    const makeRows = (pairs) => pairs.map(([label, value]) => {
      const text = String(value == null ? '' : value).trim()
      return { label, lines: text ? doc.splitTextToSize(text, valueW).slice(0, 2) : [''] }
    })
    const leftRows = makeRows([
      ['Name', customerName],
      ['Mobile', customerMobile],
      ['Address', customerAddress],
    ])
    const rightRows = makeRows([
      ['Reg. No.', vehicleReg],
      ['Make & Model', vehicleMake],
      ['Kilometres', kilometres],
    ])
    const baseOf = (rows) => {
      let base = firstY
      for (let i = 0; i < rows.length - 1; i += 1) {
        base += rowStep + Math.max(0, rows[i].lines.length - 1) * lineH
      }
      return base
    }
    const lastBottom = (rows) => baseOf(rows) + Math.max(0, rows[rows.length - 1].lines.length - 1) * lineH
    const h = Math.max(lastBottom(leftRows), lastBottom(rightRows)) + 2.4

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
    tab(M, 'Customer Details', drawPersonIcon)
    tab(x2, 'Vehicle Details', drawCarIcon)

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

    state.y = y + h + 5
  }

  function rowHeight(row) {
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

  function bodyFor(slice) {
    const compact = DENSITY === 'compact'
    const isGst = LAYOUT.headers.includes('HSN/SAC')
    return slice.map((row) => {
      if (row.type === 'group') {
        return [
          { content: String(row.number), styles: { fillColor: LIGHT_BLUE, textColor: NAVY, fontSize: compact ? 8.2 : 9, fontStyle: 'bold', halign: 'center' } },
          { content: row.heading, colSpan: COL.length - 2, styles: { fillColor: LIGHT_BLUE, textColor: NAVY, fontSize: compact ? 8.2 : 9, fontStyle: 'bold' } },
          { content: numberText(row.subtotal), styles: { fillColor: LIGHT_BLUE, textColor: NAVY, fontSize: compact ? 8.2 : 9, fontStyle: 'bold', halign: 'right' } },
        ]
      }
      const base = row.noCharge ? { textColor: MUTED } : {}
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

  function drawTableHeaderRow(y) {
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
    state.y = y + h
  }

  function drawTableSlice(slice, y) {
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
        acc[i] = { cellWidth: w, halign: i === 1 ? 'left' : i === 0 ? 'center' : 'right' }
        return acc
      }, {}),
      rowPageBreak: 'avoid',
      showHead: 'never',
    })
    state.y = doc.lastAutoTable.finalY
  }

  const summaryH = summary.filter((row) => !row.grand).length * 5.8 + 8.0
  const reservedEnd = summaryH + 8
  const categoryItems = (() => {
    const showAll = Boolean(policies.showCategorySubtotals)
    const items = [
      ['Spare Parts', round2(estimate.sparesSubtotal)],
      ['Labour', round2(estimate.labourSubtotal)],
      ['Machinery', round2(estimate.machineriesSubtotal)],
    ]
    const tink = round2(estimate.tinkeringSubtotal)
    const paint = round2(estimate.paintingSubtotal)
    if (showAll || tink !== 0) items.push(['Tinkering', tink])
    if (showAll || paint !== 0) items.push(['Painting', paint])
    return items
  })()
  const categoryStripVisible = categoryItems.some(([, value]) => value !== 0) || Boolean(policies.showCategorySubtotals)
  const categoryStripH = categoryItems.length > 3 ? 14 : 9

  function drawTable() {
    drawTableHeaderRow(state.y)
    const heights = rows.map(rowHeight)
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
      if (slice.length === 0 && index < rows.length) {
        slice.push(rows[index])
        used += heights[index]
        index += 1
      }
      drawTableSlice(slice, state.y)
      if (index < rows.length) {
        doc.addPage()
        drawSlimHeader()
        drawTableHeaderRow(state.y)
      }
    }
    state.y += 4
  }

  // ----- End block helpers -----
  const upiH = 26
  const summaryW = 96
  const leftColW = CONTENT_W - summaryW - 6
  const termsW = leftColW

  function drawUpiCard(x, y, width, height) {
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
    strong(doc, 'Pay Using UPI', x + 28, y + 9)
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
    doc.text(fitOneLine(doc, payment.upiId, width - 35), x + 28 + (width - 31) / 2, y + 22, { align: 'center' })
    doc.setTextColor(0, 0, 0)
  }

  function drawSummary(x, y, width) {
    const rowH = 5.8
    const bandH = 8.0
    const body = summary.filter((row) => !row.grand)
    const height = body.length * rowH + bandH
    doc.setFillColor(255, 255, 255)
    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.4)
    doc.roundedRect(x, y, width, height, 1.5, 1.5, 'FD')

    doc.setFont(font, 'normal')
    let ry = y + 4.4
    body.forEach((row) => {
      doc.setFont(font, 'bold')
      doc.setFontSize(8.6)
      doc.setTextColor(...DARK)
      doc.text(row.label, x + 3, ry)
      doc.setTextColor(...DARK)
      doc.text(`${rupee} ${numberText(row.value)}`, x + width - 3, ry, { align: 'right' })
      doc.setFont(font, 'normal')
      doc.setDrawColor(226, 232, 240)
      doc.setLineWidth(0.2)
      doc.line(x + 1.5, ry + 2.1, x + width - 1.5, ry + 2.1)
      ry += rowH
    })

    doc.setFillColor(...NAVY)
    doc.roundedRect(x, y + height - bandH, width, bandH, 1.5, 1.5, 'F')
    doc.rect(x, y + height - bandH, width, 2, 'F')
    doc.setTextColor(255, 255, 255)
    doc.setFontSize(9.5)
    strong(doc, 'Grand Total', x + 3, y + height - 3.2)
    doc.setFontSize(10.5)
    strong(doc, `${rupee} ${numberText(estimate.grandTotal)}`, x + width - 3, y + height - 3.1, { align: 'right' })
    doc.setTextColor(0, 0, 0)
    return height
  }

  const TERMS_SIZE = 7.8
  const TERMS_LINE_H = 3.4
  const TERMS_NUM_W = 5.4
  const TERMS_HEAD_H = 13.4

  function termsLayout(width) {
    const raw = String(termsText || '').replace(/\r\n?/g, '\n')
    const paragraphs = raw.split('\n').map((line) => line.trim()).filter(Boolean)
    if (paragraphs.length === 0) return []
    doc.setFont(font, 'normal')
    doc.setFontSize(TERMS_SIZE)
    const numbered = paragraphs.length > 1
    const lines = []
    paragraphs.forEach((paragraph, index) => {
      const clean = numbered ? paragraph.replace(/^\d+[.)]\s*/, '') : paragraph
      const num = numbered ? `${index + 1}.` : ''
      const textW = width - 7 - (num ? TERMS_NUM_W : 0)
      const wrapped = doc.splitTextToSize(clean, textW)
      wrapped.forEach((line, i) => lines.push({ num: i === 0 ? num : '', text: line }))
    })
    return lines
  }

  function termsBoxHeight(lines) {
    if (lines.length === 0) return 0
    return TERMS_HEAD_H + (lines.length - 1) * TERMS_LINE_H + 2.6
  }

  function drawTerms(x, y, width) {
    const lines = termsLayout(width)
    if (lines.length === 0) return 0
    const height = termsBoxHeight(lines)
    doc.setFillColor(255, 255, 255)
    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.35)
    doc.roundedRect(x, y, width, height, 1.5, 1.5, 'S')
    drawCheckBadge(doc, x + 5, y + 5.5)
    doc.setTextColor(...NAVY)
    doc.setFont(font, 'normal')
    doc.setFontSize(9)
    strong(doc, 'Terms & Conditions', x + 9, y + 6.9)

    doc.setTextColor(...SLATE)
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

  function drawQrCard(x, y, width, height, image, title) {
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

  function drawOfWhichStrip(x, y, width) {
    if (!categoryStripVisible) return 0
    const h = categoryStripH
    doc.setFillColor(241, 245, 249)
    doc.roundedRect(x, y, width, h, 1.5, 1.5, 'F')
    doc.setFont(font, 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(...DARK)
    doc.text('Of which:', x + 3, y + 5.6)
    const rows = categoryStripH > 9 ? [categoryItems.slice(0, 3), categoryItems.slice(3)] : [categoryItems]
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

  function drawStrip(y) {
    const cardW = 42
    const cardH = 27
    const gap = 4
    const slogan = String(policies.footerSlogan || 'Drive Safe... Always!').trim()
    const leftPresent = Boolean(reviewImage)
    const rightPresent = Boolean(mapsImage)
    const leftSlot = leftPresent ? cardW + gap : 0
    const rightSlot = rightPresent ? cardW + gap : 0
    const sloganW = CONTENT_W - leftSlot - rightSlot
    let cx = M
    if (leftPresent) {
      drawQrCard(cx, y, cardW, cardH, reviewImage, 'Give Us a Review')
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
    if (rightPresent) {
      drawQrCard(cx, y, cardW, cardH, mapsImage, 'Find Our Location')
    }
    return cardH
  }

  function drawEndBlock() {
    let y = state.y
    const ensure = (needed) => {
      if (y + needed > BOTTOM) {
        doc.addPage()
        drawSlimHeader()
        y = state.y
      }
    }
    const showUpi = Boolean(upiImage)
    const slogan = String(policies.footerSlogan || 'Drive Safe... Always!').trim()
    const showStrip = Boolean(reviewImage || mapsImage || slogan)
    const lines = termsLayout(CONTENT_W)
    const termsH = termsBoxHeight(lines)
    const rowAH = Math.max(showUpi ? upiH : 0, summaryH)

    ensure(rowAH)
    if (showUpi) drawUpiCard(M, y, leftColW, upiH)
    drawSummary(M + CONTENT_W - summaryW, y, summaryW)
    y += rowAH

    if (categoryStripVisible) {
      ensure(3 + categoryStripH)
      y += 3
      drawOfWhichStrip(M, y, CONTENT_W)
      y += categoryStripH
    }
    if (termsH > 0) {
      ensure(4 + termsH)
      y += 4
      drawTerms(M, y, CONTENT_W)
      y += termsH
    }
    if (showStrip) {
      ensure(4 + 27)
      y += 4
      drawStrip(y)
      y += 27
    }
    state.y = y
  }

  function drawContactBar() {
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
    const title = businessName.toUpperCase()
    strong(doc, title, PAGE_W - M, CONTACT_Y + 8.6, { align: 'right' })
  }

  function drawFooters() {
    const total = doc.getNumberOfPages()
    for (let i = 1; i <= total; i += 1) {
      doc.setPage(i)
      doc.setDrawColor(...LINE)
      doc.setLineWidth(0.3)
      doc.line(M, FOOTER_LINE_Y, PAGE_W - M, FOOTER_LINE_Y)
      doc.setFont(font, 'normal')
      doc.setFontSize(7.6)
      doc.setTextColor(...MUTED)
      doc.text(`${estimate.estimateNo || 'Estimate'}  \u00b7  ${businessName}`, M, FOOTER_TEXT_Y)
      doc.text(`Page ${i} of ${total}`, PAGE_W - M, FOOTER_TEXT_Y, { align: 'right' })
      doc.setTextColor(0, 0, 0)
    }
  }

  const header = await drawHeader(doc, settings, 'estimate')
  state.y = header.bottomY
  drawTitleBar()
  drawDetailsCards()
  drawTable()
  drawEndBlock()
  drawContactBar()
  drawFooters()

  return doc.output('blob')
}

// Shared PDF helpers for invoice and receipt PDFs (Phase 9).
export {
  loadFont, imageAspect, strong, fitOneLine, wrapLines,
  drawDocIcon, drawPersonIcon, drawCarIcon, drawPhoneIcon, drawMailIcon, drawPin, drawCheckBadge,
}
