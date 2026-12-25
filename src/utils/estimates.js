// Estimate / quotation helpers: normalization, validation and totals. Pure functions.

import { normalizeName, normalizeNameLower, normalizeRegNo } from './format.js'
import { t } from '../i18n/index.js'
import { SERVICE_CATEGORIES } from './serviceCatalog.js'

const str = (value) => (typeof value === 'string' ? value : value == null ? '' : String(value))

export const ESTIMATE_STATUSES = ['draft', 'sent', 'approved', 'rejected']
export const ESTIMATE_DOCUMENT_TYPES = ['estimate', 'quotation']
export const ESTIMATE_CATEGORIES = SERVICE_CATEGORIES
export const ESTIMATE_PRICE_MODES = ['priced', 'included']

// A line is either 'priced' (rate required) or 'included' (No charge, amount 0).
// Old records stored only `included` (true/false). They are read safely here.
export function linePriceMode(line) {
  const mode = line && line.priceMode
  if (mode === 'included' || mode === 'priced') return mode
  const legacy = line && (line.included === true || line.included === 'true' || line.included === 1)
  return legacy ? 'included' : 'priced'
}

export function isNoChargeLine(line) {
  return linePriceMode(line) === 'included'
}

export function normalizeEstimateLine(line) {
  const source = line || {}
  const priceMode = linePriceMode(source)
  const qtyText = str(source.qty).trim()
  const rateText = str(source.rate).trim()
  const gstText = str(source.gstPercent).trim()
  return {
    description: normalizeName(source.description),
    hsnSac: str(source.hsnSac).trim(),
    category: ESTIMATE_CATEGORIES.includes(source.category) ? source.category : 'labour',
    qty: qtyText === '' ? 1 : Number(qtyText),
    rate: rateText === '' ? '' : Number(rateText),
    gstPercent: gstText === '' ? null : Number(gstText),
    priceMode,
    included: priceMode === 'included',
  }
}

export function normalizeEstimateGroup(group) {
  const source = group || {}
  const lines = Array.isArray(source.lines) ? source.lines.map(normalizeEstimateLine) : []
  return {
    heading: normalizeName(source.heading),
    lines,
  }
}

export function normalizeEstimateInput(input) {
  const source = input || {}
  const customerName = normalizeName(source.customerName)
  const terms = str(source.terms).trim()
  const discountText = str(source.discount).trim()
  const dateText = str(source.date).trim()
  const validTillText = str(source.validTill).trim()
  const odometerText = str(source.odometer).trim()
  const jobCardNo = str(source.jobCardNo).trim()
  const mechanic = str(source.mechanic).trim()
  const nextService = str(source.nextService).trim()
  const items = Array.isArray(source.items) ? source.items.map(normalizeEstimateGroup) : []
  return {
    customerId: str(source.customerId).trim(),
    customerName,
    customerNameLower: normalizeNameLower(customerName),
    vehicleId: str(source.vehicleId).trim(),
    vehicleRegNo: normalizeRegNo(source.vehicleRegNo),
    date: dateText,
    validTill: validTillText,
    odometer: odometerText === '' ? null : Number(odometerText),
    jobCardNo,
    mechanic,
    nextService,
    items,
    discount: discountText === '' ? 0 : Number(discountText),
    terms,
    status: str(source.status).trim() || 'draft',
    documentType: source.documentType === 'quotation' ? 'quotation' : 'estimate',
  }
}

export function validateEstimate(estimate) {
  const e = estimate || {}
  const errors = {}
  if (!str(e.customerId).trim()) errors.customerId = 'estimates.invalid.customer'
  const customerName = str(e.customerName).trim()
  if (!customerName) errors.customerName = 'records.invalid.required'
  else if (customerName.length > 120) errors.customerName = 'records.invalid.tooLong'
  if (!str(e.vehicleId).trim()) errors.vehicleId = 'estimates.invalid.vehicle'
  const regNo = str(e.vehicleRegNo).trim()
  if (!regNo) errors.vehicleRegNo = 'records.invalid.required'
  else if (!/^[A-Z0-9]{4,20}$/.test(regNo)) errors.vehicleRegNo = 'vehicles.invalid.regNo'
  if (!ESTIMATE_STATUSES.includes(str(e.status).trim())) errors.status = 'estimates.invalid.status'
  if (!ESTIMATE_DOCUMENT_TYPES.includes(str(e.documentType || 'estimate').trim())) {
    errors.documentType = 'estimates.invalid.documentType'
  }

  const groups = Array.isArray(e.items) ? e.items : []
  const hasLine = groups.some((g) => Array.isArray(g.lines) && g.lines.length > 0)
  if (!hasLine) errors.items = 'estimates.invalid.items'

  groups.forEach((group, gi) => {
    const heading = str(group && group.heading).trim()
    if (!heading) errors[`items.${gi}.heading`] = 'records.invalid.required'
    const lines = Array.isArray(group && group.lines) ? group.lines : []
    lines.forEach((line, li) => {
      const desc = str(line && line.description).trim()
      if (!desc) errors[`items.${gi}.${li}.description`] = 'records.invalid.required'
      else if (desc.length > 200) errors[`items.${gi}.${li}.description`] = 'records.invalid.tooLong'
      const qty = Number(line && line.qty)
      if (!Number.isFinite(qty) || qty <= 0) errors[`items.${gi}.${li}.qty`] = 'estimates.invalid.qty'
      const included = isNoChargeLine(line)
      const rate = line && line.rate
      if (!included) {
        if (rate === '' || rate === null || rate === undefined) {
          errors[`items.${gi}.${li}.rate`] = 'estimates.invalid.rateOrNoCharge'
        } else {
          const r = Number(rate)
          if (!Number.isFinite(r) || r < 0) errors[`items.${gi}.${li}.rate`] = 'estimates.invalid.rate'
        }
      }
      const gst = line && line.gstPercent
      if (gst !== null && gst !== undefined && gst !== '') {
        const g = Number(gst)
        if (!Number.isFinite(g) || g < 0 || g > 100) errors[`items.${gi}.${li}.gst`] = 'estimates.invalid.gst'
      }
    })
  })

  const discount = Number(e.discount)
  if (!Number.isFinite(discount) || discount < 0) errors.discount = 'estimates.invalid.discount'
  const odometer = e.odometer
  if (odometer !== null && odometer !== undefined && odometer !== '') {
    const o = Number(odometer)
    if (!Number.isFinite(o) || !Number.isInteger(o) || o < 0 || o > 999999) errors.odometer = 'jobs.invalid.odometer'
  }
  if (str(e.terms).trim().length > 4000) errors.terms = 'records.invalid.tooLong'
  if (str(e.jobCardNo).trim().length > 40) errors.jobCardNo = 'records.invalid.tooLong'
  if (str(e.mechanic).trim().length > 80) errors.mechanic = 'records.invalid.tooLong'
  if (str(e.nextService).trim().length > 40) errors.nextService = 'records.invalid.tooLong'
  return errors
}

// Compute all totals. Returns a patch of calculated fields.
export function computeEstimateTotals(estimate, settings) {
  const e = estimate || {}
  const groups = Array.isArray(e.items) ? e.items : []
  const taxRates = settings && settings.tax && Array.isArray(settings.tax.rates) ? settings.tax.rates : []
  const defaultRate = taxRates.find((r) => r && r.id === (settings && settings.tax && settings.tax.defaultRateId))
  const defaultPercent = defaultRate ? Number(defaultRate.percent) : 0

  let subtotal = 0
  let spares = 0
  let labour = 0
  let machineries = 0
  let tinkering = 0
  let painting = 0
  const gstMap = new Map()

  const computedGroups = groups.map((group) => {
    const lines = Array.isArray(group && group.lines) ? group.lines : []
    let groupSubtotal = 0
    const computedLines = lines.map((line) => {
      const included = isNoChargeLine(line)
      const qty = Number.isFinite(Number(line && line.qty)) ? Number(line.qty) : 0
      const rate = line && line.rate === '' ? 0 : Number(line && line.rate)
      const safeRate = Number.isFinite(rate) ? rate : 0
      const amount = included ? 0 : Math.round(qty * safeRate * 100) / 100
      const gstPercent = line && line.gstPercent === null ? defaultPercent : Number(line && line.gstPercent)
      const safeGst = Number.isFinite(gstPercent) ? gstPercent : 0
      if (amount > 0) {
        const gstAmount = Math.round(amount * safeGst) / 100
        const key = safeGst
        gstMap.set(key, (gstMap.get(key) || 0) + gstAmount)
      }
      groupSubtotal += amount
      if (!included) {
        if (line.category === 'spares') spares += amount
        else if (line.category === 'labour') labour += amount
        else if (line.category === 'machineries') machineries += amount
        else if (line.category === 'tinkering') tinkering += amount
        else if (line.category === 'painting') painting += amount
      }
      return { ...line, priceMode: included ? 'included' : 'priced', included, amount, gstPercent: safeGst }
    })
    subtotal += groupSubtotal
    return { ...group, lines: computedLines, subtotal: Math.round(groupSubtotal * 100) / 100 }
  })

  const discount = Number.isFinite(Number(e.discount)) ? Number(e.discount) : 0
  let totalGst = 0
  const gstByRate = []
  for (const [percent, amount] of gstMap.entries()) {
    const rounded = Math.round(amount * 100) / 100
    totalGst += rounded
    gstByRate.push({ percent, amount: rounded })
  }
  gstByRate.sort((a, b) => a.percent - b.percent)

  const preRound = subtotal + totalGst - discount
  const roundOffEnabled = !!(settings && settings.tax && settings.tax.roundOff)
  let grandTotal = preRound
  let roundOff = 0
  if (roundOffEnabled) {
    grandTotal = Math.round(preRound)
    roundOff = Math.round((grandTotal - preRound) * 100) / 100
  }

  return {
    items: computedGroups,
    subtotal: Math.round(subtotal * 100) / 100,
    gstByRate,
    totalGst: Math.round(totalGst * 100) / 100,
    discount: Math.round(discount * 100) / 100,
    roundOff,
    grandTotal: Math.round(grandTotal * 100) / 100,
    sparesSubtotal: Math.round(spares * 100) / 100,
    labourSubtotal: Math.round(labour * 100) / 100,
    machineriesSubtotal: Math.round(machineries * 100) / 100,
    tinkeringSubtotal: Math.round(tinkering * 100) / 100,
    paintingSubtotal: Math.round(painting * 100) / 100,
  }
}

export function estimateStatusLabel(status) {
  const key = `estimates.status.${str(status).trim()}`
  const value = t(key)
  return value === key ? str(status).trim() : value
}

export function estimateDocumentType(value) {
  return value === 'quotation' ? 'quotation' : 'estimate'
}

export function estimateDocumentTypeLabel(value) {
  return t(`estimates.documentType.${estimateDocumentType(value)}`)
}
