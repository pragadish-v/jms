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
import { businessDate, localDateString, normalizeName, normalizeNameLower, normalizeRegNo } from '../../utils/format.js'
import { findRecordsByVehicleTerm } from './vehicles.js'
import { prefixEnd } from '../../utils/customerVehicle.js'
import { counterDocumentId, documentNumbering } from '../../utils/settings.js'
import {
  ESTIMATE_STATUSES,
  computeEstimateTotals,
  normalizeEstimateInput,
  validateEstimate,
} from '../../utils/estimates.js'

function estimatesCol() {
  return collection(db, 'estimates')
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

const EDITABLE_FIELDS = [
  'estimateNo', 'documentType', 'customerId', 'customerName', 'customerNameLower',
  'vehicleId', 'vehicleRegNo', 'date', 'validTill', 'odometer', 'jobCardNo', 'mechanic', 'nextService', 'items',
  'subtotal', 'gstByRate', 'totalGst', 'discount', 'roundOff', 'grandTotal',
  'sparesSubtotal', 'labourSubtotal', 'machineriesSubtotal', 'tinkeringSubtotal', 'paintingSubtotal', 'terms', 'status',
]

export async function createEstimate(input, userEmail, settings) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  const data = normalizeEstimateInput(input)
  const errors = validateEstimate(data)
  if (Object.keys(errors).length > 0) throw fail('invalid-argument', { fields: errors })

  const settingsRef = doc(db, 'settings', 'business')
  const customerRef = doc(db, 'customers', data.customerId)
  const vehicleRef = doc(db, 'vehicles', data.vehicleId)
  // The financial year comes from the estimate/quotation date, not the clock.
  const docDate = data.date || localDateString()
  const estimateRef = doc(estimatesCol())
  let estimateNo = ''
  let customerName = data.customerName
  let vehicleRegNo = data.vehicleRegNo

  const normalizedSettings = settings || null

  await runTransaction(db, async (transaction) => {
    // Read live settings first because the quotation numbering choice decides
    // which counter this document uses.
    const settingsSnap = await transaction.get(settingsRef)
    const resolvedSettings = normalizeSettings(settingsSnap.exists() ? settingsSnap.data() : normalizedSettings)
    const counterRef = doc(
      db,
      'counters',
      counterDocumentId(data.documentType, resolvedSettings.numbering, docDate),
    )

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
    vehicleRegNo = vehicle.regNo || data.vehicleRegNo

    // A started counter always goes up by one. A new series uses its saved
    // starting number. Old issued numbers are never changed.
    const numbering = documentNumbering({
      kind: data.documentType,
      numbering: resolvedSettings.numbering,
      date: docDate,
      counterValue: counterSnap.exists() ? counterSnap.data().value : 0,
    })
    const nextSerial = numbering.serial
    estimateNo = numbering.number

    const withNames = { ...data, customerName, customerNameLower: normalizeName(customerName).toLowerCase(), vehicleRegNo }
    const totals = computeEstimateTotals(withNames, resolvedSettings)

    // validity days
    const validityDays = Number(resolvedSettings.policies && resolvedSettings.policies.estimateValidityDays) || 7
    const baseDate = data.date ? new Date(`${data.date}T00:00:00+05:30`) : new Date()
    // Default valid till is India local, so a day can be missed at UTC midnight.
    const validTill = data.validTill || businessDate(new Date(baseDate.getTime() + validityDays * 24 * 60 * 60 * 1000))

    transaction.set(estimateRef, {
      estimateNo,
      documentType: data.documentType,
      customerId: data.customerId,
      customerName,
      customerNameLower: normalizeName(customerName).toLowerCase(),
      vehicleId: data.vehicleId,
      vehicleRegNo,
      date: docDate,
      validTill,
      odometer: data.odometer,
      jobCardNo: data.jobCardNo,
      mechanic: data.mechanic,
      nextService: data.nextService,
      ...totals,
      terms: data.terms,
      status: data.status,
      version: 1,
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

  return { id: estimateRef.id, estimateNo, ...data, customerName, vehicleRegNo }
}

export async function updateEstimate(estimateId, patch, userEmail, expectedVersion, settings) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  if (!estimateId) throw fail('invalid-argument')

  const estimateRef = doc(db, 'estimates', estimateId)
  let saved = null

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(estimateRef)
    if (!snap.exists()) throw fail('not-found')
    const current = snap.data() || {}
    if (expectedVersion !== undefined && expectedVersion !== null && Number(current.version) !== Number(expectedVersion)) {
      throw fail('conflict')
    }

    // The document type is fixed at creation so an issued number never moves
    // between the estimate and quotation series.
    const merged = { ...current, ...(patch || {}), documentType: current.documentType || 'estimate' }
    const data = normalizeEstimateInput(merged)
    const errors = validateEstimate(data)
    if (Object.keys(errors).length > 0) throw fail('invalid-argument', { fields: errors })

    const customerRef = doc(db, 'customers', data.customerId)
    const vehicleRef = doc(db, 'vehicles', data.vehicleId)
    const customerSnap = await transaction.get(customerRef)
    const vehicleSnap = await transaction.get(vehicleRef)
    if (!customerSnap.exists()) throw fail('not-found', { field: 'customer' })
    if (!vehicleSnap.exists()) throw fail('not-found', { field: 'vehicle' })
    const customer = customerSnap.data() || {}
    const vehicle = vehicleSnap.data() || {}
    if (vehicle.customerId && vehicle.customerId !== data.customerId) {
      throw fail('invalid-argument', { field: 'vehicle' })
    }
    const customerName = customer.name || data.customerName
    const vehicleRegNo = vehicle.regNo || data.vehicleRegNo

    const settingsRef = doc(db, 'settings', 'business')
    const settingsSnap = await transaction.get(settingsRef)
    const resolvedSettings = normalizeSettings(settingsSnap.exists() ? settingsSnap.data() : (settings || null))
    const withNames = { ...data, customerName, customerNameLower: normalizeName(customerName).toLowerCase(), vehicleRegNo }
    const totals = computeEstimateTotals(withNames, resolvedSettings)

    const validityDays = Number(resolvedSettings.policies && resolvedSettings.policies.estimateValidityDays) || 7
    const baseDate = data.date ? new Date(`${data.date}T00:00:00+05:30`) : new Date()
    // Default valid till is India local, so a day can be missed at UTC midnight.
    const validTill = data.validTill || businessDate(new Date(baseDate.getTime() + validityDays * 24 * 60 * 60 * 1000))

    const update = {
      estimateNo: current.estimateNo || data.estimateNo || '',
      documentType: current.documentType || 'estimate',
      customerId: data.customerId,
      customerName,
      customerNameLower: normalizeName(customerName).toLowerCase(),
      vehicleId: data.vehicleId,
      vehicleRegNo,
      date: data.date || current.date,
      validTill,
      odometer: data.odometer,
      jobCardNo: data.jobCardNo,
      mechanic: data.mechanic,
      nextService: data.nextService,
      ...totals,
      terms: data.terms,
      status: data.status,
      version: Number(current.version || 0) + 1,
      updatedAt: serverTimestamp(),
      updatedBy: userEmail,
    }
    transaction.update(estimateRef, update)
    saved = { id: estimateId, ...current, ...update, ...data, customerName, vehicleRegNo }
  })

  return saved
}

export async function getEstimate(estimateId) {
  if (!db || !estimateId) return null
  const snap = await getDoc(doc(db, 'estimates', estimateId))
  return snap.exists() ? toRecord(snap) : null
}

export async function listEstimates({ pageSize = 20, cursor = null, status = null } = {}) {
  if (!db) return { items: [], cursor: null }
  let base
  if (status) {
    base = query(estimatesCol(), where('status', '==', status), orderBy('createdAt', 'desc'))
  } else {
    base = query(estimatesCol(), orderBy('createdAt', 'desc'))
  }
  const page = cursor ? query(base, startAfter(cursor), limit(pageSize)) : query(base, limit(pageSize))
  const snap = await getDocs(page)
  return {
    items: snap.docs.map(toRecord),
    cursor: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null,
  }
}

// Prefix search by estimate number, customer name or vehicle registration.
// Each query is limited to maxResults (20). No whole collection is loaded.
export async function searchEstimates(term, { maxResults = 20 } = {}) {
  if (!db) return []
  const text = normalizeName(term)
  if (!text) return []
  const estimateNo = text.toUpperCase()
  const lower = normalizeNameLower(text)
  const reg = normalizeRegNo(text)
  const queries = []
  if (estimateNo.length <= 40) queries.push({ field: 'estimateNo', value: estimateNo })
  if (lower.length <= 120) queries.push({ field: 'customerNameLower', value: lower })
  if (reg && reg.length <= 20 && /^[A-Z0-9]+$/.test(reg)) queries.push({ field: 'vehicleRegNo', value: reg })
  if (queries.length === 0) return []
  const [snaps, vehicleRecords] = await Promise.all([
    Promise.allSettled(
      queries.map(({ field, value }) =>
        getDocs(
          query(
            estimatesCol(),
            where(field, '>=', value),
            where(field, '<=', prefixEnd(value)),
            orderBy(field),
            limit(maxResults),
          ),
        ),
      ),
    ),
    // Full registration or its last 4 digits: find the vehicles first, then
    // their estimates. This works for old records that have no search tokens.
    findRecordsByVehicleTerm('estimates', text, { maxResults }).catch(() => []),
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
