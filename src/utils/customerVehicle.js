// Customer and vehicle helpers: normalization, validation, search parsing,
// duplicate lookup IDs and small list calculations. Pure functions, unit-tested.

import {
  digitsOnly,
  normalizeMobile,
  normalizeName,
  normalizeNameLower,
  normalizeRegNo,
} from './format.js'
import { t } from '../i18n/index.js'

export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
const REG_NO_PATTERN = /^[A-Z0-9]{4,20}$/
const SEARCH_END = '\uf8ff'

const str = (value) => (typeof value === 'string' ? value : value == null ? '' : String(value))

// Firestore prefix search range: field >= value and field <= value + high character.
export function prefixEnd(value) {
  return `${str(value)}${SEARCH_END}`
}

// Last 4 characters of a registration number, kept as text so leading zeros
// stay (for example 0067). Returns null when the number is missing or shorter
// than 4 characters. Never pads.
export function regNoSuffix(regNo) {
  const reg = normalizeRegNo(regNo)
  return reg.length >= 4 ? reg.slice(-4) : null
}

// Last-4 search term: exactly 4 letters or numbers after normalization, else null.
export function parseRegSuffixSearch(term) {
  const text = normalizeRegNo(term)
  return /^[A-Z0-9]{4}$/.test(text) ? text : null
}

// Deterministic lookup document IDs. One document per mobile number and per
// registration number, created inside the same transaction as its record.
export function customerLookupId(mobile) {
  return `mobile_${normalizeMobile(mobile)}`
}

export function vehicleLookupId(regNo) {
  return `reg_${normalizeRegNo(regNo)}`
}

// ---------- Customers ----------

export function normalizeCustomerInput(input) {
  const source = input || {}
  const name = normalizeName(source.name)
  return {
    name,
    nameLower: normalizeNameLower(name),
    mobile: normalizeMobile(source.mobile),
    address: str(source.address).trim(),
    gstin: str(source.gstin).trim().toUpperCase(),
  }
}

// Returns { field: i18nKey }. Empty object means valid.
export function validateCustomer(customer) {
  const c = customer || {}
  const errors = {}
  const name = str(c.name).trim()
  if (!name) errors.name = 'records.invalid.required'
  else if (name.length > 120) errors.name = 'records.invalid.tooLong'
  if (!/^[0-9]{10}$/.test(str(c.mobile).trim())) errors.mobile = 'customers.invalid.mobile'
  if (str(c.address).trim().length > 400) errors.address = 'records.invalid.tooLong'
  const gstin = str(c.gstin).trim().toUpperCase()
  if (gstin && !GSTIN_PATTERN.test(gstin)) errors.gstin = 'customers.invalid.gstin'
  return errors
}

// ---------- Vehicles ----------

// Last four characters of a registration number as text. Leading zeros are
// kept (0042 stays 0042). Missing or short numbers return null.
export function regNoLast4(regNo) {
  const reg = normalizeRegNo(regNo)
  return reg.length >= 4 ? reg.slice(-4) : null
}

export function normalizeVehicleInput(input) {
  const source = input || {}
  const make = normalizeName(source.make)
  const model = normalizeName(source.model)
  const yearText = str(source.year).trim()
  const regNo = normalizeRegNo(source.regNo)
  return {
    regNo,
    regNoLast4: regNoSuffix(regNo),
    make,
    makeLower: normalizeNameLower(make),
    model,
    modelLower: normalizeNameLower(model),
    year: yearText === '' ? '' : Number(yearText),
    customerId: str(source.customerId).trim(),
  }
}

// Returns { field: i18nKey }. Empty object means valid.
export function validateVehicle(vehicle, maxYear = new Date().getFullYear() + 1) {
  const v = vehicle || {}
  const errors = {}
  const regNo = str(v.regNo).trim()
  if (!regNo) errors.regNo = 'records.invalid.required'
  else if (!REG_NO_PATTERN.test(regNo)) errors.regNo = 'vehicles.invalid.regNo'
  const make = str(v.make).trim()
  if (!make) errors.make = 'records.invalid.required'
  else if (make.length > 80) errors.make = 'records.invalid.tooLong'
  const model = str(v.model).trim()
  if (!model) errors.model = 'records.invalid.required'
  else if (model.length > 80) errors.model = 'records.invalid.tooLong'
  const year =
    v.year === '' || v.year === null || v.year === undefined ? NaN : Number(v.year)
  if (!Number.isInteger(year) || year < 1900 || year > maxYear) {
    errors.year = 'vehicles.invalid.year'
  }
  if (!str(v.customerId).trim()) errors.customerId = 'vehicles.invalid.customer'
  return errors
}

// ---------- Prefix search ----------

// Customer search: letters go to the name field, digits go to the mobile field.
export function parseCustomerSearch(term) {
  const text = normalizeName(term)
  if (!text) return null
  if (/[A-Za-z]/.test(text)) return { field: 'nameLower', value: normalizeNameLower(text) }
  const digits = digitsOnly(text)
  if (digits) return { field: 'mobile', value: digits }
  return { field: 'nameLower', value: normalizeNameLower(text) }
}

// Vehicle search: up to four prefix queries (registration number, last four
// characters, make, model). A four-character term also searches regNoLast4.
export function parseVehicleSearch(term) {
  const text = normalizeName(term)
  if (!text) return null
  const queries = []
  const reg = normalizeRegNo(text)
  if (reg && reg.length <= 20 && /^[A-Z0-9]+$/.test(reg)) {
    queries.push({ field: 'regNo', value: reg })
    if (reg.length === 4) {
      queries.push({ field: 'regNoLast4', value: reg })
    }
  }
  const lower = normalizeNameLower(text)
  if (lower.length <= 80) {
    queries.push({ field: 'makeLower', value: lower })
    queries.push({ field: 'modelLower', value: lower })
  }
  return queries.length > 0 ? queries : null
}

// One query for Dashboard vehicle search with pagination. Four-character
// terms search the last four characters (leading zeros kept). Longer
// registration numbers search the regNo prefix. Names and mobiles do not
// start a vehicle read.
export function parseVehiclePageSearch(term) {
  const text = normalizeName(term)
  if (!text) return null
  const reg = normalizeRegNo(text)
  if (!reg || reg.length > 20 || !/^[A-Z0-9]+$/.test(reg)) return null
  if (!/[0-9]/.test(reg)) return null
  if (reg.length === 4) return { field: 'regNoLast4', value: reg }
  if (reg.length > 4 && /[A-Z]/.test(reg)) return { field: 'regNo', value: reg }
  return null
}

// Safe backfill plan for existing vehicles: preview only, no writes.
export function planRegSuffixBackfill(vehicles = []) {
  const updates = []
  const invalid = []
  const ok = []
  for (const vehicle of Array.isArray(vehicles) ? vehicles : []) {
    const id = str(vehicle && vehicle.id).trim()
    const regNo = normalizeRegNo(vehicle && vehicle.regNo)
    if (!regNo || regNo.length < 4) {
      invalid.push({ id, regNo, reason: !regNo ? 'missing' : 'short' })
      continue
    }
    const suffix = regNo.slice(-4)
    if (vehicle.regNoLast4 === suffix) ok.push({ id, regNo })
    else updates.push({ id, regNo, regNoLast4: suffix })
  }
  return { total: updates.length + invalid.length + ok.length, updates, invalid, ok }
}

// ---------- Lists, balances and service history ----------

export function timestampMillis(value) {
  if (!value) return 0
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number') return value
  if (typeof value === 'object' && typeof value.seconds === 'number') return value.seconds * 1000
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isNaN(parsed) ? 0 : parsed
  }
  return 0
}

// Documents use their own date field first, then the created time.
export function docDateValue(doc) {
  if (!doc) return null
  return doc.date || doc.createdAt || null
}

export function sortByDateDesc(items) {
  return [...(Array.isArray(items) ? items : [])].sort(
    (a, b) => timestampMillis(docDateValue(b)) - timestampMillis(docDateValue(a)),
  )
}

// Amount shown for an estimate or invoice record (null when not present yet).
export function docAmount(doc) {
  if (!doc) return null
  const raw = doc.grandTotal ?? doc.total ?? doc.approvedTotal
  if (raw === null || raw === undefined || raw === '') return null
  const amount = Number(raw)
  return Number.isFinite(amount) ? amount : null
}

export function invoiceBalance(invoice) {
  if (!invoice) return 0
  const stored = invoice.balance
  if (stored !== null && stored !== undefined && stored !== '') {
    const balance = Number(stored)
    if (Number.isFinite(balance)) return balance
  }
  const total = Number(invoice.grandTotal)
  if (!Number.isFinite(total)) return 0
  const paid = Number(invoice.paidAmount) || 0
  return Math.max(0, total - paid)
}

export function sumOutstanding(invoices) {
  return (Array.isArray(invoices) ? invoices : []).reduce(
    (sum, invoice) => sum + invoiceBalance(invoice),
    0,
  )
}

// Spare-part lines on an invoice, used for the vehicle service history.
export function invoicePartsUsed(invoice) {
  const items = Array.isArray(invoice && invoice.items) ? invoice.items : []
  const out = []
  for (const item of items) {
    if (!item || item.category !== 'spares') continue
    const description = str(item.description ?? item.name).trim()
    if (!description) continue
    const qtyRaw = item.qty ?? item.quantity
    const qty = qtyRaw === undefined || qtyRaw === null || qtyRaw === '' ? NaN : Number(qtyRaw)
    out.push({ description, qty: Number.isFinite(qty) ? qty : null })
  }
  return out
}

// One date-sorted list for the vehicle page: job cards, estimates and invoices.
export function buildVehicleTimeline({ jobCards = [], estimates = [], invoices = [] } = {}) {
  const rows = []
  for (const job of Array.isArray(jobCards) ? jobCards : []) {
    rows.push({
      kind: 'jobCard',
      id: job.id,
      number: str(job.jobCardNo),
      dateValue: docDateValue(job),
      at: timestampMillis(docDateValue(job)),
      complaint: str(job.complaint).trim(),
      status: str(job.status),
      amount: null,
      parts: [],
    })
  }
  for (const estimate of Array.isArray(estimates) ? estimates : []) {
    rows.push({
      kind: 'estimate',
      id: estimate.id,
      number: str(estimate.estimateNo),
      dateValue: docDateValue(estimate),
      at: timestampMillis(docDateValue(estimate)),
      complaint: '',
      status: str(estimate.status),
      amount: docAmount(estimate),
      parts: [],
    })
  }
  for (const invoice of Array.isArray(invoices) ? invoices : []) {
    rows.push({
      kind: 'invoice',
      id: invoice.id,
      number: str(invoice.invoiceNo),
      dateValue: docDateValue(invoice),
      at: timestampMillis(docDateValue(invoice)),
      complaint: '',
      status: str(invoice.status),
      amount: docAmount(invoice),
      parts: invoicePartsUsed(invoice),
    })
  }
  return rows.sort((a, b) => b.at - a.at)
}

// User message for one-time read or save errors in customer and vehicle screens.
export function recordErrorMessage(error) {
  const code = error && error.code ? String(error.code) : ''
  if (code === 'permission-denied') return t('records.error.permission')
  if (
    code === 'offline' ||
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'failed-precondition'
  ) {
    return t('records.error.offline')
  }
  if (code === 'not-found') return t('records.error.notFound')
  return t('records.error.generic')
}
