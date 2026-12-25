// Job card helpers: normalization, validation and status values. Pure functions.

import { normalizeName, normalizeNameLower, normalizeRegNo } from './format.js'
import { t } from '../i18n/index.js'

const str = (value) => (typeof value === 'string' ? value : value == null ? '' : String(value))

export const JOB_CARD_STATUSES = [
  'draft',
  'received',
  'estimate_sent',
  'approved',
  'in_progress',
  'ready',
  'delivered',
]

export const FUEL_LEVELS = ['empty', 'quarter', 'half', 'three_quarters', 'full']

// Normalize a job card form/input into the saved shape.
export function normalizeJobCardInput(input) {
  const source = input || {}
  const customerName = normalizeName(source.customerName)
  const complaint = normalizeName(source.complaint)
  const odometerText = str(source.odometer).trim()
  return {
    customerId: str(source.customerId).trim(),
    customerName,
    customerNameLower: normalizeNameLower(customerName),
    vehicleId: str(source.vehicleId).trim(),
    vehicleRegNo: normalizeRegNo(source.vehicleRegNo),
    complaint,
    odometer: odometerText === '' ? null : Number(odometerText),
    fuelLevel: str(source.fuelLevel).trim(),
    status: str(source.status).trim() || 'received',
    inspectionNotes: str(source.inspectionNotes).trim(),
    serviceNotes: str(source.serviceNotes).trim(),
  }
}

// Add one page of job cards to the cards already on the board. Cards stay in
// the order they arrive and an id is never added twice, so loading another page
// can not show a card two times.
export function mergeJobCardPage(previous, items) {
  const out = []
  const seen = new Set()
  for (const item of [...(Array.isArray(previous) ? previous : []), ...(Array.isArray(items) ? items : [])]) {
    if (!item || !item.id || seen.has(item.id)) continue
    seen.add(item.id)
    out.push(item)
  }
  return out
}

// Returns { field: i18nKey }. Empty object means valid.
export function validateJobCard(jobCard) {
  const j = jobCard || {}
  const errors = {}
  if (!str(j.customerId).trim()) errors.customerId = 'jobs.invalid.customer'
  const customerName = str(j.customerName).trim()
  if (!customerName) errors.customerName = 'records.invalid.required'
  else if (customerName.length > 120) errors.customerName = 'records.invalid.tooLong'
  if (!str(j.vehicleId).trim()) errors.vehicleId = 'jobs.invalid.vehicle'
  const regNo = str(j.vehicleRegNo).trim()
  if (!regNo) errors.vehicleRegNo = 'records.invalid.required'
  else if (!/^[A-Z0-9]{4,20}$/.test(regNo)) errors.vehicleRegNo = 'vehicles.invalid.regNo'
  const complaint = str(j.complaint).trim()
  if (!complaint) errors.complaint = 'records.invalid.required'
  else if (complaint.length > 1000) errors.complaint = 'records.invalid.tooLong'
  const odometer = j.odometer
  if (odometer !== null && odometer !== undefined && odometer !== '') {
    const number = Number(odometer)
    if (!Number.isInteger(number) || number < 0 || number > 999999) {
      errors.odometer = 'jobs.invalid.odometer'
    }
  }
  const fuelLevel = str(j.fuelLevel).trim()
  if (fuelLevel && fuelLevel.length > 40) errors.fuelLevel = 'records.invalid.tooLong'
  if (!JOB_CARD_STATUSES.includes(str(j.status).trim())) {
    errors.status = 'jobs.invalid.status'
  }
  if (str(j.inspectionNotes).trim().length > 4000) errors.inspectionNotes = 'records.invalid.tooLong'
  if (str(j.serviceNotes).trim().length > 4000) errors.serviceNotes = 'records.invalid.tooLong'
  return errors
}

export function jobCardStatusLabel(status) {
  const key = `jobs.status.${str(status).trim()}`
  const value = t(key)
  return value === key ? str(status).trim() : value
}
