// Firestore reads and online transactions for settings/business and settingsVersions.
// All writes use a transaction so the settings document and its logo version
// are saved together. No optimistic UI: callers wait for the transaction to finish.

import { collection, doc, getDoc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore'
import { db } from './firebase.js'
import { createDefaultSettings } from '../../config/businessDefaults.js'
import { normalizeSettings } from '../../utils/settings.js'

const businessRef = () => doc(db, 'settings', 'business')

// Live read of settings/business. Every device receives changes made on any
// other device. The default in-memory cache is used (no disk persistence).
// Returns the unsubscribe function. Calls onError if the listener fails.
export function watchBusinessSettings(onData, onError) {
  if (!db) {
    if (onError) onError(new Error('Firebase is not configured'))
    return () => {}
  }
  return onSnapshot(
    businessRef(),
    (snap) => onData(snap.exists() ? snap.data() : null),
    (error) => {
      if (onError) onError(error)
    },
  )
}

// Live read of counter documents, for the numbering locks and next-number
// preview on the Invoice & Tax screen. ids is a map like { invoice: 'invoice_26-27' }.
// onData(key, dataOrNull) is called for each counter change. Read only.
export function watchCounters(ids, onData, onError) {
  if (!db) {
    if (onError) onError(new Error('Firebase is not configured'))
    return () => {}
  }
  const entries = Object.entries(ids || {})
  const unsubs = entries.map(([key, docId]) =>
    onSnapshot(
      doc(db, 'counters', docId),
      (snap) => onData(key, snap.exists() ? snap.data() : null),
      (error) => {
        if (onError) onError(error)
      },
    ),
  )
  return () => unsubs.forEach((unsubscribe) => unsubscribe())
}

function revisionOf(data) {
  const stamp = data && data.updatedAt
  if (!stamp) return 0
  if (typeof stamp.toMillis === 'function') return stamp.toMillis()
  if (typeof stamp === 'number') return stamp
  if (typeof stamp.seconds === 'number') return stamp.seconds * 1000
  return 0
}

// Save one or more sections (profile, payment, links, tax, numbering, policies,
// services, whatsapp, documents) in one online transaction.
// expectedRevision is the updatedAt (ms) of the settings the form was based on.
// If another device saved first, the transaction stops with code
// 'settings-conflict' so a stale edit never overwrites newer settings.
// On the first save, the default logo is also stored as the first settings version.
export async function saveSettingsSections(patch, userEmail, expectedRevision) {
  if (!db) throw new Error('Firebase is not configured')
  if (!userEmail) throw new Error('Not signed in')
  let saved = null
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(businessRef())
    if (
      expectedRevision !== undefined &&
      expectedRevision !== null &&
      revisionOf(snap.exists() ? snap.data() : null) !== expectedRevision
    ) {
      const conflict = new Error('settings-conflict')
      conflict.code = 'settings-conflict'
      throw conflict
    }
    const base = snap.exists() ? normalizeSettings(snap.data()) : createDefaultSettings()
    const next = normalizeSettings({ ...base, ...patch })
    let logoVersionId = next.logoVersionId || ''
    if (!snap.exists() && next.logo) {
      const versionRef = doc(collection(db, 'settingsVersions'))
      transaction.set(versionRef, {
        logo: next.logo,
        createdAt: serverTimestamp(),
        createdBy: userEmail,
      })
      logoVersionId = versionRef.id
    }
    transaction.set(businessRef(), {
      ...next,
      logoVersionId,
      updatedAt: serverTimestamp(),
      updatedBy: userEmail,
    })
    saved = { ...next, logoVersionId }
  })
  // Read the saved document so the caller gets the new server updatedAt revision.
  const after = await getDoc(businessRef())
  return after.exists() ? after.data() : saved
}

// Change or remove the logo. Each change creates an immutable settingsVersions
// document, so finalized invoices keep the logo they were made with.
// Pass an empty string to remove the logo.
export async function saveLogoVersion(logoDataUrl, userEmail) {
  if (!db) throw new Error('Firebase is not configured')
  if (!userEmail) throw new Error('Not signed in')
  let saved = null
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(businessRef())
    const base = snap.exists() ? normalizeSettings(snap.data()) : createDefaultSettings()
    const versionRef = doc(collection(db, 'settingsVersions'))
    transaction.set(versionRef, {
      logo: logoDataUrl,
      createdAt: serverTimestamp(),
      createdBy: userEmail,
    })
    const next = normalizeSettings({ ...base, logo: logoDataUrl, logoVersionId: versionRef.id })
    transaction.set(businessRef(), {
      ...next,
      logoVersionId: versionRef.id,
      updatedAt: serverTimestamp(),
      updatedBy: userEmail,
    })
    saved = next
  })
  return saved
}

// Read one immutable logo version (used later when reprinting an old invoice).
export async function fetchSettingsVersion(versionId) {
  if (!db || !versionId) return null
  const snap = await getDoc(doc(db, 'settingsVersions', versionId))
  return snap.exists() ? snap.data() : null
}
