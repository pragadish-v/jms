// Backup and restore helpers. Pure functions, unit-tested.
// A backup is one JSON file with every record, collection by collection.
// Restore only adds records that are missing. Existing records are never
// changed or deleted. Immutable history stays in the file but is not restored.

export const BACKUP_APP = 'JMS CAR SERVICE'
export const BACKUP_KIND = 'backup'
export const BACKUP_FORMAT_VERSION = 1

// Collections written to a backup file, in file order.
export const EXPORT_COLLECTIONS = [
  'settingsVersions',
  'settings',
  'counters',
  'customers',
  'lookups',
  'vehicles',
  'parts',
  'stockMovements',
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
  'parts',
  'jobCards',
  'estimates',
  'invoices',
  'payments',
  'creditNotes',
  'counters',
]

// Immutable stock history is kept in the file but not written back. Summary
// figures (stats) are read-only in the rules and no screen writes them, so
// restore does not write them back either.
export const SKIPPED_RESTORE = ['stockMovements', 'stats']

// The only settings document that belongs in a backup. settings/access is
// private and is never exported or restored.
export const BACKUP_SETTINGS_ID = 'business'

const MAX_DOC_ID = 1500
const TIMESTAMP_FIELDS = ['createdAt', 'updatedAt']
const EMAIL_FIELDS = ['createdBy', 'updatedBy']

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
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
  if (raw.formatVersion !== BACKUP_FORMAT_VERSION) {
    return {
      ok: false,
      error:
        Number(raw.formatVersion) > BACKUP_FORMAT_VERSION
          ? 'settings.backup.error.invalidVersion'
          : 'settings.backup.error.invalidFormat',
    }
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
// All other values and the document ID stay the same.
export function prepareRestoreData(data, userEmail, timestampValue) {
  const out = { ...(data || {}) }
  for (const key of TIMESTAMP_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(out, key)) out[key] = timestampValue
  }
  for (const key of EMAIL_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(out, key)) out[key] = userEmail
  }
  return out
}

// Document number field for each archived series. Duplicate numbers are
// detected inside the backup and against the records already in the cloud.
export const NUMBER_FIELDS = {
  invoices: 'invoiceNo',
  estimates: 'estimateNo',
  jobCards: 'jobCardNo',
  payments: 'receiptNo',
  creditNotes: 'creditNoteNo',
}

// Parent record each collection needs. A record whose parent is missing from
// both the backup and the cloud is not written. Old records without the link
// field stay compatible and are tried normally.
export const DEPENDENCY_FIELDS = {
  vehicles: [{ field: 'customerId', collection: 'customers', reason: 'missingCustomer' }],
  jobCards: [
    { field: 'customerId', collection: 'customers', reason: 'missingCustomer' },
    { field: 'vehicleId', collection: 'vehicles', reason: 'missingVehicle' },
  ],
  estimates: [
    { field: 'customerId', collection: 'customers', reason: 'missingCustomer' },
    { field: 'vehicleId', collection: 'vehicles', reason: 'missingVehicle' },
  ],
  invoices: [
    { field: 'customerId', collection: 'customers', reason: 'missingCustomer' },
    { field: 'vehicleId', collection: 'vehicles', reason: 'missingVehicle' },
  ],
  payments: [{ field: 'invoiceId', collection: 'invoices', reason: 'missingInvoice' }],
  creditNotes: [{ field: 'invoiceId', collection: 'invoices', reason: 'missingInvoice' }],
}

// Key text field checked before a record is written.
const REQUIRED_TEXT_FIELDS = {
  customers: 'name',
  vehicles: 'regNo',
  jobCards: 'jobCardNo',
  estimates: 'estimateNo',
  invoices: 'invoiceNo',
  payments: 'receiptNo',
  creditNotes: 'creditNoteNo',
}

function numberText(value) {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

function isBlank(value) {
  return value === null || value === undefined || (typeof value === 'string' && value.trim() === '')
}

// Validate the backup object before any write starts. Returns { ok, errors }
// where each error is { code, collection, id }. A hard error stops the restore.
export function validateBackupStructure(backup) {
  const errors = []
  const add = (code, collection = '', id = '') => errors.push({ code, collection, id })
  if (!isPlainObject(backup)) return { ok: false, errors: [{ code: 'invalidFormat', collection: '', id: '' }] }
  if (backup.app !== BACKUP_APP || backup.kind !== BACKUP_KIND) add('invalidFormat')
  if (backup.formatVersion !== BACKUP_FORMAT_VERSION) {
    add(Number(backup.formatVersion) > BACKUP_FORMAT_VERSION ? 'invalidVersion' : 'invalidFormat')
  }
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
// duplicate document numbers, missing document numbers and bad counter values.
// These records are skipped by planRestore; the preview can show this list.
export function findBackupIssues(backup) {
  const issues = []
  const cols = (backup && backup.collections) || {}
  for (const name of RESTORE_ORDER) {
    const source = Array.isArray(cols[name]) ? cols[name] : []
    if (name === 'counters') {
      for (const entry of source) {
        const value = Number(entry && entry.data && entry.data.value)
        if (!Number.isInteger(value) || value < 1) {
          issues.push({ collection: name, id: entry.id, reason: 'invalidCounter' })
        }
      }
      continue
    }
    if (name === 'settings') {
      for (const entry of source) {
        if (!entry || entry.id !== BACKUP_SETTINGS_ID) {
          issues.push({ collection: name, id: (entry && entry.id) || '', reason: 'invalidSettings' })
        }
      }
      continue
    }
    const numberField = NUMBER_FIELDS[name]
    const textField = REQUIRED_TEXT_FIELDS[name]
    const seenNumbers = new Set()
    for (const entry of source) {
      const data = (entry && entry.data) || {}
      if (textField && isBlank(data[textField])) {
        issues.push({ collection: name, id: entry.id, reason: numberField ? 'missingNumber' : 'missingField', detail: textField })
        continue
      }
      if (numberField) {
        const number = numberText(data[numberField])
        if (!number) {
          issues.push({ collection: name, id: entry.id, reason: 'missingNumber', detail: numberField })
          continue
        }
        if (seenNumbers.has(number)) {
          issues.push({ collection: name, id: entry.id, reason: 'duplicateNumber', detail: number })
          continue
        }
        seenNumbers.add(number)
      }
    }
  }
  return issues
}

// Decide what to do with every record in the backup.
// existingByCollection: { collectionName: { docId: data } } for the cloud copy.
// Actions: create | raiseCounter | skipExisting | skipImmutable | skipInvalid.
// skipInvalid items carry a reason: missingNumber | duplicateNumber |
// missingCustomer | missingVehicle | missingInvoice | missingField |
// invalidCounter | invalidSettings.
export function planRestore(backup, existingByCollection = {}) {
  const cols = (backup && backup.collections) || {}
  const existingAll = existingByCollection || {}
  const plan = []
  const existingOf = (name) => (isPlainObject(existingAll[name]) ? existingAll[name] : {})

  // IDs that already exist or will be created by earlier rows, plus the
  // document numbers already used in the cloud and in this plan.
  const available = {}
  const usedNumbers = {}
  for (const name of RESTORE_ORDER) {
    const existing = existingOf(name)
    available[name] = new Set(Object.keys(existing))
    usedNumbers[name] = new Map()
    const numberField = NUMBER_FIELDS[name]
    if (numberField) {
      for (const [id, data] of Object.entries(existing)) {
        const number = numberText(data && data[numberField])
        if (number && !usedNumbers[name].has(number)) usedNumbers[name].set(number, id)
      }
    }
  }

  for (const name of RESTORE_ORDER) {
    const source = Array.isArray(cols[name]) ? cols[name] : []
    const existing = existingOf(name)
    const numberField = NUMBER_FIELDS[name]
    const textField = REQUIRED_TEXT_FIELDS[name]
    const skip = (id, reason, detail) => ({ id, action: 'skipInvalid', reason, ...(detail ? { detail } : {}) })
    const items = source.map((entry) => {
      const id = entry.id
      const data = entry.data || {}
      const exists = Object.prototype.hasOwnProperty.call(existing, id)

      if (name === 'counters') {
        const value = Number(data.value)
        if (!Number.isInteger(value) || value < 1) return skip(id, 'invalidCounter')
        if (!exists) return { id, action: 'create', data }
        const current = Number(existing[id] && existing[id].value) || 0
        if (value > current) return { id, action: 'raiseCounter', data, value }
        return { id, action: 'skipExisting' }
      }

      if (name === 'settings') {
        if (id !== BACKUP_SETTINGS_ID) return skip(id, 'invalidSettings')
        // Existing business settings are never overwritten.
        if (exists) return { id, action: 'skipExisting' }
        return { id, action: 'create', data }
      }

      if (exists) return { id, action: 'skipExisting' }

      if (textField && isBlank(data[textField])) {
        return skip(id, numberField ? 'missingNumber' : 'missingField', textField)
      }
      if (numberField) {
        const number = numberText(data[numberField])
        if (!number) return skip(id, 'missingNumber', numberField)
        const owner = usedNumbers[name].get(number)
        if (owner && owner !== id) return skip(id, 'duplicateNumber', number)
      }
      for (const dep of DEPENDENCY_FIELDS[name] || []) {
        const ref = data[dep.field]
        // Old records without the link field stay compatible.
        if (isBlank(ref)) continue
        if (typeof ref !== 'string' || !available[dep.collection].has(ref.trim())) {
          return skip(id, dep.reason, dep.field)
        }
      }

      if (numberField) usedNumbers[name].set(numberText(data[numberField]), id)
      available[name].add(id)
      return { id, action: 'create', data }
    })
    plan.push({ collection: name, total: source.length, items })
  }

  for (const name of SKIPPED_RESTORE) {
    const source = Array.isArray(cols[name]) ? cols[name] : []
    plan.push({
      collection: name,
      total: source.length,
      items: source.map((entry) => ({ id: entry.id, action: 'skipImmutable' })),
    })
  }

  return plan
}

// Totals for the restore preview and result tables.
export function summarizeRestore(plan) {
  const summary = { total: 0, add: 0, existed: 0, skipped: 0, rows: [] }
  for (const row of plan || []) {
    let add = 0
    let existed = 0
    let skipped = 0
    for (const item of row.items || []) {
      if (item.action === 'create' || item.action === 'raiseCounter') add += 1
      else if (item.action === 'skipExisting') existed += 1
      else skipped += 1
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

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100

// A new invoice starts unpaid with version 1 (security rule). A saved invoice
// can be partial or paid, so restore writes it in two steps: create it as
// unpaid, then set the saved payment summary. Returns null when one create
// write is enough.
export function invoiceRestoreSteps(data) {
  const source = data || {}
  const grandTotal = Math.max(0, round2(Number(source.grandTotal) || 0))
  const paidAmount = Math.min(grandTotal, Math.max(0, round2(Number(source.paidAmount) || 0)))
  const savedBalance = Number(source.balance)
  const balance = Number.isFinite(savedBalance)
    ? Math.min(grandTotal, Math.max(0, round2(savedBalance)))
    : Math.max(0, round2(grandTotal - paidAmount))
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
