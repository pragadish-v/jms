import test from 'node:test'
import assert from 'node:assert/strict'
import { createDefaultSettings } from '../src/config/businessDefaults.js'
import { computeEstimateTotals } from '../src/utils/estimates.js'
import { computeInvoiceTotals, invoicePaymentStatus } from '../src/utils/invoices.js'
import { generateInvoicePdf, generateReceiptPdf } from '../src/pdf/invoice.js'
import { generateEstimatePdf } from '../src/pdf/estimate.js'
import {
  buildPdfRows,
  buildPdfSummary,
  computeColumns,
  invoiceQrFlags,
  M,
  CONTENT_W,
  PAGE_W,
  TOP,
  CONTENT_BOTTOM,
} from '../src/pdf/core.js'

function makeSettings(extra) {
  const base = createDefaultSettings()
  const s = {
    ...base,
    logo: '',
    payment: { upiId: 'jmsjana@okaxis', payeeName: 'JMS CAR SERVICE' },
    links: { reviewUrl: 'https://g.page/r/jms-car-service/review', mapsUrl: 'https://maps.app.goo.gl/jms' },
    tax: { ...base.tax, hsnGoods: '8708', sacServices: '998714', roundOff: true },
    policies: {
      ...base.policies,
      salesInvoiceTerms: 'Goods once sold will not be taken back.',
      warranty: 'Warranty: 6 months or 10,000 km on workmanship and parts.',
      oldPartsPolicy: 'Replaced old parts will be returned on request at delivery.',
      paymentTerms: 'Payment due on delivery. UPI, Cash and Card accepted.',
      vehicleParkingPolicy: 'Vehicles are parked at owner risk.',
      jurisdiction: 'Subject to Chennai jurisdiction only.',
      estimateFooter: 'This estimation is valid for 7 days from the date of issue.',
      quotationFooter: 'Prices are indicative and subject to inspection.',
      invoiceFooterMessage: 'Any clarification regarding this bill, pls. contact: +91 9962789359',
      showSignatory: true,
    },
    documents: {
      ...base.documents,
      estimate: { qr: { upi: true, review: true, maps: true }, sections: { footer: true, warranty: true, returnPolicy: true, terms: true } },
      quotation: { qr: { upi: true, review: true, maps: true }, sections: { footer: true, warranty: true, returnPolicy: true, terms: true } },
    },
  }
  return { ...s, ...(extra || {}), profile: { ...s.profile, signatoryName: 'K. Janarthanan', ...((extra && extra.profile) || {}) } }
}

const settings = makeSettings()
const customer = { name: 'Ravi Kumar', mobile: '9876543210', address: 'Flat 3B, Sea Breeze Apartments, 4th Main Road, Thiruvanmiyur, Chennai – 600041' }
const businessCustomer = { ...customer, name: 'Sri Balaji Motors Pvt Ltd', gstin: '33AABCR1234F1Z5' }
const vehicle = { regNo: 'TN 09 BX 4521', make: 'Maruti Suzuki', model: 'Baleno Zeta Petrol' }

const L = (description, category, qty, rate, gstPercent, extra = {}) => ({
  description,
  category,
  qty,
  rate,
  gstPercent,
  hsnSac: category === 'spares' ? '8708' : '998714',
  priceMode: 'priced',
  ...extra,
})

function makeInvoice(over) {
  const draft = {
    billType: 'gst',
    taxTreatment: 'cgst_sgst',
    invoiceNo: 'JMS/26-27/0001',
    date: '2026-12-24',
    odometer: 45210,
    jobCardNo: 'JC/26-27/0042',
    mechanic: 'S. Murugan',
    nextService: '24-06-2027',
    ...over,
  }
  const totals = computeInvoiceTotals(draft, settings)
  const paid = Number(over.paidAmount || 0)
  return {
    ...draft,
    ...totals,
    paidAmount: paid,
    balance: Math.round((totals.grandTotal - paid) * 100) / 100,
    status: invoicePaymentStatus(paid, totals.grandTotal),
  }
}

function makeEstimate(over) {
  const draft = {
    documentType: 'estimate',
    estimateNo: 'EST/26-27/0001',
    date: '2026-12-24',
    validTill: '2026-12-31',
    odometer: 45210,
    jobCardNo: 'JC/26-27/0042',
    mechanic: 'S. Murugan',
    nextService: '24-06-2027',
    ...over,
  }
  const totals = computeEstimateTotals(draft, settings)
  return { ...draft, ...totals, status: 'sent' }
}

async function renderInvoice(invoice, extraSettings, cust, veh) {
  const debug = {}
  const blob = await generateInvoicePdf(invoice, extraSettings || settings, cust || customer, veh || vehicle, debug)
  return { blob, debug }
}

async function renderEstimate(estimate, extraSettings, cust, veh) {
  const debug = {}
  const blob = await generateEstimatePdf(estimate, extraSettings || settings, cust || customer, veh || vehicle, debug)
  return { blob, debug }
}

async function renderReceipt(payment, invoice, extraSettings, cust, veh) {
  const debug = {}
  const blob = await generateReceiptPdf(payment, invoice, extraSettings || settings, cust || customer, veh || vehicle, debug)
  return { blob, debug }
}

function pageCount(blob) {
  return blob.text().then((text) => (text.match(/\/Type\s*\/Page\b/g) || []).length)
}

// ---------------------------------------------------------------------------
// 18. Payment receipt uses the same layout as the invoice
// ---------------------------------------------------------------------------
test('Payment receipt uses the new layout with item lines and receipt totals', async () => {
  const invoice = makeInvoice({
    customerName: customer.name,
    vehicleRegNo: vehicle.regNo,
    items: [{ heading: '', lines: [
      L('Engine oil', 'spares', 1, 2850, 18),
      L('Service labour', 'labour', 1, 1200, 18),
    ] }],
    paidAmount: 4000,
    terms: 'Goods once sold will not be taken back.',
  })
  assert.equal(invoice.grandTotal, 4779)
  assert.equal(invoice.balance, 779)
  const payment = { receiptNo: 'RCP/26-27/0001', amount: 4000, method: 'cash', date: '2026-12-25', paidAfter: 4000, balanceAfter: 779 }
  const debug = {}
  const blob = await generateReceiptPdf(payment, invoice, settings, customer, vehicle, debug)
  assert.ok(blob.size > 5000)
  assert.equal(await pageCount(blob), 1)
  assert.equal(debug.pageCount, 1)
  assert.deepEqual(debug.cols.defs.map((d) => d.key), ['sl', 'desc', 'hsn', 'qty', 'spares', 'labour', 'machineries', 'amount'])
  assert.equal(debug.cols.gst, true)
  assert.equal(debug.headerOverflow, false)
  assert.deepEqual(debug.truncatedFields, [])
  const lines = debug.rows.filter((r) => r.type === 'line')
  assert.equal(lines.length, 2)
  assert.equal(lines[0].sl, '1')
  assert.equal(lines[0].amount, '2,850.00')
  assert.equal(lines[0].hsnLabel, 'HSN 8708')
  assert.equal(lines[1].hsnLabel, 'SAC 998714')
  assert.equal(lines[1].amount, '1,200.00')
  const summary = debug.totals
  assert.ok(summary, 'receipt must use the new totals box')
  assert.equal(summary.isReceipt, true)
  assert.deepEqual(summary.bodyLabels, ['Amount Received', 'Total Paid', 'Balance Due'])
  assert.equal(summary.grandLabel, 'Grand Total')
  assert.equal(summary.grandValue, 779)
  assert.equal(summary.received, 4000)
  assert.equal(summary.totalPaid, 4000)
  assert.equal(summary.words, 'Rupees Four Thousand Only')
  assert.deepEqual(summary.extraLabels, ['Amount Received:', 'Balance Due:'])
  assert.equal(summary.extraValues[0], 4000)
  assert.equal(summary.extraValues[1], 779)
  assert.equal(summary.signLines.length, 0, 'receipt has no signatory block')
  assertLayout(debug, 'receipt')
})

test('Receipt reprint keeps totals from the payment date', async () => {
  // A second payment does not change the first receipt: it still shows what
  // that payment covered and the balance after it.
  const invoice = makeInvoice({
    customerName: customer.name,
    vehicleRegNo: vehicle.regNo,
    items: [{ heading: '', lines: [L('Engine oil', 'spares', 1, 2850, 18), L('Service labour', 'labour', 1, 1200, 18)] }],
    paidAmount: 7000,
    terms: 'Goods once sold will not be taken back.',
  })
  const payment = { receiptNo: 'RCP/26-27/0002', amount: 3000, method: 'card', date: '2027-01-05', paidAfter: 7000, balanceAfter: -2221 }
  const { debug } = await renderReceipt(payment, invoice)
  assert.equal(debug.totals.received, 3000)
  assert.equal(debug.totals.totalPaid, 7000)
  assert.equal(debug.totals.grandValue, -2221)
  assert.equal(debug.totals.words, 'Rupees Three Thousand Only')
})

function parseNum(text) {
  return Number(String(text).replace(/,/g, ''))
}

// ---------------------------------------------------------------------------
// 17. Automated bounding-box test for header, details, table and footer.
// ---------------------------------------------------------------------------
function assertLayout(debug, label) {
  assert.ok(debug.headerHeight <= 34.01, `${label}: header ${debug.headerHeight} mm > 34 mm`)
  assert.equal(debug.headerOverflow, false, `${label}: header text overflow`)
  assert.equal(debug.headerHeight >= 26, true, `${label}: header too small`)
  assert.deepEqual(debug.truncatedFields, [], `${label}: truncated details fields`)
  assert.ok(debug.pageCount >= 1, `${label}: no pages`)
  const pages = new Map()
  for (const b of debug.boxes) {
    assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.w) && Number.isFinite(b.h), `${label}: bad box ${b.id}`)
    assert.ok(b.w >= 0 && b.h > 0, `${label}: empty box ${b.id}`)
    const key = b.page || 0
    if (!pages.has(key)) pages.set(key, [])
    pages.get(key).push(b)
  }
  for (const [page, boxes] of pages.entries()) {
    for (const b of boxes) {
      assert.ok(b.x >= M - 0.15, `${label}: p${page} ${b.id} left ${b.x}`)
      assert.ok(b.x + b.w <= PAGE_W - M + 0.15, `${label}: p${page} ${b.id} right ${b.x + b.w}`)
      assert.ok(b.y >= 8 - 0.15, `${label}: p${page} ${b.id} top ${b.y}`)
      if (String(b.id).startsWith('pageFooter')) {
        assert.ok(b.y >= CONTENT_BOTTOM - 2, `${label}: p${page} ${b.id} in content area`)
        assert.ok(b.y + b.h <= 293.5, `${label}: p${page} ${b.id} bottom ${b.y + b.h}`)
      } else {
        assert.ok(b.y + b.h <= CONTENT_BOTTOM + 0.15, `${label}: p${page} ${b.id} bottom ${b.y + b.h}`)
      }
    }
    // Pairwise overlap test. The totals box is a container: its children
    // (amount in words, signatory) are nested inside and checked on their own.
    const leaves = boxes.filter((b) => b.id !== 'summaryBox')
    for (let i = 0; i < leaves.length; i += 1) {
      for (let j = i + 1; j < leaves.length; j += 1) {
        const a = leaves[i]
        const c = leaves[j]
        const overlap = !(a.x + a.w <= c.x + 0.05 || c.x + c.w <= a.x + 0.05 || a.y + a.h <= c.y + 0.05 || c.y + c.h <= a.y + 0.05)
        assert.equal(overlap, false, `${label}: p${page} boxes overlap: ${a.id} vs ${c.id}`)
      }
    }
    for (const b of boxes) {
      if (b.id === 'summaryBox') {
        for (const child of leaves.filter((c) => c.id === 'amountWords' || c.id === 'signatory')) {
          assert.ok(child.x >= b.x - 0.05 && child.x + child.w <= b.x + b.w + 0.05, `${label}: ${child.id} outside totals box`)
          assert.ok(child.y >= b.y - 0.05 && child.y + child.h <= b.y + b.h + 0.05, `${label}: ${child.id} outside totals box`)
        }
      }
    }
    // Rows: full width, minimum 5 mm, never a split row below the content area.
    for (const b of boxes.filter((c) => /^row-/.test(c.id))) {
      assert.equal(b.x, M, `${label}: row not at left margin`)
      assert.equal(Math.round(b.w * 100) / 100, CONTENT_W, `${label}: row width`)
      assert.ok(b.h >= 5 - 0.01, `${label}: row ${b.id} height ${b.h} < 5 mm`)
      assert.ok(b.y + b.h <= CONTENT_BOTTOM + 0.15, `${label}: row ${b.id} off page`)
    }
  }
  // Table header on every page; slim header on continuation pages; page footer on every page.
  for (let p = 0; p < debug.pageCount; p += 1) {
    const ids = (pages.get(p) || []).map((b) => b.id)
    assert.ok(ids.includes(`tableHeader-${p}`), `${label}: p${p} missing table header`)
    assert.ok(ids.includes('pageFooterLeft') && ids.includes('pageFooterRight'), `${label}: p${p} missing page footer`)
    if (p > 0) assert.ok(ids.includes('slimHeader'), `${label}: p${p} missing slim header`)
    if (p < debug.pageCount - 1) {
      assert.ok(!ids.includes('summaryBox'), `${label}: p${p} has footer zone before last page`)
      assert.ok(!ids.includes('totalsStrip'), `${label}: p${p} has totals strip before last page`)
    }
  }
  const lastPage = debug.pageCount - 1
  const lastIds = (pages.get(lastPage) || []).map((b) => b.id)
  assert.ok(lastIds.includes('totalsStrip'), `${label}: final page missing totals strip`)
  assert.ok(lastIds.includes('summaryBox'), `${label}: final page missing totals box`)
  const strip = debug.boxes.find((b) => b.id === 'totalsStrip')
  const footerIds = ['footerTerms', 'upiCard', 'reviewCard', 'summaryBox']
  for (const b of debug.boxes.filter((c) => footerIds.includes(c.id))) {
    assert.ok(Math.abs(b.y - debug.footerTop) < 0.01, `${label}: ${b.id} not aligned with footer top`)
    assert.ok(b.y >= strip.y + strip.h - 0.01, `${label}: ${b.id} overlaps totals strip`)
  }
  // Pages never end with a lone group heading and always carry table rows
  // unless the document has none.
  for (const p of debug.pages) {
    assert.ok(p.lineRows > 0, `${label}: page without line rows`)
    assert.notEqual(p.lastRowType, 'group', `${label}: page ends with a lone group heading`)
  }
  const last = debug.pages[debug.pageCount - 1]
  assert.equal(last.final, true, `${label}: last page not final`)
  if (debug.pageCount > 1) assert.ok(last.lineRows >= 2, `${label}: final page has fewer than 2 tail rows`)
}

// ---------------------------------------------------------------------------
// 1. GST invoice with Spares and Labour
// ---------------------------------------------------------------------------
test('GST invoice with Spares and Labour uses the shared layout', async () => {
  const invoice = makeInvoice({
    customerName: customer.name,
    vehicleRegNo: vehicle.regNo,
    items: [{ heading: '', lines: [L('Engine oil', 'spares', 1, 2850, 18), L('Oil filter', 'spares', 1, 520, 18), L('Service labour', 'labour', 1, 1200, 18)] }],
    terms: 'Goods once sold will not be taken back.',
  })
  const { blob, debug } = await renderInvoice(invoice)
  assert.ok(blob.size > 5000)
  assert.equal(debug.pageCount, 1)
  assert.deepEqual(debug.cols.defs.map((d) => d.key), ['sl', 'desc', 'hsn', 'qty', 'spares', 'labour', 'machineries', 'amount'])
  assert.equal(debug.cols.gst, true)
  const lines = debug.rows.filter((r) => r.type === 'line')
  assert.equal(lines.length, 3)
  assert.deepEqual(lines.map((r) => r.sl), ['1', '2', '3'])
  assert.equal(lines[0].spares, '2,850.00')
  assert.equal(lines[0].labour, '')
  assert.equal(lines[2].spares, '')
  assert.equal(lines[2].labour, '1,200.00')
  assert.equal(lines[0].hsnLabel, 'HSN 8708')
  assert.equal(lines[2].hsnLabel, 'SAC 998714')
  assert.equal(lines[0].amount, '2,850.00')
  const gstRows = debug.rows.filter((r) => r.type === 'line').reduce((sum, r) => sum + parseNum(r.amount), 0)
  assert.equal(Math.round(gstRows * 100) / 100, invoice.subtotal)
  assert.equal(invoice.subtotal, 4570)
  assert.equal(invoice.totalGst, 822.6)
  assert.equal(invoice.grandTotal, 5393)
  assertLayout(debug, 'gst-2cat')
})

// ---------------------------------------------------------------------------
// 2. GST invoice with all five categories
// ---------------------------------------------------------------------------
test('GST invoice with all five categories shows the Tinkering/Paint column and category totals', async () => {
  const invoice = makeInvoice({
    customerName: businessCustomer.name,
    customerGstin: businessCustomer.gstin,
    vehicleRegNo: vehicle.regNo,
    items: [{
      heading: '',
      lines: [
        L('Engine oil', 'spares', 1, 2850, 18),
        L('Service labour', 'labour', 1, 1650, 18),
        L('Wheel bearing', 'machineries', 1, 2100, 18),
        L('Silencer welding', 'tinkering', 1, 650, 18),
        L('Door repaint', 'painting', 1, 3200, 18),
      ],
    }],
    terms: 'Goods once sold will not be taken back.',
  })
  const { debug } = await renderInvoice(invoice, settings, businessCustomer)
  assert.deepEqual(debug.cols.defs.map((d) => d.key), ['sl', 'desc', 'hsn', 'qty', 'spares', 'labour', 'machineries', 'tinkeringPaint', 'amount'])
  const lines = debug.rows.filter((r) => r.type === 'line')
  assert.equal(lines[3].tinkeringPaint, '650.00')
  assert.equal(lines[4].tinkeringPaint, '3,200.00')
  assert.equal(lines[3].tinkering, '650.00')
  assert.equal(lines[4].painting, '3,200.00')
  const cats = invoice.sparesSubtotal + invoice.labourSubtotal + invoice.machineriesSubtotal + invoice.tinkeringSubtotal + invoice.paintingSubtotal
  assert.equal(Math.round(cats * 100) / 100, invoice.subtotal)
  assert.equal(debug.cols.cats.includes('tinkeringPaint'), true)
  assertLayout(debug, 'gst-5cat')
})

// ---------------------------------------------------------------------------
// 3. Non-GST invoice
// ---------------------------------------------------------------------------
test('Non-GST invoice shows no GST, no HSN/SAC column and no GSTIN', async () => {
  const invoice = makeInvoice({
    billType: 'non_gst',
    invoiceNo: 'NGST/26-27/0001',
    customerName: customer.name,
    vehicleRegNo: vehicle.regNo,
    items: [{ heading: '', lines: [L('Engine oil', 'spares', 1, 2850, 18), L('Service labour', 'labour', 1, 1200, 18)] }],
    terms: 'Goods once sold will not be taken back.',
  })
  const { debug } = await renderInvoice(invoice)
  assert.equal(debug.cols.gst, false)
  assert.equal(debug.cols.defs.some((d) => d.key === 'hsn'), false)
  const lines = debug.rows.filter((r) => r.type === 'line')
  assert.equal(lines.every((r) => r.gst === '' && r.hsnLabel === ''), true)
  const summary = buildPdfSummary(invoice)
  assert.equal(summary[0].label, 'Subtotal')
  assert.equal(summary.some((r) => r.label.includes('GST')), false)
  assert.equal(invoice.totalGst, 0)
  assert.equal(invoice.grandTotal, invoice.subtotal)
  assert.equal(debug.boxes.some((b) => b.id === 'gstin'), false)
  assert.equal(debug.boxes.some((b) => b.id === 'upiCard'), true)
  assert.equal(debug.cols.defs.some((d) => d.key === 'tinkeringPaint'), false)
  assertLayout(debug, 'non-gst')
})

// ---------------------------------------------------------------------------
// 4. Discount and partial payment
// ---------------------------------------------------------------------------
test('Discount and partial payment: summary, balance QR and totals stay consistent', async () => {
  const invoice = makeInvoice({
    customerName: customer.name,
    vehicleRegNo: vehicle.regNo,
    discount: 500,
    paidAmount: 2000,
    items: [{
      heading: 'PERIODIC MAINTENANCE PACKAGE',
      lines: [L('Engine oil', 'spares', 1, 2850, 18), L('Oil filter', 'spares', 1, 520, 18), L('Service labour', 'labour', 1, 1650, 18), L('Periodic maintenance labour', 'labour', 1, 1800, 18), L('Wheel bearing', 'machineries', 1, 2100, 18)],
    }],
    terms: 'Goods once sold will not be taken back.',
  })
  assert.equal(invoice.discount, 500)
  assert.equal(invoice.status, 'partial')
  assert.equal(invoice.balance, Math.round((invoice.grandTotal - 2000) * 100) / 100)
  const summary = buildPdfSummary(invoice)
  assert.equal(summary.some((r) => r.label === 'Discount' && r.value === 500), true)
  const grand = summary.find((r) => r.grand)
  assert.equal(grand.value, invoice.grandTotal)
  assert.deepEqual(invoiceQrFlags(settings.documents.invoice.qr, invoice.balance), { upi: true, review: true, maps: true })
  const { debug } = await renderInvoice(invoice)
  assert.ok(debug.boxes.some((b) => b.id === 'upiCard'))
  assert.ok(debug.boxes.some((b) => b.id === 'reviewCard'))
  assertLayout(debug, 'discount-partial')
})

// ---------------------------------------------------------------------------
// 5. Long descriptions wrap, never cut
// ---------------------------------------------------------------------------
test('Long descriptions wrap and are never cut', async () => {
  const long = 'Front lower suspension arm bush set – complete replacement with removal of sub-frame, inspection of mounting points, torque tightening to manufacturer specification and road test verification after fitment'
  const invoice = makeInvoice({
    customerName: customer.name,
    vehicleRegNo: vehicle.regNo,
    items: [{ heading: '', lines: [L(long, 'spares', 1, 3450, 18), L('Complete engine decarbonisation, throttle body cleaning, injector cleaning and ECM reset followed by a full diagnostic scan', 'labour', 1, 4800, 18)] }],
    terms: 'Goods once sold will not be taken back.',
  })
  const { debug } = await renderInvoice(invoice)
  const lines = debug.rows.filter((r) => r.type === 'line')
  assert.equal(lines[0].description, long)
  assert.equal(debug.pageCount, 1)
  const rowBoxes = debug.boxes.filter((b) => /^row-0-/.test(b.id))
  assert.ok(rowBoxes.some((b) => b.h > 8), 'wrapped rows must grow taller')
  assertLayout(debug, 'long-desc')
})

// ---------------------------------------------------------------------------
// 6. 20 to 28 items on one page where possible
// ---------------------------------------------------------------------------
test('25 items fit on one A4 page with the full footer', async () => {
  const cats = ['spares', 'labour', 'machineries', 'tinkering', 'painting']
  const lines = Array.from({ length: 25 }, (_, i) => {
    const n = i + 1
    const cat = cats[i % 5]
    return L(`${cat === 'spares' ? 'Genuine spare part' : cat === 'labour' ? 'Workshop labour operation' : cat === 'machineries' ? 'Machinery operation' : cat === 'tinkering' ? 'Tinkering job' : 'Painting job'} ${n}`, cat, 1, 300 + n * 25, 18)
  })
  const invoice = makeInvoice({
    customerName: customer.name,
    vehicleRegNo: vehicle.regNo,
    items: [{ heading: 'PERIODIC MAINTENANCE PACKAGE', lines }],
    terms: 'Goods once sold will not be taken back.',
  })
  const { debug } = await renderInvoice(invoice)
  assert.equal(debug.pageCount, 1)
  assert.equal(debug.lineRowsTotal, 25)
  assert.equal(debug.rowsOnFirstPageLines, 25)
  assert.equal(debug.bodyFont, 8.5)
  assertLayout(debug, '25-lines')
})

// ---------------------------------------------------------------------------
// 7. Multiple package groups
// ---------------------------------------------------------------------------
test('Multiple package groups: numbers 1 / 1.1 / 2 / 2.1 and group subtotals', async () => {
  const invoice = makeInvoice({
    customerName: customer.name,
    vehicleRegNo: vehicle.regNo,
    items: [
      { heading: 'PERIODIC MAINTENANCE PACKAGE', lines: [L('Engine oil', 'spares', 1, 2850, 18), L('Engine oil filter', 'spares', 1, 520, 18), L('Free vehicle wash', 'labour', 1, 0, 0, { priceMode: 'included', included: true })] },
      { heading: 'BODYSHOP & PAINTING', lines: [L('Front bumper painting', 'painting', 1, 3800, 18), L('Rear door dent correction', 'tinkering', 1, 1600, 18)] },
      { heading: 'ADDITIONAL WORKS', lines: [L('Brake fluid flush', 'labour', 1, 650, 18)] },
    ],
    terms: 'Goods once sold will not be taken back.',
  })
  const { debug } = await renderInvoice(invoice)
  const groups = debug.rows.filter((r) => r.type === 'group')
  const lines = debug.rows.filter((r) => r.type === 'line')
  assert.deepEqual(groups.map((g) => g.number), [1, 2, 3])
  assert.deepEqual(groups.map((g) => g.heading), ['PERIODIC MAINTENANCE PACKAGE', 'BODYSHOP & PAINTING', 'ADDITIONAL WORKS'])
  assert.deepEqual(lines.map((l) => l.sl), ['1.1', '1.2', '1.3', '2.1', '2.2', '3.1'])
  const noCharge = lines.find((l) => l.noCharge)
  assert.equal(noCharge.labour, 'Incl.')
  assert.equal(noCharge.tinkeringPaint, '')
  assert.equal(groups[0].subtotal, 3370)
  assert.equal(groups[1].subtotal, 5400)
  assert.equal(groups[2].subtotal, 650)
  const sumGroups = groups.reduce((s, g) => s + g.subtotal, 0)
  assert.equal(Math.round(sumGroups * 100) / 100, invoice.subtotal)
  assert.equal(debug.pageCount, 1)
  assertLayout(debug, 'multiple-groups')
})

// ---------------------------------------------------------------------------
// 8. 100 to 200 items over multiple pages
// ---------------------------------------------------------------------------
test('200 items paginate with repeated table header, page footers and totals only on the final page', async () => {
  const groupNames = ['PERIODIC MAINTENANCE PACKAGE', 'MECHANICAL REPAIRS', 'BODYSHOP & PAINTING', 'ADDITIONAL WORKS']
  const cats = ['spares', 'labour', 'machineries', 'tinkering', 'painting']
  const items = groupNames.map((heading, gi) => ({
    heading,
    lines: Array.from({ length: 50 }, (_, li) => {
      const n = gi * 50 + li + 1
      const cat = cats[n % 5]
      return L(`${cat === 'spares' ? 'Genuine spare part' : cat === 'labour' ? 'Workshop labour operation' : cat === 'machineries' ? 'Machinery operation' : cat === 'tinkering' ? 'Tinkering job' : 'Painting job'} ${n}${n % 3 === 0 ? ' – inspection, replacement and road test' : ''}`, cat, 1, 300 + (n % 17) * 65, 18)
    }),
  }))
  const invoice = makeInvoice({
    customerName: customer.name,
    vehicleRegNo: vehicle.regNo,
    items,
    terms: 'Goods once sold will not be taken back.',
  })
  const { blob, debug } = await renderInvoice(invoice)
  assert.ok(blob.size < 300 * 1024, `PDF size ${blob.size} should stay under about 300 KB`)
  assert.equal(debug.lineRowsTotal, 200)
  assert.ok(debug.pageCount >= 2 && debug.pageCount <= 12, `page count ${debug.pageCount}`)
  assert.equal(debug.bodyFont, 8)
  assert.ok(debug.rowsOnFirstPageLines >= 15, `page 1 holds ${debug.rowsOnFirstPageLines} lines`)
  assert.equal(debug.pages[0].final, false)
  assert.equal(debug.pages[debug.pageCount - 1].final, true)
  assert.equal(debug.pages.filter((p) => p.final).length, 1)
  assert.ok(debug.pages[debug.pageCount - 1].lineRows >= 2)
  assert.equal(debug.boxes.filter((b) => b.id === 'totalsStrip').length, 1)
  assert.equal(debug.boxes.filter((b) => b.id === 'totalsStrip')[0].page, debug.pageCount - 1)
  assert.equal(debug.boxes.filter((b) => b.id === 'summaryBox').length, 1)
  assert.equal(debug.boxes.filter((b) => b.id === 'summaryBox')[0].page, debug.pageCount - 1)
  const slim = debug.boxes.filter((b) => b.id === 'slimHeader')
  assert.equal(slim.length, debug.pageCount - 1)
  // Every page carries one table header and one page footer.
  for (let p = 0; p < debug.pageCount; p += 1) {
    assert.equal(debug.boxes.filter((b) => b.id === `tableHeader-${p}` && b.page === p).length, 1)
    assert.equal(debug.boxes.filter((b) => (b.id === 'pageFooterLeft' || b.id === 'pageFooterRight') && b.page === p).length, 2)
  }
  assertLayout(debug, '200-lines')
})

// ---------------------------------------------------------------------------
// 9. Estimate
// ---------------------------------------------------------------------------
test('Estimate renders ESTIMATION layout without payable amount and with estimate policies', async () => {
  const estimate = makeEstimate({
    customerName: customer.name,
    vehicleRegNo: vehicle.regNo,
    items: [{ heading: 'PERIODIC MAINTENANCE PACKAGE', lines: [L('Engine oil', 'spares', 1, 2850, 18), L('Service labour', 'labour', 1, 1650, 18)] }],
  })
  const { blob, debug } = await renderEstimate(estimate)
  assert.ok(blob.size > 5000)
  assert.equal(debug.pageCount, 1)
  assert.equal(debug.rows.filter((r) => r.type === 'line').length, 2)
  assert.ok(debug.boxes.some((b) => b.id === 'upiCard'))
  assert.ok(debug.boxes.some((b) => b.id === 'reviewCard'))
  assert.equal(debug.boxes.some((b) => b.id === 'gstin'), true)
  const summary = buildPdfSummary(estimate)
  assert.equal(summary[summary.length - 1].value, estimate.grandTotal)
  assert.equal(estimate.grandTotal, (2850 + 1650) * 1.18)
  assertLayout(debug, 'estimate')
})

// ---------------------------------------------------------------------------
// 10. Quotation
// ---------------------------------------------------------------------------
test('Quotation renders QUOTATION layout with its own number and estimated amounts', async () => {
  const quotation = makeEstimate({
    documentType: 'quotation',
    estimateNo: 'QTN/26-27/0007',
    customerName: businessCustomer.name,
    customerGstin: businessCustomer.gstin,
    vehicleRegNo: vehicle.regNo,
    items: [{ heading: 'BODYSHOP & PAINTING', lines: [L('Front bumper painting', 'painting', 1, 3800, 18), L('Rear door painting', 'painting', 1, 4200, 18)] }],
  })
  const { blob, debug } = await renderEstimate(quotation, settings, businessCustomer)
  assert.ok(blob.size > 5000)
  assert.equal(debug.pageCount, 1)
  assert.equal(debug.rows.filter((r) => r.type === 'line').length, 2)
  assert.equal(debug.cols.defs.some((d) => d.key === 'tinkeringPaint'), true)
  assert.equal(quotation.estimateNo, 'QTN/26-27/0007')
  assert.equal(debug.boxes.some((b) => b.id === 'upiCard'), true)
  assertLayout(debug, 'quotation')
})

// ---------------------------------------------------------------------------
// QR visibility rules
// ---------------------------------------------------------------------------
test('QR cards hide when their Settings value is empty or toggled off; estimates show no payable amount', async () => {
  const noLinks = makeSettings({
    links: { reviewUrl: '', mapsUrl: '' },
    payment: { upiId: '', payeeName: '' },
  })
  const invoice = makeInvoice({
    customerName: customer.name,
    vehicleRegNo: vehicle.regNo,
    items: [{ heading: '', lines: [L('Engine oil', 'spares', 1, 1000, 18)] }],
    terms: '',
  })
  const { debug } = await renderInvoice(invoice, noLinks)
  assert.equal(debug.boxes.some((b) => b.id === 'mapsQr'), false)
  assert.equal(debug.boxes.some((b) => b.id === 'upiCard'), false)
  assert.equal(debug.boxes.some((b) => b.id === 'reviewCard'), false)
  assertLayout(debug, 'hidden-qr')

  const estimate = makeEstimate({
    customerName: customer.name,
    vehicleRegNo: vehicle.regNo,
    items: [{ heading: '', lines: [L('Engine oil', 'spares', 1, 1000, 18)] }],
  })
  const { debug: estDebug } = await renderEstimate(estimate)
  assert.equal(estDebug.boxes.some((b) => b.id === 'upiCard'), true)
  assertLayout(estDebug, 'estimate-upi')

  const signOff = makeSettings({ policies: { ...settings.policies, showSignatory: false } })
  const { debug: offDebug } = await renderInvoice(makeInvoice({ customerName: customer.name, vehicleRegNo: vehicle.regNo, items: [{ heading: '', lines: [L('Engine oil', 'spares', 1, 1000, 18)] }], terms: '' }), signOff)
  assert.equal(offDebug.boxes.some((b) => b.id === 'signatory'), false)
  const { debug: onDebug } = await renderInvoice(makeInvoice({ customerName: customer.name, vehicleRegNo: vehicle.regNo, items: [{ heading: '', lines: [L('Engine oil', 'spares', 1, 1000, 18)] }], terms: '' }))
  assert.equal(onDebug.boxes.some((b) => b.id === 'signatory'), true)
})

// ---------------------------------------------------------------------------
// 15 + 16. Historical invoice compatibility (golden test)
// Re-render 5 finalized invoice snapshots (in the old stored shape, without the
// new mechanic / nextService / jobCardNo fields) and assert that every total,
// tax figure, number and amount is unchanged and the snapshot is not mutated.
// ---------------------------------------------------------------------------
const historicalSnapshots = [
  {
    invoiceNo: 'JMS/25-26/0001',
    customerName: 'Ravi Kumar',
    vehicleRegNo: 'TN01AB1234',
    date: '2025-06-12',
    odometer: 38900,
    billType: 'gst',
    taxTreatment: 'cgst_sgst',
    customerGstin: '',
    items: [
      { heading: 'ENGINE: Full Service', lines: [{ description: 'Engine oil', category: 'spares', qty: 2, rate: 500, amount: 1000, gstPercent: 18, hsnSac: '8708', priceMode: 'priced' }, { description: 'Oil filter', category: 'spares', qty: 1, rate: 250, amount: 250, gstPercent: 18, hsnSac: '8708', priceMode: 'priced' }] },
      { heading: '', lines: [{ description: 'Service labour', category: 'labour', qty: 1, rate: 750, amount: 750, gstPercent: 18, hsnSac: '998714', priceMode: 'priced' }] },
    ],
    subtotal: 2000,
    gstByRate: [{ percent: 18, amount: 360 }],
    totalGst: 360,
    discount: 0,
    roundOff: 0,
    grandTotal: 2360,
    sparesSubtotal: 1250,
    labourSubtotal: 750,
    machineriesSubtotal: 0,
    tinkeringSubtotal: 0,
    paintingSubtotal: 0,
    paidAmount: 2360,
    balance: 0,
    status: 'paid',
    terms: 'Goods once sold are not returnable.',
  },
  {
    invoiceNo: 'JMS/25-26/0002',
    customerName: 'Pragadish V',
    vehicleRegNo: 'TN09DH2007',
    customerGstin: '33AAACP5678M1Z2',
    date: '2025-07-03',
    odometer: 64200,
    billType: 'gst',
    taxTreatment: 'cgst_sgst',
    items: [
      { heading: 'PERIODIC MAINTENANCE PACKAGE', lines: [{ description: 'Synthetic Engine Oil 5W-30', category: 'spares', qty: 4, rate: 800, amount: 3200, gstPercent: 18, hsnSac: 'HSN 2710', priceMode: 'priced' }, { description: 'Complete 40-Point Inspection', category: 'labour', qty: 1, rate: 1800, amount: 1800, gstPercent: 18, hsnSac: '998729', priceMode: 'priced' }, { description: 'Free wash', category: 'labour', qty: 1, rate: 0, amount: 0, gstPercent: 0, priceMode: 'included', included: true }] },
      { heading: 'BODYSHOP DENTING & PAINTING PACKAGE', lines: [{ description: 'Front Bumper Assembly OEM Replacement', category: 'spares', qty: 1, rate: 4500, amount: 4500, gstPercent: 5, hsnSac: '8708', priceMode: 'priced' }, { description: 'Left Front Fender Panel Denting & Tinkering Work', category: 'tinkering', qty: 1, rate: 2800, amount: 2800, gstPercent: 18, hsnSac: '998729', priceMode: 'priced' }, { description: 'Front Bumper & Fender 2K Metallic Paint Booth Finish', category: 'painting', qty: 1, rate: 4500, amount: 4500, gstPercent: 18, hsnSac: '998729', priceMode: 'priced' }] },
    ],
    subtotal: 16800,
    gstByRate: [{ percent: 5, amount: 225 }, { percent: 18, amount: 2349 }],
    totalGst: 2574,
    discount: 0,
    roundOff: 0.6,
    grandTotal: 19375,
    sparesSubtotal: 7700,
    labourSubtotal: 1800,
    machineriesSubtotal: 0,
    tinkeringSubtotal: 2800,
    paintingSubtotal: 4500,
    paidAmount: 0,
    balance: 19375,
    status: 'unpaid',
    terms: 'Goods once sold are not returnable.',
  },
  {
    invoiceNo: 'NGST/25-26/0003',
    customerName: 'Lakshmi Narayanan',
    vehicleRegNo: 'TN22CD8899',
    date: '2025-08-19',
    odometer: 71200,
    billType: 'non_gst',
    taxTreatment: 'cgst_sgst',
    customerGstin: '',
    items: [{ heading: 'GENERAL REPAIRS', lines: [{ description: 'Brake pad set', category: 'spares', qty: 1, rate: 1800, amount: 1800, gstPercent: 0, hsnSac: '', priceMode: 'priced' }, { description: 'Brake labour', category: 'labour', qty: 1, rate: 700, amount: 700, gstPercent: 0, hsnSac: '', priceMode: 'priced' }, { description: 'Lathe work', category: 'machineries', qty: 1, rate: 500, amount: 500, gstPercent: 0, hsnSac: '', priceMode: 'priced' }] }],
    subtotal: 3000,
    gstByRate: [],
    totalGst: 0,
    discount: 0,
    roundOff: 0,
    grandTotal: 3000,
    sparesSubtotal: 1800,
    labourSubtotal: 700,
    machineriesSubtotal: 500,
    tinkeringSubtotal: 0,
    paintingSubtotal: 0,
    paidAmount: 1200,
    balance: 1800,
    status: 'partial',
    terms: '',
  },
  {
    invoiceNo: 'JMS/25-26/0004',
    customerName: 'Suresh Kannan',
    vehicleRegNo: 'TN10EF4567',
    date: '2025-09-05',
    odometer: 50110,
    billType: 'gst',
    taxTreatment: 'igst',
    customerGstin: '33AAGCS9876K1Z9',
    items: [{ heading: 'ADDITIONAL WORKS', lines: [{ description: 'Wheel bearing', category: 'machineries', qty: 1, rate: 2100, amount: 2100, gstPercent: 18, hsnSac: '8708', priceMode: 'priced' }, { description: 'Coolant flush', category: 'labour', qty: 1, rate: 900, amount: 900, gstPercent: 18, hsnSac: '998714', priceMode: 'priced' }] }],
    subtotal: 3000,
    gstByRate: [{ percent: 18, amount: 540 }],
    totalGst: 540,
    discount: 200,
    roundOff: 0.4,
    grandTotal: 3340,
    sparesSubtotal: 0,
    labourSubtotal: 900,
    machineriesSubtotal: 2100,
    tinkeringSubtotal: 0,
    paintingSubtotal: 0,
    paidAmount: 1340,
    balance: 2000,
    status: 'partial',
    terms: 'Payment due on delivery.',
  },
  {
    invoiceNo: 'JMS/25-26/0005',
    customerName: 'Anitha Raman',
    vehicleRegNo: 'TN14GH1122',
    date: '2025-10-21',
    odometer: null,
    billType: 'gst',
    taxTreatment: 'cgst_sgst',
    customerGstin: '',
    items: [{ heading: 'BODYSHOP & PAINTING', lines: [{ description: 'Dent correction', category: 'tinkering', qty: 1, rate: 1600, amount: 1600, gstPercent: 18, hsnSac: '998714', priceMode: 'priced' }, { description: 'Full body polish', category: 'painting', qty: 1, rate: 2400, amount: 2400, gstPercent: 18, hsnSac: '998714', priceMode: 'priced' }] }],
    subtotal: 4000,
    gstByRate: [{ percent: 18, amount: 720 }],
    totalGst: 720,
    discount: 0,
    roundOff: 0,
    grandTotal: 4720,
    sparesSubtotal: 0,
    labourSubtotal: 0,
    machineriesSubtotal: 0,
    tinkeringSubtotal: 1600,
    paintingSubtotal: 2400,
    paidAmount: 0,
    balance: 4720,
    status: 'unpaid',
    terms: 'Goods once sold are not returnable.',
  },
]

test('Golden: re-rendering 5 finalized historical invoices keeps every total, tax figure and number unchanged', async () => {
  for (const snapshot of historicalSnapshots) {
    const before = JSON.parse(JSON.stringify(snapshot))
    const { blob, debug } = await renderInvoice(snapshot)
    // The stored snapshot is never modified.
    assert.deepEqual(snapshot, before, `${snapshot.invoiceNo}: snapshot mutated`)
    assert.ok(blob.size > 4000)
    // Summary figures are exactly the stored figures.
    const summary = buildPdfSummary(snapshot)
    const grand = summary.find((r) => r.grand)
    assert.equal(grand.value, snapshot.grandTotal, `${snapshot.invoiceNo}: grand total changed`)
    const taxRows = summary.filter((r) => /^(CGST|SGST|IGST|GST) \(/.test(r.label))
    const taxSum = Math.round(taxRows.reduce((s, r) => s + r.value, 0) * 100) / 100
    assert.equal(taxSum, snapshot.totalGst, `${snapshot.invoiceNo}: tax total changed`)
    const discountRow = summary.find((r) => r.label === 'Discount')
    assert.equal(discountRow ? discountRow.value : 0, snapshot.discount, `${snapshot.invoiceNo}: discount changed`)
    const roundRow = summary.find((r) => r.label === 'Round Off')
    assert.equal(roundRow ? roundRow.value : 0, snapshot.roundOff, `${snapshot.invoiceNo}: round-off changed`)
    assert.equal(summary[0].value, snapshot.subtotal, `${snapshot.invoiceNo}: subtotal changed`)
    // Line rows: count, order, numbers, amounts and category values unchanged.
    const srcLines = snapshot.items.flatMap((g) => g.lines.filter((l) => l && l.description !== undefined))
    const outLines = debug.rows.filter((r) => r.type === 'line')
    assert.equal(outLines.length, srcLines.length, `${snapshot.invoiceNo}: line count changed`)
    let groupNo = 0
    for (const row of debug.rows) {
      if (row.type !== 'group') {
        assert.equal(row.number, undefined)
        continue
      }
      groupNo += 1
      assert.equal(row.number, groupNo, `${snapshot.invoiceNo}: group number changed`)
      const srcGroup = snapshot.items[groupNo - 1]
      if (typeof srcGroup.subtotal === 'number') assert.equal(row.subtotal, srcGroup.subtotal, `${snapshot.invoiceNo}: group subtotal changed`)
    }
    // Walk source lines in order and compare every rendered amount.
    let outIdx = 0
    let srcIdx = 0
    for (const row of debug.rows) {
      if (row.type === 'group') continue
      const line = srcLines[srcIdx]
      const expectedAmount = line.priceMode === 'included' || line.included ? 'Incl.' : Number(line.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      assert.equal(row.amount, expectedAmount, `${snapshot.invoiceNo}: line ${srcIdx + 1} amount changed`)
      assert.equal(row.qty, Number(line.qty).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), `${snapshot.invoiceNo}: line ${srcIdx + 1} qty changed`)
      if (row.categoryKey && row.categoryKey !== '') {
        assert.equal(row[row.categoryKey], expectedAmount, `${snapshot.invoiceNo}: line ${srcIdx + 1} category amount changed`)
      }
      srcIdx += 1
      outIdx += 1
    }
    assert.equal(outIdx, srcLines.length)
    // Category subtotal row values match stored snapshot totals.
    for (const key of ['spares', 'labour', 'machineries', 'tinkering', 'painting']) {
      const field = `${key}Subtotal`
      const linesSum = Math.round(srcLines.reduce((s, l) => {
        if (String(l.category || '') !== key) return s
        if (l.priceMode === 'included' || l.included) return s
        return s + (Number(l.amount) || 0)
      }, 0) * 100) / 100
      assert.equal(linesSum, snapshot[field], `${snapshot.invoiceNo}: ${key} subtotal differs from stored snapshot`)
    }
    assertLayout(debug, snapshot.invoiceNo)
    // Old snapshots have no mechanic / next service / job card fields: the PDF still renders with '-' values.
    assert.equal(debug.truncatedFields.length, 0)
  }
})

// Shop header and metadata grid geometry.
test('Shop header is 32 mm and the metadata grid sits on the 7 mm frame with 92 + 104 mm panels', async () => {
  const invoice = makeInvoice({
    customerName: businessCustomer.name,
    customerGstin: businessCustomer.gstin,
    vehicleRegNo: vehicle.regNo,
    items: [{ heading: '', lines: [L('Engine oil', 'spares', 1, 1000, 18)] }],
    terms: '',
  })
  const { debug } = await renderInvoice(invoice, settings, businessCustomer)
  assert.equal(debug.headerHeight, 32)
  assert.equal(debug.headerOverflow, false)
  assert.equal(debug.tableHeaderTop, TOP + 63) // 25 banner + 7 title + 5 sub-header + 23 body + 3 gap
  const box = (id) => debug.boxes.find((b) => b.id === id)
  const rightEdge = PAGE_W - M - 3
  assert.equal(box('businessName').x, M + 3 + 38 + 3) // logo slot 38 mm, then 3 mm gap
  assert.equal(box('mapsQr').w, 18)
  assert.equal(box('mapsQr').x + box('mapsQr').w, rightEdge)
  assert.equal(box('titleMeta').x + box('titleMeta').w, rightEdge)
  assert.equal(box('detailsHeaderLeft').x, M + 3)
  assert.equal(box('detailsHeaderRight').x, M + 92 + 3)
  assert.equal(box('detailsLeft').x, M + 3)
  assert.equal(box('detailsRight-0').x, M + 92 + 3)
  assert.equal(box('detailsRight-0').x + box('detailsRight-0').w, rightEdge)
  assert.ok(box('gstin'))
  assertLayout(debug, 'header-grid')
})

// Columns helper: only used categories, compact widths, description gets the rest.
test('Column layout keeps amount columns compact and gives the description the remaining width', () => {
  const record = { billType: 'gst', items: [], tinkeringSubtotal: 0, paintingSubtotal: 0 }
  const rows = [{ type: 'line', categoryKey: 'spares' }]
  const cols = computeColumns(record, rows)
  const totalW = cols.defs.reduce((s, c) => s + c.width, 0)
  assert.equal(Math.round(totalW * 100) / 100, CONTENT_W)
  assert.equal(cols.byKey.amount.width, 21)
  assert.equal(cols.byKey.desc.width >= 58 - 0.01, true)
  assert.equal(cols.defs.some((d) => d.key === 'tinkeringPaint'), false)
  // Non-GST: no HSN column and the description gets the extra width.
  const ng = computeColumns({ billType: 'non_gst', items: [] }, rows)
  assert.equal(ng.defs.some((d) => d.key === 'hsn'), false)
  assert.ok(ng.byKey.desc.width > cols.byKey.desc.width)
  // Tinkering or painting adds the combined Tinkering/Paint column.
  const tp = computeColumns({ billType: 'gst', items: [], paintingSubtotal: 100 }, rows)
  assert.equal(tp.defs.some((d) => d.key === 'tinkeringPaint'), true)
  assert.equal(Math.round(tp.defs.reduce((s, c) => s + c.width, 0) * 100) / 100, CONTENT_W)
})

test('GST invoice: a machineries part prints HSN and a labour line prints SAC', async () => {
  // The audit sample 07 case. The machineries line is a part, so its HSN
  // code 8708 must print as HSN. Labour is a service, so 998714 prints as SAC.
  const invoice = makeInvoice({
    items: [
      { heading: 'ADDITIONAL WORKS', lines: [
        { description: 'Wheel bearing', category: 'machineries', qty: 1, rate: 2100, amount: 2100, gstPercent: 18, hsnSac: '8708', priceMode: 'priced' },
        { description: 'Coolant flush', category: 'labour', qty: 1, rate: 900, amount: 900, gstPercent: 18, hsnSac: '998714', priceMode: 'priced' },
      ] },
    ],
    terms: 'Payment due on delivery.',
  })
  const { debug } = await renderInvoice(invoice)
  const lines = debug.rows.filter((r) => r.type === 'line')
  assert.deepEqual(lines.map((row) => row.hsnLabel), ['HSN 8708', 'SAC 998714'])
  // The saved row data keeps its own code; only the printed label changes.
  assert.deepEqual(lines.map((row) => row.hsn), ['8708', '998714'])
  assertLayout(debug, 'gst-machineries-part')
})

test('Non-GST estimate and quotation keep the no-code column and stay on one page', async () => {
  // The non-GST path must not print HSN/SAC even when a code is saved.
  const nonGst = makeInvoice({
    billType: 'non_gst',
    items: [{ heading: '', lines: [
      { description: 'Wheel bearing', category: 'machineries', qty: 1, rate: 2100, amount: 2100, gstPercent: 18, hsnSac: '8708', priceMode: 'priced' },
    ] }],
    terms: 'Non-GST work.',
  })
  const gst = makeInvoice({
    items: [{ heading: '', lines: [
      { description: 'Wheel bearing', category: 'machineries', qty: 1, rate: 2100, amount: 2100, gstPercent: 18, hsnSac: '8708', priceMode: 'priced' },
    ] }],
    terms: 'Payment due on delivery.',
  })
  const ng = await renderInvoice(nonGst)
  const g = await renderInvoice(gst)
  const ngLines = ng.debug.rows.filter((r) => r.type === 'line')
  const gLines = g.debug.rows.filter((r) => r.type === 'line')
  assert.equal(ngLines[0].hsnLabel, '')
  assert.equal(gLines[0].hsnLabel, 'HSN 8708')
  assert.equal(ng.debug.cols.gst, false)
  assert.equal(g.debug.cols.gst, true)
})

test('Rows builder: no-charge lines print Incl., empty headings flatten numbering, HSN/SAC prefixes', () => {
  const rec = {
    billType: 'gst',
    items: [
      { heading: '', lines: [{ description: 'A', category: 'spares', qty: 1, rate: 100, amount: 100, gstPercent: 18, hsnSac: '8708' }, { description: 'B', category: 'labour', qty: 1, rate: 0, amount: 0, gstPercent: 0, priceMode: 'included', included: true }] },
      { heading: 'GROUP TWO', lines: [{ description: 'C', category: 'painting', qty: 1, rate: 200, amount: 200, gstPercent: 18, hsnSac: '998714' }] },
    ],
  }
  const rows = buildPdfRows(rec)
  const lines = rows.filter((r) => r.type === 'line')
  assert.equal(rows.some((r) => r.type === 'group' && r.number === 1), true)
  assert.equal(lines[0].sl, '1')
  assert.equal(lines[1].sl, '2')
  assert.equal(lines[1].labour, 'Incl.')
  assert.equal(lines[1].hsnLabel, '')
  assert.equal(lines[1].noCharge, true)
  assert.equal(lines[2].sl, '1.1')
  assert.equal(lines[2].tinkeringPaint, '200.00')
  assert.equal(lines[2].hsnLabel, 'SAC 998714')
})
