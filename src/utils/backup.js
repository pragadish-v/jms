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

// Decide what to do with every record in the backup.
// existingByCollection: { collectionName: { docId: data } } for the cloud copy.
// Actions: create | raiseCounter | skipExisting | skipImmutable | skipInvalid.
export function planRestore(backup, existingByCollection = {}) {
  const cols = (backup && backup.collections) || {}
  const existingAll = existingByCollection || {}
  const plan = []

  for (const name of RESTORE_ORDER) {
    const source = Array.isArray(cols[name]) ? cols[name] : []
    const existingRaw = existingAll[name]
    const existing = isPlainObject(existingRaw) ? existingRaw : {}
    const items = source.map((entry) => {
      const exists = Object.prototype.hasOwnProperty.call(existing, entry.id)
      if (name === 'counters') {
        const value = Number(entry.data && entry.data.value)
        if (!Number.isInteger(value) || value < 1) {
          return { id: entry.id, action: 'skipInvalid' }
        }
        if (!exists) return { id: entry.id, action: 'create', data: entry.data }
        const current = Number(existing[entry.id] && existing[entry.id].value) || 0
        if (value > current) {
          return { id: entry.id, action: 'raiseCounter', data: entry.data, value }
        }
        return { id: entry.id, action: 'skipExisting' }
      }
      if (exists) return { id: entry.id, action: 'skipExisting' }
      return { id: entry.id, action: 'create', data: entry.data }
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
  const grandTotal = Number(source.grandTotal) || 0
  const paidAmount = Number(source.paidAmount) || 0
  const savedBalance = Number(source.balance)
  const balance = Number.isFinite(savedBalance) ? savedBalance : Math.max(0, grandTotal - paidAmount)
  const version = Number(source.version) || 1
  const status = source.status || 'unpaid'
  const needsSummary =
    status !== 'unpaid' || paidAmount !== 0 || version !== 1 || balance !== grandTotal
  if (!needsSummary) return null

  const initial = { ...source, status: 'unpaid', paidAmount: 0, balance: grandTotal, version: 1 }
  const summary = {
    paidAmount: Math.max(0, round2(paidAmount)),
    balance: Math.min(grandTotal, Math.max(0, round2(balance))),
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
