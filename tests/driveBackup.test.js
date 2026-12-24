import test from 'node:test'
import assert from 'node:assert/strict'
import { backupCounts, buildBackup, parseBackupText } from '../src/utils/backup.js'
import {
  DRIVE_AUTO_INTERVAL_MS,
  addBackupChecksum,
  backupSizeText,
  driveBackupDue,
  driveBackupFilename,
  driveErrorKey,
  parseDriveBackupText,
  sha256Hex,
  verifyBackupIntegrity,
} from '../src/utils/driveBackup.js'

function makeBackup() {
  return buildBackup({
    collections: { customers: [{ id: 'c1', data: { name: 'Ravi', mobile: '9876543210' } }] },
    exportedBy: 'owner@example.com',
    exportedAt: new Date('2026-12-24T10:00:00.000Z'),
  })
}

test('Drive backup adds a SHA-256 checksum and passes integrity check', async () => {
  const backup = makeBackup()
  const signed = await addBackupChecksum(backup)
  assert.equal(signed.checksum.algorithm, 'SHA-256')
  assert.match(signed.checksum.value, /^[0-9a-f]{64}$/)

  const parsed = await parseDriveBackupText(JSON.stringify(signed, null, 2))
  assert.equal(parsed.ok, true)
  assert.equal(parsed.backup.collections.customers[0].data.name, 'Ravi')
  assert.deepEqual(backupCounts(parsed.backup), [{ collection: 'customers', count: 1 }])
})

test('Drive backup integrity check refuses changed data and missing checksum', async () => {
  const backup = makeBackup()
  const signed = await addBackupChecksum(backup)

  const tampered = JSON.parse(JSON.stringify(signed))
  tampered.collections.customers[0].data.mobile = '9999999999'
  const bad = await parseDriveBackupText(JSON.stringify(tampered))
  assert.equal(bad.ok, false)
  assert.equal(bad.error, 'settings.drive.error.checksum')

  const noChecksum = await verifyBackupIntegrity(JSON.stringify(backup))
  assert.equal(noChecksum.ok, false)
  assert.equal(noChecksum.error, 'settings.drive.error.noChecksum')

  const notJson = await verifyBackupIntegrity('not json')
  assert.equal(notJson.ok, false)
  assert.equal(notJson.error, 'settings.backup.error.invalidFile')

  const notBackup = await verifyBackupIntegrity(JSON.stringify({ app: 'OTHER', kind: 'backup' }))
  assert.equal(notBackup.ok, false)
  assert.equal(notBackup.error, 'settings.drive.error.noChecksum')

  // The manual JSON backup file still parses without a checksum.
  assert.equal(parseBackupText(JSON.stringify(backup)).ok, true)
})

test('sha256Hex matches a known value', async () => {
  assert.equal(
    await sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  )
})

test('driveBackupDue runs once every 24 hours and treats future times as not due', () => {
  const now = new Date('2026-12-24T10:00:00.000Z')
  assert.equal(driveBackupDue('', now), true)
  assert.equal(driveBackupDue(null, now), true)
  assert.equal(driveBackupDue('not a date', now), true)
  assert.equal(driveBackupDue('2026-12-24T00:00:00.000Z', now, DRIVE_AUTO_INTERVAL_MS), false)
  assert.equal(driveBackupDue('2026-12-23T11:00:00.000Z', now, DRIVE_AUTO_INTERVAL_MS), false)
  assert.equal(driveBackupDue('2026-12-23T09:00:00.000Z', now, DRIVE_AUTO_INTERVAL_MS), true)
  assert.equal(driveBackupDue('2026-12-23T10:00:00.000Z', now, DRIVE_AUTO_INTERVAL_MS), true)
  assert.equal(driveBackupDue('2026-12-25T10:00:00.000Z', now, DRIVE_AUTO_INTERVAL_MS), false)
})

test('driveBackupFilename uses the backup prefix and local date and time', () => {
  const name = driveBackupFilename(new Date(2026, 11, 24, 14, 5, 9))
  assert.equal(name, 'jms-backup-2026-12-24-140509.json')
  assert.equal(driveBackupFilename(new Date('bad')), 'jms-backup.json')
})

test('driveErrorKey maps token, permission, offline and API errors', () => {
  assert.equal(driveErrorKey({ code: 'token-expired' }), 'settings.drive.error.reconnect')
  assert.equal(driveErrorKey({ code: 'permission-denied' }), 'settings.drive.error.permission')
  assert.equal(driveErrorKey({ code: 'unavailable' }), 'settings.drive.error.offline')
  assert.equal(driveErrorKey({ code: 'api-disabled' }), 'settings.drive.error.apiDisabled')
  assert.equal(driveErrorKey({ code: 'popup-blocked' }), 'settings.drive.error.popupBlocked')
  assert.equal(driveErrorKey({}), 'settings.drive.error.failed')
})

test('backupSizeText formats bytes, kilobytes and megabytes', () => {
  assert.equal(backupSizeText(0), '')
  assert.equal(backupSizeText(512), '512 B')
  assert.equal(backupSizeText(18 * 1024), '18 KB')
  assert.equal(backupSizeText(1.5 * 1024 * 1024), '1.5 MB')
})
