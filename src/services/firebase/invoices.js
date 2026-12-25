// Firestore reads and online transactions for invoices, payments and credit notes.
// Invoices are finalized: they are never edited or deleted. Only the payment
// summary (paidAmount, balance, status) changes, inside a payment or credit
// note transaction. Numbers come from counters with the financial year.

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
import { normalizeSettings } from '../../utils/settings.js'
import { financialYearShort, normalizeName, normalizeNameLower, normalizeRegNo } from '../../utils/format.js'
import { findRecordsByVehicleTerm } from './vehicles.js'
import { prefixEnd } from '../../utils/customerVehicle.js'
import { buildDocumentNumber, nextSerialFromCounter } from '../../utils/settings.js'
import {
  computeInvoiceTotals,
  isNonGstAllowed,
  normalizeInvoiceInput,
  validateInvoice,
} from '../../utils/invoices.js'

function invoicesCol() {
  return collection(db, 'invoices')
}

function paymentsCol() {
  return collection(db, 'payments')
}

function creditNotesCol() {
  return collection(db, 'creditNotes')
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
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100
const today = () => new Date().toISOString().slice(0, 10)

export const PAYMENT_METHODS = ['cash', 'upi', 'card', 'bank', 'cheque', 'other']

function normalizePaymentInput(input) {
  const source = input || {}
  const amount = Number(source.amount)
  const method = String(source.method || '').trim()
  const date = String(source.date || '').trim() || today()
  const notes = String(source.notes || '').trim()
  return { amount, method, date, notes }
}

function validatePaymentInput(data, maxAmount) {
  const errors = {}
  if (!Number.isFinite(data.amount) || data.amount <= 0) errors.amount = 'invoices.payment.invalidAmount'
  else if (data.amount > maxAmount + 0.001) errors.amount = 'invoices.payment.invalidAmount'
  if (!PAYMENT_METHODS.includes(data.method)) errors.method = 'invoices.payment.invalidMethod'
  if (!data.date) errors.date = 'records.invalid.required'
  if (data.notes.length > 400) errors.notes = 'records.invalid.tooLong'
  return errors
}

function normalizeCreditNoteInput(input) {
  const source = input || {}
  const amount = Number(source.amount)
  const date = String(source.date || '').trim() || today()
  const reason = String(source.reason || '').trim()
  return { amount, date, reason }
}

function validateCreditNoteInput(data, maxAmount) {
  const errors = {}
  if (!Number.isFinite(data.amount) || data.amount <= 0) errors.amount = 'invoices.creditNote.invalidAmount'
  else if (data.amount > maxAmount + 0.001) errors.amount = 'invoices.creditNote.invalidAmount'
  if (!data.date) errors.date = 'records.invalid.required'
  if (data.reason.length > 400) errors.reason = 'records.invalid.tooLong'
  return errors
}

// Create a finalized invoice. Totals and the invoice number are computed here,
// together with the counter increase, in one transaction.
export async function createInvoice(input, userEmail, settings) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  const data = normalizeInvoiceInput(input)
  const normalizedSettings = settings || null
  const errors = validateInvoice(data, normalizedSettings)
  if (Object.keys(errors).length > 0) throw fail('invalid-argument', { fields: errors })

  const settingsRef = doc(db, 'settings', 'business')
  const customerRef = doc(db, 'customers', data.customerId)
  const vehicleRef = doc(db, 'vehicles', data.vehicleId)
  // The financial year comes from the invoice date, so a back-dated bill or a
  // boundary date goes into the correct yearly counter series.
  const fy = financialYearShort(data.date || today())
  const isNonGst = data.billType === 'non_gst'
  const counterRef = doc(db, 'counters', isNonGst ? `nonGstReceipt_${fy}` : `invoice_${fy}`)
  const invoiceRef = doc(invoicesCol())
  let invoiceNo = ''
  let customerName = data.customerName
  let customerGstin = data.customerGstin
  let vehicleRegNo = data.vehicleRegNo
  let taxTreatment = data.taxTreatment

  await runTransaction(db, async (transaction) => {
    // Reads first.
    const settingsSnap = await transaction.get(settingsRef)
    const customerSnap = await transaction.get(customerRef)
    const vehicleSnap = await transaction.get(vehicleRef)
    const counterSnap = await transaction.get(counterRef)

    if (!customerSnap.exists()) throw fail('not-found', { field: 'customer' })
    if (!vehicleSnap.exists()) throw fail('not-found', { field: 'vehicle' })
    const customer = customerSnap.data() || {}
    const vehicle = vehicleSnap.data() || {}
    if (vehicle.customerId && vehicle.customerId !== data.customerId) {
      throw fail('invalid-argument', { field: 'vehicle' })
    }
    customerName = customer.name || data.customerName
    customerGstin = String(customer.gstin || data.customerGstin || '').trim().toUpperCase()
    vehicleRegNo = vehicle.regNo || data.vehicleRegNo

    const resolvedSettings = normalizeSettings(settingsSnap.exists() ? settingsSnap.data() : normalizedSettings)
    // The live settings document is the authority for non-GST bills, so a
    // stale client setting can never bypass the non-GST option.
    if (isNonGst && !isNonGstAllowed(resolvedSettings)) {
      throw fail('invalid-argument', { fields: { billType: 'invoices.invalid.billType' } })
    }
    // A new, unused series starts at the saved starting number. A started
    // counter always goes up by one, so two devices never share a number.
    const series = isNonGst
      ? {
          prefix: resolvedSettings.numbering.nonGstPrefix,
          start: resolvedSettings.numbering.nonGstStart,
        }
      : {
          prefix: resolvedSettings.numbering.invoicePrefix,
          start: resolvedSettings.numbering.invoiceStart,
        }
    const nextSerial = nextSerialFromCounter(
      counterSnap.exists() ? counterSnap.data().value : 0,
      series.start,
    )
    if (taxTreatment !== 'igst' && taxTreatment !== 'cgst_sgst') {
      taxTreatment = resolvedSettings.tax.defaultTreatment === 'igst' ? 'igst' : 'cgst_sgst'
    }
    invoiceNo = buildDocumentNumber(
      series.prefix,
      fy,
      nextSerial,
      resolvedSettings.numbering.digits,
    )

    const withNames = { ...data, customerName, customerNameLower: normalizeNameLower(customerName), vehicleRegNo }
    const totals = computeInvoiceTotals(withNames, resolvedSettings)
    const settingsVersionId = String(resolvedSettings.logoVersionId || '').trim()

    // Writes after.
    transaction.set(invoiceRef, {
      invoiceNo,
      customerId: data.customerId,
      customerName,
      customerNameLower: normalizeNameLower(customerName),
      customerGstin,
      vehicleId: data.vehicleId,
      vehicleRegNo,
      date: data.date || today(),
      odometer: data.odometer,
      jobCardNo: data.jobCardNo,
      mechanic: data.mechanic,
      nextService: data.nextService,
      items: totals.items,
      subtotal: totals.subtotal,
      gstByRate: totals.gstByRate,
      totalGst: totals.totalGst,
      discount: totals.discount,
      roundOff: totals.roundOff,
      grandTotal: totals.grandTotal,
      sparesSubtotal: totals.sparesSubtotal,
      labourSubtotal: totals.labourSubtotal,
      machineriesSubtotal: totals.machineriesSubtotal,
      tinkeringSubtotal: totals.tinkeringSubtotal,
      paintingSubtotal: totals.paintingSubtotal,
      terms: data.terms,
      taxTreatment,
      billType: data.billType === 'non_gst' ? 'non_gst' : 'gst',
      status: 'unpaid',
      paidAmount: 0,
      balance: totals.grandTotal,
      version: 1,
      settingsVersionId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: userEmail,
      updatedBy: userEmail,
    })

    if (counterSnap.exists()) {
      transaction.update(counterRef, { value: nextSerial, updatedAt: serverTimestamp() })
    } else {
      transaction.set(counterRef, { value: nextSerial, updatedAt: serverTimestamp(), updatedBy: userEmail })
    }
  })

  return { id: invoiceRef.id, invoiceNo, ...data, customerName, vehicleRegNo, taxTreatment, billType: data.billType }
}

export async function getInvoice(invoiceId) {
  if (!db || !invoiceId) return null
  const snap = await getDoc(doc(db, 'invoices', invoiceId))
  return snap.exists() ? toRecord(snap) : null
}

export async function listInvoices({ pageSize = PAGE, cursor = null, status = null } = {}) {
  if (!db) return { items: [], cursor: null }
  let base
  if (status) {
    base = query(invoicesCol(), where('status', '==', status), orderBy('createdAt', 'desc'))
  } else {
    base = query(invoicesCol(), orderBy('createdAt', 'desc'))
  }
  const page = cursor ? query(base, startAfter(cursor), limit(pageSize)) : query(base, limit(pageSize))
  const snap = await getDocs(page)
  return {
    items: snap.docs.map(toRecord),
    cursor: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null,
  }
}

// Prefix search by invoice number, customer name or vehicle registration.
// Each query is limited to maxResults (20). No whole collection is loaded.
export async function searchInvoices(term, { maxResults = 20 } = {}) {
  if (!db) return []
  const text = normalizeName(term)
  if (!text) return []
  const invoiceNo = text.toUpperCase()
  const lower = normalizeNameLower(text)
  const reg = normalizeRegNo(text)
  const queries = []
  if (invoiceNo.length <= 40) queries.push({ field: 'invoiceNo', value: invoiceNo })
  if (lower.length <= 120) queries.push({ field: 'customerNameLower', value: lower })
  if (reg && reg.length <= 20 && /^[A-Z0-9]+$/.test(reg)) queries.push({ field: 'vehicleRegNo', value: reg })
  if (queries.length === 0) return []
  const [snaps, vehicleRecords] = await Promise.all([
    Promise.allSettled(
      queries.map(({ field, value }) =>
        getDocs(
          query(
            invoicesCol(),
            where(field, '>=', value),
            where(field, '<=', prefixEnd(value)),
            orderBy(field),
            limit(maxResults),
          ),
        ),
      ),
    ),
    // Full registration or its last 4 digits: find the vehicles first, then
    // their invoices. This works for old records that have no search tokens.
    findRecordsByVehicleTerm('invoices', text, { maxResults }).catch(() => []),
  ])
  const seen = new Set()
  const out = []
  for (const result of snaps) {
    if (result.status !== 'fulfilled') continue
    const snap = result.value
    for (const d of snap.docs) {
      if (seen.has(d.id)) continue
      seen.add(d.id)
      out.push(toRecord(d))
      if (out.length >= maxResults) return out
    }
  }
  for (const record of vehicleRecords) {
    if (seen.has(record.id)) continue
    seen.add(record.id)
    out.push(record)
    if (out.length >= maxResults) break
  }
  return out
}

// Record one payment against an invoice. Creates the payment with a receipt
// number and updates the invoice summary in the same transaction.
export async function recordPayment(invoiceId, input, userEmail) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  if (!invoiceId) throw fail('invalid-argument')
  const data = normalizePaymentInput(input)

  const invoiceRef = doc(db, 'invoices', invoiceId)
  const paymentRef = doc(paymentsCol())
  // The receipt series follows the payment date.
  const fy = financialYearShort(data.date || today())
  const counterRef = doc(db, 'counters', `receipt_${fy}`)
  let receiptNo = ''

  await runTransaction(db, async (transaction) => {
    // Reads first.
    const invoiceSnap = await transaction.get(invoiceRef)
    const counterSnap = await transaction.get(counterRef)
    if (!invoiceSnap.exists()) throw fail('not-found')
    const invoice = invoiceSnap.data() || {}
    const grandTotal = round2(invoice.grandTotal)
    const paidAmount = round2(invoice.paidAmount)
    const balance =
      invoice.balance !== null && invoice.balance !== undefined && invoice.balance !== ''
        ? round2(invoice.balance)
        : round2(Math.max(0, grandTotal - paidAmount))

    const errors = validatePaymentInput(data, balance)
    if (Object.keys(errors).length > 0) throw fail('invalid-argument', { fields: errors })
    if (balance <= 0) throw fail('already-settled')

    const amount = round2(data.amount)
    const nextPaid = round2(paidAmount + amount)
    const nextBalance = round2(Math.max(0, balance - amount))
    const status = nextBalance <= 0 ? 'paid' : nextPaid > 0 ? 'partial' : 'unpaid'

    const settingsRef = doc(db, 'settings', 'business')
    const settingsSnap = await transaction.get(settingsRef)
    const resolvedSettings = normalizeSettings(settingsSnap.exists() ? settingsSnap.data() : null)
    // A started counter always goes up by one. A new series uses its saved
    // starting number. Old issued numbers are never changed.
    const nextSerial = nextSerialFromCounter(
      counterSnap.exists() ? counterSnap.data().value : 0,
      resolvedSettings.numbering.receiptStart,
    )
    receiptNo = buildDocumentNumber(
      resolvedSettings.numbering.receiptPrefix,
      fy,
      nextSerial,
      resolvedSettings.numbering.digits,
    )

    // Writes after.
    transaction.set(paymentRef, {
      receiptNo,
      invoiceId,
      invoiceNo: invoice.invoiceNo || '',
      customerId: invoice.customerId || '',
      customerName: invoice.customerName || '',
      amount,
      paidAfter: nextPaid,
      balanceAfter: nextBalance,
      method: data.method,
      date: data.date,
      notes: data.notes,
      createdAt: serverTimestamp(),
      createdBy: userEmail,
    })

    transaction.update(invoiceRef, {
      paidAmount: nextPaid,
      balance: nextBalance,
      status,
      version: Number(invoice.version || 0) + 1,
      updatedAt: serverTimestamp(),
      updatedBy: userEmail,
    })

    if (counterSnap.exists()) {
      transaction.update(counterRef, { value: nextSerial, updatedAt: serverTimestamp() })
    } else {
      transaction.set(counterRef, { value: nextSerial, updatedAt: serverTimestamp(), updatedBy: userEmail })
    }
  })

  return { id: paymentRef.id, receiptNo }
}

export async function listPayments(invoiceId, { pageSize = PAGE, cursor = null } = {}) {
  if (!db || !invoiceId) return { items: [], cursor: null }
  const base = query(paymentsCol(), where('invoiceId', '==', invoiceId), orderBy('createdAt', 'desc'))
  const page = cursor ? query(base, startAfter(cursor), limit(pageSize)) : query(base, limit(pageSize))
  const snap = await getDocs(page)
  return {
    items: snap.docs.map(toRecord),
    cursor: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null,
  }
}

// Issue a credit note against an invoice. Reduces the balance and updates the
// invoice status in the same transaction.
export async function createCreditNote(invoiceId, input, userEmail) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  if (!invoiceId) throw fail('invalid-argument')
  const data = normalizeCreditNoteInput(input)

  const invoiceRef = doc(db, 'invoices', invoiceId)
  const creditNoteRef = doc(creditNotesCol())
  // The credit note series follows the credit note date.
  const fy = financialYearShort(data.date || today())
  const counterRef = doc(db, 'counters', `creditNote_${fy}`)
  let creditNoteNo = ''

  await runTransaction(db, async (transaction) => {
    // Reads first.
    const invoiceSnap = await transaction.get(invoiceRef)
    const counterSnap = await transaction.get(counterRef)
    const settingsRef = doc(db, 'settings', 'business')
    const settingsSnap = await transaction.get(settingsRef)
    if (!invoiceSnap.exists()) throw fail('not-found')
    const invoice = invoiceSnap.data() || {}
    const grandTotal = round2(invoice.grandTotal)
    const paidAmount = round2(invoice.paidAmount)
    const balance =
      invoice.balance !== null && invoice.balance !== undefined && invoice.balance !== ''
        ? round2(invoice.balance)
        : round2(Math.max(0, grandTotal - paidAmount))

    const errors = validateCreditNoteInput(data, balance)
    if (Object.keys(errors).length > 0) throw fail('invalid-argument', { fields: errors })
    if (balance <= 0) throw fail('already-settled')

    const amount = round2(data.amount)
    const nextBalance = round2(Math.max(0, balance - amount))
    const status = nextBalance <= 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid'

    const resolvedSettings = normalizeSettings(settingsSnap.exists() ? settingsSnap.data() : null)
    const nextSerial = nextSerialFromCounter(
      counterSnap.exists() ? counterSnap.data().value : 0,
      resolvedSettings.numbering.creditNoteStart,
    )
    creditNoteNo = buildDocumentNumber(
      resolvedSettings.numbering.creditNotePrefix,
      fy,
      nextSerial,
      resolvedSettings.numbering.digits,
    )

    // Writes after.
    transaction.set(creditNoteRef, {
      creditNoteNo,
      invoiceId,
      invoiceNo: invoice.invoiceNo || '',
      customerId: invoice.customerId || '',
      customerName: invoice.customerName || '',
      amount,
      date: data.date,
      reason: data.reason,
      createdAt: serverTimestamp(),
      createdBy: userEmail,
    })

    transaction.update(invoiceRef, {
      balance: nextBalance,
      status,
      version: Number(invoice.version || 0) + 1,
      updatedAt: serverTimestamp(),
      updatedBy: userEmail,
    })

    if (counterSnap.exists()) {
      transaction.update(counterRef, { value: nextSerial, updatedAt: serverTimestamp() })
    } else {
      transaction.set(counterRef, { value: nextSerial, updatedAt: serverTimestamp(), updatedBy: userEmail })
    }
  })

  return { id: creditNoteRef.id, creditNoteNo }
}

export async function listCreditNotes(invoiceId, { pageSize = PAGE, cursor = null } = {}) {
  if (!db || !invoiceId) return { items: [], cursor: null }
  const base = query(creditNotesCol(), where('invoiceId', '==', invoiceId), orderBy('createdAt', 'desc'))
  const page = cursor ? query(base, startAfter(cursor), limit(pageSize)) : query(base, limit(pageSize))
  const snap = await getDocs(page)
  return {
    items: snap.docs.map(toRecord),
    cursor: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null,
  }
}
