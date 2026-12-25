// Google Drive backup helpers. Pure functions and browser Web Crypto only.
// Drive files use the same backup JSON as manual downloads, plus a SHA-256
// checksum at the top level. The checksum lets restore refuse a changed or
// damaged file before any record is written.

import { parseBackupText } from './backup.js'

export const DRIVE_FILE_PREFIX = 'jms-backup-'
export const DRIVE_CHECKSUM_ALGORITHM = 'SHA-256'
export const DRIVE_AUTO_INTERVAL_MS = 24 * 60 * 60 * 1000
export const DRIVE_MAX_BYTES = 50 * 1024 * 1024

function pad(value) {
  return String(value).padStart(2, '0')
}

// Example: jms-backup-2026-12-24-143512.json (local time, unique per second)
export function driveBackupFilename(dateValue = new Date()) {
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue)
  if (Number.isNaN(date.getTime())) return 'jms-backup.json'
  return `${DRIVE_FILE_PREFIX}${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}${pad(date.getSeconds())}.json`
}

// SHA-256 hex text for one string. Works in the browser and in Node tests.
export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text))
  const digest = await globalThis.crypto.subtle.digest(DRIVE_CHECKSUM_ALGORITHM, bytes)
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

// Add a checksum over the backup object as it is before the checksum is added.
// The checksum is placed last, so removing it restores the exact key order.
export async function addBackupChecksum(backup) {
  const value = await sha256Hex(JSON.stringify(backup))
  return {
    ...backup,
    checksum: { algorithm: DRIVE_CHECKSUM_ALGORITHM, value },
  }
}

// Check a Drive backup file before restore. Returns { ok: true, text } with the
// checksum removed (ready for parseBackupText), or { ok: false, error } with an
// i18n key. A missing or wrong checksum is refused.
export async function verifyBackupIntegrity(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, error: 'settings.backup.error.invalidFile' }
  }
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'settings.backup.error.invalidFile' }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'settings.backup.error.invalidFormat' }
  }
  const checksum = raw.checksum
  if (
    !checksum ||
    checksum.algorithm !== DRIVE_CHECKSUM_ALGORITHM ||
    typeof checksum.value !== 'string' ||
    !/^[0-9a-f]{64}$/.test(checksum.value)
  ) {
    return { ok: false, error: 'settings.drive.error.noChecksum' }
  }
  const { checksum: _ignored, ...rest } = raw
  const actual = await sha256Hex(JSON.stringify(rest))
  if (actual !== checksum.value) {
    return { ok: false, error: 'settings.drive.error.checksum' }
  }
  return { ok: true, text: JSON.stringify(rest) }
}

// Verify the checksum and validate the backup format and records.
// Returns the same shape as parseBackupText.
export async function parseDriveBackupText(text) {
  const integrity = await verifyBackupIntegrity(text)
  if (!integrity.ok) return integrity
  return parseBackupText(integrity.text)
}

// Parse a backup file picked by the user. A newer manual backup carries a
// checksum; it is verified when present. Older files without a checksum are
// still accepted, so old backups stay compatible.
export async function parseBackupFileText(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, error: 'settings.backup.error.invalidFile' }
  }
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'settings.backup.error.invalidFile' }
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && Object.prototype.hasOwnProperty.call(raw, 'checksum')) {
    const result = await parseDriveBackupText(text)
    if (!result.ok && (result.error === 'settings.drive.error.checksum' || result.error === 'settings.drive.error.noChecksum')) {
      return { ok: false, error: 'settings.backup.error.checksum' }
    }
    return result
  }
  return parseBackupText(text)
}

// Name used by the backup screen for manual download files. Same checks as
// Drive files: verify the checksum when present, accept older files without it.
export function parseDownloadedBackupText(text) {
  return parseBackupFileText(text)
}

// Automatic backup is due when there is no saved time or the last backup is
// older than intervalMs. A future time (clock change) is not treated as due.
export function driveBackupDue(lastBackupAt, now = new Date(), intervalMs = DRIVE_AUTO_INTERVAL_MS) {
  if (!lastBackupAt) return true
  const last = new Date(lastBackupAt)
  if (Number.isNaN(last.getTime())) return true
  const current = now instanceof Date ? now : new Date(now)
  if (Number.isNaN(current.getTime())) return true
  const elapsed = current.getTime() - last.getTime()
  if (!Number.isFinite(elapsed)) return true
  if (elapsed < 0) return false
  return elapsed >= intervalMs
}

// User-facing i18n key for an error from the Drive or export steps.
export function driveErrorKey(error) {
  const code = error && error.code ? String(error.code) : ''
  if (code === 'not-signed-in') return 'settings.drive.error.notSignedIn'
  if (code === 'cancelled') return 'settings.drive.error.cancelled'
  if (code === 'popup-blocked') return 'settings.drive.error.popupBlocked'
  if (code === 'account-mismatch') return 'settings.drive.error.accountMismatch'
  if (code === 'token-expired' || code === 'not-connected') return 'settings.drive.error.reconnect'
  if (code === 'permission' || code === 'permission-denied') return 'settings.drive.error.permission'
  if (code === 'offline' || code === 'unavailable') return 'settings.drive.error.offline'
  if (code === 'not-found') return 'settings.drive.error.notFound'
  if (code === 'too-big') return 'settings.drive.error.tooBig'
  if (code === 'api-disabled') return 'settings.drive.error.apiDisabled'
  return 'settings.drive.error.failed'
}

// Example: 18240 -> "18 KB"
export function backupSizeText(bytes) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value <= 0) return ''
  if (value < 1024) return `${Math.round(value)} B`
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}
