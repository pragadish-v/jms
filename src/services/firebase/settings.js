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

// Save one or more sections (profile, payment, links, tax, numbering, policies,
// services, whatsapp, documents) in one online transaction.
// On the first save, the default logo is also stored as the first settings version.
export async function saveSettingsSections(patch, userEmail) {
  if (!db) throw new Error('Firebase is not configured')
  if (!userEmail) throw new Error('Not signed in')
  let saved = null
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(businessRef())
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
  return saved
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
