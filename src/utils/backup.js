// Backup and restore helpers. Pure functions, unit-tested.
// A backup is one JSON file with every record, collection by collection.
// Restore validates the file first, then adds records that are missing.
// Existing records are never changed or deleted. Immutable history stays in
// the file but is not restored.

import { normalizeRegNo } from './format.js'

export const BACKUP_APP = 'JMS CAR SERVICE'
export const BACKUP_KIND = 'backup'
export const BACKUP_FORMAT_VERSION = 1

// The oldest file this build can still read. Early backup files had no
// formatVersion number; they are read as version 0 and upgraded in memory.
// A file from a newer build is always refused, because it may hold fields
// this build does not know.
export const BACKUP_OLDEST_FORMAT_VERSION = 0

// Number in a backup file. A missing or empty version counts as the oldest
// known version. A value that is not a whole number is not valid.
export function backupFormatVersion(raw) {
  if (raw === undefined || raw === null || raw === '') return BACKUP_OLDEST_FORMAT_VERSION
  const value = Number(raw)
  return Number.isInteger(value) ? value : NaN
}

// Collections written to a backup file, in file order.
export const EXPORT_COLLECTIONS = [
  'settingsVersions',
  'settings',
  'counters',
  'customers',
  'lookups',
  'vehicles',
  'jobCards',
  'estimates',
  'invoices',
  'payments',
  'creditNotes',
  'stats',
]

// Collections restored, in dependency order (a customer before its vehicles).
export const RESTORE_ORDER = [
  'settingsVersions',
  'settings',
  'customers',
  'lookups',
  'vehicles',
  'jobCards',
  'estimates',
  'invoices',
  'payments',
  'creditNotes',
  'counters',
]

// Summary figures (stats) are read-only in the rules and no screen writes them,
// so restore does not write them back.
export const SKIPPED_RESTORE = ['stats']

// The only settings document that belongs in a backup. settings/access is
// private and is never exported or restored.
export const BACKUP_SETTINGS_ID = 'business'

// Document number field for each numbered collection. Used to find duplicate
// numbers inside a backup file and numbers that already exist in the account.
export const DOC_NUMBER_FIELDS = {
  invoices: 'invoiceNo',
  estimates: 'estimateNo',
  jobCards: 'jobCardNo',
  payments: 'receiptNo',
  creditNotes: 'creditNoteNo',
}

const MAX_DOC_ID = 1500
const TIMESTAMP_FIELDS = ['createdAt', 'updatedAt']
const EMAIL_FIELDS = ['createdBy', 'updatedBy']

// Timestamp and email fields the security rules require for each collection.
const REQUIRED_TIMESTAMPS = {
  settingsVersions: ['createdAt'],
  settings: ['updatedAt'],
  customers: ['createdAt', 'updatedAt'],
  vehicles: ['createdAt', 'updatedAt'],
  jobCards: ['createdAt', 'updatedAt'],
  estimates: ['createdAt', 'updatedAt'],
  invoices: ['createdAt', 'updatedAt'],
  payments: ['createdAt'],
  creditNotes: ['createdAt'],
  counters: ['updatedAt'],
}

const REQUIRED_EMAILS = {
  settingsVersions: ['createdBy'],
  settings: ['updatedBy'],
  customers: ['createdBy', 'updatedBy'],
  vehicles: ['createdBy', 'updatedBy'],
  jobCards: ['createdBy', 'updatedBy'],
  estimates: ['createdBy', 'updatedBy'],
  invoices: ['createdBy', 'updatedBy'],
  payments: ['createdBy'],
  creditNotes: ['createdBy'],
  counters: ['updatedBy'],
}

const INVOICE_STATUSES = ['unpaid', 'partial', 'paid']
const ESTIMATE_STATUSES = ['draft', 'sent', 'approved', 'rejected']
const JOB_STATUSES = ['draft', 'received', 'estimate_sent', 'approved', 'in_progress', 'ready', 'delivered']
const PAYMENT_METHODS = ['cash', 'upi', 'card', 'bank', 'cheque', 'other']
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
const REG_NO_RE = /^[A-Z0-9]{4,20}$/

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100
const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const optionalText = (value, max) => (typeof value === 'string' && value.length <= max ? value : '')
const optionalNumber = (value, fallback = 0) =>
  isFiniteNumber(value) && value >= 0 ? round2(value) : fallback
const requiredNumber = (value) => (isFiniteNumber(value) && value >= 0 ? round2(value) : null)
const positiveInt = (value, fallback = 1) => (Number.isInteger(value) && value >= 1 ? value : fallback)
const normalizeOdometer = (value) =>
  Number.isInteger(value) && value >= 0 && value <= 999999 ? value : null

const ok = (data) => ({ ok: true, data })
const invalid = (reason, field = '') => ({ ok: false, reason, field })

function dateFromValue(value) {
  if (typeof value !== 'string') return ''
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/)
  return match ? match[1] : ''
}

export function isValidDocId(id) {
  if (typeof id !== 'string') return false
  if (id.length === 0 || id.length > MAX_DOC_ID) return false
  if (id === '.' || id === '..') return false
  if (id.includes('/')) return false
  if (/^__.*__$/.test(id)) return false
  return true
}

// Firestore Timestamp, Date and nested maps/arrays -> plain JSON values.
export function toBackupValue(value) {
  if (value === null || value === undefined) return value
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString()
  }
  if (Array.isArray(value)) return value.map(toBackupValue)
  if (typeof value === 'object') {
    if (typeof value.toDate === 'function') {
      const date = value.toDate()
      return date instanceof Date && !Number.isNaN(date.getTime()) ? date.toISOString() : null
    }
    if (typeof value.seconds === 'number' && typeof value.nanoseconds === 'number') {
      return new Date(value.seconds * 1000 + Math.floor(value.nanoseconds / 1e6)).toISOString()
    }
    const out = {}
    for (const key of Object.keys(value)) out[key] = toBackupValue(value[key])
    return out
  }
  return value
}

// Build the backup object saved as one JSON file.
export function buildBackup({ collections = {}, exportedAt = new Date(), exportedBy = '' } = {}) {
  const out = {}
  for (const name of EXPORT_COLLECTIONS) {
    const list = Array.isArray(collections[name]) ? collections[name] : []
    out[name] = list.map((entry) => ({
      id: entry.id,
      data: toBackupValue(entry.data),
    }))
  }
  const when = exportedAt instanceof Date ? exportedAt.toISOString() : String(exportedAt)
  return {
    app: BACKUP_APP,
    kind: BACKUP_KIND,
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: when,
    exportedBy: String(exportedBy || ''),
    collections: out,
  }
}

// Read a backup file text. Returns { ok: true, backup } or
// { ok: false, error } where error is an i18n key.
// Validate the backup object before any write starts. Returns { ok, errors }
// where each error is { code, collection, id }. A hard error stops the restore.
export function validateBackupStructure(backup) {
  const errors = []
  const add = (code, collection = '', id = '') => errors.push({ code, collection, id })
  if (!isPlainObject(backup)) return { ok: false, errors: [{ code: 'invalidFormat', collection: '', id: '' }] }
  if (backup.app !== BACKUP_APP || backup.kind !== BACKUP_KIND) add('invalidFormat')
  const version = backupFormatVersion(backup.formatVersion)
  if (Number.isNaN(version)) add('invalidFormat')
  else if (version > BACKUP_FORMAT_VERSION) add('invalidVersion')
  else if (version < BACKUP_OLDEST_FORMAT_VERSION) add('invalidFormat')
  if (!isPlainObject(backup.collections)) {
    add('invalidFormat')
    return { ok: false, errors }
  }
  for (const name of EXPORT_COLLECTIONS) {
    const source = backup.collections[name]
    if (source === undefined || source === null) continue
    if (!Array.isArray(source)) {
      add('invalidFormat', name)
      continue
    }
    const seen = new Set()
    for (const entry of source) {
      const id = entry && entry.id
      if (!isPlainObject(entry) || !isValidDocId(id) || !isPlainObject(entry.data)) {
        add('invalidRecord', name, typeof id === 'string' ? id : '')
        continue
      }
      if (name === 'settings' && id !== BACKUP_SETTINGS_ID) {
        add('invalidRecord', name, id)
        continue
      }
      if (seen.has(id)) {
        add('duplicateId', name, id)
        continue
      }
      seen.add(id)
    }
  }
  return { ok: errors.length === 0, errors }
}

// Problems inside the backup file that can be seen without the cloud copy:
// duplicate document numbers, missing document numbers and invalid records.
// The preview shows this list before restore; planRestore skips these records.
export function findBackupIssues(backup) {
  const plan = planRestore(backup, {})
  return summarizeRestore(plan)
    .issues.filter((issue) => issue.action === 'skipInvalid' || issue.action === 'skipDuplicate')
    .map((issue) => ({
      collection: issue.collection,
      id: issue.id,
      reason: issue.reason,
      ...(issue.detail ? { detail: issue.detail } : {}),
    }))
}

export function parseBackupText(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, error: 'settings.backup.error.invalidFile' }
  }
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'settings.backup.error.invalidFile' }
  }
  if (!isPlainObject(raw) || raw.app !== BACKUP_APP || raw.kind !== BACKUP_KIND) {
    return { ok: false, error: 'settings.backup.error.invalidFormat' }
  }
  // An older file is upgraded in memory: a missing collection becomes empty
  // and every record keeps its document ID. A newer file is refused.
  const version = backupFormatVersion(raw.formatVersion)
  if (Number.isNaN(version) || version < BACKUP_OLDEST_FORMAT_VERSION) {
    return { ok: false, error: 'settings.backup.error.invalidFormat' }
  }
  if (version > BACKUP_FORMAT_VERSION) {
    return { ok: false, error: 'settings.backup.error.invalidVersion' }
  }
  if (!isPlainObject(raw.collections)) {
    return { ok: false, error: 'settings.backup.error.invalidFormat' }
  }

  const collections = {}
  for (const name of EXPORT_COLLECTIONS) {
    const source = raw.collections[name]
    if (source === undefined || source === null) {
      collections[name] = []
      continue
    }
    if (!Array.isArray(source)) {
      return { ok: false, error: 'settings.backup.error.invalidFormat' }
    }
    const seen = new Set()
    const list = []
    for (const entry of source) {
      if (!isPlainObject(entry) || !isValidDocId(entry.id) || !isPlainObject(entry.data)) {
        return { ok: false, error: 'settings.backup.error.invalidFormat' }
      }
      // Only settings/business may be restored. Never settings/access.
      if (name === 'settings' && entry.id !== BACKUP_SETTINGS_ID) {
        return { ok: false, error: 'settings.backup.error.invalidFormat' }
      }
      if (seen.has(entry.id)) {
        return { ok: false, error: 'settings.backup.error.invalidFormat' }
      }
      seen.add(entry.id)
      list.push({ id: entry.id, data: entry.data })
    }
    collections[name] = list
  }

  return {
    ok: true,
    backup: {
      app: BACKUP_APP,
      kind: BACKUP_KIND,
      formatVersion: BACKUP_FORMAT_VERSION,
      exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
      exportedBy: typeof raw.exportedBy === 'string' ? raw.exportedBy : '',
      collections,
    },
  }
}

// Non-empty collections in a backup file with their record counts.
export function backupCounts(backup) {
  const cols = (backup && backup.collections) || {}
  const rows = []
  for (const name of EXPORT_COLLECTIONS) {
    const count = Array.isArray(cols[name]) ? cols[name].length : 0
    if (count > 0) rows.push({ collection: name, count })
  }
  return rows
}

// Copy one backup record for a create write. Timestamps become server time
// and emails become the signed-in user, as the security rules require.
// All other values and the document ID stay the same. When collection is
// given, the timestamp and email fields that the rules require for that
// collection are always written.
export function prepareRestoreData(data, userEmail, timestampValue, collection = '') {
  const out = { ...(data || {}) }
  const needTimestamps = REQUIRED_TIMESTAMPS[collection] || []
  const needEmails = REQUIRED_EMAILS[collection] || []
  for (const key of TIMESTAMP_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(out, key) || needTimestamps.includes(key)) {
      out[key] = timestampValue
    }
  }
  for (const key of EMAIL_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(out, key) || needEmails.includes(key)) {
      out[key] = userEmail
    }
  }
  return out
}

// ---------- Restore record validation and legacy field fill ----------

function normalizeCustomer(d) {
  const name = cleanText(d.name)
  if (!name || name.length > 120) return invalid('missingField', 'name')
  const mobile = cleanText(d.mobile)
  if (!/^[0-9]{10}$/.test(mobile)) return invalid('invalidMobile', 'mobile')
  const gstin = cleanText(d.gstin).toUpperCase()
  if (gstin && !GSTIN_RE.test(gstin)) return invalid('invalidGstin', 'gstin')
  return ok({
    name,
    nameLower: name.toLowerCase(),
    mobile,
    address: optionalText(d.address, 400),
    gstin,
  })
}

function normalizeVehicle(d, context) {
  const regNo = normalizeRegNo(d.regNo)
  if (!REG_NO_RE.test(regNo)) return invalid('invalidRegno', 'regNo')
  const make = cleanText(d.make)
  const model = cleanText(d.model)
  if (!make || make.length > 80) return invalid('missingField', 'make')
  if (!model || model.length > 80) return invalid('missingField', 'model')
  const year = Number(d.year)
  if (!Number.isInteger(year) || year < 1900 || year > 2100) return invalid('missingField', 'year')
  const customerId = cleanText(d.customerId)
  if (!customerId) return invalid('missingField', 'customerId')
  const customer = context.customers.get(customerId)
  const customerName = cleanText(d.customerName) || cleanText(customer && customer.name)
  if (!customerName || customerName.length > 120) {
    return context.customers.has(customerId)
      ? invalid('missingField', 'customerName')
      : invalid('missingCustomer', 'customerId')
  }
  const out = {
    regNo,
    make,
    makeLower: make.toLowerCase(),
    model,
    modelLower: model.toLowerCase(),
    year,
    customerId,
    customerName,
  }
  if (d.regNoLast4 === null || (typeof d.regNoLast4 === 'string' && /^[A-Z0-9]{4}$/.test(d.regNoLast4))) {
    out.regNoLast4 = d.regNoLast4
  }
  if (Array.isArray(d.regSearchTokens) && d.regSearchTokens.length <= 210) {
    out.regSearchTokens = d.regSearchTokens
  }
  return ok(out)
}

function normalizeJobCard(d, context) {
  const jobCardNo = cleanText(d.jobCardNo)
  if (!jobCardNo || jobCardNo.length > 40) return invalid('missingNumber', 'jobCardNo')
  const customerId = cleanText(d.customerId)
  if (!customerId) return invalid('missingField', 'customerId')
  const vehicleId = cleanText(d.vehicleId)
  if (!vehicleId) return invalid('missingField', 'vehicleId')
  const customer = context.customers.get(customerId)
  const vehicle = context.vehicles.get(vehicleId)
  const customerName = cleanText(d.customerName) || cleanText(customer && customer.name)
  if (!customerName || customerName.length > 120) {
    return context.customers.has(customerId)
      ? invalid('missingField', 'customerName')
      : invalid('missingCustomer', 'customerId')
  }
  const vehicleRegNo = normalizeRegNo(d.vehicleRegNo || (vehicle && vehicle.regNo))
  if (!REG_NO_RE.test(vehicleRegNo)) {
    return !vehicle && !cleanText(d.vehicleRegNo)
      ? invalid('missingVehicle', 'vehicleId')
      : invalid('invalidRegno', 'vehicleRegNo')
  }
  const complaint = cleanText(d.complaint)
  if (!complaint || complaint.length > 1000) return invalid('missingField', 'complaint')
  const status = cleanText(d.status) || 'received'
  if (!JOB_STATUSES.includes(status)) return invalid('invalidStatus', 'status')
  const out = {
    jobCardNo,
    customerId,
    customerName,
    customerNameLower: customerName.toLowerCase(),
    vehicleId,
    vehicleRegNo,
    complaint,
    odometer: normalizeOdometer(d.odometer),
    fuelLevel: optionalText(d.fuelLevel, 40),
    status,
    inspectionNotes: optionalText(d.inspectionNotes, 4000),
    serviceNotes: optionalText(d.serviceNotes, 4000),
  }
  if (typeof d.customerPhone === 'string' && d.customerPhone.length <= 20) out.customerPhone = d.customerPhone
  if (typeof d.vehicleMake === 'string' && d.vehicleMake.length <= 80) out.vehicleMake = d.vehicleMake
  if (typeof d.vehicleModel === 'string' && d.vehicleModel.length <= 80) out.vehicleModel = d.vehicleModel
  return ok(out)
}

function normalizeEstimate(d, context) {
  const estimateNo = cleanText(d.estimateNo)
  if (!estimateNo || estimateNo.length > 40) return invalid('missingNumber', 'estimateNo')
  const customerId = cleanText(d.customerId)
  if (!customerId) return invalid('missingField', 'customerId')
  const vehicleId = cleanText(d.vehicleId)
  if (!vehicleId) return invalid('missingField', 'vehicleId')
  const customer = context.customers.get(customerId)
  const vehicle = context.vehicles.get(vehicleId)
  const customerName = cleanText(d.customerName) || cleanText(customer && customer.name)
  if (!customerName || customerName.length > 120) {
    return context.customers.has(customerId)
      ? invalid('missingField', 'customerName')
      : invalid('missingCustomer', 'customerId')
  }
  const vehicleRegNo = normalizeRegNo(d.vehicleRegNo || (vehicle && vehicle.regNo))
  if (!REG_NO_RE.test(vehicleRegNo)) {
    return !vehicle && !cleanText(d.vehicleRegNo)
      ? invalid('missingVehicle', 'vehicleId')
      : invalid('invalidRegno', 'vehicleRegNo')
  }
  const status = cleanText(d.status) || 'draft'
  if (!ESTIMATE_STATUSES.includes(status)) return invalid('invalidStatus', 'status')
  if (d.documentType !== undefined && d.documentType !== null && d.documentType !== '' &&
      d.documentType !== 'estimate' && d.documentType !== 'quotation') {
    return invalid('invalidRecord', 'documentType')
  }
  const subtotal = requiredNumber(d.subtotal)
  if (subtotal === null) return invalid('missingField', 'subtotal')
  const totalGst = requiredNumber(d.totalGst)
  if (totalGst === null) return invalid('missingField', 'totalGst')
  const discount = requiredNumber(d.discount)
  if (discount === null) return invalid('missingField', 'discount')
  if (!isFiniteNumber(d.roundOff)) return invalid('missingField', 'roundOff')
  const grandTotal = requiredNumber(d.grandTotal)
  if (grandTotal === null) return invalid('missingField', 'grandTotal')
  if (!Array.isArray(d.items)) return invalid('missingField', 'items')

  const out = {
    estimateNo,
    customerId,
    customerName,
    customerNameLower: customerName.toLowerCase(),
    vehicleId,
    vehicleRegNo,
    date: typeof d.date === 'string' ? d.date : '',
    validTill: typeof d.validTill === 'string' ? d.validTill : '',
    odometer: normalizeOdometer(d.odometer),
    items: d.items,
    subtotal,
    gstByRate: Array.isArray(d.gstByRate) ? d.gstByRate : [],
    totalGst,
    discount,
    roundOff: round2(d.roundOff),
    grandTotal,
    sparesSubtotal: optionalNumber(d.sparesSubtotal, 0),
    labourSubtotal: optionalNumber(d.labourSubtotal, 0),
    machineriesSubtotal: optionalNumber(d.machineriesSubtotal, 0),
    tinkeringSubtotal: optionalNumber(d.tinkeringSubtotal, 0),
    paintingSubtotal: optionalNumber(d.paintingSubtotal, 0),
    terms: optionalText(d.terms, 4000),
    status,
    version: positiveInt(d.version, 1),
  }
  if (d.documentType === 'estimate' || d.documentType === 'quotation') out.documentType = d.documentType
  if (typeof d.jobCardNo === 'string' && d.jobCardNo.length <= 40) out.jobCardNo = d.jobCardNo
  if (typeof d.mechanic === 'string' && d.mechanic.length <= 80) out.mechanic = d.mechanic
  if (typeof d.nextService === 'string' && d.nextService.length <= 40) out.nextService = d.nextService
  return ok(out)
}

function normalizeInvoice(d, context) {
  const invoiceNo = cleanText(d.invoiceNo)
  if (!invoiceNo || invoiceNo.length > 40) return invalid('missingNumber', 'invoiceNo')
  const customerId = cleanText(d.customerId)
  if (!customerId) return invalid('missingField', 'customerId')
  const vehicleId = cleanText(d.vehicleId)
  if (!vehicleId) return invalid('missingField', 'vehicleId')
  const customer = context.customers.get(customerId)
  const vehicle = context.vehicles.get(vehicleId)
  const customerName = cleanText(d.customerName) || cleanText(customer && customer.name)
  if (!customerName || customerName.length > 120) {
    return context.customers.has(customerId)
      ? invalid('missingField', 'customerName')
      : invalid('missingCustomer', 'customerId')
  }
  const vehicleRegNo = normalizeRegNo(d.vehicleRegNo || (vehicle && vehicle.regNo))
  if (!REG_NO_RE.test(vehicleRegNo)) {
    return !vehicle && !cleanText(d.vehicleRegNo)
      ? invalid('missingVehicle', 'vehicleId')
      : invalid('invalidRegno', 'vehicleRegNo')
  }
  const date =
    typeof d.date === 'string' && d.date.length > 0 && d.date.length <= 20
      ? d.date
      : dateFromValue(d.createdAt)
  if (!date) return invalid('missingField', 'date')
  if (!Array.isArray(d.items)) return invalid('missingField', 'items')

  const subtotal = requiredNumber(d.subtotal)
  if (subtotal === null) return invalid('missingField', 'subtotal')
  const totalGst = requiredNumber(d.totalGst)
  if (totalGst === null) return invalid('missingField', 'totalGst')
  const discount = requiredNumber(d.discount)
  if (discount === null) return invalid('missingField', 'discount')
  if (!isFiniteNumber(d.roundOff)) return invalid('missingField', 'roundOff')
  const grandTotal = requiredNumber(d.grandTotal)
  if (grandTotal === null) return invalid('missingField', 'grandTotal')

  // Keep the payment summary consistent: paid amount and balance stay inside
  // 0..grandTotal, and the status matches the balance.
  const savedPaid = isFiniteNumber(d.paidAmount) ? round2(d.paidAmount) : 0
  const paidAmount = Math.min(grandTotal, Math.max(0, savedPaid))
  // The balance can never be more than what is still due after payments.
  // Credit notes can make it lower, so only the upper limit is fixed here.
  const maxBalance = round2(Math.max(0, grandTotal - paidAmount))
  const rawBalance = isFiniteNumber(d.balance) ? round2(d.balance) : maxBalance
  const balance = Math.min(maxBalance, Math.max(0, rawBalance))
  let status = INVOICE_STATUSES.includes(d.status) ? d.status : ''
  if (balance <= 0) status = 'paid'
  else if (!status || status === 'paid') status = paidAmount > 0 ? 'partial' : 'unpaid'
  else if (status === 'partial' && paidAmount <= 0) status = 'unpaid'

  const out = {
    invoiceNo,
    customerId,
    customerName,
    customerNameLower: customerName.toLowerCase(),
    vehicleId,
    vehicleRegNo,
    date,
    odometer: normalizeOdometer(d.odometer),
    items: d.items,
    subtotal,
    gstByRate: Array.isArray(d.gstByRate) ? d.gstByRate : [],
    totalGst,
    discount,
    roundOff: round2(d.roundOff),
    grandTotal,
    sparesSubtotal: optionalNumber(d.sparesSubtotal, 0),
    labourSubtotal: optionalNumber(d.labourSubtotal, 0),
    machineriesSubtotal: optionalNumber(d.machineriesSubtotal, 0),
    tinkeringSubtotal: optionalNumber(d.tinkeringSubtotal, 0),
    paintingSubtotal: optionalNumber(d.paintingSubtotal, 0),
    terms: optionalText(d.terms, 4000),
    status,
    paidAmount,
    balance,
    version: positiveInt(d.version, 1),
    settingsVersionId: optionalText(d.settingsVersionId, 128),
  }
  if (typeof d.customerGstin === 'string' && d.customerGstin.length <= 20) {
    out.customerGstin = d.customerGstin.toUpperCase()
  }
  if (d.billType === 'gst' || d.billType === 'non_gst') out.billType = d.billType
  if (d.taxTreatment === 'cgst_sgst' || d.taxTreatment === 'igst') out.taxTreatment = d.taxTreatment
  if (typeof d.jobCardNo === 'string' && d.jobCardNo.length <= 40) out.jobCardNo = d.jobCardNo
  if (typeof d.mechanic === 'string' && d.mechanic.length <= 80) out.mechanic = d.mechanic
  if (typeof d.nextService === 'string' && d.nextService.length <= 40) out.nextService = d.nextService
  return ok(out)
}

function normalizePayment(d, context) {
  const receiptNo = cleanText(d.receiptNo)
  if (!receiptNo || receiptNo.length > 40) return invalid('missingNumber', 'receiptNo')
  const invoiceId = cleanText(d.invoiceId)
  if (!invoiceId) return invalid('missingField', 'invoiceId')
  if (!context.invoices.has(invoiceId)) return invalid('missingInvoice', 'invoiceId')
  const invoice = context.invoices.get(invoiceId)
  const invoiceNo = cleanText(d.invoiceNo) || cleanText(invoice && invoice.invoiceNo)
  if (!invoiceNo || invoiceNo.length > 40) return invalid('missingField', 'invoiceNo')
  const customerId = cleanText(d.customerId) || cleanText(invoice && invoice.customerId)
  if (!customerId) return invalid('missingField', 'customerId')
  const customer = context.customers.get(customerId)
  const customerName =
    cleanText(d.customerName) ||
    cleanText(invoice && invoice.customerName) ||
    cleanText(customer && customer.name)
  if (!customerName || customerName.length > 120) return invalid('missingField', 'customerName')
  const amount = Number(d.amount)
  if (!(Number.isFinite(amount) && amount > 0)) return invalid('invalidAmount', 'amount')
  const method = cleanText(d.method)
  if (!PAYMENT_METHODS.includes(method)) return invalid('invalidMethod', 'method')
  const date =
    typeof d.date === 'string' && d.date.length > 0 && d.date.length <= 20
      ? d.date
      : dateFromValue(d.createdAt)
  if (!date) return invalid('missingField', 'date')
  const out = {
    receiptNo,
    invoiceId,
    invoiceNo,
    customerId,
    customerName,
    amount: round2(amount),
    method,
    date,
    notes: optionalText(d.notes, 400),
  }
  if (isFiniteNumber(d.paidAfter) && d.paidAfter >= 0) out.paidAfter = round2(d.paidAfter)
  if (isFiniteNumber(d.balanceAfter) && d.balanceAfter >= 0) out.balanceAfter = round2(d.balanceAfter)
  return ok(out)
}

function normalizeCreditNote(d, context) {
  const creditNoteNo = cleanText(d.creditNoteNo)
  if (!creditNoteNo || creditNoteNo.length > 40) return invalid('missingNumber', 'creditNoteNo')
  const invoiceId = cleanText(d.invoiceId)
  if (!invoiceId) return invalid('missingField', 'invoiceId')
  if (!context.invoices.has(invoiceId)) return invalid('missingInvoice', 'invoiceId')
  const invoice = context.invoices.get(invoiceId)
  const invoiceNo = cleanText(d.invoiceNo) || cleanText(invoice && invoice.invoiceNo)
  if (!invoiceNo || invoiceNo.length > 40) return invalid('missingField', 'invoiceNo')
  const customerId = cleanText(d.customerId) || cleanText(invoice && invoice.customerId)
  if (!customerId) return invalid('missingField', 'customerId')
  const customer = context.customers.get(customerId)
  const customerName =
    cleanText(d.customerName) ||
    cleanText(invoice && invoice.customerName) ||
    cleanText(customer && customer.name)
  if (!customerName || customerName.length > 120) return invalid('missingField', 'customerName')
  const amount = Number(d.amount)
  if (!(Number.isFinite(amount) && amount > 0)) return invalid('invalidAmount', 'amount')
  const date =
    typeof d.date === 'string' && d.date.length > 0 && d.date.length <= 20
      ? d.date
      : dateFromValue(d.createdAt)
  if (!date) return invalid('missingField', 'date')
  return ok({
    creditNoteNo,
    invoiceId,
    invoiceNo,
    customerId,
    customerName,
    amount: round2(amount),
    date,
    reason: optionalText(d.reason, 400),
  })
}

// Validate one backup record and fill safe defaults for old fields.
// Returns { ok: true, data } or { ok: false, reason, field }.
export function normalizeRestoreRecord(collection, data, context = {}) {
  const d = isPlainObject(data) ? data : {}
  const ctx = {
    customers: (context && context.customers) || new Map(),
    vehicles: (context && context.vehicles) || new Map(),
    invoices: (context && context.invoices) || new Map(),
  }
  switch (collection) {
    case 'settingsVersions':
      // An early settings version may have no logo string. It is still a valid
      // historical version, so the missing value is filled instead of skipped.
      return ok({ ...d, logo: typeof d.logo === 'string' ? d.logo : '' })
    case 'settings':
      return ok({ ...d })
    case 'lookups':
      return ok({ ...d })
    case 'customers':
      return normalizeCustomer(d)
    case 'vehicles':
      return normalizeVehicle(d, ctx)
    case 'jobCards':
      return normalizeJobCard(d, ctx)
    case 'estimates':
      return normalizeEstimate(d, ctx)
    case 'invoices':
      return normalizeInvoice(d, ctx)
    case 'payments':
      return normalizePayment(d, ctx)
    case 'creditNotes':
      return normalizeCreditNote(d, ctx)
    default:
      return ok({ ...d })
  }
}

function dependencyReason(collection, record, context) {
  const need = (kind, id) => !context[kind].has(id)
  if (collection === 'vehicles') {
    return need('customers', record.customerId) ? { reason: 'missingCustomer', field: 'customerId' } : null
  }
  if (collection === 'jobCards' || collection === 'estimates' || collection === 'invoices') {
    if (need('customers', record.customerId)) return { reason: 'missingCustomer', field: 'customerId' }
    if (need('vehicles', record.vehicleId)) return { reason: 'missingVehicle', field: 'vehicleId' }
    return null
  }
  if (collection === 'payments' || collection === 'creditNotes') {
    if (need('invoices', record.invoiceId)) return { reason: 'missingInvoice', field: 'invoiceId' }
    if (need('customers', record.customerId)) return { reason: 'missingCustomer', field: 'customerId' }
    return null
  }
  return null
}

function numberKey(value) {
  const text = cleanText(value)
  return text ? text.toLowerCase() : ''
}

// Decide what to do with every record in the backup. This runs all checks
// before any write. Existing existingByCollection: { collectionName: { docId: data } }.
// Actions: create | raiseCounter | skipExisting | skipImmutable | skipInvalid | skipDuplicate.
export function planRestore(backup, existingByCollection = {}) {
  const cols = (backup && backup.collections) || {}
  const existingAll = existingByCollection || {}
  const plan = []
  const context = { customers: new Map(), vehicles: new Map(), invoices: new Map() }
  for (const name of ['customers', 'vehicles', 'invoices']) {
    const existing = isPlainObject(existingAll[name]) ? existingAll[name] : {}
    for (const [id, data] of Object.entries(existing)) context[name].set(id, data || {})
  }

  for (const name of RESTORE_ORDER) {
    const source = Array.isArray(cols[name]) ? cols[name] : []
    const existingRaw = existingAll[name]
    const existing = isPlainObject(existingRaw) ? existingRaw : {}
    const numberField = DOC_NUMBER_FIELDS[name] || ''
    const seenNumbers = new Map()
    if (numberField) {
      for (const [id, data] of Object.entries(existing)) {
        const key = numberKey(data && data[numberField])
        if (key && !seenNumbers.has(key)) seenNumbers.set(key, { id, from: 'existing' })
      }
    }

    const items = source.map((entry) => {
      const id = entry && entry.id
      const data = entry && entry.data
      if (!isValidDocId(id) || !isPlainObject(data)) {
        return { id: String(id || ''), action: 'skipInvalid', reason: 'invalidRecord' }
      }
      const exists = Object.prototype.hasOwnProperty.call(existing, id)
      if (name === 'counters') {
        const value = Number(data.value)
        if (!Number.isInteger(value) || value < 1) {
          return { id, action: 'skipInvalid', reason: 'invalidCounter', field: 'value' }
        }
        if (!exists) return { id, action: 'create', data }
        const current = Number(existing[id] && existing[id].value) || 0
        if (value > current) {
          return { id, action: 'raiseCounter', data, value }
        }
        return { id, action: 'skipExisting' }
      }
      if (name === 'settings' && id !== BACKUP_SETTINGS_ID) {
        return { id, action: 'skipInvalid', reason: 'invalidSettings', field: 'id' }
      }
      if (exists) return { id, action: 'skipExisting' }

      const normalized = normalizeRestoreRecord(name, data, context)
      if (!normalized.ok) {
        return { id, action: 'skipInvalid', reason: normalized.reason, field: normalized.field }
      }
      const record = normalized.data

      if (numberField) {
        const key = numberKey(record[numberField])
        if (key && seenNumbers.has(key)) {
          const first = seenNumbers.get(key)
          return {
            id,
            action: 'skipDuplicate',
            reason: first.from === 'existing' ? 'numberExists' : 'duplicateNumber',
            field: numberField,
            detail: record[numberField],
          }
        }
      }

      const missing = dependencyReason(name, record, context)
      if (missing) {
        return { id, action: 'skipInvalid', reason: missing.reason, field: missing.field }
      }

      if (numberField) {
        const key = numberKey(record[numberField])
        if (key) seenNumbers.set(key, { id, from: 'backup' })
      }
      if (context[name]) context[name].set(id, record)
      return { id, action: 'create', data: record }
    })
    plan.push({ collection: name, total: source.length, items })
  }

  for (const name of SKIPPED_RESTORE) {
    const source = Array.isArray(cols[name]) ? cols[name] : []
    plan.push({
      collection: name,
      total: source.length,
      items: source.map((entry) => ({
        id: entry && entry.id,
        action: 'skipImmutable',
        reason: 'notRestored',
      })),
    })
  }

  return plan
}

// Totals for the restore preview and result tables, plus one issue row for
// every record that is not restored (invalid, duplicate, or immutable).
export function summarizeRestore(plan) {
  const summary = { total: 0, add: 0, existed: 0, skipped: 0, rows: [], issues: [] }
  for (const row of plan || []) {
    let add = 0
    let existed = 0
    let skipped = 0
    for (const item of row.items || []) {
      if (item.action === 'create' || item.action === 'raiseCounter') add += 1
      else if (item.action === 'skipExisting') existed += 1
      else {
        skipped += 1
        summary.issues.push({
          collection: row.collection,
          id: item.id,
          action: item.action,
          reason: item.reason || 'notRestored',
          field: item.field || '',
          detail: item.detail || '',
        })
      }
    }
    const rowTotal = (row.items || []).length
    summary.total += rowTotal
    summary.add += add
    summary.existed += existed
    summary.skipped += skipped
    summary.rows.push({ collection: row.collection, total: rowTotal, add, existed, skipped })
  }
  return summary
}

// A new invoice starts unpaid with version 1 (security rule). A saved invoice
// can be partial or paid, so restore writes it in two steps: create it as
// unpaid, then set the saved payment summary. Returns null when one create
// write is enough.
export function invoiceRestoreSteps(data) {
  const source = data || {}
  const grandTotal = Math.max(0, round2(Number(source.grandTotal) || 0))
  const paidAmount = Math.min(grandTotal, Math.max(0, round2(Number(source.paidAmount) || 0)))
  const savedBalance = Number(source.balance)
  const maxBalance = round2(Math.max(0, grandTotal - paidAmount))
  const balance = Number.isFinite(savedBalance)
    ? Math.min(maxBalance, Math.max(0, round2(savedBalance)))
    : maxBalance
  const version = Number(source.version) || 1
  const status = source.status || 'unpaid'
  const needsSummary =
    status !== 'unpaid' || paidAmount !== 0 || version !== 1 || balance !== grandTotal
  if (!needsSummary) return null

  const initial = { ...source, status: 'unpaid', paidAmount: 0, balance: grandTotal, version: 1 }
  const summary = {
    paidAmount,
    balance,
    status,
    version: version > 1 ? Math.floor(version) : 2,
  }
  return { initial, summary }
}

// Turn a restore plan into ordered create and counter writes. Each write
// keeps its collection and ID so failures and progress can be reported.
export function buildRestoreWrites(plan, userEmail, timestampValue) {
  const writes = []
  for (const row of plan || []) {
    for (const item of row.items || []) {
      if (item.action === 'create') {
        const steps = row.collection === 'invoices' ? invoiceRestoreSteps(item.data) : null
        writes.push({
          collection: row.collection,
          id: item.id,
          kind: 'create',
          data: prepareRestoreData(
            steps ? steps.initial : item.data,
            userEmail,
            timestampValue,
            row.collection,
          ),
          followUp: steps ? steps.summary : null,
        })
      } else if (item.action === 'raiseCounter') {
        writes.push({
          collection: row.collection,
          id: item.id,
          kind: 'counter',
          data: { value: item.value, updatedAt: timestampValue },
        })
      }
    }
  }
  return writes
}

// Example: jms-backup-2026-12-22-1435.json (local time)
// Backup reminder: how many days between two backups on one device.
export const BACKUP_REMINDER_DAYS = 30

// 'never' when no backup date is known, 'due' when the last backup is 30 days
// old or more, else 'ok'.
export function backupReminder(lastBackupAt, now = new Date()) {
  if (!lastBackupAt) return 'never'
  const last = new Date(lastBackupAt)
  if (Number.isNaN(last.getTime())) return 'never'
  const current = now instanceof Date ? now : new Date(now)
  if (Number.isNaN(current.getTime())) return 'never'
  const days = (current.getTime() - last.getTime()) / 86400000
  return days >= BACKUP_REMINDER_DAYS ? 'due' : 'ok'
}

export function backupFilename(dateValue = new Date()) {
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue)
  const pad = (n) => String(n).padStart(2, '0')
  return `jms-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}.json`
}
