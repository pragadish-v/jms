// Estimate and quotation PDF entry points. The layout engine is shared with
// invoices in src/pdf/core.js. The header helper and drawing primitives below
// are also used by the invoice receipt and report PDFs.

export { buildPdfRows, buildPdfSummary } from './core.js'
import { generateDocumentPdf } from './core.js'
import { loadFont, imageAspect, strong, fitOneLine, wrapLines } from './primitives.js'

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
  const logoBox = { id: 'logo', x: 7, y: 8, w: 38, h: 18, truncated: false }
  addBox(logoBox)
  const logoAspect = logo ? await imageAspect(logo) : 1
  if (logo) {
    const aspect = logoAspect && logoAspect > 0 ? logoAspect : 1
    let w = 38
    let h = 38 / aspect
    if (h > 18) { h = 18; w = 18 * aspect }
    try {
      const mime = String(logo).match(/^data:(image\/[a-z+]+);/i)
      const fmt = mime && /png/i.test(mime[1]) ? 'PNG' : mime && /webp/i.test(mime[1]) ? 'WEBP' : 'JPEG'
      doc.addImage(logo, fmt, 7 + (38 - w) / 2, 8 + (18 - h) / 2, w, h)
    } catch {
      // Ignore a broken logo.
    }
  }

  // Vertical navy bar between the logo and the name.
  doc.setDrawColor(...NAVY)
  doc.setLineWidth(0.8)
  doc.line(47, 7.5, 47, 26.5)
  addBox({ id: 'divider', x: 46.6, y: 7.5, w: 0.8, h: 19, truncated: false })

  const textX = 52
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


export async function generateEstimatePdf(estimate, settings, customer, vehicle, debug) {
  const docData = estimate || {}
  const kind = docData.documentType === 'quotation' ? 'quotation' : 'estimate'
  return generateDocumentPdf(kind, docData, settings, customer, vehicle, debug)
}

// Shared PDF helpers for invoice, receipt and report PDFs.
export {
  loadFont, imageAspect, strong, fitOneLine, wrapLines,
  drawDocIcon, drawPersonIcon, drawCarIcon, drawPhoneIcon, drawMailIcon, drawPin, drawCheckBadge,
}
