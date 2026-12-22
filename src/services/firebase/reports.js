// Read-only Firestore queries for the Reports screen.
// Every report run reads only what it needs: three date-range queries (read in
// pages until the full period is covered), open invoices, the parts list and
// the customer list (for the GSTIN column in the Excel export).

import {
  collection,
  documentId,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
} from 'firebase/firestore'
import { db } from './firebase.js'

export const REPORT_PAGE_SIZE = 500
export const REPORT_ROW_LIMIT = 5000
export const OUTSTANDING_LIMIT = 100
export const PARTS_LIMIT = 1000
export const CUSTOMER_ROW_LIMIT = 5000

function toRecord(snapshot) {
  return { id: snapshot.id, ...snapshot.data() }
}

function fail(code) {
  const error = new Error(code)
  error.code = code
  return error
}

// Read the records of one collection dated inside the range, page by page,
// up to REPORT_ROW_LIMIT records. truncated is true only when more records
// exist after the limit.
export async function readDated(name, from, to) {
  const base = collection(db, name)
  const clauses = [where('date', '>=', from), where('date', '<=', to), orderBy('date')]
  const items = []
  let cursor = null
  while (items.length < REPORT_ROW_LIMIT) {
    const pageSize = Math.min(REPORT_PAGE_SIZE, REPORT_ROW_LIMIT - items.length)
    const pageClauses = cursor ? [...clauses, startAfter(cursor)] : [...clauses]
    const snap = await getDocs(query(base, ...pageClauses, limit(pageSize)))
    for (const docSnap of snap.docs) items.push(toRecord(docSnap))
    if (snap.docs.length < pageSize) return { items, truncated: false }
    cursor = snap.docs[snap.docs.length - 1]
  }
  const rest = await getDocs(query(base, ...clauses, startAfter(cursor), limit(1)))
  return { items, truncated: rest.docs.length > 0 }
}

// Read every customer (id, name, gstin) in pages, for the Excel GSTIN column.
export async function readCustomers() {
  const base = collection(db, 'customers')
  const items = []
  let cursor = null
  while (items.length < CUSTOMER_ROW_LIMIT) {
    const pageSize = Math.min(REPORT_PAGE_SIZE, CUSTOMER_ROW_LIMIT - items.length)
    const pageClauses = [orderBy(documentId())]
    if (cursor) pageClauses.push(startAfter(cursor))
    const snap = await getDocs(query(base, ...pageClauses, limit(pageSize)))
    for (const docSnap of snap.docs) {
      const data = docSnap.data() || {}
      items.push({ id: docSnap.id, name: data.name || '', gstin: data.gstin || '' })
    }
    if (snap.docs.length < pageSize) break
    cursor = snap.docs[snap.docs.length - 1]
  }
  return items
}

// One report run. Returns raw records; src/utils/reports.js builds the figures.
export async function loadReportData(from, to) {
  if (!db) throw fail('not-configured')
  const [invoices, payments, creditNotes, outstandingSnap, partsSnap, customers] = await Promise.all([
    readDated('invoices', from, to),
    readDated('payments', from, to),
    readDated('creditNotes', from, to),
    getDocs(
      query(
        collection(db, 'invoices'),
        where('balance', '>', 0),
        orderBy('balance', 'desc'),
        limit(OUTSTANDING_LIMIT),
      ),
    ),
    getDocs(query(collection(db, 'parts'), limit(PARTS_LIMIT))),
    readCustomers().catch(() => []),
  ])

  return {
    invoices: invoices.items,
    payments: payments.items,
    creditNotes: creditNotes.items,
    invoicesTruncated: invoices.truncated,
    paymentsTruncated: payments.truncated,
    creditNotesTruncated: creditNotes.truncated,
    outstanding: outstandingSnap.docs.map(toRecord),
    outstandingTruncated: outstandingSnap.docs.length >= OUTSTANDING_LIMIT,
    parts: partsSnap.docs.map(toRecord),
    partsTruncated: partsSnap.docs.length >= PARTS_LIMIT,
    customers,
  }
}
