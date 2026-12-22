// Firestore reads and online transactions for customers and their activity.
// Every write is an online transaction: all reads first, then all writes.
// A customer and its mobile lookup document are saved in the same transaction.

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
import { normalizeNameLower } from '../../utils/format.js'
import {
  customerLookupId,
  normalizeCustomerInput,
  parseCustomerSearch,
  prefixEnd,
  sortByDateDesc,
  sumOutstanding,
  validateCustomer,
} from '../../utils/customerVehicle.js'

function customersCol() {
  return collection(db, 'customers')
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

// Create a customer. Aborts with code "duplicate-mobile" when the mobile
// number already belongs to another customer (lookups/mobile_<digits>).
export async function createCustomer(input, userEmail) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  const data = normalizeCustomerInput(input)
  const errors = validateCustomer(data)
  if (Object.keys(errors).length > 0) throw fail('invalid-argument', { fields: errors })

  const customerRef = doc(customersCol())
  const lookupRef = doc(db, 'lookups', customerLookupId(data.mobile))

  await runTransaction(db, async (transaction) => {
    // Reads first.
    const lookupSnap = await transaction.get(lookupRef)
    if (lookupSnap.exists()) {
      const lookup = lookupSnap.data()
      if (lookup && lookup.active === true && lookup.refId) {
        throw fail('duplicate-mobile', { existingId: lookup.refId })
      }
    }
    // Writes after.
    transaction.set(customerRef, {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: userEmail,
      updatedBy: userEmail,
    })
    transaction.set(lookupRef, {
      kind: 'mobile',
      value: data.mobile,
      refId: customerRef.id,
      active: true,
      updatedAt: serverTimestamp(),
      updatedBy: userEmail,
    })
  })

  return { id: customerRef.id, ...data }
}

// Update a customer. When the mobile number changes, the old lookup is marked
// inactive and the new lookup is written in the same transaction. When the
// name changes, the saved customer name on the customer's vehicles is updated.
export async function updateCustomer(customerId, input, userEmail) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  if (!customerId) throw fail('invalid-argument')
  const data = normalizeCustomerInput(input)
  const errors = validateCustomer(data)
  if (Object.keys(errors).length > 0) throw fail('invalid-argument', { fields: errors })

  const customerRef = doc(db, 'customers', customerId)

  // The vehicles query must run outside the transaction: transaction.get()
  // accepts only document references, not queries. Fetching here also means we
  // can update customerName on each vehicle when the name changes.
  const vehiclesSnap = await getDocs(
    query(collection(db, 'vehicles'), where('customerId', '==', customerId)),
  )
  const vehicleRefs = vehiclesSnap.docs.map((d) => d.ref)
  const jobCardsSnap = await getDocs(
    query(collection(db, 'jobCards'), where('customerId', '==', customerId)),
  )
  const jobCardRefs = jobCardsSnap.docs.map((d) => d.ref)

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(customerRef)
    if (!snap.exists()) throw fail('not-found')
    const current = snap.data() || {}
    const mobileChanged = current.mobile !== data.mobile
    const nameChanged = current.name !== data.name

    const oldLookupRef = mobileChanged && current.mobile
      ? doc(db, 'lookups', customerLookupId(current.mobile))
      : null
    const newLookupRef = mobileChanged
      ? doc(db, 'lookups', customerLookupId(data.mobile))
      : null

    const oldLookupSnap = oldLookupRef ? await transaction.get(oldLookupRef) : null
    const newLookupSnap = newLookupRef ? await transaction.get(newLookupRef) : null

    if (newLookupSnap?.exists()) {
      const lookup = newLookupSnap.data()
      if (lookup?.active === true && lookup.refId && lookup.refId !== customerId) {
        throw fail('duplicate-mobile', { existingId: lookup.refId })
      }
    }

    if (oldLookupRef && oldLookupSnap?.exists()) {
      transaction.set(oldLookupRef, {
        kind: 'mobile',
        value: current.mobile,
        refId: customerId,
        active: false,
        updatedAt: serverTimestamp(),
        updatedBy: userEmail,
      })
    }
    if (newLookupRef) {
      transaction.set(newLookupRef, {
        kind: 'mobile',
        value: data.mobile,
        refId: customerId,
        active: true,
        updatedAt: serverTimestamp(),
        updatedBy: userEmail,
      })
    }
    transaction.update(customerRef, {
      ...data,
      updatedAt: serverTimestamp(),
      updatedBy: userEmail,
    })
    if (nameChanged) {
      for (const ref of vehicleRefs) {
        transaction.update(ref, {
          customerName: data.name,
          updatedAt: serverTimestamp(),
          updatedBy: userEmail,
        })
      }
      for (const ref of jobCardRefs) {
        transaction.update(ref, {
          customerName: data.name,
          customerNameLower: normalizeNameLower(data.name),
          updatedAt: serverTimestamp(),
          updatedBy: userEmail,
        })
      }
    }
  })

  return { id: customerId, ...data }
}

export async function getCustomer(customerId) {
  if (!db || !customerId) return null
  const snap = await getDoc(doc(db, 'customers', customerId))
  return snap.exists() ? toRecord(snap) : null
}

// Newest customers first, one page at a time.
export async function listCustomers({ pageSize = 20, cursor = null } = {}) {
  const base = query(customersCol(), orderBy('createdAt', 'desc'))
  const page = cursor
    ? query(base, startAfter(cursor), limit(pageSize))
    : query(base, limit(pageSize))
  const snap = await getDocs(page)
  return {
    items: snap.docs.map(toRecord),
    cursor: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null,
  }
}

// Prefix search by name or mobile number. At most 20 results are read.
export async function searchCustomers(term, { pageSize = 20 } = {}) {
  const parsed = parseCustomerSearch(term)
  if (!parsed) return []
  try {
    const q = query(
      customersCol(),
      where(parsed.field, '>=', parsed.value),
      where(parsed.field, '<=', prefixEnd(parsed.value)),
      orderBy(parsed.field),
      limit(pageSize),
    )
    const snap = await getDocs(q)
    return snap.docs.map(toRecord)
  } catch {
    return []
  }
}

// One page of customers for Dashboard search, with a cursor for Load more.
// At most pageSize (20) records are read.
export async function searchCustomersPage(term, { pageSize = 20, cursor = null } = {}) {
  if (!db) return { items: [], cursor: null }
  const parsed = parseCustomerSearch(term)
  if (!parsed) return { items: [], cursor: null }
  const base = query(
    customersCol(),
    where(parsed.field, '>=', parsed.value),
    where(parsed.field, '<=', prefixEnd(parsed.value)),
    orderBy(parsed.field),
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

// One-time reads for the customer page: details, vehicles, job cards,
// estimates, invoices, payments and the outstanding balance.
export async function getCustomerOverview(customerId) {
  if (!db || !customerId) throw fail('invalid-argument')
  const byCustomer = (name) =>
    query(collection(db, name), where('customerId', '==', customerId), limit(20))

  const [customerSnap, vehicles, jobCards, estimates, invoices, payments] = await Promise.all([
    getDoc(doc(db, 'customers', customerId)),
    getDocs(byCustomer('vehicles')),
    getDocs(byCustomer('jobCards')),
    getDocs(byCustomer('estimates')),
    getDocs(byCustomer('invoices')),
    getDocs(byCustomer('payments')),
  ])

  if (!customerSnap.exists()) return null
  const list = (snap) => snap.docs.map(toRecord)
  const invoiceList = sortByDateDesc(list(invoices))

  return {
    customer: toRecord(customerSnap),
    vehicles: sortByDateDesc(list(vehicles)),
    jobCards: sortByDateDesc(list(jobCards)),
    estimates: sortByDateDesc(list(estimates)),
    invoices: invoiceList,
    payments: sortByDateDesc(list(payments)),
    outstanding: sumOutstanding(invoiceList),
  }
}
