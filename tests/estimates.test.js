import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeEstimateTotals,
  estimateDocumentType,
  estimateDocumentTypeLabel,
  linePriceMode,
  normalizeEstimateInput,
  normalizeEstimateLine,
  validateEstimate,
} from '../src/utils/estimates.js'

const SETTINGS = {
  tax: {
    rates: [{ id: 'g18', label: 'GST 18%', percent: 18 }],
    defaultRateId: 'g18',
    roundOff: false,
  },
}

function makeEstimate(lines) {
  return normalizeEstimateInput({
    customerId: 'c1',
    customerName: 'Jana',
    vehicleId: 'v1',
    vehicleRegNo: 'KL01AB1234',
    date: '2026-12-21',
    status: 'draft',
    discount: '',
    items: [{ heading: 'ENGINE', lines }],
  })
}

test('document type defaults to estimate and keeps an explicit quotation', () => {
  assert.equal(makeEstimate([{ description: 'Oil', qty: '1', rate: '500', priceMode: 'priced' }]).documentType, 'estimate')
  const quotation = normalizeEstimateInput({ ...makeEstimate([{ description: 'Oil', qty: '1', rate: '500', priceMode: 'priced' }]), documentType: 'quotation' })
  assert.equal(quotation.documentType, 'quotation')
  assert.equal(validateEstimate(quotation).documentType, undefined)
  assert.equal(validateEstimate({ ...quotation, documentType: 'proforma' }).documentType, 'estimates.invalid.documentType')
  assert.equal(estimateDocumentType(undefined), 'estimate')
  assert.equal(estimateDocumentType('quotation'), 'quotation')
  assert.equal(estimateDocumentType('other'), 'estimate')
  assert.equal(estimateDocumentTypeLabel('quotation'), 'Quotation')
  assert.equal(estimateDocumentTypeLabel(undefined), 'Estimate')
})

test('new lines are priced and old included flags become No charge', () => {
  assert.deepEqual(normalizeEstimateLine({}), {
    description: '',
    hsnSac: '',
    category: 'labour',
    qty: 1,
    rate: '',
    gstPercent: null,
    priceMode: 'priced',
    included: false,
  })
  const legacy = normalizeEstimateLine({ description: 'Oil', qty: '2', rate: '500', included: true })
  assert.equal(legacy.priceMode, 'included')
  assert.equal(legacy.included, true)
  assert.equal(legacy.rate, 500)
  assert.equal(linePriceMode({ priceMode: 'priced', included: true }), 'priced')
})

test('a priced line with a blank rate asks for a rate or No charge', () => {
  const priced = makeEstimate([{ description: 'Oil', qty: '1', rate: '', priceMode: 'priced' }])
  assert.equal(validateEstimate(priced)['items.0.0.rate'], 'estimates.invalid.rateOrNoCharge')

  const noCharge = makeEstimate([{ description: 'Wash', qty: '1', rate: '', priceMode: 'included' }])
  assert.equal(validateEstimate(noCharge)['items.0.0.rate'], undefined)

  const negative = makeEstimate([{ description: 'Oil', qty: '1', rate: '-5', priceMode: 'priced' }])
  assert.equal(validateEstimate(negative)['items.0.0.rate'], 'estimates.invalid.rate')
})

test('a No charge line counts as zero, pays no GST and keeps its typed rate', () => {
  const estimate = makeEstimate([
    { description: 'Engine oil', category: 'spares', qty: '2', rate: '500', gstPercent: '18', priceMode: 'included' },
  ])
  assert.deepEqual(validateEstimate(estimate), {})
  const totals = computeEstimateTotals(estimate, SETTINGS)
  const line = totals.items[0].lines[0]
  assert.equal(line.priceMode, 'included')
  assert.equal(line.included, true)
  assert.equal(line.rate, 500)
  assert.equal(line.amount, 0)
  assert.equal(totals.subtotal, 0)
  assert.equal(totals.totalGst, 0)
  assert.equal(totals.gstByRate.length, 0)
  assert.equal(totals.sparesSubtotal, 0)
  assert.equal(totals.grandTotal, 0)
})

test('priced lines add tax and No charge lines are left out of GST', () => {
  const estimate = makeEstimate([
    { description: 'Brake pads', category: 'spares', qty: '2', rate: '500', gstPercent: '18', priceMode: 'priced' },
    { description: 'Wash', category: 'labour', qty: '1', rate: '300', gstPercent: '18', priceMode: 'included' },
  ])
  const totals = computeEstimateTotals(estimate, SETTINGS)
  assert.equal(totals.items[0].lines[0].amount, 1000)
  assert.equal(totals.items[0].lines[1].amount, 0)
  assert.equal(totals.items[0].subtotal, 1000)
  assert.deepEqual(totals.gstByRate, [{ percent: 18, amount: 180 }])
  assert.equal(totals.totalGst, 180)
  assert.equal(totals.grandTotal, 1180)
  assert.equal(totals.sparesSubtotal, 1000)
  assert.equal(totals.labourSubtotal, 0)
})

test('tinkering and painting lines roll up into their own subtotals', () => {
  const estimate = makeEstimate([
    { description: 'Dent work', category: 'tinkering', qty: '1', rate: '750', gstPercent: '18', priceMode: 'priced' },
    { description: 'Paint work', category: 'painting', qty: '1', rate: '1250', gstPercent: '18', priceMode: 'priced' },
  ])
  assert.deepEqual(validateEstimate(estimate), {})
  const totals = computeEstimateTotals(estimate, SETTINGS)
  assert.equal(totals.tinkeringSubtotal, 750)
  assert.equal(totals.paintingSubtotal, 1250)
  assert.equal(totals.subtotal, 2000)
  assert.equal(totals.grandTotal, 2360)
})

test('ticking and unticking No charge keeps the typed rate and priceMode on save', () => {
  const priced = makeEstimate([{ description: 'Oil', qty: '2', rate: '450', gstPercent: '', priceMode: 'priced' }])
  const ticked = normalizeEstimateInput({
    ...priced,
    items: [{ heading: 'ENGINE', lines: [{ ...priced.items[0].lines[0], priceMode: 'included' }] }],
  })
  assert.equal(ticked.items[0].lines[0].priceMode, 'included')
  assert.equal(ticked.items[0].lines[0].rate, 450)
  assert.equal(computeEstimateTotals(ticked, SETTINGS).items[0].lines[0].amount, 0)

  const unticked = normalizeEstimateInput({
    ...ticked,
    items: [{ heading: 'ENGINE', lines: [{ ...ticked.items[0].lines[0], priceMode: 'priced' }] }],
  })
  assert.equal(unticked.items[0].lines[0].priceMode, 'priced')
  assert.equal(unticked.items[0].lines[0].rate, 450)
  const totals = computeEstimateTotals(unticked, SETTINGS)
  assert.equal(totals.items[0].lines[0].amount, 900)
  assert.equal(totals.totalGst, 162)
  assert.equal(totals.grandTotal, 1062)
})
