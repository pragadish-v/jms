// Generates the redesigned sample PDFs for visual approval.
// Run: node scripts/pdf-samples.mjs
import fs from 'node:fs'
import path from 'node:path'

// Serve the bundled Noto Sans font to loadFont() in Node (browser uses fetch).
globalThis.fetch = async (url) => {
  const text = String(url)
  if (text.includes('NotoSans-Regular.ttf')) {
    const buf = fs.readFileSync(path.resolve('public/fonts/NotoSans-Regular.ttf'))
    return { ok: true, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) }
  }
  return { ok: false, arrayBuffer: async () => new ArrayBuffer(0) }
}

const { createDefaultSettings } = await import('../src/config/businessDefaults.js')
const { composePolicyTerms } = await import('../src/utils/settings.js')
const { computeInvoiceTotals, invoicePaymentStatus } = await import('../src/utils/invoices.js')
const { computeEstimateTotals } = await import('../src/utils/estimates.js')
const { generateInvoicePdf } = await import('../src/pdf/invoice.js')
const { generateEstimatePdf } = await import('../src/pdf/estimate.js')

const OUT = path.resolve('samples/pdf-redesign')
fs.mkdirSync(OUT, { recursive: true })
const logo = `data:image/jpeg;base64,${fs.readFileSync(path.resolve('public/logo.jpg')).toString('base64')}`

const base = createDefaultSettings()
const settings = {
  ...base,
  profile: {
    ...base.profile,
    businessName: 'JMS CAR SERVICE',
    extraHeaderLine: 'Govt Authorised Car Service Centre',
    showExtraHeaderLine: true,
    address: 'No. 1/185, V.G.P. Road, Palavakkam, Chennai – 600041',
    phone: '9962789359',
    email: 'jmsjana.k@gmail.com',
    gstin: '33AKQPK7046L2ZN',
    tradeName: 'JAYAM MAINTENANCE SERVICE',
    legalName: 'K JANARTHANAN',
    contactPerson: 'K. Janarthanan',
    designation: 'AMIE (Manager)',
    signatoryName: 'K. Janarthanan',
  },
  logo,
  payment: { upiId: 'jmsjana@okaxis', payeeName: 'JMS CAR SERVICE' },
  links: {
    reviewUrl: 'https://g.page/r/jms-car-service/review',
    mapsUrl: 'https://maps.app.goo.gl/jms-car-service-palavakkam',
  },
  tax: { ...base.tax, hsnGoods: '8708', sacServices: '998714', roundOff: true },
  policies: {
    ...base.policies,
    salesInvoiceTerms: 'Goods once sold will not be taken back.',
    warranty: 'Warranty: 6 months or 10,000 km on workmanship and parts, whichever is earlier.',
    oldPartsPolicy: 'Replaced old parts will be returned on request at the time of delivery.',
    paymentTerms: 'Payment due on delivery. UPI, Cash and Card accepted.',
    vehicleParkingPolicy: 'Vehicles are parked at owner’s risk. The workshop is not responsible for loss or damage.',
    jurisdiction: 'Subject to Chennai jurisdiction only.',
    estimateFooter: 'This estimation is valid for 7 days from the date of issue.',
    quotationFooter: 'Prices are indicative and subject to inspection at the workshop.',
    invoiceFooterMessage: 'Any clarification regarding this bill, pls. contact: +91 9962789359',
    showSignatory: true,
  },
  documents: {
    ...base.documents,
    estimate: { qr: { upi: true, review: true, maps: true }, sections: { footer: true, warranty: true, returnPolicy: true, terms: true } },
    quotation: { qr: { upi: true, review: true, maps: true }, sections: { footer: true, warranty: true, returnPolicy: true, terms: true } },
  },
}

const customer = { id: 'c1', name: 'Ravi Kumar', mobile: '9876543210', address: 'Flat 3B, Sea Breeze Apartments, 4th Main Road, Thiruvanmiyur, Chennai – 600041' }
const businessCustomer = { ...customer, name: 'Sri Balaji Motors Pvt Ltd', gstin: '33AABCR1234F1Z5', address: 'No. 22, GST Road, Chromepet, Chennai – 600044' }
const vehicle = { id: 'v1', regNo: 'TN 09 BX 4521', make: 'Maruti Suzuki', model: 'Baleno Zeta Petrol', fuel: 'Petrol' }

const L = (description, category, qty, rate, gstPercent, extra = {}) => ({
  description, category, qty, rate, gstPercent, priceMode: 'priced', ...extra,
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

const common = [
  L('Engine oil replacement – fully synthetic 5W-30', 'spares', 1, 2850, 18, { hsnSac: '8708' }),
  L('Engine oil filter', 'spares', 1, 520, 18, { hsnSac: '8708' }),
  L('Periodic service labour charges', 'labour', 1, 1200, 18, { hsnSac: '998714' }),
  L('Brake pad cleaning and adjustment', 'labour', 1, 450, 18, { hsnSac: '998714' }),
]
const fiveCats = [
  ...common,
  L('Front wheel bearing assembly', 'machineries', 1, 2100, 18, { hsnSac: '8708' }),
  L('Silencer bracket welding and refit', 'tinkering', 1, 650, 18, { hsnSac: '998714' }),
  L('Right front door repaint – metallic finish', 'painting', 1, 3200, 18, { hsnSac: '998714' }),
]

const longText = 'Front lower suspension arm bush set – complete replacement with removal of sub-frame, inspection of mounting points, torque tightening to manufacturer specification and road test verification after fitment'
const longLines = [
  L(longText, 'spares', 1, 3450, 18, { hsnSac: '8708' }),
  L('Complete engine decarbonisation, throttle body cleaning, injector cleaning and ECM reset followed by a full diagnostic scan and idle relearn procedure with printed report', 'labour', 1, 4800, 18, { hsnSac: '998714' }),
  L('Windshield replacement – original equipment laminated glass with black ceramic border, urethane adhesive bonding as per OEM procedure, water leak test and sensor calibration', 'machineries', 1, 8750, 18, { hsnSac: '8708' }),
  L('Rear bumper corner dent removal, panel beating, primer coat, two coats of base paint and clear coat with oven curing and polishing', 'tinkering', 1, 4200, 18, { hsnSac: '998714' }),
  L('Full body detailing – foam wash, clay bar treatment, machine polish with three-stage compound and ceramic sealant application, interior vacuuming and dashboard dressing', 'painting', 1, 6500, 18, { hsnSac: '998714' }),
  L('Nitrogen air filling, wheel balancing, alignment check, spare wheel pressure check and tyre rotation', 'labour', 4, 350, 18, { hsnSac: '998714' }),
  L('Battery terminal cleaning, alternator charging test, starter motor current draw test and battery health printout', 'machineries', 1, 900, 18, { hsnSac: '998714' }),
  L('Coolant top-up, AC gas check, cabin filter cleaning', 'spares', 1, 400, 5, { hsnSac: '8708' }),
]

const periodic25 = Array.from({ length: 25 }, (_, i) => {
  const n = i + 1
  const cats = ['spares', 'labour', 'machineries', 'tinkering', 'painting']
  const cat = i < 10 ? 'spares' : i < 18 ? 'labour' : i < 21 ? 'machineries' : i < 23 ? 'tinkering' : 'painting'
  const names = {
    spares: `Genuine spare part ${n}`,
    labour: `Workshop labour operation ${n}`,
    machineries: `Machinery operation ${n}`,
    tinkering: `Tinkering job ${n}`,
    painting: `Painting job ${n}`,
  }
  const rate = cat === 'labour' ? 350 + n * 25 : cat === 'painting' ? 1200 + n * 30 : 400 + n * 40
  return L(names[cat], cats.includes(cat) ? cat : 'spares', 1, rate, 18, { hsnSac: cat === 'spares' ? '8708' : '998714' })
})

const grouped = [
  {
    heading: 'PERIODIC MAINTENANCE PACKAGE',
    lines: [
      L('Engine oil – fully synthetic 5W-30 (3.5 litres)', 'spares', 1, 2850, 18, { hsnSac: '8708' }),
      L('Engine oil filter', 'spares', 1, 520, 18, { hsnSac: '8708' }),
      L('Air filter element', 'spares', 1, 680, 18, { hsnSac: '8708' }),
      L('Cabin air filter', 'spares', 1, 450, 5, { hsnSac: '8708' }),
      L('Periodic maintenance labour', 'labour', 1, 1800, 18, { hsnSac: '998714' }),
      L('Free vehicle wash', 'labour', 1, 0, 0, { hsnSac: '998714', priceMode: 'included', included: true }),
    ],
  },
  {
    heading: 'BODYSHOP & PAINTING',
    lines: [
      L('Front bumper removal and refit', 'tinkering', 1, 900, 18, { hsnSac: '998714' }),
      L('Rear left door dent correction', 'tinkering', 1, 1600, 18, { hsnSac: '998714' }),
      L('Front bumper painting – metallic', 'painting', 1, 3800, 18, { hsnSac: '998714' }),
      L('Rear left door painting – metallic', 'painting', 1, 4200, 18, { hsnSac: '998714' }),
      L('Buffing and polishing', 'painting', 1, 1200, 18, { hsnSac: '998714' }),
    ],
  },
  {
    heading: 'ADDITIONAL WORKS',
    lines: [
      L('Front wheel bearing – left side', 'machineries', 1, 2100, 18, { hsnSac: '8708' }),
      L('Brake fluid flush and bleeding', 'labour', 1, 650, 18, { hsnSac: '998714' }),
      L('Windscreen washer fluid top-up', 'spares', 1, 120, 18, { hsnSac: '8708' }),
    ],
  },
]

const huge = Array.from({ length: 4 }, (_, gi) => {
  const groups = ['PERIODIC MAINTENANCE PACKAGE', 'MECHANICAL REPAIRS', 'BODYSHOP & PAINTING', 'ADDITIONAL WORKS']
  const lines = Array.from({ length: 50 }, (_, li) => {
    const n = gi * 50 + li + 1
    const kinds = [
      ['spares', 'Genuine spare part'],
      ['labour', 'Workshop labour operation'],
      ['machineries', 'Machining and lathe operation'],
      ['tinkering', 'Tinkering and panel work'],
      ['painting', 'Painting and finishing work'],
    ]
    const [cat, label] = kinds[n % 5]
    const rate = cat === 'painting' ? 950 + (n % 17) * 65 : cat === 'labour' ? 250 + (n % 13) * 40 : 300 + (n % 11) * 55
    return L(`${label} ${n}${n % 3 === 0 ? ' – inspection, replacement and road test' : ''}`, cat, 1, rate, 18, { hsnSac: cat === 'spares' ? '8708' : '998714' })
  })
  return { heading: groups[gi], lines }
})

const estimateTerms = composePolicyTerms(settings.policies, 'estimate')
const quotationTerms = composePolicyTerms(settings.policies, 'quotation')
const invoiceTerms = composePolicyTerms(settings.policies, 'invoice')

const samples = [
  {
    name: '01-gst-2cat',
    title: 'GST invoice – Spares + Labour',
    kind: 'invoice',
    record: makeInvoice({
      customerName: customer.name, customerId: 'c1', vehicleRegNo: vehicle.regNo, vehicleId: 'v1',
      items: [{ heading: '', lines: [common[0], common[1], common[2]] }],
      terms: invoiceTerms,
    }),
    customer, vehicle,
  },
  {
    name: '02-gst-5cat',
    title: 'GST invoice – all five categories (customer GSTIN)',
    kind: 'invoice',
    record: makeInvoice({
      customerName: businessCustomer.name, customerId: 'c2', customerGstin: businessCustomer.gstin, vehicleRegNo: vehicle.regNo, vehicleId: 'v1',
      items: [{ heading: '', lines: fiveCats }],
      terms: invoiceTerms,
    }),
    customer: businessCustomer, vehicle,
  },
  {
    name: '03-non-gst',
    title: 'Non-GST invoice',
    kind: 'invoice',
    record: makeInvoice({
      billType: 'non_gst', invoiceNo: 'NGST/26-27/0001',
      customerName: customer.name, customerId: 'c1', vehicleRegNo: vehicle.regNo, vehicleId: 'v1',
      items: [{ heading: '', lines: [common[0], common[1], common[2], common[3]] }],
      terms: invoiceTerms,
    }),
    customer, vehicle,
  },
  {
    name: '04-discount-partial',
    title: 'GST invoice – discount + partial payment',
    kind: 'invoice',
    record: makeInvoice({
      invoiceNo: 'JMS/26-27/0002', discount: 500, paidAmount: 5000,
      customerName: customer.name, customerId: 'c1', vehicleRegNo: vehicle.regNo, vehicleId: 'v1',
      items: [{ heading: 'PERIODIC MAINTENANCE PACKAGE', lines: grouped[0].lines }],
      terms: invoiceTerms,
    }),
    customer, vehicle,
  },
  {
    name: '05-long-descriptions',
    title: 'GST invoice – long descriptions',
    kind: 'invoice',
    record: makeInvoice({
      invoiceNo: 'JMS/26-27/0003', odometer: null, mechanic: '', nextService: '',
      customerName: customer.name, customerId: 'c1', vehicleRegNo: vehicle.regNo, vehicleId: 'v1',
      items: [{ heading: '', lines: longLines }],
      terms: invoiceTerms,
    }),
    customer, vehicle,
  },
  {
    name: '06-25-lines',
    title: 'GST invoice – 25 lines with all groups (one page if possible)',
    kind: 'invoice',
    record: makeInvoice({
      invoiceNo: 'JMS/26-27/0004',
      customerName: customer.name, customerId: 'c1', vehicleRegNo: vehicle.regNo, vehicleId: 'v1',
      items: [{ heading: 'PERIODIC MAINTENANCE PACKAGE', lines: periodic25 }],
      terms: invoiceTerms,
    }),
    customer, vehicle,
  },
  {
    name: '07-multiple-groups',
    title: 'GST invoice – multiple package groups',
    kind: 'invoice',
    record: makeInvoice({
      invoiceNo: 'JMS/26-27/0005', paidAmount: 2500,
      customerName: customer.name, customerId: 'c1', vehicleRegNo: vehicle.regNo, vehicleId: 'v1',
      items: grouped,
      terms: invoiceTerms,
    }),
    customer, vehicle,
  },
  {
    name: '08-200-lines',
    title: 'GST invoice – 200 lines over multiple pages',
    kind: 'invoice',
    record: makeInvoice({
      invoiceNo: 'JMS/26-27/0006',
      customerName: customer.name, customerId: 'c1', vehicleRegNo: vehicle.regNo, vehicleId: 'v1',
      items: huge,
      terms: invoiceTerms,
    }),
    customer, vehicle,
  },
  {
    name: '09-estimate',
    title: 'Estimate (ESTIMATION)',
    kind: 'estimate',
    record: makeEstimate({
      documentType: 'estimate', estimateNo: 'EST/26-27/0001',
      customerName: customer.name, customerId: 'c1', vehicleRegNo: vehicle.regNo, vehicleId: 'v1',
      items: [{ heading: 'PERIODIC MAINTENANCE PACKAGE', lines: grouped[0].lines }, grouped[2]],
      terms: estimateTerms,
    }),
    customer, vehicle,
  },
  {
    name: '10-quotation',
    title: 'Quotation (QUOTATION)',
    kind: 'quotation',
    record: makeEstimate({
      documentType: 'quotation', estimateNo: 'QTN/26-27/0001',
      customerName: businessCustomer.name, customerId: 'c2', customerGstin: businessCustomer.gstin, vehicleRegNo: vehicle.regNo, vehicleId: 'v1',
      items: [{ heading: 'BODYSHOP & PAINTING', lines: grouped[1].lines }, grouped[2]],
      terms: quotationTerms,
    }),
    customer: businessCustomer, vehicle,
  },
]

const manifest = []
for (const sample of samples) {
  const debug = {}
  const blob = sample.kind === 'invoice'
    ? await generateInvoicePdf(sample.record, settings, sample.customer, sample.vehicle, debug)
    : await generateEstimatePdf(sample.record, settings, sample.customer, sample.vehicle, debug)
  const buf = Buffer.from(await blob.arrayBuffer())
  const file = path.join(OUT, `${sample.name}.pdf`)
  fs.writeFileSync(file, buf)
  const entry = {
    name: sample.name,
    title: sample.title,
    kind: sample.kind,
    file: `samples/pdf-redesign/${sample.name}.pdf`,
    bytes: buf.length,
    pageCount: debug.pageCount,
    rowsOnFirstPage: debug.rowsOnFirstPage,
    linesOnFirstPage: debug.rowsOnFirstPageLines,
    totalLines: debug.lineRowsTotal,
    bodyFont: debug.bodyFont,
    footerHeight: Math.round(debug.footerHeight * 10) / 10,
    pages: debug.pages,
  }
  manifest.push(entry)
  console.log(`${sample.name}: ${buf.length} bytes, ${debug.pageCount} page(s), ${debug.rowsOnFirstPageLines} line rows on page 1 (font ${debug.bodyFont} pt), footer ${entry.footerHeight} mm`)
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2))
