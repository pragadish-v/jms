// Read-only Firestore queries for the Dashboard screen.
// Uses the same queries and limits as the Reports screen, so both screens
// show the same totals for the same records.

import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore'
import { db } from './firebase.js'
import { OUTSTANDING_LIMIT, PARTS_LIMIT, readDated } from './reports.js'
import { listInvoices } from './invoices.js'

function toRecord(snapshot) {
  return { id: snapshot.id, ...snapshot.data() }
}

function fail(code) {
  const error = new Error(code)
  error.code = code
  return error
}

// One dashboard load for the given month range (from, to as YYYY-MM-DD).
// Returns raw records; src/utils/dashboard.js builds the figures.
export async function loadDashboardData(from, to) {
  if (!db) throw fail('not-configured')
  const [invoices, payments, creditNotes, outstandingSnap, partsSnap, recent] = await Promise.all([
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
    listInvoices({ pageSize: 5 }),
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
    recentInvoices: recent.items,
  }
}
