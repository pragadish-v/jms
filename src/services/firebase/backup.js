// Firestore reads and writes for backup and restore (Phase 11).
// Export reads every collection once and returns one plain JSON object.
// Restore validates the backup first, adds only missing documents, and never
// updates existing records, except counters which only go up.

import { collection, doc, getDoc, getDocs, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from './firebase.js'
import {
  BACKUP_APP,
  BACKUP_FORMAT_VERSION,
  BACKUP_KIND,
  BACKUP_SETTINGS_ID,
  EXPORT_COLLECTIONS,
  RESTORE_ORDER,
  buildRestoreWrites,
  planRestore,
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

// Default Firestore writer. The restore loop only uses these four calls, so a
// safe test can pass its own writer through options.io.
function firestoreIo() {
  return {
    timestamp: () => serverTimestamp(),
    readExisting,
    async commit(writes) {
      const batch = writeBatch(db)
      for (const write of writes) addWrite(batch, write)
      await batch.commit()
    },
    async commitOne(write) {
      const single = writeBatch(db)
      addWrite(single, write)
      await single.commit()
    },
    async followUp(write, { timestamp, userEmail }) {
      const single = writeBatch(db)
      single.update(docRef(write), {
        ...write.followUp,
        updatedAt: timestamp,
        updatedBy: userEmail,
      })
      await single.commit()
    },
  }
}

// Add missing records from a validated backup.
// All records are checked before the first write. Writes go in batches of
// CHUNK_SIZE. If a batch is refused as a whole, each record is tried alone so
// one bad record does not block the rest. A paid or partial invoice is created
// unpaid first, then its saved payment summary is written in a second step.
export async function restoreBackup(backup, userEmail, { onProgress, io } = {}) {
  if (!io && !db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  // Validate the whole file before anything is read or written.
  const structure = validateBackupStructure(backup)
  if (!structure.ok) throw fail('invalid-backup', { errors: structure.errors })

  const adapter = io || firestoreIo()
  const timestamp = adapter.timestamp ? adapter.timestamp() : serverTimestamp()
  const existing = await adapter.readExisting()
  const plan = planRestore(backup, existing)
  const summary = summarizeRestore(plan)
  const writes = buildRestoreWrites(plan, userEmail, timestamp)
  const skippedItems = summary.issues.map((issue) => ({
    collection: issue.collection,
    id: issue.id,
    reason: issue.reason || 'invalidRecord',
    ...(issue.field ? { detail: issue.field } : {}),
  }))

  const failures = []
  const failureOf = (write, error, step) => ({
    collection: write.collection,
    id: write.id,
    code: (error && error.code) || 'error',
    step: step || 'create',
    stage: step === 'summary' ? 'payment-summary' : step || 'create',
    message: String((error && error.message) || '').slice(0, 200),
  })
  let done = 0
  for (let index = 0; index < writes.length; index += CHUNK_SIZE) {
    const chunk = writes.slice(index, index + CHUNK_SIZE)
    let committed = []
    try {
      await adapter.commit(chunk)
      done += chunk.length
      committed = chunk
    } catch {
      // The whole batch was refused. Try each record alone to find the bad one.
      for (const write of chunk) {
        try {
          await adapter.commitOne(write)
          done += 1
          committed.push(write)
        } catch (error) {
          failures.push(failureOf(write, error, 'create'))
        }
      }
    }
    for (const write of committed) {
      if (!write.followUp) continue
      try {
        await adapter.followUp(write, { timestamp, userEmail })
      } catch (error) {
        // The record exists, but its saved payment summary was not written.
        failures.push(failureOf(write, error, 'summary'))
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
    issues: summary.issues,
    skippedItems,
  }
}
