// Firestore reads and online transactions for vehicles.
// Every write is an online transaction: all reads first, then all writes.
// A vehicle and its registration lookup document are saved in the same
// transaction. The customer name is copied onto the vehicle for quick lists.

import {
  collection,
  documentId,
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
import { normalizeRegNo } from '../../utils/format.js'
import {
  buildVehicleTimeline,
  normalizeVehicleInput,
  parseVehiclePageSearch,
  parseVehicleSearch,
  prefixEnd,
  sortByDateDesc,
  validateVehicle,
  vehicleLookupId,
} from '../../utils/customerVehicle.js'

function vehiclesCol() {
  return collection(db, 'vehicles')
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

// Create a vehicle. Aborts with code "duplicate-reg" when the registration
// number already belongs to another vehicle (lookups/reg_<REGNO>).
export async function createVehicle(input, userEmail) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  const data = normalizeVehicleInput(input)
  const errors = validateVehicle(data)
  if (Object.keys(errors).length > 0) throw fail('invalid-argument', { fields: errors })

  const vehicleRef = doc(vehiclesCol())
  const lookupRef = doc(db, 'lookups', vehicleLookupId(data.regNo))
  const customerRef = doc(db, 'customers', data.customerId)
  let customerName = ''

  await runTransaction(db, async (transaction) => {
    // Reads first.
    const lookupSnap = await transaction.get(lookupRef)
    const customerSnap = await transaction.get(customerRef)

    if (!customerSnap.exists()) throw fail('not-found', { field: 'customer' })
    if (lookupSnap.exists()) {
      const lookup = lookupSnap.data()
      if (lookup && lookup.active === true && lookup.refId) {
        throw fail('duplicate-reg', { existingId: lookup.refId })
      }
    }
    customerName = (customerSnap.data() && customerSnap.data().name) || ''

    // Writes after. data includes regNoLast4 for last-4 search.
    transaction.set(vehicleRef, {
      ...data,
      customerName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: userEmail,
      updatedBy: userEmail,
    })
    transaction.set(lookupRef, {
      kind: 'reg',
      value: data.regNo,
      refId: vehicleRef.id,
      active: true,
      updatedAt: serverTimestamp(),
      updatedBy: userEmail,
    })
  })

  return { id: vehicleRef.id, ...data, customerName }
}

// Update a vehicle. When the registration number changes, the old lookup is
// marked inactive and the new lookup is written in the same transaction.
// The owner (customer) can be changed; the customer name is read fresh.
export async function updateVehicle(vehicleId, input, userEmail) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  if (!vehicleId) throw fail('invalid-argument')
  const data = normalizeVehicleInput(input)
  const errors = validateVehicle(data)
  if (Object.keys(errors).length > 0) throw fail('invalid-argument', { fields: errors })

  const vehicleRef = doc(db, 'vehicles', vehicleId)
  const customerRef = doc(db, 'customers', data.customerId)
  let customerName = ''

  await runTransaction(db, async (transaction) => {
    // Reads first.
    const snap = await transaction.get(vehicleRef)
    if (!snap.exists()) throw fail('not-found')
    const current = snap.data() || {}
    const regChanged = current.regNo !== data.regNo
    const oldLookupRef =
      regChanged && current.regNo ? doc(db, 'lookups', vehicleLookupId(current.regNo)) : null
    const newLookupRef = regChanged ? doc(db, 'lookups', vehicleLookupId(data.regNo)) : null

    const oldLookupSnap = oldLookupRef ? await transaction.get(oldLookupRef) : null
    const newLookupSnap = newLookupRef ? await transaction.get(newLookupRef) : null
    const customerSnap = await transaction.get(customerRef)

    if (!customerSnap.exists()) throw fail('not-found', { field: 'customer' })
    if (newLookupSnap && newLookupSnap.exists()) {
      const lookup = newLookupSnap.data()
      if (lookup && lookup.active === true && lookup.refId && lookup.refId !== vehicleId) {
        throw fail('duplicate-reg', { existingId: lookup.refId })
      }
    }
    customerName = (customerSnap.data() && customerSnap.data().name) || ''

    // Writes after.
    if (oldLookupRef && oldLookupSnap && oldLookupSnap.exists()) {
      transaction.set(oldLookupRef, {
        kind: 'reg',
        value: current.regNo,
        refId: vehicleId,
        active: false,
        updatedAt: serverTimestamp(),
        updatedBy: userEmail,
      })
    }
    if (newLookupRef) {
      transaction.set(newLookupRef, {
        kind: 'reg',
        value: data.regNo,
        refId: vehicleId,
        active: true,
        updatedAt: serverTimestamp(),
        updatedBy: userEmail,
      })
    }
    transaction.update(vehicleRef, {
      ...data,
      customerName,
      updatedAt: serverTimestamp(),
      updatedBy: userEmail,
    })
  })

  return { id: vehicleId, ...data, customerName }
}

export async function getVehicle(vehicleId) {
  if (!db || !vehicleId) return null
  const snap = await getDoc(doc(db, 'vehicles', vehicleId))
  return snap.exists() ? toRecord(snap) : null
}

// Newest vehicles first, one page at a time.
export async function listVehicles({ pageSize = 20, cursor = null } = {}) {
  const base = query(vehiclesCol(), orderBy('createdAt', 'desc'))
  const page = cursor
    ? query(base, startAfter(cursor), limit(pageSize))
    : query(base, limit(pageSize))
  const snap = await getDocs(page)
  return {
    items: snap.docs.map(toRecord),
    cursor: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null,
  }
}

// Add the customer mobile to search result rows. One small query per 10
// customer IDs (at most 2 queries for 20 results). No whole collection read.
async function attachCustomerMobiles(items) {
  if (!db || items.length === 0) return items
  const ids = [...new Set(items.map((item) => item.customerId).filter(Boolean))]
  const mobileById = {}
  for (let index = 0; index < ids.length; index += 10) {
    const chunk = ids.slice(index, index + 10)
    try {
      const snap = await getDocs(
        query(collection(db, 'customers'), where(documentId(), 'in', chunk)),
      )
      for (const customerDoc of snap.docs) {
        mobileById[customerDoc.id] = (customerDoc.data() && customerDoc.data().mobile) || ''
      }
    } catch {
      // Keep the vehicle rows even when the mobile lookup fails.
    }
  }
  return items.map((item) => ({
    ...item,
    customerMobile: item.customerMobile || mobileById[item.customerId] || '',
  }))
}

// Search by any part of the registration number, or by make or model prefix.
// The normalized term is matched with array-contains on regSearchTokens, so
// TN09, DH2007, 2007 and 09DH2007 all find TN09DH2007. Prefix queries stay as
// a fallback for old vehicles without tokens. Results are merged and limited
// to 20 vehicles, each with the customer mobile for display.
export async function searchVehicles(term, { maxResults = 20 } = {}) {
  const parsed = parseVehicleSearch(term)
  if (!parsed) return []
  const queries = parsed.map(({ field, value, array }) =>
    array
      ? query(vehiclesCol(), where(field, 'array-contains', value), limit(maxResults))
      : query(
          vehiclesCol(),
          where(field, '>=', value),
          where(field, '<=', prefixEnd(value)),
          orderBy(field),
          limit(maxResults),
        ),
  )
  const snaps = await Promise.allSettled(queries.map((q) => getDocs(q)))
  const seen = new Set()
  const out = []
  for (const result of snaps) {
    if (result.status !== 'fulfilled') continue
    const snap = result.value
    for (const vehicleDoc of snap.docs) {
      if (seen.has(vehicleDoc.id)) continue
      seen.add(vehicleDoc.id)
      out.push(toRecord(vehicleDoc))
      if (out.length >= maxResults) break
    }
    if (out.length >= maxResults) break
  }
  return attachCustomerMobiles(out)
}

// Find records in another collection (invoices, estimates, job cards) for the
// vehicles that match a registration number or its last 4 digits. The vehicle
// list already supports partial matches, so old records without extra search
// fields are found too. Returns at most 8 vehicle batches of maxResults.
export async function findRecordsByVehicleTerm(collectionName, term, { maxResults = 20 } = {}) {
  if (!db || !collectionName) return []
  const reg = normalizeRegNo(term)
  if (!reg || reg.length < 3 || reg.length > 20 || !/^[A-Z0-9]+$/.test(reg) || !/[0-9]/.test(reg)) return []
  let vehicles = []
  try {
    vehicles = await searchVehicles(reg, { maxResults: 8 })
  } catch {
    return []
  }
  if (!vehicles.length) return []
  const snaps = await Promise.allSettled(
    vehicles.slice(0, 8).map((vehicle) =>
      getDocs(
        query(
          collection(db, collectionName),
          where('vehicleId', '==', vehicle.id),
          limit(maxResults),
        ),
      ),
    ),
  )
  const seen = new Set()
  const out = []
  for (const result of snaps) {
    if (result.status !== 'fulfilled') continue
    for (const recordDoc of result.value.docs) {
      if (seen.has(recordDoc.id)) continue
      seen.add(recordDoc.id)
      out.push(toRecord(recordDoc))
    }
  }
  return out
}

// One page of vehicles for Dashboard search. The normalized term uses an
// indexed array-contains query (partial match at any position). On the first
// page, a prefix query also adds old vehicles that have no tokens yet. Returns
// at most pageSize (20) records and a cursor for Load more.
export async function searchVehiclesPage(term, { pageSize = 20, cursor = null } = {}) {
  if (!db) return { items: [], cursor: null }
  const parsed = parseVehiclePageSearch(term)
  if (!parsed) return { items: [], cursor: null }
  const tokenBase = query(vehiclesCol(), where('regSearchTokens', 'array-contains', parsed.token))
  const tokenPage = cursor
    ? query(tokenBase, startAfter(cursor), limit(pageSize))
    : query(tokenBase, limit(pageSize))
  const jobs = [getDocs(tokenPage)]
  let prefixIndex = -1
  if (!cursor && parsed.prefix) {
    const prefixBase = parsed.prefix.exact
      ? query(vehiclesCol(), where(parsed.prefix.field, '==', parsed.prefix.value))
      : query(
          vehiclesCol(),
          where(parsed.prefix.field, '>=', parsed.prefix.value),
          where(parsed.prefix.field, '<=', prefixEnd(parsed.prefix.value)),
          orderBy(parsed.prefix.field),
        )
    prefixIndex = jobs.push(getDocs(query(prefixBase, limit(pageSize)))) - 1
  }
  const settled = await Promise.allSettled(jobs)
  const tokenSnap = settled[0].status === 'fulfilled' ? settled[0].value : null
  const prefixSnap =
    prefixIndex >= 0 && settled[prefixIndex].status === 'fulfilled'
      ? settled[prefixIndex].value
      : null
  const seen = new Set()
  const records = []
  const addDocs = (snap) => {
    if (!snap) return
    for (const vehicleDoc of snap.docs) {
      if (records.length >= pageSize) break
      if (seen.has(vehicleDoc.id)) continue
      seen.add(vehicleDoc.id)
      records.push(toRecord(vehicleDoc))
    }
  }
  addDocs(tokenSnap)
  addDocs(prefixSnap)
  const cursorOut =
    tokenSnap && tokenSnap.docs.length === pageSize
      ? tokenSnap.docs[tokenSnap.docs.length - 1]
      : null
  return {
    items: await attachCustomerMobiles(records),
    cursor: cursorOut,
  }
}

// One-time read of a customer's vehicles (for job card forms).
export async function listVehiclesByCustomer(customerId) {
  if (!db || !customerId) return []
  const snap = await getDocs(
    query(collection(db, 'vehicles'), where('customerId', '==', customerId), limit(20)),
  )
  return sortByDateDesc(snap.docs.map(toRecord))
}

// One-time reads for the vehicle page: details and the service history
// (job cards, estimates and invoices for this vehicle).
export async function getVehicleOverview(vehicleId) {
  if (!db || !vehicleId) throw fail('invalid-argument')
  const byVehicle = (name) =>
    query(collection(db, name), where('vehicleId', '==', vehicleId), limit(20))

  const [vehicleSnap, jobsSnap, estimatesSnap, invoicesSnap] = await Promise.all([
    getDoc(doc(db, 'vehicles', vehicleId)),
    getDocs(byVehicle('jobCards')),
    getDocs(byVehicle('estimates')),
    getDocs(byVehicle('invoices')),
  ])

  if (!vehicleSnap.exists()) return null
  const list = (snap) => snap.docs.map(toRecord)
  const jobCards = sortByDateDesc(list(jobsSnap))
  const estimates = sortByDateDesc(list(estimatesSnap))
  const invoices = sortByDateDesc(list(invoicesSnap))

  return {
    vehicle: toRecord(vehicleSnap),
    jobCards,
    estimates,
    invoices,
    timeline: buildVehicleTimeline({ jobCards, estimates, invoices }),
  }
}
