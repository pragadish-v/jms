// Backfill regNoLast4 and regSearchTokens on vehicles. Dry run by default;
// writes only with --apply.
//
// The app saves both fields on every new or edited vehicle. Old vehicles do not
// have them yet, so partial and last-4 search finds them only after this
// backfill. Existing registration numbers are not changed.
//
// Setup: use the same Firebase web config as the app (VITE_FIREBASE_* values in
// .env). Sign in with an allow-listed account. Do not save credentials in git.
//
//   BACKFILL_EMAIL=you@example.com BACKFILL_PASSWORD=secret node scripts/backfill-reg-suffix.mjs
//   BACKFILL_EMAIL=... BACKFILL_PASSWORD=... node scripts/backfill-reg-suffix.mjs --apply
//
// Dry run: reads vehicles in pages of 50 and prints what would change. No writes.
// Apply: writes the changes in batches of 20 and stops on the first error.
// Run the dry run again after --apply to confirm nothing is left.

import { existsSync, readFileSync } from 'node:fs'
import { initializeApp } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import {
  collection,
  documentId,
  doc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  writeBatch,
} from 'firebase/firestore'
import { planVehicleSearchBackfill } from '../src/utils/customerVehicle.js'

const PAGE_SIZE = 50
const WRITE_BATCH = 20
const APPLY = process.argv.includes('--apply')

function loadEnvFile() {
  if (!existsSync('.env')) return
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq === -1) continue
    const key = trimmed.slice(0, eq).trim()
    let value = trimmed.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (key && process.env[key] === undefined) process.env[key] = value
  }
}

loadEnvFile()

const config = {
  apiKey: process.env.VITE_FIREBASE_API_KEY || '',
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: process.env.VITE_FIREBASE_PROJECT_ID || '',
  appId: process.env.VITE_FIREBASE_APP_ID || '',
}

if (!config.apiKey || !config.projectId) {
  console.error(
    'Missing Firebase config. Set VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_APP_ID in .env or the environment.',
  )
  process.exit(1)
}

const email = process.env.BACKFILL_EMAIL || ''
const password = process.env.BACKFILL_PASSWORD || ''
if (!email || !password) {
  console.error('Set BACKFILL_EMAIL and BACKFILL_PASSWORD. Do not save these values in git.')
  process.exit(1)
}

function readVehicle(docSnap) {
  return { id: docSnap.id, ...docSnap.data() }
}

async function main() {
  const app = initializeApp(config)
  const auth = getAuth(app)
  const db = getFirestore(app)

  try {
    await signInWithEmailAndPassword(auth, email, password)
  } catch (err) {
    console.error('Sign-in failed:', err && err.message ? err.message : err)
    process.exit(1)
  }

  try {
    // Read all vehicles first, so a read error changes nothing.
    const base = collection(db, 'vehicles')
    let cursor = null
    const vehicles = []
    for (;;) {
      const pageClauses = [orderBy(documentId())]
      if (cursor) pageClauses.push(startAfter(cursor))
      const snap = await getDocs(query(base, ...pageClauses, limit(PAGE_SIZE)))
      for (const docSnap of snap.docs) vehicles.push(readVehicle(docSnap))
      if (snap.docs.length < PAGE_SIZE) break
      cursor = snap.docs[snap.docs.length - 1]
    }
    const plan = planVehicleSearchBackfill(vehicles)
    const { updates, invalid, ok } = plan

    console.log(`Mode: ${APPLY ? 'APPLY (writes changes)' : 'DRY RUN (no writes)'}`)
    console.log(`Vehicles read: ${plan.total}. Already correct: ${ok.length}. To change: ${updates.length}. Check manually: ${invalid.length}.`)
    for (const item of updates) {
      console.log(
        `- ${item.id} | ${item.regNo} | regNoLast4 ${item.changeLast4 ? 'set' : 'ok'} | regSearchTokens ${item.changeTokens ? `set (${item.regSearchTokens.length})` : 'ok'}`,
      )
    }
    for (const item of invalid) {
      console.log(`- ${item.id} | ${item.regNo || '(no regNo)'} | ${item.reason} regNo: check manually`)
    }

    if (!APPLY) {
      console.log('Dry run only. Run again with --apply to write these changes.')
      return
    }
    if (updates.length === 0) {
      console.log('Nothing to write.')
      return
    }

    for (let i = 0; i < updates.length; i += WRITE_BATCH) {
      const chunk = updates.slice(i, i + WRITE_BATCH)
      const batch = writeBatch(db)
      for (const item of chunk) {
        const fields = { updatedAt: serverTimestamp(), updatedBy: email }
        if (item.changeLast4) fields.regNoLast4 = item.regNoLast4
        if (item.changeTokens) fields.regSearchTokens = item.regSearchTokens
        batch.update(doc(db, 'vehicles', item.id), fields)
      }
      await batch.commit()
      console.log(`Wrote ${Math.min(i + WRITE_BATCH, updates.length)}/${updates.length} vehicles.`)
    }
    console.log('Apply finished. Run the dry run again to confirm nothing is left.')
  } catch (err) {
    console.error('Backfill stopped on error:', err && err.message ? err.message : err)
    process.exitCode = 1
  } finally {
    try {
      await signOut(auth)
    } catch {
      // Ignore sign-out errors.
    }
  }
}

await main()
