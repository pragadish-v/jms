// Master PDF design system for GST invoices, non-GST invoices, estimates and
// quotations. One layout engine and one set of drawing helpers for all four
// document types. Amounts always come from the saved document snapshot.
//
// Design rules (from the approved mock-up):
// - A4 portrait, 7 mm side margins, 8 mm top margin and 10 mm bottom margin.
// - Black text and borders, white background, light grey fills for the table
//   header, group headings and the grand total row.
// - Sharp 0.4 mm shop banner (25 mm) + title strip (7 mm) + two-panel
//   customer/vehicle grid (5 mm sub-headers + 23 mm body), then a 3 mm gap.
//   Rounded boxes for the line-item table, footer panels and the bottom strip.
// - Table columns: SL. | Name of Work / Description | HSN/SAC (GST only) |
//   Qty | Spares | Labour | Machineries | Tinkering/Paint (only when used) |
//   Amount. Group headings are numbered 1, 2 ... and lines 1.1, 1.2 ...

import { jsPDF } from 'jspdf'
import { buildUpiUri, cleanQrUrl } from '../qr/links.js'
import { formatDate, formatIndianNumber, amountInWords } from '../utils/format.js'
import { invoiceStatusLabel } from '../utils/invoices.js'
import { estimateStatusLabel, isNoChargeLine } from '../utils/estimates.js'
import { loadFont, imageAspect, makeQr } from './primitives.js'
import { itemClassification } from '../utils/hsn.js'

export const PAGE_W = 210
export const PAGE_H = 297
export const M = 7
export const TOP = 8
export const CONTENT_W = PAGE_W - 2 * M // 194 mm
export const CONTENT_BOTTOM = PAGE_H - 10 // 287 mm
const FOOTER_LINE_Y = 288.6
const FOOTER_TEXT_Y = 291.7

const RUPEES = '\u20B9'
const BLACK = [0, 0, 0]
const GREY_FILL = [230, 230, 230] // #E6E6E6
const MUTED = [51, 51, 51] // #333333
const GRID = 0.3

const CAT_KEYS = ['spares', 'labour', 'machineries', 'tinkering', 'painting']
const CAT_SUBTOTAL_FIELDS = {
  spares: 'sparesSubtotal',
  labour: 'labourSubtotal',
  machineries: 'machineriesSubtotal',
  tinkering: 'tinkeringSubtotal',
  painting: 'paintingSubtotal',
}
const CATEGORY_LABELS = {
  spares: 'Spares',
  labour: 'Labour',
  machineries: 'Machineries',
  tinkering: 'Tinkering',
  painting: 'Painting',
}

const pt = (size) => size * 0.3527777778
const round2 = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0
}

function numberText(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return ''
  return formatIndianNumber(n, 2)
}

export function categoryKeyOf(line) {
  const raw = String((line && line.category) || '').toLowerCase()
  if (CAT_KEYS.includes(raw)) return raw
  if (raw.includes('spar')) return 'spares'
  if (raw.includes('lab')) return 'labour'
  if (raw.includes('mach')) return 'machineries'
  if (raw.includes('tink')) return 'tinkering'
  if (raw.includes('paint')) return 'painting'
  return ''
}

// Rows for the item table. Group headings carry the group number in the SL
// column and the group subtotal in `subtotal`; `categorySubtotals` keeps the
// per-category split for reports and tests. Each line carries its own amount in
// the column of its category and in the Amount column. No-charge lines print
// "Incl." in their category column. A group without a heading prints its lines
// as a flat numbered list (1, 2, 3 ...).
export function buildPdfRows(record) {
  const docData = record || {}
  const nonGst = docData.billType === 'non_gst'
  const groups = Array.isArray(docData.items) ? docData.items : []
  const rows = []
  let number = 0
  let flatNo = 0
  for (const group of groups) {
    const lines = Array.isArray(group && group.lines) ? group.lines : []
    if (lines.length === 0) continue
    const total = lines.reduce((sum, line) => sum + (Number(line && line.amount) || 0), 0)
    const subtotal = group && typeof group.subtotal === 'number' ? group.subtotal : total
    const rawHeading = String((group && group.heading) || '').trim()
    const catSub = { spares: 0, labour: 0, machineries: 0, tinkering: 0, painting: 0 }
    for (const line of lines) {
      const key = categoryKeyOf(line)
      if (key && !isNoChargeLine(line)) catSub[key] += Number(line && line.amount) || 0
    }
    const grouped = Boolean(rawHeading)
    if (grouped) {
      number += 1
      rows.push({
        type: 'group',
        number,
        heading: rawHeading,
        subtotal: round2(subtotal),
        categorySubtotals: Object.fromEntries(CAT_KEYS.map((key) => [key, round2(catSub[key])])),
        lineCount: lines.length,
      })
    }
    let lineNo = 0
    for (const line of lines) {
      lineNo += 1
      if (!grouped) flatNo += 1
      const noCharge = isNoChargeLine(line)
      const key = categoryKeyOf(line)
      const hasAmount = line && line.amount !== null && line.amount !== undefined && line.amount !== ''
      const amount = noCharge ? 'Incl.' : hasAmount ? numberText(line.amount) : ''
      const hasRate = line && line.rate !== null && line.rate !== undefined && line.rate !== ''
      const rate = noCharge ? 'Incl.' : hasRate ? numberText(line.rate) : ''
      const categoryCell = (cat) => (key === cat ? (noCharge ? 'Incl.' : amount) : '')
      const rawHsn = String((line && (line.hsnSac || line.hsn)) || '').trim()
      // The label follows the item category, not the saved text. So a saved
      // "SAC 8708" or a spare-part line that only carries a code prints the
      // right prefix. The code value itself is never changed.
      const classification = itemClassification(line && line.category)
      const codeLabel = classification === 'goods' ? 'HSN' : 'SAC'
      const hsnLabel = nonGst || noCharge || !rawHsn
        ? ''
        : /^(hsn|sac)\b/i.test(rawHsn)
          ? rawHsn
          : `${codeLabel} ${rawHsn}`
      rows.push({
        type: 'line',
        lineNo,
        sl: grouped ? `${number}.${lineNo}` : String(flatNo),
        description: String((line && line.description) || ''),
        category: CATEGORY_LABELS[key] || '',
        categoryKey: key,
        qty: line && line.qty !== null && line.qty !== undefined && line.qty !== '' ? numberText(line.qty) : '',
        rate,
        amount,
        gst: nonGst || noCharge || !line || line.gstPercent == null || line.gstPercent === '' ? '' : `${Number(line.gstPercent)}%`,
        hsn: rawHsn,
        hsnLabel,
        spares: categoryCell('spares'),
        labour: categoryCell('labour'),
        machineries: categoryCell('machineries'),
        tinkering: categoryCell('tinkering'),
        painting: categoryCell('painting'),
        tinkeringPaint: key === 'tinkering' || key === 'painting' ? (noCharge ? 'Incl.' : amount) : '',
        noCharge,
      })
    }
  }
  return rows
}

// Summary rows in order. Discount and Round Off only when not zero. Grand Total
// carries `grand: true`. Used by all four document types and by the pure tests.
export function buildPdfSummary(record) {
  const e = record || {}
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

// QR codes to draw on an invoice PDF. The UPI QR shows only when a balance is
// left. Pure and unit-tested (tests/share.test.js).
export function invoiceQrFlags(qrConfig, balance) {
  const cfg = qrConfig || {}
  const bal = Number(balance)
  return {
    upi: Boolean(cfg.upi) && Number.isFinite(bal) && bal > 0,
    review: Boolean(cfg.review),
    maps: Boolean(cfg.maps),
  }
}

// Column layout for the line-item table. Columns: SL. | Name of Work /
// Description | HSN/SAC (GST documents only) | Qty | Spares | Labour |
// Machineries | Tinkering/Paint (only when the document uses that category) |
// Amount.
export function computeColumns(record, rows) {
  const nonGst = record && record.billType === 'non_gst'
  const used = new Set((rows || []).filter((r) => r.type === 'line' && r.categoryKey).map((r) => r.categoryKey))
  if (round2(record && record.tinkeringSubtotal) > 0) used.add('tinkering')
  if (round2(record && record.paintingSubtotal) > 0) used.add('painting')
  const cats = ['spares', 'labour', 'machineries']
  if (used.has('tinkering') || used.has('painting')) cats.push('tinkeringPaint')
  const gst = !nonGst
  const defs = []
  defs.push({ key: 'sl', title: 'SL.', width: 9, align: 'center' })
  const hsnW = 19
  const qtyW = 9
  const catW = 19
  const tpW = 21
  const amountW = 21
  let fixed = 9 + qtyW + amountW + (gst ? hsnW : 0)
  for (const key of cats) fixed += key === 'tinkeringPaint' ? tpW : catW
  const descW = Math.round((CONTENT_W - fixed) * 100) / 100
  defs.push({ key: 'desc', title: 'Name of Work / Description', width: descW, align: 'left' })
  if (gst) defs.push({ key: 'hsn', title: 'HSN/SAC', width: hsnW, align: 'center' })
  defs.push({ key: 'qty', title: 'Qty', width: qtyW, align: 'right' })
  for (const key of cats) {
    defs.push({
      key,
      title: key === 'tinkeringPaint' ? 'Tinkering/Paint' : CATEGORY_LABELS[key],
      width: key === 'tinkeringPaint' ? tpW : catW,
      align: 'right',
    })
  }
  defs.push({ key: 'amount', title: 'Amount', width: amountW, align: 'right' })
  let x = M
  for (const col of defs) {
    col.x = x
    x += col.width
  }
  return { defs, cats, gst, byKey: Object.fromEntries(defs.map((col) => [col.key, col])) }
}

function resolveTerms(kind, record, policies) {
  const own = String((record && record.terms) || '').trim()
  if (own) return own
  if (kind === 'invoice' || kind === 'receipt') return ''
  // Estimates and quotations fall back to the saved Settings policies.
  const p = policies || {}
  const first = kind === 'quotation' ? p.quotationFooter : p.estimateFooter
  return [first, p.warranty, p.oldPartsPolicy, p.paymentTerms, p.vehicleParkingPolicy, p.jurisdiction]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join('\n')
}

function invoiceBalanceOf(invoice) {
  const inv = invoice || {}
  const total = round2(inv.grandTotal)
  const paid = round2(inv.paidAmount)
  if (inv.balance !== null && inv.balance !== undefined && inv.balance !== '') return round2(inv.balance)
  return round2(Math.max(0, total - paid))
}

// Main entry point. `kind` is 'invoice', 'estimate' or 'quotation'.
// `debug`, when given, receives the page plan and every drawn bounding box.
export async function generateDocumentPdf(kindArg, record, settings, customer, vehicle, debug) {
  const kind = kindArg === 'estimate' || kindArg === 'quotation' || kindArg === 'receipt' ? kindArg : 'invoice'
  const rec = record || {}
  const isInvoice = kind === 'invoice'
  const isQuotation = kind === 'quotation'
  const isReceipt = kind === 'receipt'
  const nonGst = isInvoice && rec.billType === 'non_gst'
  const profile = (settings && settings.profile) || {}
  const policies = (settings && settings.policies) || {}
  const payment = (settings && settings.payment) || {}
  const links = (settings && settings.links) || {}
  const businessName = String(profile.businessName || 'JMS CAR SERVICE').trim()
  const logo = (settings && settings.logo) || ''

  const title = isReceipt ? 'PAYMENT RECEIPT' : isInvoice ? (nonGst ? 'INVOICE' : 'TAX INVOICE') : isQuotation ? 'QUOTATION' : 'ESTIMATION'
  const docNo = String((isReceipt ? (rec.receiptNo || rec.invoiceNo) : isInvoice ? rec.invoiceNo : rec.estimateNo) || '').trim()
  const statusLabel = (isInvoice || isReceipt)
    ? invoiceStatusLabel(rec.status || 'unpaid')
    : estimateStatusLabel(rec.status || 'draft')
  const titleMeta = (isInvoice || isReceipt)
    ? `Bill Type: ${nonGst ? 'Non-GST' : 'GST'}   |   Status: ${statusLabel}`
    : `${isQuotation ? 'Quotation' : 'Estimate'}   |   Status: ${statusLabel}`

  const customerName = String((customer && customer.name) || rec.customerName || '').trim()
  const customerMobile = String((customer && customer.mobile) || rec.customerMobile || '').trim()
  const customerAddress = String((customer && customer.address) || rec.customerAddress || '').trim()
  const vehicleReg = String((vehicle && vehicle.regNo) || rec.vehicleRegNo || '').trim()
  const makeModel = String(
    vehicle
      ? [vehicle.make, vehicle.model].filter(Boolean).join(' ')
      : [rec.vehicleMake, rec.vehicleModel].filter(Boolean).join(' '),
  ).trim()

  const gstin = String(profile.gstin || '').trim().toUpperCase()
  const regName = String(profile.tradeName || profile.legalName || '').trim().replace(/MAINTANCE/gi, 'MAINTENANCE')
  const showGstin = (isInvoice || isReceipt)
    ? !nonGst && Boolean(gstin)
    : Boolean(profile.showGstinOnEstimates) && Boolean(gstin)
  const customerGstin = !nonGst && ((isInvoice || isReceipt) || profile.showGstinOnEstimates)
    ? String(rec.customerGstin || (customer && customer.gstin) || '').trim().toUpperCase()
    : ''

  const km = rec.odometer !== null && rec.odometer !== undefined && rec.odometer !== ''
    ? `${formatIndianNumber(rec.odometer, 0)} km`
    : '-'
  const joNo = String(rec.jobCardNo || rec.joNo || rec.jobCardNumber || '').trim() || '-'
  const mechanic = String(rec.mechanic || '').trim() || '-'
  const nextService = String(rec.nextService || '').trim() || '-'
  const validTill = (isInvoice || isReceipt) ? '' : (formatDate(rec.validTill) || '-')
  const docLabel = isReceipt ? 'Bill No.:' : isInvoice ? 'Invoice No.:' : isQuotation ? 'Quotation No.:' : 'Estimate No.:'

  const leftRows = [
    ['Name:', customerName || '-'],
    ['Mobile:', customerMobile || '-'],
    ['Address:', customerAddress || '-'],
  ]
  if (customerGstin) leftRows.push(['GSTIN:', customerGstin])

  let rightColA
  let rightColB
  if (isInvoice || isReceipt) {
    rightColA = [[docLabel, docNo || '-'], ['Reg. No.:', vehicleReg || '-'], ['KM:', km], ['J.O. No.:', joNo]]
    rightColB = [['Date:', formatDate(rec.date) || '-'], ['Make & Model:', makeModel || '-'], ['Next Service:', nextService], ['MEC:', mechanic], ['Status:', statusLabel]]
  } else {
    rightColA = [[docLabel, docNo || '-'], ['Date:', formatDate(rec.date) || '-'], ['Valid Till:', validTill], ['Reg. No.:', vehicleReg || '-']]
    rightColB = [['Make & Model:', makeModel || '-'], ['KM:', km], ['Next Service:', nextService], ['MEC:', mechanic], ['J.O. No.:', joNo]]
  }

  const receivedAmt = isReceipt ? round2(rec.amount) : 0
  const totalPaidReceipt = isReceipt
    ? round2(rec.paidAfter !== null && rec.paidAfter !== undefined && rec.paidAfter !== '' ? rec.paidAfter : rec.paidAmount)
    : 0
  const balanceReceipt = isReceipt
    ? round2(rec.balanceAfter !== null && rec.balanceAfter !== undefined && rec.balanceAfter !== '' ? rec.balanceAfter : (rec.balance !== null && rec.balance !== undefined && rec.balance !== '' ? rec.balance : invoiceBalanceOf(rec)))
    : (isInvoice ? invoiceBalanceOf(rec) : 0)
  const balance = isReceipt ? balanceReceipt : (isInvoice ? invoiceBalanceOf(rec) : 0)
  let summary
  let summaryGrand
  let summaryBody
  let summaryExtra
  if (isReceipt) {
    summaryBody = [
      { label: 'Amount Received', value: receivedAmt },
      { label: 'Total Paid', value: totalPaidReceipt },
      { label: 'Balance Due', value: balanceReceipt },
    ]
    summaryGrand = { label: 'Grand Total', value: balanceReceipt }
    summaryExtra = [
      { label: 'Amount Received:', value: receivedAmt, strong: false },
      { label: 'Balance Due:', value: balanceReceipt, strong: balanceReceipt > 0 },
    ]
    summary = [...summaryBody, { ...summaryGrand, grand: true }]
  } else {
    summary = buildPdfSummary(rec)
    summaryGrand = summary.find((row) => row.grand) || { label: 'Grand Total', value: round2(rec.grandTotal) }
    summaryBody = summary.filter((row) => !row.grand)
    summaryExtra = isInvoice
      ? [
          { label: 'Paid:', value: round2(rec.paidAmount), strong: false },
          { label: 'Balance Due:', value: balance, strong: balance > 0 },
        ]
      : []
  }
  const footerLineText = String(policies.invoiceFooterMessage || policies.footerSlogan || '').trim()
  const showSignatory = isReceipt ? false : (policies.showSignatory !== false)
  const signatoryName = String(profile.signatoryName || '').trim()
  const signatoryDesignation = String(profile.designation || '').trim()

  let truncatedFields = []
  const rows = buildPdfRows(rec)
  const cols = computeColumns(rec, rows)
  const lineCount = rows.filter((r) => r.type === 'line').length
  const bodyFont = lineCount > 30 ? 8 : 8.5
  const bodyLineH = pt(bodyFont) * 1.18
  const padX = 1.6
  const descPadRight = 2.4

  const termsText = resolveTerms(kind, rec, policies)

  // ----- QR codes (quiet zone 4 modules, error correction M) -----
  let qrCfg = settings && settings.documents && settings.documents[kind] && settings.documents[kind].qr
  if (!qrCfg) qrCfg = { upi: true, review: true, maps: true }
  const reviewUrl = cleanQrUrl(links.reviewUrl)
  const mapsUrl = cleanQrUrl(links.mapsUrl)
  const invoiceFlags = invoiceQrFlags(qrCfg, balance)
  const hasUpiDetails = Boolean(String(payment.upiId || '').trim()) && Boolean(String(payment.payeeName || '').trim())
  const upiOn = hasUpiDetails && (isInvoice ? invoiceFlags.upi : Boolean(qrCfg.upi))
  const reviewOn = Boolean(qrCfg.review) && Boolean(reviewUrl)
  const mapsOn = Boolean(qrCfg.maps) && Boolean(mapsUrl)
  const upiUri = upiOn
    ? buildUpiUri({
        upiId: payment.upiId,
        payeeName: payment.payeeName,
        amount: isInvoice ? balance : undefined,
        note: isInvoice ? docNo : undefined,
      })
    : ''
  const [upiImage, reviewImage, mapsImage] = await Promise.all([
    makeQr(upiUri, 240),
    makeQr(reviewOn ? reviewUrl : '', 240),
    makeQr(mapsOn ? mapsUrl : '', 240),
  ])

  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const font = await loadFont(doc)
  const boxes = []
  let boxPage = 0
  const addBox = (id, x, y, w, h, extra) => {
    boxes.push({ id, x, y, w, h, page: boxPage, ...(extra || {}) })
  }
  let footerTopY = null

  function strongInk(text, x, y, options) {
    doc.text(text, x, y, options)
    const shift = options && options.align === 'right' ? -0.18 : 0.18
    doc.text(text, x + shift, y, options)
  }

  function fitShrink(text, maxW, size, minSize) {
    doc.setFont(font, 'normal')
    let fs = size
    while (fs > minSize) {
      doc.setFontSize(fs)
      if (doc.getTextWidth(text) <= maxW) break
      fs = Math.round((fs - 0.25) * 100) / 100
    }
    doc.setFontSize(fs)
    return fs
  }

  function rounded(x, top, w, h, r, style, lineW, grayFill) {
    doc.setFillColor(...(grayFill ? GREY_FILL : [255, 255, 255]))
    doc.setDrawColor(...BLACK)
    doc.setLineWidth(lineW || 0.4)
    doc.roundedRect(x, top, w, h, r, r, style || 'FD')
  }

  // ----- A. Shop header: 25 mm banner + 7 mm title strip = 32 mm -----
  const headerTop = TOP
  const bannerH = 25
  const titleH = 7
  const headerH = bannerH + titleH
  const headerTextH = bannerH
  const headerPadX = 3
  const textX = M + headerPadX // 10 mm
  const rightEdgeX = PAGE_W - M - headerPadX // 200 mm
  const logoSize = 38
  const logoX = textX
  const centerX = textX + logoSize + 3 // 51 mm
  const mapsSize = 18
  const mapsX = rightEdgeX - mapsSize
  const mapsY = headerTop + (bannerH - mapsSize) / 2
  const textMaxW = (mapsImage ? mapsX - 3 : rightEdgeX) - centerX

  let headerOverflow = false
  // One-line fit: keep the given size, shrink only when the text is too wide,
  // then cut with an ellipsis if it still does not fit.
  const fitLine = (value, maxW, size, minSize) => {
    const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim()
    if (!text) return { text: '', size, width: 0, overflow: false }
    doc.setFont(font, 'normal')
    let fs = size
    while (fs > minSize) {
      doc.setFontSize(fs)
      if (doc.getTextWidth(text) <= maxW) break
      fs = Math.round((fs - 0.25) * 100) / 100
    }
    doc.setFontSize(fs)
    let out = text
    let overflow = false
    if (doc.getTextWidth(out) > maxW) {
      overflow = true
      while (out.length > 1 && doc.getTextWidth(`${out}\u2026`) > maxW) out = out.slice(0, -1)
      out = `${out}\u2026`
    }
    return { text: out, size: fs, width: doc.getTextWidth(out) + 0.2, overflow }
  }

  // Shop banner box: sharp corners, white fill. The outer border is drawn once
  // around the whole banner + title strip (see below).
  doc.setFillColor(255, 255, 255)
  doc.rect(M, headerTop, CONTENT_W, bannerH, 'F')

  // Logo image fitted inside the 21 mm slot, at x = 10 mm, y = top + 2 mm. No circle frame.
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
    addBox('logo', lx, ly, drawW, drawH)
  }

  // Maps QR (18 mm) at the right edge of the banner, with its label under it.
  if (mapsImage) {
    try {
      doc.addImage(mapsImage, 'PNG', mapsX, mapsY, mapsSize, mapsSize)
    } catch {
      // Ignore a failed QR image.
    }
    addBox('mapsQr', mapsX, mapsY, mapsSize, mapsSize)
    doc.setFont(font, 'normal')
    doc.setFontSize(6)
    doc.setTextColor(...BLACK)
    const mapsLabel = 'Find Us on Maps'
    strongInk(mapsLabel, mapsX + mapsSize / 2, headerTop + bannerH - 1.5, { align: 'center' })
    const lw = doc.getTextWidth(mapsLabel) + 0.3
    addBox('mapsLabel', mapsX + mapsSize / 2 - lw / 2, headerTop + bannerH - 1.5 - pt(6) * 0.85, lw, pt(6) * 1.05)
  }

  // Centre text block, one line per field at fixed baselines from the top.
  const drawBannerLine = (id, value, size, bold, baseline, color) => {
    const fit = fitLine(value, textMaxW, size, Math.max(5.8, size - 4))
    if (!fit.text) return
    doc.setFont(font, 'normal')
    doc.setFontSize(fit.size)
    doc.setTextColor(...color)
    if (bold) strongInk(fit.text, centerX, baseline)
    else doc.text(fit.text, centerX, baseline)
    if (fit.overflow) headerOverflow = true
    addBox(id, centerX, baseline - pt(fit.size) * 0.82, fit.width, pt(fit.size) * 1.06)
  }

  drawBannerLine('businessName', businessName, 14, true, headerTop + 6.5, BLACK)
  const subtitle = profile.showExtraHeaderLine ? String(profile.extraHeaderLine || '').trim() : ''
  if (subtitle) drawBannerLine('headerItem-0', subtitle, 8, true, headerTop + 11, [17, 24, 39])
  const shopAddress = String(profile.address || '').trim()
  if (shopAddress) drawBannerLine('headerItem-1', shopAddress, 7.5, false, headerTop + 15.2, BLACK)
  const shopPhone = String(profile.phone || '').trim()
  const shopEmail = String(profile.email || '').trim()
  const contactLine = [shopPhone ? `Phone: ${shopPhone}` : '', shopEmail ? `Email: ${shopEmail}` : ''].filter(Boolean).join('  |  ')
  if (contactLine) drawBannerLine('headerItem-2', contactLine, 7.5, false, headerTop + 19.2, BLACK)

  if (showGstin) {
    const gstText = `GSTIN: ${gstin}`
    doc.setFont(font, 'normal')
    doc.setFontSize(7.5)
    const gstW = doc.getTextWidth(gstText) + 0.3
    doc.setTextColor(...BLACK)
    strongInk(gstText, centerX, headerTop + 23.2)
    addBox('gstin', centerX, headerTop + 23.2 - pt(7.5) * 0.82, gstW, pt(7.5) * 1.06)
    if (regName) {
      const regX = centerX + gstW + 4
      const regMaxW = (mapsImage ? mapsX - 3 : rightEdgeX) - regX
      const regFit = fitLine(`Reg. Name: ${regName}`, regMaxW, 7.5, 5.8)
      if (regFit.text) {
        if (regFit.overflow) headerOverflow = true
        doc.setFontSize(regFit.size)
        doc.setTextColor(...BLACK)
        doc.text(regFit.text, regX, headerTop + 23.2)
        addBox('registeredName', regX, headerTop + 23.2 - pt(regFit.size) * 0.82, regFit.width, pt(regFit.size) * 1.06)
      }
    }
  }

  // ----- B. Document title strip (7 mm, attached below the banner) -----
  const titleTop = headerTop + bannerH
  doc.setFillColor(242, 242, 242) // #f2f2f2
  doc.rect(M, titleTop, CONTENT_W, titleH, 'F')
  // Single outer border around the whole banner + title strip, plus one crisp
  // divider line between them.
  doc.setDrawColor(...BLACK)
  doc.setLineWidth(0.4)
  doc.rect(M, headerTop, CONTENT_W, bannerH + titleH, 'S')
  doc.line(M, titleTop, M + CONTENT_W, titleTop)
  doc.setFont(font, 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...BLACK)
  strongInk(title, textX, titleTop + titleH / 2 + pt(10) * 0.34)
  const titleW = doc.getTextWidth(title) + 0.3
  addBox('titleText', textX, titleTop + titleH / 2 - pt(10) * 0.5, titleW, pt(10) * 1.05)

  const metaFit = fitLine(titleMeta, rightEdgeX - (textX + titleW + 8), 8, 6)
  if (metaFit.text) {
    if (metaFit.overflow) headerOverflow = true
    doc.setFontSize(metaFit.size)
    doc.setTextColor(...BLACK)
    strongInk(metaFit.text, rightEdgeX, titleTop + titleH / 2 + pt(metaFit.size) * 0.34, { align: 'right' })
    addBox('titleMeta', rightEdgeX - metaFit.width, titleTop + titleH / 2 - pt(metaFit.size) * 0.5, metaFit.width, pt(metaFit.size) * 1.05)
  }

  // ----- C. Customer & vehicle metadata grid (5 mm sub-headers + 23 mm body) -----
  const gridTop = titleTop + titleH
  const subH = 5
  const bodyH = 23
  const bodyTop = gridTop + subH
  const gridBottom = bodyTop + bodyH
  const leftPanelW = 92
  const dividerX = M + leftPanelW
  const rightPanelX = dividerX

  // Sub-header band fill (#F8FAFC), outer border, vertical divider, header rule.
  doc.setFillColor(248, 250, 252) // #F8FAFC
  doc.rect(M, gridTop, CONTENT_W, subH, 'F')
  doc.setDrawColor(...BLACK)
  doc.setLineWidth(0.4)
  doc.rect(M, gridTop, CONTENT_W, subH + bodyH, 'S')
  doc.line(dividerX, gridTop, dividerX, gridBottom)
  doc.setLineWidth(0.25)
  doc.line(M, bodyTop, M + CONTENT_W, bodyTop)

  const subBaseline = gridTop + subH / 2 + pt(7) * 0.34
  const rightHeader = isReceipt
    ? 'BILL & VEHICLE DETAILS'
    : isInvoice
      ? 'INVOICE & VEHICLE DETAILS'
      : isQuotation
        ? 'QUOTATION & VEHICLE DETAILS'
        : 'ESTIMATE & VEHICLE DETAILS'
  doc.setFont(font, 'normal')
  doc.setFontSize(7)
  doc.setTextColor(...BLACK)
  strongInk('CUSTOMER DETAILS', textX, subBaseline)
  const leftHeaderW = doc.getTextWidth('CUSTOMER DETAILS') + 0.3
  addBox('detailsHeaderLeft', textX, gridTop + subH / 2 - pt(7) * 0.5, leftHeaderW, pt(7) * 1.05)
  strongInk(rightHeader, rightPanelX + 3, subBaseline)
  const rightHeaderW = doc.getTextWidth(rightHeader) + 0.3
  addBox('detailsHeaderRight', rightPanelX + 3, gridTop + subH / 2 - pt(7) * 0.5, rightHeaderW, pt(7) * 1.05)

  const ROW_SIZE = 7.5
  const leftLabelX = M + 3 // 10 mm
  const leftValueX = M + 18 // 25 mm (18 mm label column)
  const leftValueW = dividerX - leftValueX - 2 // 72 mm
  const rightInnerX = rightPanelX + 3 // 102 mm
  const rightInnerRight = rightEdgeX // 200 mm
  const rightInnerW = rightInnerRight - rightInnerX

  const drawBold = (text, x, baseline, size, align) => {
    doc.setFont(font, 'normal')
    doc.setFontSize(size)
    doc.setTextColor(...BLACK)
    if (align === 'right') strongInk(text, x, baseline, { align: 'right' })
    else strongInk(text, x, baseline)
  }
  const drawPlain = (text, x, baseline, size) => {
    doc.setFont(font, 'normal')
    doc.setFontSize(size)
    doc.setTextColor(...BLACK)
    doc.text(text, x, baseline)
  }

  // Left panel: customer details.
  drawBold('Name:', leftLabelX, bodyTop + 4.5, ROW_SIZE)
  const nameFit = fitLine(customerName || '-', leftValueW, ROW_SIZE, 6.2)
  if (nameFit.overflow) truncatedFields.push('Name:')
  drawBold(nameFit.text, leftValueX, bodyTop + 4.5, nameFit.size)

  drawBold('Mobile:', leftLabelX, bodyTop + 9.0, ROW_SIZE)
  const mobileFit = fitLine(customerMobile || '-', leftValueW, ROW_SIZE, 6.2)
  if (mobileFit.overflow) truncatedFields.push('Mobile:')
  drawPlain(mobileFit.text, leftValueX, bodyTop + 9.0, mobileFit.size)

  drawBold('Address:', leftLabelX, bodyTop + 13.5, ROW_SIZE)
  {
    const addr = String(customerAddress || '-').replace(/\s+/g, ' ').trim()
    doc.setFont(font, 'normal')
    let fs = ROW_SIZE
    let lines = []
    while (true) {
      doc.setFontSize(fs)
      lines = doc.splitTextToSize(addr, leftValueW)
      if (lines.length <= 2 || fs <= 6.4) break
      fs = Math.round((fs - 0.2) * 100) / 100
    }
    doc.setFontSize(fs)
    if (lines.length > 2) {
      const cutLine = String(lines[1])
      let cut = cutLine
      while (cut.length > 1 && doc.getTextWidth(`${cut}\u2026`) > leftValueW) cut = cut.slice(0, -1)
      lines = [lines[0], `${cut.replace(/\s+\S*$/, '').trim() || cut}\u2026`]
      truncatedFields.push('Address:')
    }
    lines.forEach((line, i) => {
      drawPlain(line, leftValueX, bodyTop + 13.5 + i * 3.6, fs)
    })
  }

  if (customerGstin) {
    drawBold('GSTIN:', leftLabelX, bodyTop + 21.0, ROW_SIZE)
    const gstinFit = fitLine(customerGstin, leftValueW, ROW_SIZE, 6.2)
    if (gstinFit.overflow) truncatedFields.push('GSTIN:')
    drawBold(gstinFit.text, leftValueX, bodyTop + 21.0, gstinFit.size)
  }

  // Right panel: aligned key-value grid, 4 columns, Vehicle spans both values.
  const rightRows = isInvoice
    ? [
        [{ label: docLabel, value: docNo || '-', bold: true }, { label: 'Date:', value: formatDate(rec.date) || '-' }],
        [{ label: 'Reg. No.:', value: vehicleReg || '-', bold: true }, { label: 'KM:', value: km }],
        [{ label: 'Vehicle:', value: makeModel || '-', bold: true, wide: true }],
        [{ label: 'J.O. No.:', value: joNo }, { label: 'Next Service:', value: nextService }],
        [{ label: 'MEC:', value: mechanic }],
      ]
    : [
        [{ label: docLabel, value: docNo || '-', bold: true }, { label: 'Date:', value: formatDate(rec.date) || '-' }],
        [{ label: 'Reg. No.:', value: vehicleReg || '-', bold: true }, { label: 'KM:', value: km }],
        [{ label: 'Vehicle:', value: makeModel || '-', bold: true, wide: true }],
        [{ label: 'Valid Till:', value: validTill || '-' }, { label: 'Next Service:', value: nextService }],
        [{ label: 'J.O. No.:', value: joNo }, { label: 'MEC:', value: mechanic }],
      ]
  const rowOffsets = [4.5, 9.0, 13.5, 18.0, 22.0]

  doc.setFont(font, 'normal')
  doc.setFontSize(ROW_SIZE)
  const widestText = (labels) => labels.reduce((w, t) => Math.max(w, doc.getTextWidth(t)), 0)
  const label1W = Math.ceil((widestText(rightRows.map((r) => r[0].label)) + 2) * 10) / 10
  const label2W = Math.ceil((widestText(rightRows.slice(0, 4).filter((r) => r[1]).map((r) => r[1].label)) + 2) * 10) / 10
  const col1Need = Math.ceil((rightRows.reduce((w, r) => (r[0].wide ? w : Math.max(w, doc.getTextWidth(String(r[0].value)))), 0) + 4) * 10) / 10
  const col2Need = Math.ceil((rightRows.slice(0, 4).filter((r) => r[1]).reduce((w, r) => Math.max(w, doc.getTextWidth(String(r[1].value))), 0) + 1) * 10) / 10
  const colGap = 3
  let value1W = Math.max(24, col1Need)
  const maxValue1W = rightInnerW - label1W - label2W - colGap - col2Need
  if (value1W > maxValue1W) value1W = Math.max(18, maxValue1W)
  const value1X = rightInnerX + label1W
  const key2X = value1X + value1W + colGap
  const value2X = key2X + label2W
  const value2W = rightInnerRight - value2X
  const wideValueW = rightInnerRight - value1X

  rightRows.forEach((row, ri) => {
    const baseline = bodyTop + rowOffsets[ri]
    const pair1 = row[0]
    drawBold(pair1.label, rightInnerX, baseline, ROW_SIZE)
    const v1 = fitLine(pair1.value, pair1.wide ? wideValueW : value1W - 1.5, ROW_SIZE, 6.2)
    if (v1.overflow) truncatedFields.push(pair1.label)
    if (pair1.bold) drawBold(v1.text, value1X, baseline, v1.size)
    else drawPlain(v1.text, value1X, baseline, v1.size)
    const pair2 = row[1]
    if (pair2) {
      drawBold(pair2.label, key2X, baseline, ROW_SIZE)
      const v2 = fitLine(pair2.value, value2W - 0.5, ROW_SIZE, 6.2)
      if (v2.overflow) truncatedFields.push(pair2.label)
      drawPlain(v2.text, value2X, baseline, v2.size)
    }
  })

  addBox('detailsLeft', leftLabelX, bodyTop + 0.8, dividerX - 2 - leftLabelX, bodyH - 0.8)
  addBox('detailsRight-0', rightInnerX, bodyTop + 0.8, rightInnerW, bodyH - 0.8)

  // 3 mm clean gap after the metadata grid before the line-item table.
  let y = gridBottom + 3

  // ----- D. Line-item table geometry and column layout -----
  const descCol = cols.byKey.desc
  const slCol = cols.byKey.sl
  const amountCol = cols.byKey.amount
  const tableHeaderH = 6.5
  const totalsStripH = 6.5
  const descTextW = descCol.width - padX - descPadRight

  function drawTableHeader(topY) {
    doc.setFillColor(...GREY_FILL)
    doc.setDrawColor(...BLACK)
    doc.setLineWidth(GRID)
    doc.rect(M, topY, CONTENT_W, tableHeaderH, 'FD')
    cols.defs.forEach((col) => doc.line(col.x, topY, col.x, topY + tableHeaderH))
    doc.line(M + CONTENT_W, topY, M + CONTENT_W, topY + tableHeaderH)
    cols.defs.forEach((col) => {
      const avail = col.width - 1.8
      const fs = fitShrink(col.title, avail, 7.5, 6.0)
      doc.setFont(font, 'normal')
      doc.setFontSize(fs)
      doc.setTextColor(...BLACK)
      const base = topY + tableHeaderH / 2 + pt(fs) * 0.34
      if (col.align === 'right') strongInk(col.title, col.x + col.width - 1.1, base, { align: 'right' })
      else if (col.align === 'center') strongInk(col.title, col.x + col.width / 2, base, { align: 'center' })
      else strongInk(col.title, col.x + padX, base)
    })
  }

  function measureRow(row) {
    doc.setFont(font, 'normal')
    doc.setFontSize(bodyFont)
    if (row.type === 'group') {
      const w = amountCol.x - descCol.x - padX * 2
      const lines = doc.splitTextToSize(String(row.heading || ' '), Math.max(10, w))
      return Math.max(6.0, lines.length * bodyLineH + 2.2)
    }
    const lines = doc.splitTextToSize(String(row.description || ' '), Math.max(10, descTextW))
    return Math.max(5.0, lines.length * bodyLineH + 1.8)
  }

  function cellText(text, col, align, size, bold, topY, height, lineH, color) {
    const value = String(text == null ? '' : text)
    if (!value) return
    doc.setFont(font, 'normal')
    let fs = size
    const maxW = col.width - 2.0
    while (fs > 6.0) {
      doc.setFontSize(fs)
      if (doc.getTextWidth(value) <= maxW) break
      fs = Math.round((fs - 0.2) * 100) / 100
    }
    doc.setFontSize(fs)
    doc.setTextColor(...(color || BLACK))
    const base = topY + height / 2 + pt(fs) * 0.34
    if (align === 'right') {
      if (bold) strongInk(value, col.x + col.width - padX, base, { align: 'right' })
      else doc.text(value, col.x + col.width - padX, base, { align: 'right' })
    } else if (align === 'center') {
      if (bold) strongInk(value, col.x + col.width / 2, base, { align: 'center' })
      else doc.text(value, col.x + col.width / 2, base, { align: 'center' })
    } else if (bold) strongInk(value, col.x + padX, base)
    else doc.text(value, col.x + padX, base)
  }

  function drawRow(row, topY, height) {
    doc.setDrawColor(...BLACK)
    doc.setLineWidth(GRID)
    if (row.type === 'group') {
      doc.setFillColor(...GREY_FILL)
      doc.rect(M, topY, CONTENT_W, height, 'FD')
      doc.line(slCol.x + slCol.width, topY, slCol.x + slCol.width, topY + height)
      doc.line(amountCol.x, topY, amountCol.x, topY + height)
      doc.setFont(font, 'normal')
      doc.setFontSize(bodyFont)
      doc.setTextColor(...BLACK)
      strongInk(String(row.number), slCol.x + slCol.width / 2, topY + height / 2 + pt(bodyFont) * 0.34, { align: 'center' })
      const w = amountCol.x - descCol.x - padX * 2
      const lines = doc.splitTextToSize(String(row.heading || ''), Math.max(10, w))
      const base0 = topY + height / 2 - ((lines.length - 1) * bodyLineH) / 2 + pt(bodyFont) * 0.34
      lines.forEach((line, i) => strongInk(line, descCol.x + padX, base0 + i * bodyLineH))
      cellText(numberText(row.subtotal), amountCol, 'right', bodyFont, true, topY, height, bodyLineH)
      return
    }
    doc.rect(M, topY, CONTENT_W, height, 'S')
    cols.defs.forEach((col) => doc.line(col.x, topY, col.x, topY + height))
    doc.line(M + CONTENT_W, topY, M + CONTENT_W, topY + height)
    cellText(row.sl || (row.lineNo != null ? String(row.lineNo) : ''), slCol, 'center', 7.5, false, topY, height, bodyLineH)
    // Description, wrapped (never cut). Measure at the same font size used to draw.
    doc.setFont(font, 'normal')
    doc.setFontSize(bodyFont)
    const descLines = doc.splitTextToSize(String(row.description || ' '), Math.max(10, descTextW))
    doc.setTextColor(...BLACK)
    const base0 = topY + height / 2 - ((descLines.length - 1) * bodyLineH) / 2 + pt(bodyFont) * 0.34
    descLines.forEach((line, i) => doc.text(line, descCol.x + padX, base0 + i * bodyLineH))
    cellText(row.qty || '', cols.byKey.qty, 'right', bodyFont, true, topY, height, bodyLineH)
    for (const catKey of cols.cats) {
      let value = ''
      if (catKey === 'tinkeringPaint') value = row.tinkeringPaint || ''
      else value = row[catKey] != null ? String(row[catKey]) : ''
      if (value) cellText(value, cols.byKey[catKey], 'right', bodyFont, true, topY, height, bodyLineH)
    }
    if (cols.gst) cellText(row.hsnLabel || '', cols.byKey.hsn, 'center', 7.5, false, topY, height, bodyLineH)
    if (!row.noCharge) cellText(row.amount || '', amountCol, 'right', bodyFont, true, topY, height, bodyLineH)
  }

  // Column-totals strip directly under the table:
  // SPARES: x | LABOUR: x | MACHINERIES: x | TINKERING: x | PAINTING: x | SUBTOTAL: x
  function stripSegments() {
    const segs = []
    for (const key of CAT_KEYS) {
      const value = round2(rec[CAT_SUBTOTAL_FIELDS[key]])
      const used = rows.some((r) => r.type === 'line' && r.categoryKey === key && !r.noCharge)
      if (used || value !== 0) segs.push({ label: `${CATEGORY_LABELS[key].toUpperCase()}:`, value })
    }
    segs.push({ label: 'SUBTOTAL:', value: round2(rec.subtotal) })
    return segs
  }

  function measureStrip() {
    const segs = stripSegments()
    doc.setFont(font, 'normal')
    doc.setFontSize(7.5)
    const widths = segs.map((seg) => doc.getTextWidth(`${seg.label} `) + doc.getTextWidth(numberText(seg.value)) + 6)
    const total = widths.reduce((a, b) => a + b, 0)
    const extra = Math.max(0, CONTENT_W - total)
    const out = widths.map((w) => w + extra / segs.length)
    return { segs, widths: out }
  }

  function drawTotalsStrip(topY, lay) {
    rounded(M, topY, CONTENT_W, totalsStripH, 1.2, 'FD', 0.4, false)
    let x = M
    lay.segs.forEach((seg, i) => {
      const w = lay.widths[i]
      if (i > 0) {
        doc.setDrawColor(...BLACK)
        doc.setLineWidth(GRID)
        doc.line(x, topY + 0.6, x, topY + totalsStripH - 0.6)
      }
      const labelText = `${seg.label}`
      const valueText = numberText(seg.value)
      doc.setFont(font, 'normal')
      doc.setFontSize(7.5)
      const lw = doc.getTextWidth(labelText) + 1.2
      const vw = doc.getTextWidth(valueText)
      const startX = x + (w - (lw + vw + 1.2)) / 2
      const base = topY + totalsStripH / 2 + pt(7.5) * 0.34
      doc.setTextColor(...BLACK)
      strongInk(labelText, startX, base)
      strongInk(valueText, startX + lw + 1.2, base)
      x += w
    })
  }

  // ----- F. Footer zone (four rounded panels, kept together) -----
  const TOT_W = 58.5
  const FOOT_GAP = 2.5
  const QR_W = 38.5
  const REV_W = 37
  const QR_GAP = 2.5
  const QR_SIZE = 26
  const TERMS_W = 52
  const TOT_X = PAGE_W - M - TOT_W

  function buildTermsLayout() {
    const paras = String(termsText || '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    if (paras.length === 0) return null
    const size = 7
    const lineH = 2.85
    const topPad = 2.0
    const headH = 4.2
    const bottomPad = 1.6
    const numW = 4.0
    const padXT = 2.0
    doc.setFont(font, 'normal')
    doc.setFontSize(size)
    const textW = TERMS_W - 2 * padXT - numW
    const lines = []
    paras.forEach((para, index) => {
      const clean = para.replace(/^\d+[.)]\s*/, '')
      const wrapped = doc.splitTextToSize(clean, textW)
      wrapped.forEach((line, i) => lines.push({ num: i === 0 ? `${index + 1}.` : '', text: line }))
    })
    const height = topPad + headH + lines.length * lineH + bottomPad
    return { lines, height, size, lineH, topPad, headH, numW, padX: padXT }
  }

  function drawTermsBox(x, topY, lay) {
    rounded(x, topY, TERMS_W, lay.height, 1.8, 'FD', 0.4, false)
    doc.setFont(font, 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...BLACK)
    strongInk('Terms & Conditions', x + lay.padX, topY + lay.topPad + 3.0)
    doc.setFontSize(lay.size)
    let base = topY + lay.topPad + lay.headH + 2.4
    lay.lines.forEach((line) => {
      if (line.num) doc.text(line.num, x + lay.padX, base)
      doc.text(line.text, x + lay.padX + lay.numW, base)
      base += lay.lineH
    })
  }

  const hasUpiId = Boolean(String(payment.upiId || '').trim())
  const upiCardH = (() => {
    let h = 2.4 + 4.2 + QR_SIZE + 1.6
    if (hasUpiId) h += 3.2
    if (isInvoice) h += 4.0
    h += 2.4
    return h
  })()
  const reviewCardH = 2.4 + 4.2 + QR_SIZE + 3.4 + 2.6
  const qrCardsH = Math.max(upiCardH, reviewCardH)

  function drawUpiCard(x, topY, width, height) {
    rounded(x, topY, width, height, 2.2, 'FD', 0.8, false)
    rounded(x + 1.25, topY + 1.25, width - 2.5, height - 2.5, 1.4, 'S', 0.3, false)
    doc.setFont(font, 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...BLACK)
    strongInk('SCAN & PAY BY UPI', x + width / 2, topY + 5.2, { align: 'center' })
    if (upiImage) {
      const qx = x + (width - QR_SIZE) / 2
      const qy = topY + 7.0
      try {
        doc.addImage(upiImage, 'PNG', qx, qy, QR_SIZE, QR_SIZE)
      } catch {
        // Ignore a failed QR image.
      }
    }
    let base = topY + 7.0 + QR_SIZE + 3.2
    const upiId = String(payment.upiId || '').trim()
    if (upiId) {
      doc.setFontSize(6.4)
      doc.setTextColor(...BLACK)
      const fit = fitShrink(`UPI ID: ${upiId}`, width - 4, 6.4, 5.2)
      doc.setFontSize(fit)
      const text = `UPI ID: ${upiId}`
      doc.text(text, x + width / 2, base, { align: 'center' })
      base += 3.4
    }
    if (isInvoice) {
      doc.setFont(font, 'normal')
      doc.setFontSize(8)
      doc.setTextColor(...BLACK)
      strongInk(`Payable: ${RUPEES} ${numberText(balance)}`, x + width / 2, topY + height - 3.0, { align: 'center' })
    }
  }

  function drawReviewCard(x, topY, width, height) {
    rounded(x, topY, width, height, 2.2, 'FD', 0.4, false)
    doc.setFont(font, 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...BLACK)
    strongInk('Rate Us on Google', x + width / 2, topY + 5.2, { align: 'center' })
    if (reviewImage) {
      const qx = x + (width - QR_SIZE) / 2
      const qy = topY + 7.0
      try {
        doc.addImage(reviewImage, 'PNG', qx, qy, QR_SIZE, QR_SIZE)
      } catch {
        // Ignore a failed QR image.
      }
    }
    doc.setFont(font, 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...BLACK)
    strongInk('Google Reviews', x + width / 2, topY + 7.0 + QR_SIZE + 3.6, { align: 'center' })
  }

  // Totals box layout: rows, grand-total box, paid/balance, amount in words,
  // signatory. Measured first so the footer plan is exact.
  function buildTotalsPanel() {
    const boxPad = 2.0
    const rowH = 3.7
    const grandH = 7.0
    const wordsSize = 6.8
    const wordsLineH = 2.75
    const bodyRows = summaryBody.map((row) => ({
      label: isReceipt
        ? row.label
        : row.label === 'Subtotal (Before Tax)'
          ? 'Taxable Subtotal:'
          : row.label === 'Subtotal'
            ? 'Subtotal:'
            : row.label === 'Discount'
              ? 'Discount:'
              : row.label === 'Round Off'
                ? 'Round Off:'
                : `${row.label}:`,
      value: row.value,
    }))
    // The mock-up shows Round Off even when it is 0.00 on GST invoices.
    if (isInvoice && !nonGst && !bodyRows.some((r) => r.label === 'Round Off:')) {
      const grandIdx = bodyRows.length
      bodyRows.splice(grandIdx, 0, { label: 'Round Off:', value: round2(rec.roundOff) })
    }
    const innerW = TOT_W - 2 * boxPad
    const labelW = (() => {
      doc.setFont(font, 'normal')
      doc.setFontSize(7.6)
      return Math.max(...bodyRows.map((r) => doc.getTextWidth(r.label)), doc.getTextWidth('Balance Due:'), 20)
    })()
    const wordsText = amountInWords(round2(isReceipt ? receivedAmt : summaryGrand.value))
    doc.setFont(font, 'normal')
    doc.setFontSize(wordsSize)
    const wordsLabel = 'Amount in Words: '
    const wordsLabelW = doc.getTextWidth(wordsLabel)
    const lines = []
    // Greedy wrap: the first line starts after the inline bold label.
    let remaining = wordsText
    let first = true
    while (remaining) {
      const avail = first ? innerW - wordsLabelW : innerW
      doc.setFontSize(wordsSize)
      if (doc.getTextWidth(remaining) <= avail) {
        lines.push(remaining)
        break
      }
      const words = remaining.split(' ')
      let line = ''
      for (let i = 0; i < words.length; i += 1) {
        const test = line ? `${line} ${words[i]}` : words[i]
        if (line && doc.getTextWidth(test) > avail) break
        line = test
      }
      lines.push(line)
      remaining = remaining.slice(line.length).trim()
      first = false
    }
    const wordsBlockH = lines.length * wordsLineH
    const signLines = []
    if (showSignatory) {
      signLines.push(`For ${businessName}`)
      if (signatoryName) signLines.push(`${signatoryName}${signatoryDesignation ? `, ${signatoryDesignation}` : ''} — Authorised Signatory`)
      else signLines.push('Authorised Signatory')
    }
    const signH = showSignatory ? 2.6 + signLines.length * 2.9 : 0
    const paidBlockH = summaryExtra.length ? 1.2 + summaryExtra.length * rowH : 0
    const dividerH = 2.4
    const boxH = boxPad + bodyRows.length * rowH + grandH + boxPad * 0.6 + paidBlockH + (showSignatory || wordsText ? dividerH : 0) + wordsBlockH + signH + boxPad
    return { boxPad, rowH, grandH, bodyRows, bodyLabels: bodyRows.map((r) => r.label), grandLabel: summaryGrand.label, grandValue: round2(summaryGrand.value), received: receivedAmt, totalPaid: totalPaidReceipt, words: wordsText, wordsText, wordsLabel, wordsLabelW, wordsLines: lines, wordsBlockH, wordsSize, wordsLineH, signLines, signH, paidBlockH, dividerH, boxH, labelW, isReceipt, extraLabels: (summaryExtra || []).map((r) => r.label), extraValues: (summaryExtra || []).map((r) => r.value) }
  }

  function measureFooter() {
    const termsLay = buildTermsLayout()
    const totals = buildTotalsPanel()
    const qrH = upiOn || reviewOn ? qrCardsH : 0
    const zoneH = Math.max(termsLay ? termsLay.height : 0, qrH, totals.boxH)
    return { termsLay, totals, qrH, zoneH, height: zoneH }
  }

  function drawFooter(topY, lay) {
    const zoneTop = topY
    // Terms box.
    if (lay.termsLay) {
      drawTermsBox(M, zoneTop, lay.termsLay)
      addBox('footerTerms', M, zoneTop, TERMS_W, lay.termsLay.height)
    }
    // QR cards, centred in the free space between terms and totals.
    const leftLimit = lay.termsLay ? M + TERMS_W + FOOT_GAP : M
    const rightLimit = TOT_X - FOOT_GAP
    const regionW = rightLimit - leftLimit
    const cardsW = upiOn && reviewOn ? QR_W + QR_GAP + REV_W : upiOn ? QR_W : reviewOn ? REV_W : 0
    let qx = leftLimit + (regionW - cardsW) / 2
    const cardH = lay.qrH
    if (upiOn && reviewOn) {
      drawUpiCard(qx, zoneTop, QR_W, cardH)
      addBox('upiCard', qx, zoneTop, QR_W, cardH)
      qx += QR_W + QR_GAP
      drawReviewCard(qx, zoneTop, REV_W, cardH)
      addBox('reviewCard', qx, zoneTop, REV_W, cardH)
    } else if (upiOn) {
      drawUpiCard(qx, zoneTop, QR_W, cardH)
      addBox('upiCard', qx, zoneTop, QR_W, cardH)
    } else if (reviewOn) {
      drawReviewCard(qx, zoneTop, REV_W, cardH)
      addBox('reviewCard', qx, zoneTop, REV_W, cardH)
    }

    // Totals box.
    const T = lay.totals
    const boxX = TOT_X
    const innerX = boxX + T.boxPad
    const innerW = TOT_W - 2 * T.boxPad
    rounded(boxX, zoneTop, TOT_W, T.boxH, 1.8, 'FD', 0.4, false)
    addBox('summaryBox', boxX, zoneTop, TOT_W, T.boxH)
    let cy = zoneTop + T.boxPad
    doc.setFont(font, 'normal')
    doc.setTextColor(...BLACK)
    T.bodyRows.forEach((row) => {
      doc.setFontSize(7.6)
      doc.text(row.label, innerX, cy + T.rowH / 2 + pt(7.6) * 0.34)
      strongInk(`${RUPEES} ${numberText(row.value)}`, innerX + innerW, cy + T.rowH / 2 + pt(7.6) * 0.34, { align: 'right' })
      cy += T.rowH
    })
    // Grand total row: grey fill, bold 0.6 border, bold 10.5 pt.
    doc.setFillColor(...GREY_FILL)
    doc.setDrawColor(...BLACK)
    doc.setLineWidth(0.6)
    doc.roundedRect(innerX, cy, innerW, T.grandH, 1.0, 1.0, 'FD')
    doc.setFont(font, 'normal')
    doc.setFontSize(10.5)
    doc.setTextColor(...BLACK)
    strongInk('Grand Total:', innerX + 1.6, cy + T.grandH / 2 + pt(10.5) * 0.34)
    strongInk(`${RUPEES} ${numberText(summaryGrand.value)}`, innerX + innerW - 1.6, cy + T.grandH / 2 + pt(10.5) * 0.34, { align: 'right' })
    cy += T.grandH + T.boxPad * 0.6

    if (summaryExtra.length) {
      doc.setDrawColor(...BLACK)
      doc.setLineWidth(0.25)
      doc.line(innerX, cy, innerX + innerW, cy)
      cy += 1.2
      summaryExtra.forEach((row) => {
        const base = cy + T.rowH / 2 + pt(7.8) * 0.34
        doc.setFont(font, 'normal')
        doc.setFontSize(7.8)
        doc.setTextColor(...BLACK)
        doc.text(row.label, innerX, base)
        if (row.strong) strongInk(`${RUPEES} ${numberText(row.value)}`, innerX + innerW, base, { align: 'right' })
        else doc.text(`${RUPEES} ${numberText(row.value)}`, innerX + innerW, base, { align: 'right' })
        cy += T.rowH
      })
    }
    if (T.wordsText || showSignatory) {
      doc.setDrawColor(...BLACK)
      doc.setLineWidth(0.25)
      doc.line(innerX, cy, innerX + innerW, cy)
      cy += T.dividerH
    }
    // Amount in words (inline label + wrapped text).
    if (T.wordsText) {
      doc.setFont(font, 'normal')
      let base = cy + 2.2
      T.wordsLines.forEach((line, i) => {
        if (i === 0) {
          doc.setFontSize(T.wordsSize)
          strongInk(T.wordsLabel.trim(), innerX, base)
          doc.setFont(font, 'normal')
          doc.setFontSize(T.wordsSize)
          doc.setTextColor(...BLACK)
          doc.text(line, innerX + T.wordsLabelW, base)
        } else {
          doc.setFontSize(T.wordsSize)
          doc.text(line, innerX, base)
        }
        base += T.wordsLineH
      })
      addBox('amountWords', innerX, cy, innerW, T.wordsBlockH)
      cy += T.wordsBlockH
    }
    // Authorised signatory block.
    if (showSignatory) {
      let base = cy + 2.6
      T.signLines.forEach((line, i) => {
        const fs = fitShrink(line, innerW - 0.5, i === 0 ? 7.4 : 6.9, 5.6)
        doc.setFont(font, 'normal')
        doc.setFontSize(fs)
        doc.setTextColor(...BLACK)
        if (i === 0) strongInk(line, innerX + innerW, base, { align: 'right' })
        else doc.text(line, innerX + innerW, base, { align: 'right' })
        base += 2.9
      })
      addBox('signatory', innerX, cy, innerW, T.signH)
    }
  }

  // ----- G. Page planning (measure first) -----
  const footerLay = measureFooter()
  const stripLay = measureStrip()
  const rowHeights = rows.map(measureRow)
  const totalRowsH = rowHeights.reduce((sum, h) => sum + h, 0)
  const tableHeaderTop1 = y
  const rowsStart1 = tableHeaderTop1 + tableHeaderH
  const page1Avail = CONTENT_BOTTOM - rowsStart1
  const contHeaderBottom = TOP + 8
  const contTableHeaderTop = contHeaderBottom + 1.8
  const contRowsStart = contTableHeaderTop + tableHeaderH
  const freshAvail = CONTENT_BOTTOM - contRowsStart
  const gapAfterTable = 2.0
  const requiredEnd = totalsStripH + gapAfterTable + footerLay.height
  const finalCount = rows.length

  let pages = []
  if (rowsStart1 + totalRowsH + requiredEnd <= CONTENT_BOTTOM + 0.01) {
    pages = [{ rows: rows.slice(), heights: rowHeights.slice(), final: true }]
  } else {
    // Move the footer to the next page with the last 2 line rows (plus the
    // group heading that belongs to them, so no page has a lone heading).
    const tailStart = { idx: finalCount }
    let lineRows = 0
    for (let i = finalCount - 1; i >= 0; i -= 1) {
      tailStart.idx = i
      if (rows[i].type === 'line') lineRows += 1
      if (lineRows >= 2) {
        if (i > 0 && rows[i - 1].type === 'group') tailStart.idx = i - 1
        break
      }
    }
    const splitAt = tailStart.idx
    const tailRows = rows.slice(splitAt)
    const tailHeights = rowHeights.slice(splitAt)
    const headRows = rows.slice(0, splitAt)
    const headHeights = rowHeights.slice(0, splitAt)
    const slices = []
    let restRows = headRows
    let restHeights = headHeights
    let firstPage = true
    while (restRows.length > 0) {
      const avail = firstPage ? page1Avail : freshAvail
      let used = 0
      let take = 0
      while (take < restRows.length && used + restHeights[take] <= avail) {
        used += restHeights[take]
        take += 1
      }
      if (take === 0) take = 1
      while (take > 1 && take < restRows.length && restRows[take - 1].type === 'group') take -= 1
      slices.push({ rows: restRows.slice(0, take), heights: restHeights.slice(0, take), final: false })
      restRows = restRows.slice(take)
      restHeights = restHeights.slice(take)
      firstPage = false
    }
    pages = [...slices, { rows: tailRows, heights: tailHeights, final: true }]
  }

  function drawSlimHeader() {
    doc.setFont(font, 'normal')
    const nameSize = fitShrink(businessName, 92, 9.5, 7)
    doc.setFontSize(nameSize)
    doc.setTextColor(...BLACK)
    strongInk(businessName, M, TOP + 4.8)
    const nameW = doc.getTextWidth(businessName)
    const rightText = [docNo, customerName, vehicleReg].filter(Boolean).join('  \u00B7  ')
    const maxW = CONTENT_W - nameW - 6
    let fs = 7.5
    doc.setFontSize(fs)
    while (fs > 6 && doc.getTextWidth(rightText) > maxW) {
      fs = Math.round((fs - 0.25) * 100) / 100
      doc.setFontSize(fs)
    }
    doc.text(rightText, PAGE_W - M, TOP + 4.7, { align: 'right' })
    doc.setDrawColor(...BLACK)
    doc.setLineWidth(0.4)
    doc.line(M, contHeaderBottom, PAGE_W - M, contHeaderBottom)
    addBox('slimHeader', M, TOP, CONTENT_W, 8)
  }

  // ----- Draw pages -----
  pages.forEach((page, pageIndex) => {
    boxPage = pageIndex
    let headerTopY
    let rowsTopY
    if (pageIndex === 0) {
      headerTopY = tableHeaderTop1
      rowsTopY = rowsStart1
    } else {
      doc.addPage()
      drawSlimHeader()
      headerTopY = contTableHeaderTop
      rowsTopY = contRowsStart
    }
    drawTableHeader(headerTopY)
    addBox(`tableHeader-${pageIndex}`, M, headerTopY, CONTENT_W, tableHeaderH)
    let rowY = rowsTopY
    page.rows.forEach((row, ri) => {
      const h = page.heights[ri]
      drawRow(row, rowY, h)
      addBox(`row-${pageIndex}-${ri}`, M, rowY, CONTENT_W, h)
      rowY += h
    })
    if (page.final) {
      drawTotalsStrip(rowY, stripLay)
      addBox('totalsStrip', M, rowY, CONTENT_W, totalsStripH)
      rowY += totalsStripH + gapAfterTable
      footerTopY = rowY
      drawFooter(rowY, footerLay)
    }
  })

  // ----- Bottom strip on every page: document number, footer line, Page x of y -----
  const totalPages = pages.length
  const footerLeftText = [docNo, footerLineText].filter(Boolean).join('  \u00B7  ') || title
  doc.setFont(font, 'normal')
  const leftSize = fitShrink(footerLeftText, CONTENT_W - 40, 7.6, 6.2)
  for (let i = 1; i <= totalPages; i += 1) {
    boxPage = i - 1
    doc.setPage(i)
    doc.setDrawColor(...BLACK)
    doc.setLineWidth(GRID)
    doc.line(M, FOOTER_LINE_Y, PAGE_W - M, FOOTER_LINE_Y)
    doc.setFont(font, 'normal')
    doc.setFontSize(leftSize)
    doc.setTextColor(...MUTED)
    doc.text(footerLeftText, M, FOOTER_TEXT_Y)
    doc.setFontSize(7.6)
    doc.text(`Page ${i} of ${totalPages}`, PAGE_W - M, FOOTER_TEXT_Y, { align: 'right' })
    addBox('pageFooterLeft', M, FOOTER_LINE_Y + 0.4, Math.min(CONTENT_W - 40, doc.getTextWidth(footerLeftText)), 3.2)
    addBox('pageFooterRight', PAGE_W - M - 25, FOOTER_LINE_Y + 0.4, 25, 3.2)
  }

  if (debug && typeof debug === 'object') {
    debug.boxes = boxes
    debug.pageCount = totalPages
    debug.rows = rows
    debug.cols = cols
    debug.rowsOnFirstPage = pages[0] ? pages[0].rows.length : 0
    debug.rowsOnFirstPageLines = pages[0] ? pages[0].rows.filter((r) => r.type === 'line').length : 0
    debug.lineRowsTotal = lineCount
    debug.bodyFont = bodyFont
    debug.footerHeight = footerLay.height
    debug.footerTop = footerTopY
    debug.headerHeight = headerH
    debug.headerTextH = headerTextH
    debug.headerOverflow = headerOverflow
    debug.tableHeaderTop = tableHeaderTop1
    debug.pageHeights = pages.map((p) => p.heights.reduce((a, b) => a + b, 0))
    debug.pages = pages.map((p) => ({ final: p.final, lineRows: p.rows.filter((r) => r.type === 'line').length, rowCount: p.rows.length, lastRowType: p.rows.length ? p.rows[p.rows.length - 1].type : '' }))
    debug.truncatedFields = truncatedFields
    debug.termsTruncated = false
    debug.totals = footerLay.totals
  }

  return doc.output('blob')
}
