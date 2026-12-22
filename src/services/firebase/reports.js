// Read-only Firestore queries for the Reports screen.
// Every report run reads only what it needs: three date-range queries, open
// invoices and the parts list, each with a hard row limit.

import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore'
import { db } from './firebase.js'

export const REPORT_ROW_LIMIT = 1000
export const OUTSTANDING_LIMIT = 100
export const PARTS_LIMIT = 1000

function toRecord(snapshot) {
  return { id: snapshot.id, ...snapshot.data() }
}

function fail(code) {
  const error = new Error(code)
  error.code = code
  return error
}

// Read the records of one collection dated inside the range, with a limit.
export async function readDated(name, from, to) {
  const base = collection(db, name)
  const snap = await getDocs(
    query(
      base,
      where('date', '>=', from),
      where('date', '<=', to),
      orderBy('date'),
      limit(REPORT_ROW_LIMIT),
    ),
  )
  return {
    items: snap.docs.map(toRecord),
    truncated: snap.docs.length >= REPORT_ROW_LIMIT,
  }
}

// One report run. Returns raw records; src/utils/reports.js builds the figures.
export async function loadReportData(from, to) {
  if (!db) throw fail('not-configured')
  const [invoices, payments, creditNotes, outstandingSnap, partsSnap] = await Promise.all([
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
  }
}
