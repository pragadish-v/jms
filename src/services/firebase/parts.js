// Firestore reads and online transactions for spare parts and stock movements.
// Every stock change runs in one transaction: all reads first, then part and
// movement writes together. Stock can never go below zero.

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  where,
} from 'firebase/firestore'
import { db } from './firebase.js'
import { prefixEnd } from '../../utils/customerVehicle.js'
import {
  movementResult,
  normalizeMovementInput,
  normalizePartInput,
  parsePartSearch,
  validateMovement,
  validatePart,
} from '../../utils/parts.js'

function partsCol() {
  return collection(db, 'parts')
}

function movementsCol() {
  return collection(db, 'stockMovements')
}

function toRecord(snapshot) {
  return { id: snapshot.id, ...snapshot.data() }
}

function fail(code, extra) {
  const error = new Error(code)
  error.code = code
  if (extra) Object.assign(error, extra)
  return error
}

const PAGE = 20

// Create a part. A non-zero opening stock is saved as the first stock movement
// (type adjustment, reason "Opening stock") in the same transaction.
export async function createPart(input, userEmail) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  const data = normalizePartInput(input)
  const errors = validatePart(data)
  if (Object.keys(errors).length > 0) throw fail('invalid-argument', { fields: errors })

  const partRef = doc(partsCol())
  const movementRef = doc(movementsCol())
  const opening = data.qty

  await runTransaction(db, async (transaction) => {
    // No reads needed. All writes happen after this point.
    transaction.set(partRef, {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: userEmail,
      updatedBy: userEmail,
    })
    if (opening > 0) {
      transaction.set(movementRef, {
        partId: partRef.id,
        partName: data.name,
        type: 'adjustment',
        qty: opening,
        delta: opening,
        qtyAfter: opening,
        reason: 'Opening stock',
        reference: '',
        date: serverTimestamp(),
        createdAt: serverTimestamp(),
        createdBy: userEmail,
      })
    }
  })

  return { id: partRef.id, ...data }
}

// Update part details. Stock quantity is not changed here: use addStockMovement.
export async function updatePart(partId, input, userEmail) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  if (!partId) throw fail('invalid-argument')
  const data = normalizePartInput(input)
  const errors = validatePart({ ...data, qty: 0 })
  if (Object.keys(errors).length > 0) throw fail('invalid-argument', { fields: errors })

  const partRef = doc(db, 'parts', partId)
  await runTransaction(db, async (transaction) => {
    // Reads first.
    const snap = await transaction.get(partRef)
    if (!snap.exists()) throw fail('not-found')
    // Writes after.
    transaction.update(partRef, {
      name: data.name,
      nameLower: data.nameLower,
      brand: data.brand,
      partNumber: data.partNumber,
      compatibility: data.compatibility,
      purchasePrice: data.purchasePrice,
      sellingPrice: data.sellingPrice,
      minQty: data.minQty,
      updatedAt: serverTimestamp(),
      updatedBy: userEmail,
    })
  })

  return { id: partId, ...data }
}

// Add one stock movement and change the part quantity in the same transaction.
// Aborts with code "insufficient-stock" when an issue would go below zero.
export async function addStockMovement(partId, input, userEmail) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  if (!partId) throw fail('invalid-argument')
  const data = normalizeMovementInput(input)
  const errors = validateMovement(data)
  if (Object.keys(errors).length > 0) throw fail('invalid-argument', { fields: errors })

  const partRef = doc(db, 'parts', partId)
  const movementRef = doc(movementsCol())

  await runTransaction(db, async (transaction) => {
    // Reads first.
    const snap = await transaction.get(partRef)
    if (!snap.exists()) throw fail('not-found')
    const part = snap.data() || {}
    const currentQty = Number(part.qty) || 0
    const { delta, qtyAfter } = movementResult(currentQty, data.type, data.qty)
    if (delta === 0) throw fail('invalid-argument')
    if (!Number.isFinite(qtyAfter) || qtyAfter < 0) {
      throw fail('insufficient-stock', { available: currentQty })
    }

    // Writes after.
    transaction.update(partRef, {
      qty: qtyAfter,
      updatedAt: serverTimestamp(),
      updatedBy: userEmail,
    })
    transaction.set(movementRef, {
      partId,
      partName: part.name || '',
      type: data.type,
      qty: Math.abs(data.qty),
      delta,
      qtyAfter,
      reason: data.reason,
      reference: data.reference,
      date: serverTimestamp(),
      createdAt: serverTimestamp(),
      createdBy: userEmail,
    })
  })

  // Read back so the caller gets resolved server timestamps instead of
  // sentinels, which lets the part page update in place without a refetch.
  const snap = await getDoc(movementRef)
  return snap.exists() ? toRecord(snap) : null
}

export async function getPart(partId) {
  if (!db || !partId) return null
  const snap = await getDoc(doc(db, 'parts', partId))
  return snap.exists() ? toRecord(snap) : null
}

// Parts sorted by name, one page at a time.
export async function listParts({ pageSize = PAGE, cursor = null } = {}) {
  const base = query(partsCol(), orderBy('nameLower'))
  const page = cursor
    ? query(base, startAfter(cursor), limit(pageSize))
    : query(base, limit(pageSize))
  const snap = await getDocs(page)
  return {
    items: snap.docs.map(toRecord),
    cursor: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null,
  }
}

// Prefix search by part name or part number. At most 20 results per query.
export async function searchParts(term, { pageSize = PAGE } = {}) {
  const parsed = parsePartSearch(term)
  if (!parsed) return []
  const snaps = await Promise.allSettled(
    parsed.map((part) =>
      getDocs(
        query(
          partsCol(),
          where(part.field, '>=', part.value),
          where(part.field, '<=', prefixEnd(part.value)),
          orderBy(part.field),
          limit(pageSize),
        ),
      ),
    ),
  )
  const seen = new Map()
  for (const result of snaps) {
    if (result.status !== 'fulfilled') continue
    const snap = result.value
    for (const item of snap.docs.map(toRecord)) {
      if (!seen.has(item.id)) seen.set(item.id, item)
    }
  }
  return [...seen.values()]
    .sort((a, b) => String(a.nameLower || '').localeCompare(String(b.nameLower || '')))
    .slice(0, pageSize)
}

// Newest stock movements for one part, one page at a time.
export async function listMovements(partId, { pageSize = PAGE, cursor = null } = {}) {
  if (!db || !partId) throw fail('invalid-argument')
  const base = query(
    movementsCol(),
    where('partId', '==', partId),
    orderBy('createdAt', 'desc'),
  )
  const page = cursor
    ? query(base, startAfter(cursor), limit(pageSize))
    : query(base, limit(pageSize))
  const snap = await getDocs(page)
  return {
    items: snap.docs.map(toRecord),
    cursor: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null,
  }
}

// One-time reads for the part page: the part and its latest stock movements.
export async function getPartOverview(partId) {
  if (!db || !partId) throw fail('invalid-argument')
  const [partSnap, movements] = await Promise.all([
    getDoc(doc(db, 'parts', partId)),
    listMovements(partId, { pageSize: PAGE }),
  ])
  if (!partSnap.exists()) return null
  return { part: toRecord(partSnap), movements: movements.items, cursor: movements.cursor }
}
