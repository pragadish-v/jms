// Firestore reads and writes for backup and restore (Phase 11).
// Export reads every collection once and returns one plain JSON object.
// Restore adds only missing documents. Existing records are never updated,
// except counters which only go up. Stock movements stay in the file only.

import { collection, doc, getDoc, getDocs, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from './firebase.js'
import {
  BACKUP_APP,
  BACKUP_FORMAT_VERSION,
  BACKUP_KIND,
  BACKUP_SETTINGS_ID,
  EXPORT_COLLECTIONS,
  RESTORE_ORDER,
  invoiceRestoreSteps,
  planRestore,
  prepareRestoreData,
  summarizeRestore,
  toBackupValue,
  validateBackupStructure,
} from '../../utils/backup.js'

const CHUNK_SIZE = 400

function fail(code, extra) {
  const error = new Error(code)
  error.code = code
  if (extra) Object.assign(error, extra)
  return error
}

// Read all collections, one after the other. settings/access is left out.
export async function exportBackup(userEmail, { onProgress } = {}) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')

  const collections = {}
  let step = 0
  for (const name of EXPORT_COLLECTIONS) {
    if (name === 'settings') {
      const snap = await getDoc(doc(db, 'settings', BACKUP_SETTINGS_ID))
      collections[name] = snap.exists()
        ? [{ id: BACKUP_SETTINGS_ID, data: toBackupValue(snap.data()) }]
        : []
    } else {
      const snap = await getDocs(collection(db, name))
      collections[name] = snap.docs.map((d) => ({ id: d.id, data: toBackupValue(d.data()) }))
    }
    step += 1
    if (onProgress) onProgress(step, EXPORT_COLLECTIONS.length)
  }

  return {
    app: BACKUP_APP,
    kind: BACKUP_KIND,
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    exportedBy: String(userEmail),
    collections,
  }
}

// Read the current cloud documents for every collection that can be restored.
async function readExisting() {
  const existing = {}
  for (const name of RESTORE_ORDER) {
    if (name === 'settings') {
      const snap = await getDoc(doc(db, 'settings', BACKUP_SETTINGS_ID))
      existing[name] = snap.exists() ? { [BACKUP_SETTINGS_ID]: snap.data() } : {}
    } else {
      const snap = await getDocs(collection(db, name))
      const map = {}
      for (const d of snap.docs) map[d.id] = d.data()
      existing[name] = map
    }
  }
  return existing
}

function docRef(write) {
  if (write.collection === 'settings') return doc(db, 'settings', write.id)
  return doc(db, write.collection, write.id)
}

function addWrite(batch, write) {
  if (write.kind === 'counter') {
    // Counter updates may change only value and updatedAt (rules).
    batch.update(docRef(write), write.data)
  } else {
    batch.set(docRef(write), write.data)
  }
}

// Add missing records from a validated backup.
// Writes go in batches of CHUNK_SIZE. If a batch is refused as a whole,
// each record is tried alone so one bad record does not block the rest.
export async function restoreBackup(backup, userEmail, { onProgress } = {}) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')

  // Validate the whole file before anything is read or written.
  const structure = validateBackupStructure(backup)
  if (!structure.ok) throw fail('invalid-backup', { errors: structure.errors })

  const existing = await readExisting()
  const plan = planRestore(backup, existing)
  const summary = summarizeRestore(plan)
  const timestamp = serverTimestamp()

  const skippedItems = []
  for (const row of plan) {
    for (const item of row.items) {
      if (item.action === 'skipInvalid') {
        skippedItems.push({
          collection: row.collection,
          id: item.id,
          reason: item.reason || 'invalidRecord',
          ...(item.detail ? { detail: item.detail } : {}),
        })
      }
    }
  }

  const writes = []
  for (const row of plan) {
    for (const item of row.items) {
      if (item.action === 'create') {
        const steps = row.collection === 'invoices' ? invoiceRestoreSteps(item.data) : null
        writes.push({
          collection: row.collection,
          id: item.id,
          kind: 'create',
          data: prepareRestoreData(steps ? steps.initial : item.data, userEmail, timestamp),
          followUp: steps ? steps.summary : null,
        })
      } else if (item.action === 'raiseCounter') {
        writes.push({
          collection: row.collection,
          id: item.id,
          kind: 'counter',
          data: { value: item.value, updatedAt: timestamp },
        })
      }
    }
  }

  const failures = []
  const failureOf = (write, error, stage) => ({
    collection: write.collection,
    id: write.id,
    stage,
    code: (error && error.code) || 'error',
    message: String((error && error.message) || '').slice(0, 200),
  })
  let done = 0
  for (let index = 0; index < writes.length; index += CHUNK_SIZE) {
    const chunk = writes.slice(index, index + CHUNK_SIZE)
    const committed = []
    try {
      const batch = writeBatch(db)
      for (const write of chunk) addWrite(batch, write)
      await batch.commit()
      done += chunk.length
      committed.push(...chunk)
    } catch {
      // The whole batch was refused. Try each record alone to find the bad one.
      for (const write of chunk) {
        try {
          const single = writeBatch(db)
          addWrite(single, write)
          await single.commit()
          done += 1
          committed.push(write)
        } catch (error) {
          failures.push(failureOf(write, error, write.kind === 'counter' ? 'counter' : 'create'))
        }
      }
    }
    // A paid or partial invoice is created unpaid first, then its saved
    // payment summary is written in a second step (security rule). A failed
    // second step is reported with its own stage so the record can be found.
    for (const write of committed) {
      if (!write.followUp) continue
      try {
        const single = writeBatch(db)
        single.update(docRef(write), {
          ...write.followUp,
          updatedAt: timestamp,
          updatedBy: userEmail,
        })
        await single.commit()
      } catch (error) {
        failures.push(failureOf(write, error, 'payment-summary'))
      }
    }
    if (onProgress) onProgress(done, writes.length)
  }

  const failedByCollection = {}
  for (const failure of failures) {
    failedByCollection[failure.collection] = (failedByCollection[failure.collection] || 0) + 1
  }

  const rows = summary.rows.map((row) => {
    const failed = failedByCollection[row.collection] || 0
    return {
      collection: row.collection,
      total: row.total,
      added: row.add - failed,
      existed: row.existed,
      skipped: row.skipped,
      failed,
    }
  })

  return {
    rows,
    added: summary.add - failures.length,
    existed: summary.existed,
    skipped: summary.skipped,
    failed: failures.length,
    failures,
    skippedItems,
  }
}
