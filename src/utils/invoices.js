// Invoice helpers: normalization, validation, totals and payment status.
// Pure functions, unit-tested. Totals reuse the estimate totals logic.

import { normalizeName, normalizeNameLower, normalizeRegNo } from './format.js'
import { t } from '../i18n/index.js'
import { computeEstimateTotals } from './estimates.js'
import { SERVICE_CATEGORIES } from './serviceCatalog.js'

const str = (value) => (typeof value === 'string' ? value : value == null ? '' : String(value))

export const INVOICE_STATUSES = ['unpaid', 'partial', 'paid']
export const INVOICE_CATEGORIES = SERVICE_CATEGORIES
export const INVOICE_BILL_TYPES = ['gst', 'non_gst']

// A bill without GST is allowed when the shop has turned the option on in
// Settings > Invoice & Tax. Default settings keep it off.
export function isNonGstAllowed(settings) {
  const tax = settings && settings.tax ? settings.tax : settings
  return Boolean(tax && tax.nonGstReceiptEnabled === true)
}

// Exact keys stored on an invoice document. Keep this list in sync with
// src/services/firebase/invoices.js and the firestore.rules invoice section.
export const INVOICE_FIELDS = [
  'invoiceNo', 'customerId', 'customerName', 'customerNameLower', 'customerGstin',
  'vehicleId', 'vehicleRegNo', 'date', 'odometer', 'jobCardNo', 'mechanic', 'nextService', 'items',
  'subtotal', 'gstByRate', 'totalGst', 'discount', 'roundOff', 'grandTotal',
  'sparesSubtotal', 'labourSubtotal', 'machineriesSubtotal', 'tinkeringSubtotal', 'paintingSubtotal', 'terms', 'taxTreatment', 'billType',
  'status', 'paidAmount', 'balance', 'version',
  'settingsVersionId',
  'createdAt', 'updatedAt', 'createdBy', 'updatedBy',
]

export function normalizeInvoiceInput(input) {
  const source = input || {}
  const customerName = normalizeName(source.customerName)
  const terms = str(source.terms).trim()
  const discountText = str(source.discount).trim()
  const dateText = str(source.date).trim()
  const odometerText = str(source.odometer).trim()
  const jobCardNo = str(source.jobCardNo).trim()
  const mechanic = str(source.mechanic).trim()
  const nextService = str(source.nextService).trim()
  const items = Array.isArray(source.items) ? source.items.map((g) => ({
    heading: normalizeName(g && g.heading),
    lines: Array.isArray(g && g.lines) ? g.lines.map((l) => {
      const mode = (l && l.priceMode) === 'included' ? 'included' : 'priced'
      const qtyText = str(l && l.qty).trim()
      const rateText = str(l && l.rate).trim()
      const gstText = str(l && l.gstPercent).trim()
      return {
        description: normalizeName(l && l.description),
        hsnSac: str(l && l.hsnSac).trim(),
        category: INVOICE_CATEGORIES.includes(l && l.category) ? l.category : 'labour',
        qty: qtyText === '' ? 1 : Number(qtyText),
        rate: rateText === '' ? '' : Number(rateText),
        gstPercent: gstText === '' ? null : Number(gstText),
        priceMode: mode,
        included: mode === 'included',
      }
    }) : [],
  })) : []
  const status = str(source.status).trim() || 'unpaid'
  const paidAmount = Number.isFinite(Number(source.paidAmount)) ? Number(source.paidAmount) : 0
  const balance = Number.isFinite(Number(source.balance)) ? Number(source.balance) : null
  return {
    customerId: str(source.customerId).trim(),
    customerName,
    customerNameLower: normalizeNameLower(customerName),
    customerGstin: str(source.customerGstin).trim().toUpperCase(),
    vehicleId: str(source.vehicleId).trim(),
    vehicleRegNo: normalizeRegNo(source.vehicleRegNo),
    date: dateText,
    odometer: odometerText === '' ? null : Number(odometerText),
    jobCardNo,
    mechanic,
    nextService,
    items,
    discount: discountText === '' ? 0 : Number(discountText),
    terms,
    taxTreatment: str(source.taxTreatment).trim(),
    billType: source.billType === 'non_gst' ? 'non_gst' : 'gst',
    status: INVOICE_STATUSES.includes(status) ? status : 'unpaid',
    paidAmount,
    balance,
    version: Number.isFinite(Number(source.version)) ? Number(source.version) : 1,
    settingsVersionId: str(source.settingsVersionId).trim(),
  }
}

export function validateInvoice(invoice, settings) {
  const i = invoice || {}
  const errors = {}
  if (!str(i.customerId).trim()) errors.customerId = 'invoices.invalid.customer'
  const customerName = str(i.customerName).trim()
  if (!customerName) errors.customerName = 'records.invalid.required'
  else if (customerName.length > 120) errors.customerName = 'records.invalid.tooLong'
  if (!str(i.vehicleId).trim()) errors.vehicleId = 'invoices.invalid.vehicle'
  const regNo = str(i.vehicleRegNo).trim()
  if (!regNo) errors.vehicleRegNo = 'records.invalid.required'
  else if (!/^[A-Z0-9]{4,20}$/.test(regNo)) errors.vehicleRegNo = 'vehicles.invalid.regNo'
  if (!INVOICE_STATUSES.includes(str(i.status).trim())) errors.status = 'invoices.invalid.status'

  const groups = Array.isArray(i.items) ? i.items : []
  const hasLine = groups.some((g) => Array.isArray(g.lines) && g.lines.length > 0)
  if (!hasLine) errors.items = 'invoices.invalid.items'

  groups.forEach((group, gi) => {
    const heading = str(group && group.heading).trim()
    if (!heading) errors[`items.${gi}.heading`] = 'records.invalid.required'
    const lines = Array.isArray(group && group.lines) ? group.lines : []
    lines.forEach((line, li) => {
      const desc = str(line && line.description).trim()
      if (!desc) errors[`items.${gi}.${li}.description`] = 'records.invalid.required'
      else if (desc.length > 200) errors[`items.${gi}.${li}.description`] = 'records.invalid.tooLong'
      const qty = Number(line && line.qty)
      if (!Number.isFinite(qty) || qty <= 0) errors[`items.${gi}.${li}.qty`] = 'invoices.invalid.qty'
      const included = line && line.priceMode === 'included'
      const rate = line && line.rate
      if (!included) {
        if (rate === '' || rate === null || rate === undefined) {
          errors[`items.${gi}.${li}.rate`] = 'invoices.invalid.rateOrNoCharge'
        } else {
          const r = Number(rate)
          if (!Number.isFinite(r) || r < 0) errors[`items.${gi}.${li}.rate`] = 'invoices.invalid.rate'
        }
      }
      const gst = line && line.gstPercent
      if (gst !== null && gst !== undefined && gst !== '') {
        const g = Number(gst)
        if (!Number.isFinite(g) || g < 0 || g > 100) errors[`items.${gi}.${li}.gst`] = 'invoices.invalid.gst'
      }
    })
  })

  const discount = Number(i.discount)
  if (!Number.isFinite(discount) || discount < 0) errors.discount = 'invoices.invalid.discount'
  const odometer = i.odometer
  if (odometer !== null && odometer !== undefined && odometer !== '') {
    const o = Number(odometer)
    if (!Number.isFinite(o) || !Number.isInteger(o) || o < 0 || o > 999999) errors.odometer = 'jobs.invalid.odometer'
  }
  if (str(i.terms).trim().length > 4000) errors.terms = 'records.invalid.tooLong'
  if (str(i.jobCardNo).trim().length > 40) errors.jobCardNo = 'records.invalid.tooLong'
  if (str(i.mechanic).trim().length > 80) errors.mechanic = 'records.invalid.tooLong'
  if (str(i.nextService).trim().length > 40) errors.nextService = 'records.invalid.tooLong'
  const treatment = str(i.taxTreatment).trim()
  if (treatment && treatment !== 'cgst_sgst' && treatment !== 'igst') {
    errors.taxTreatment = 'invoices.invalid.taxTreatment'
  }
  // A bill without GST needs the option turned on in Settings.
  const billType = str(i.billType || 'gst').trim() || 'gst'
  if (billType !== 'gst' && !(billType === 'non_gst' && isNonGstAllowed(settings))) {
    errors.billType = 'invoices.invalid.billType'
  }
  return errors
}

// Invoice tax rows for the form summary. CGST and SGST split one rate equally;
// IGST shows as one row. Without a treatment the old GST row is kept.
export function invoiceTaxRows(gstByRate, taxTreatment) {
  const rates = Array.isArray(gstByRate) ? gstByRate : []
  const treatment = taxTreatment === 'igst' || taxTreatment === 'cgst_sgst' ? taxTreatment : ''
  const rows = []
  for (const rate of rates) {
    if (!rate) continue
    const percent = Number(rate.percent) || 0
    const amount = Math.round((Number(rate.amount) || 0) * 100) / 100
    if (treatment === 'igst') {
      rows.push({ kind: 'igst', percent, amount })
    } else if (treatment === 'cgst_sgst') {
      const half = Math.round((percent / 2) * 100) / 100
      const first = Math.round((amount / 2) * 100) / 100
      const second = Math.round((amount - first) * 100) / 100
      rows.push({ kind: 'cgst', percent: half, amount: first })
      rows.push({ kind: 'sgst', percent: half, amount: second })
    } else {
      rows.push({ kind: 'gst', percent, amount })
    }
  }
  return rows
}

export function computeInvoiceTotals(invoice, settings) {
  const inv = invoice || {}
  if (inv.billType !== 'non_gst') return computeEstimateTotals(inv, settings)
  // A bill without GST has no tax on any line, even if a line still carries a rate.
  const zeroed = {
    ...inv,
    items: (Array.isArray(inv.items) ? inv.items : []).map((group) => ({
      ...(group || {}),
      lines: (Array.isArray(group && group.lines) ? group.lines : []).map((line) => ({
        ...(line || {}),
        gstPercent: 0,
      })),
    })),
  }
  const totals = computeEstimateTotals(zeroed, settings)
  return { ...totals, gstByRate: [], totalGst: 0 }
}

export function invoicePaymentStatus(paidAmount, grandTotal) {
  const paid = Number(paidAmount) || 0
  const total = Number(grandTotal) || 0
  if (total <= 0) return paid > 0 ? 'paid' : 'unpaid'
  if (paid <= 0) return 'unpaid'
  if (paid >= total) return 'paid'
  return 'partial'
}

export function invoiceStatusLabel(status) {
  const key = `invoices.status.${str(status).trim()}`
  const value = t(key)
  return value === key ? str(status).trim() : value
}
