// Spare part and stock helpers: normalization, validation, search parsing,
// low-stock flag and movement math. Pure functions, unit-tested.

import { normalizeName, normalizeNameLower } from './format.js'
import { recordErrorMessage } from './customerVehicle.js'
import { t } from '../i18n/index.js'

export const MOVEMENT_TYPES = ['purchase', 'issued', 'return', 'adjustment']

const MAX_PRICE = 99999999
const MAX_QTY = 999999

const str = (value) => (typeof value === 'string' ? value : value == null ? '' : String(value))

function toNumber(value) {
  const text = str(value).trim()
  if (text === '') return NaN
  const num = Number(text)
  return Number.isFinite(num) ? num : NaN
}

// Blank opening stock or minimum stock counts as 0.
function toQty(value) {
  const text = str(value).trim()
  if (text === '') return 0
  const num = Number(text)
  return Number.isFinite(num) ? num : NaN
}

// ---------- Parts ----------

export function normalizePartInput(input) {
  const source = input || {}
  const name = normalizeName(source.name)
  return {
    name,
    nameLower: normalizeNameLower(name),
    brand: normalizeName(source.brand),
    partNumber: normalizeName(source.partNumber).toUpperCase(),
    compatibility: normalizeName(source.compatibility),
    purchasePrice: toNumber(source.purchasePrice),
    sellingPrice: toNumber(source.sellingPrice),
    minQty: toQty(source.minQty),
    qty: toQty(source.qty),
  }
}

// Returns { field: i18nKey }. Empty object means valid.
export function validatePart(part) {
  const p = part || {}
  const errors = {}
  const name = str(p.name).trim()
  if (!name) errors.name = 'records.invalid.required'
  else if (name.length > 120) errors.name = 'records.invalid.tooLong'
  if (str(p.brand).trim().length > 80) errors.brand = 'records.invalid.tooLong'
  if (str(p.partNumber).trim().length > 60) errors.partNumber = 'records.invalid.tooLong'
  if (str(p.compatibility).trim().length > 200) errors.compatibility = 'records.invalid.tooLong'

  const priceOk = (value) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_PRICE
  if (!priceOk(p.purchasePrice)) errors.purchasePrice = 'parts.invalid.price'
  if (!priceOk(p.sellingPrice)) errors.sellingPrice = 'parts.invalid.price'

  const qtyOk = (value) =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_QTY
  if (!qtyOk(p.minQty)) errors.minQty = 'parts.invalid.minQty'
  if (!qtyOk(p.qty)) errors.qty = 'parts.invalid.qty'
  return errors
}

// A part is low on stock when it is finished or at/below its minimum level.
export function isLowStock(part) {
  if (!part) return false
  const qty = Number(part.qty) || 0
  const minQty = Number(part.minQty) || 0
  return qty <= 0 || (minQty > 0 && qty <= minQty)
}

// Part search: one prefix query on the name, and one on the part number when
// the term has no spaces. At most 20 results are read per query.
export function parsePartSearch(term) {
  const text = normalizeName(term)
  if (!text) return null
  const queries = [{ field: 'nameLower', value: normalizeNameLower(text) }]
  if (/^[A-Za-z0-9/-]+$/.test(text) && text.length <= 60) {
    queries.push({ field: 'partNumber', value: text.toUpperCase() })
  }
  return queries
}

// ---------- Stock movements ----------

// Signed change in stock. Purchase and return add stock. Issued removes stock.
// Adjustment takes a signed quantity (positive adds, negative removes).
export function movementDelta(type, qty) {
  const num = Number(qty)
  if (type === 'purchase' || type === 'return') return num
  if (type === 'issued') return -num
  if (type === 'adjustment') return num
  return NaN
}

// Signed delta and stock after the movement.
export function movementResult(currentQty, type, qty) {
  const current = Number(currentQty) || 0
  const delta = movementDelta(type, qty)
  return { delta, qtyAfter: current + delta }
}

export function normalizeMovementInput(input) {
  const source = input || {}
  const type = str(source.type).trim()
  const raw = toNumber(source.qty)
  let qty = raw
  // The form sends adjustment quantity as a positive number plus a direction.
  if (type === 'adjustment' && Number.isFinite(raw)) {
    qty = source.direction === 'out' ? -Math.abs(raw) : Math.abs(raw)
  }
  return {
    type,
    qty,
    reason: normalizeName(source.reason),
    reference: normalizeName(source.reference).toUpperCase(),
  }
}

// Returns { field: i18nKey }. Empty object means valid.
export function validateMovement(movement) {
  const m = movement || {}
  const errors = {}
  if (!MOVEMENT_TYPES.includes(m.type)) errors.type = 'parts.invalid.type'
  const qty = m.qty
  const whole = typeof qty === 'number' && Number.isInteger(qty)
  if (m.type === 'adjustment') {
    if (!whole || qty === 0 || Math.abs(qty) > MAX_QTY) errors.qty = 'parts.invalid.adjustQty'
  } else if (!whole || qty <= 0 || qty > MAX_QTY) {
    errors.qty = 'parts.invalid.movementQty'
  }
  if (str(m.reason).trim().length > 200) errors.reason = 'records.invalid.tooLong'
  if (str(m.reference).trim().length > 80) errors.reference = 'records.invalid.tooLong'
  return errors
}

// User message for one-time read or save errors in part screens.
export function partErrorMessage(error) {
  const code = error && error.code ? String(error.code) : ''
  if (code === 'insufficient-stock') return t('parts.invalid.insufficient')
  return recordErrorMessage(error)
}
