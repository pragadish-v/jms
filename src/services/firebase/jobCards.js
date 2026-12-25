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
import { financialYearShort, normalizeName, normalizeRegNo } from '../../utils/format.js'
import { findRecordsByVehicleTerm } from './vehicles.js'
import { buildDocumentNumber, nextSerialFromCounter } from '../../utils/settings.js'
import {
  JOB_CARD_STATUSES,
  normalizeJobCardInput,
  validateJobCard,
} from '../../utils/jobCards.js'

function jobCardsCol() {
  return collection(db, 'jobCards')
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
  'customerId',
  'customerName',
  'customerNameLower',
  'vehicleId',
  'vehicleRegNo',
  'complaint',
  'odometer',
  'fuelLevel',
  'status',
  'inspectionNotes',
  'serviceNotes',
]

export async function createJobCard(input, userEmail) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  const data = normalizeJobCardInput(input)
  const errors = validateJobCard(data)
  if (Object.keys(errors).length > 0) throw fail('invalid-argument', { fields: errors })

  const settingsRef = doc(db, 'settings', 'business')
  const customerRef = doc(db, 'customers', data.customerId)
  const vehicleRef = doc(db, 'vehicles', data.vehicleId)
  // A job card has no separate document date. Its number is issued on the day
  // it is created, so the current date picks the yearly counter series.
  const fy = financialYearShort()
  const counterRef = doc(db, 'counters', `jobCard_${fy}`)
  const jobCardRef = doc(jobCardsCol())
  let jobCardNo = ''
  let customerName = data.customerName
  let vehicleRegNo = data.vehicleRegNo
  let customerPhone = ''
  let vehicleMake = ''
  let vehicleModel = ''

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
    vehicleRegNo = vehicle.regNo || data.vehicleRegNo
    customerPhone = customer.mobile || ''
    vehicleMake = vehicle.make || ''
    vehicleModel = vehicle.model || ''

    const settings = normalizeSettings(settingsSnap.exists() ? settingsSnap.data() : null)
    // A started counter always goes up by one. A new series uses its saved
    // starting number. Old issued numbers are never changed.
    const nextSerial = nextSerialFromCounter(
      counterSnap.exists() ? counterSnap.data().value : 0,
      settings.numbering.jobCardStart,
    )
    jobCardNo = buildDocumentNumber(
      settings.numbering.jobCardPrefix,
      fy,
      nextSerial,
      settings.numbering.digits,
    )

    // Writes after.
    transaction.set(jobCardRef, {
      ...data,
      customerName,
      customerNameLower: normalizeName(customerName).toLowerCase(),
      customerPhone,
      vehicleRegNo,
      vehicleMake,
      vehicleModel,
      jobCardNo,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: userEmail,
      updatedBy: userEmail,
    })

    if (counterSnap.exists()) {
      transaction.update(counterRef, {
        value: nextSerial,
        updatedAt: serverTimestamp(),
      })
    } else {
      transaction.set(counterRef, {
        value: nextSerial,
        updatedAt: serverTimestamp(),
        updatedBy: userEmail,
      })
    }
  })

  return { id: jobCardRef.id, jobCardNo, ...data, customerName, customerPhone, vehicleRegNo, vehicleMake, vehicleModel }
}

export async function updateJobCard(jobCardId, patch, userEmail) {
  if (!db) throw fail('not-configured')
  if (!userEmail) throw fail('not-signed-in')
  if (!jobCardId) throw fail('invalid-argument')

  const jobCardRef = doc(db, 'jobCards', jobCardId)
  let saved = null

  await runTransaction(db, async (transaction) => {
    // Reads first.
    const snap = await transaction.get(jobCardRef)
    if (!snap.exists()) throw fail('not-found')
    const current = snap.data() || {}
    const merged = { ...current, ...(patch || {}) }
    const data = normalizeJobCardInput(merged)
    const errors = validateJobCard(data)
    if (Object.keys(errors).length > 0) throw fail('invalid-argument', { fields: errors })

    const customerChanged = current.customerId !== data.customerId
    const vehicleChanged = current.vehicleId !== data.vehicleId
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
    const customerPhone = customer.mobile || ''
    const vehicleMake = vehicle.make || ''
    const vehicleModel = vehicle.model || ''

    // Writes after.
    // Write the full record so strict rules are satisfied even for a status change.
    const update = {
      jobCardNo: current.jobCardNo || data.jobCardNo || '',
      customerId: data.customerId,
      customerName,
      customerNameLower: normalizeName(customerName).toLowerCase(),
      customerPhone,
      vehicleId: data.vehicleId,
      vehicleRegNo,
      vehicleMake,
      vehicleModel,
      complaint: data.complaint,
      odometer: data.odometer,
      fuelLevel: data.fuelLevel,
      status: data.status,
      inspectionNotes: data.inspectionNotes,
      serviceNotes: data.serviceNotes,
      updatedAt: serverTimestamp(),
      updatedBy: userEmail,
    }
    transaction.update(jobCardRef, update)
    saved = {
      id: jobCardId,
      jobCardNo: current.jobCardNo || '',
      ...current,
      ...update,
      ...data,
      customerName,
      vehicleRegNo,
    }
  })

  return saved
}

export async function getJobCard(jobCardId) {
  if (!db || !jobCardId) return null
  const snap = await getDoc(doc(db, 'jobCards', jobCardId))
  return snap.exists() ? toRecord(snap) : null
}

export async function listJobCards({ pageSize = 20, cursor = null, status = null } = {}) {
  if (!db) return { items: [], cursor: null }
  let base
  if (status) {
    base = query(jobCardsCol(), where('status', '==', status), orderBy('createdAt', 'desc'))
  } else {
    base = query(jobCardsCol(), orderBy('createdAt', 'desc'))
  }
  const page = cursor ? query(base, startAfter(cursor), limit(pageSize)) : query(base, limit(pageSize))
  const snap = await getDocs(page)
  return {
    items: snap.docs.map(toRecord),
    cursor: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null,
  }
}

export async function searchJobCards(term, { maxResults = 20 } = {}) {
  if (!db) return []
  const text = normalizeName(term)
  if (!text) return []
  const reg = normalizeRegNo(text)
  const lower = normalizeName(text).toLowerCase()
  const queries = []
  queries.push({ field: 'jobCardNo', value: text.toUpperCase() })
  queries.push({ field: 'customerNameLower', value: lower })
  if (reg && /^[A-Z0-9]+$/.test(reg)) queries.push({ field: 'vehicleRegNo', value: reg })
  const [snaps, vehicleRecords] = await Promise.all([
    Promise.allSettled(
      queries.map(({ field, value }) =>
        getDocs(query(jobCardsCol(), where(field, '>=', value), where(field, '<=', `${value}\uf8ff`), orderBy(field), limit(maxResults))),
      ),
    ),
    // Full registration or its last 4 digits: find the vehicles first, then
    // their job cards. This works for old records that have no search tokens.
    findRecordsByVehicleTerm('jobCards', text, { maxResults }).catch(() => []),
  ])
  const seen = new Set()
  const out = []
  for (const result of snaps) {
    if (result.status !== 'fulfilled') continue
    const snap = result.value
    for (const jobDoc of snap.docs) {
      if (seen.has(jobDoc.id)) continue
      seen.add(jobDoc.id)
      out.push(toRecord(jobDoc))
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
