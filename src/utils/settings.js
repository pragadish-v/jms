// Settings helpers: merge saved data with defaults, validate each form, and
// build document numbers and WhatsApp messages. Pure functions, unit-tested.

import {
  DOCUMENT_TYPES,
  PLACEHOLDER_KEYS,
  NUMBERING_PREFIX_FIELDS,
  QUOTATION_NUMBERING_MODES,
  QR_KEYS,
  SECTION_KEYS,
  SERVICE_CATEGORIES,
  TAX_TREATMENTS,
  WHATSAPP_KEYS,
  createDefaultSettings,
  defaultDocuments,
} from '../config/businessDefaults.js'
import { isLegacyDefaultLogo } from '../config/defaultLogo.js'
import { financialYearShort, financialYearShortFromDateKey, normalizeMobile } from './format.js'
import {
  cloneDefaultCatalog,
  cloneDefaultPackages,
  normalizeCatalogEntries,
  normalizePackages,
  normalizeCatalogText,
} from './serviceCatalog.js'
import { CATALOG_GROUP_IDS } from '../config/serviceCatalog.js'

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/

// Indian state codes used in GSTIN (first two digits).
const GST_STATE_CODES = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
  '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
  '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '28': 'Andhra Pradesh (old)',
  '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
  '34': 'Puducherry', '35': 'Andaman & Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh',
  '38': 'Ladakh',
}

export function gstinStateCode(gstin) {
  const value = String(gstin || '').trim().toUpperCase()
  if (value.length < 2) return ''
  return value.slice(0, 2)
}

export function gstinStateName(gstin) {
  return GST_STATE_CODES[gstinStateCode(gstin)] || ''
}
const UPI_RE = /^[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PREFIX_RE = /^[A-Z0-9]{1,6}$/
const HSN_RE = /^[0-9]{4}$|^[0-9]{6}$|^[0-9]{8}$/
const SAC_RE = /^[0-9]{6}$/

const str = (value) => (typeof value === 'string' ? value : value == null ? '' : String(value))

function normalizeRate(rate, index) {
  return {
    id: str(rate && rate.id) || `rate_${index}`,
    label: str(rate && rate.label),
    percent: Number(rate && rate.percent),
  }
}

function normalizeDocuments(saved) {
  const base = defaultDocuments()
  const out = {}
  for (const type of DOCUMENT_TYPES) {
    const src = saved && typeof saved === 'object' ? saved[type] : null
    const doc = { qr: {}, sections: {} }
    for (const key of QR_KEYS) {
      doc.qr[key] = src && src.qr && typeof src.qr[key] === 'boolean' ? src.qr[key] : base[type].qr[key]
    }
    for (const key of SECTION_KEYS) {
      doc.sections[key] =
        src && src.sections && typeof src.sections[key] === 'boolean'
          ? src.sections[key]
          : base[type].sections[key]
    }
    out[type] = doc
  }
  return out
}

function normalizeService(saved, index) {
  const category = SERVICE_CATEGORIES.includes(saved && saved.category) ? saved.category : 'labour'
  return {
    id: str(saved && saved.id) || `service_${index}`,
    name: str(saved && saved.name),
    category,
    serviceGroup: str(saved && saved.serviceGroup),
    defaultPrice: Number(saved && saved.defaultPrice) || 0,
    taxPercent: Number.isFinite(Number(saved && saved.taxPercent)) ? Number(saved.taxPercent) : 0,
    active: !(saved && saved.active === false),
  }
}

// Merge stored Firestore data with defaults so older or partial documents stay safe.
export function normalizeSettings(stored) {
  const base = createDefaultSettings()
  if (!stored || typeof stored !== 'object') return base
  const src = stored
  const storedRates = src.tax && Array.isArray(src.tax.rates) ? src.tax.rates : null
  const rawStoredTax = src.tax && typeof src.tax === 'object' ? src.tax : {}
  // Drop the obsolete CA confirmation fields so they are not carried forward.
  const { caStatus, caConfirmedOn, caNotes, ...storedTax } = rawStoredTax
  const storedLogo = typeof src.logo === 'string' ? src.logo : base.logo
  return {
    ...base,
    profile: { ...base.profile, ...(src.profile && typeof src.profile === 'object' ? src.profile : {}) },
    logo: isLegacyDefaultLogo(storedLogo) ? base.logo : storedLogo,
    logoVersionId: str(src.logoVersionId),
    payment: { ...base.payment, ...(src.payment && typeof src.payment === 'object' ? src.payment : {}) },
    links: { ...base.links, ...(src.links && typeof src.links === 'object' ? src.links : {}) },
    tax: {
      ...base.tax,
      ...storedTax,
      rates:
        storedRates && storedRates.length > 0
          ? storedRates.map(normalizeRate)
          : base.tax.rates.map((rate) => ({ ...rate })),
      defaultTreatment: TAX_TREATMENTS.includes(storedTax.defaultTreatment)
        ? storedTax.defaultTreatment
        : base.tax.defaultTreatment,
      nonGstReceiptEnabled: storedTax.nonGstReceiptEnabled === true,
      showCreditNotesSeparately:
        typeof storedTax.showCreditNotesSeparately === 'boolean'
          ? storedTax.showCreditNotesSeparately
          : base.tax.showCreditNotesSeparately,
    },
    numbering: {
      ...base.numbering,
      ...(src.numbering && typeof src.numbering === 'object' ? src.numbering : {}),
      quotationMode: QUOTATION_NUMBERING_MODES.includes(src.numbering && src.numbering.quotationMode)
        ? src.numbering.quotationMode
        : base.numbering.quotationMode,
    },
    policies: {
      ...base.policies,
      ...(src.policies && typeof src.policies === 'object' ? src.policies : {}),
    },
    services: Array.isArray(src.services) ? src.services.map(normalizeService) : [],
    serviceCatalog: normalizeCatalogEntries(src.serviceCatalog),
    servicePackages: normalizePackages(src.servicePackages),
    whatsapp: {
      ...base.whatsapp,
      ...(src.whatsapp && typeof src.whatsapp === 'object' ? src.whatsapp : {}),
    },
    documents: normalizeDocuments(src.documents),
  }
}

// ---------- Validation (returns { field: i18nKey }; empty object means valid) ----------

export function validateProfile(profile) {
  const errors = {}
  const p = profile || {}
  if (!str(p.businessName).trim()) errors.businessName = 'settings.invalid.required'
  const phone = normalizeMobile(str(p.phone))
  if (!str(p.phone).trim()) errors.phone = 'settings.invalid.required'
  else if (phone.length !== 10) errors.phone = 'settings.invalid.phone'
  const email = str(p.email).trim()
  if (email && !EMAIL_RE.test(email)) errors.email = 'settings.invalid.email'
  const gstin = str(p.gstin).trim().toUpperCase()
  if (gstin && !GSTIN_RE.test(gstin)) errors.gstin = 'settings.invalid.gstin'
  if (!str(p.address).trim()) errors.address = 'settings.invalid.required'
  return errors
}

export function validatePayment(payment) {
  const errors = {}
  const p = payment || {}
  const upiId = str(p.upiId).trim()
  const payeeName = str(p.payeeName).trim()
  if (upiId && !UPI_RE.test(upiId)) errors.upiId = 'settings.invalid.upi'
  if (upiId && !payeeName) errors.payeeName = 'settings.invalid.required'
  if (payeeName && !upiId) errors.upiId = 'settings.invalid.required'
  return errors
}

export function isHttpsUrl(value) {
  const text = str(value).trim()
  if (!text) return false
  try {
    const url = new URL(text)
    return url.protocol === 'https:' && Boolean(url.hostname)
  } catch {
    return false
  }
}

export function validateLinks(links) {
  const errors = {}
  const l = links || {}
  const reviewUrl = str(l.reviewUrl).trim()
  const mapsUrl = str(l.mapsUrl).trim()
  if (reviewUrl && !isHttpsUrl(reviewUrl)) errors.reviewUrl = 'settings.invalid.httpsUrl'
  if (mapsUrl && !isHttpsUrl(mapsUrl)) errors.mapsUrl = 'settings.invalid.httpsUrl'
  return errors
}

export function validateTax(tax) {
  const errors = {}
  const t = tax || {}
  const rates = Array.isArray(t.rates) ? t.rates : []
  if (rates.length === 0) {
    errors['tax.rates'] = 'settings.invalid.rates'
  } else {
    const badRate = rates.some((rate) => {
      const percent = Number(rate && rate.percent)
      return !str(rate && rate.label).trim() || !Number.isFinite(percent) || percent < 0 || percent > 100
    })
    if (badRate) errors['tax.rates'] = 'settings.invalid.ratePercent'
    if (!rates.some((rate) => rate && rate.id === t.defaultRateId)) {
      errors['tax.defaultRate'] = 'settings.invalid.defaultRate'
    }
  }
  if (!TAX_TREATMENTS.includes(t.defaultTreatment)) {
    errors['tax.defaultTreatment'] = 'settings.invalid.treatment'
  }
  if (str(t.cancellationInstructions).trim().length > 4000) {
    errors['tax.cancellationInstructions'] = 'records.invalid.tooLong'
  }
  const hsn = str(t.hsnGoods).trim()
  if (hsn && !HSN_RE.test(hsn)) errors['tax.hsnGoods'] = 'settings.invalid.hsn'
  const sac = str(t.sacServices).trim()
  if (sac && !SAC_RE.test(sac)) errors['tax.sacServices'] = 'settings.invalid.sac'
  return errors
}

export function validateNumbering(numbering, tax) {
  const errors = {}
  const n = numbering || {}
  const nonGstEnabled = Boolean(tax && tax.nonGstReceiptEnabled)
  const prefixFields = nonGstEnabled ? [...NUMBERING_PREFIX_FIELDS, 'nonGstPrefix'] : NUMBERING_PREFIX_FIELDS
  for (const field of prefixFields) {
    if (!PREFIX_RE.test(str(n[field]).trim().toUpperCase())) {
      errors[`numbering.${field}`] = 'settings.invalid.prefix'
    }
  }
  const quotationMode = n.quotationMode === undefined ? 'shared' : n.quotationMode
  if (!QUOTATION_NUMBERING_MODES.includes(quotationMode)) {
    errors['numbering.quotationMode'] = 'settings.invalid.quotationMode'
  }
  const digits = Number(n.digits)
  if (!Number.isInteger(digits) || digits < 3 || digits > 6) {
    errors['numbering.digits'] = 'settings.invalid.digits'
  }
  const startFields = ['invoiceStart', 'estimateStart', 'creditNoteStart', 'receiptStart', 'jobCardStart']
  if (quotationMode === 'separate') startFields.push('quotationStart')
  if (nonGstEnabled) startFields.push('nonGstStart')
  for (const field of startFields) {
    const value = Number(n[field])
    if (!Number.isInteger(value) || value < 1 || value > 999999999) {
      errors[`numbering.${field}`] = 'settings.invalid.startNumber'
    }
  }
  return errors
}

export function validateServices(services) {
  const errors = {}
  const list = Array.isArray(services) ? services : []
  const seen = new Map()
  list.forEach((service, index) => {
    if (!str(service && service.name).trim()) errors[`${index}.name`] = 'settings.invalid.required'
    else if (str(service.name).trim().length > 80) errors[`${index}.name`] = 'settings.invalid.tooLong'
    if (!SERVICE_CATEGORIES.includes(service && service.category)) {
      errors[`${index}.category`] = 'settings.invalid.required'
    }
    const price = service && service.defaultPrice
    if (price === '' || price === null || price === undefined) {
      errors[`${index}.defaultPrice`] = 'settings.invalid.required'
    } else if (!Number.isFinite(Number(price)) || Number(price) < 0) {
      errors[`${index}.defaultPrice`] = 'settings.invalid.price'
    }
    const tax = Number(service && service.taxPercent)
    if (!Number.isFinite(tax) || tax < 0 || tax > 100) {
      errors[`${index}.taxPercent`] = 'settings.invalid.ratePercent'
    }
    const key = normalizeCatalogText(service && service.name)
    if (key) {
      if (seen.has(key)) errors[`${index}.name`] = 'settings.invalid.duplicate'
      else seen.set(key, index)
    }
  })
  return errors
}

export function validateServiceCatalog(entries) {
  const errors = {}
  const list = Array.isArray(entries) ? entries : []
  const seen = new Map()
  list.forEach((entry, index) => {
    if (!str(entry && entry.name).trim()) errors[`catalog.${index}.name`] = 'settings.invalid.required'
    else if (str(entry.name).trim().length > 80) errors[`catalog.${index}.name`] = 'settings.invalid.tooLong'
    if (!CATALOG_GROUP_IDS.includes(entry && entry.group)) errors[`catalog.${index}.group`] = 'settings.invalid.required'
    if (!SERVICE_CATEGORIES.includes(entry && entry.category)) errors[`catalog.${index}.category`] = 'settings.invalid.required'
    const price = entry && entry.defaultPrice
    if (price !== '' && price !== null && price !== undefined) {
      if (!Number.isFinite(Number(price)) || Number(price) < 0) errors[`catalog.${index}.defaultPrice`] = 'settings.invalid.price'
    }
    const tax = entry && entry.taxPercent
    if (tax !== '' && tax !== null && tax !== undefined) {
      if (!Number.isFinite(Number(tax)) || Number(tax) < 0 || Number(tax) > 100) errors[`catalog.${index}.taxPercent`] = 'settings.invalid.ratePercent'
    }
    const key = normalizeCatalogText(entry && entry.name)
    if (key) {
      if (seen.has(key)) errors[`catalog.${index}.name`] = 'settings.invalid.duplicate'
      else seen.set(key, index)
    }
  })
  return errors
}

export function validateServicePackages(packages) {
  const errors = {}
  const list = Array.isArray(packages) ? packages : []
  const seen = new Map()
  list.forEach((pkg, index) => {
    if (!str(pkg && pkg.name).trim()) errors[`packages.${index}.name`] = 'settings.invalid.required'
    else if (str(pkg.name).trim().length > 80) errors[`packages.${index}.name`] = 'settings.invalid.tooLong'
    const key = normalizeCatalogText(pkg && pkg.name)
    if (key) {
      if (seen.has(key)) errors[`packages.${index}.name`] = 'settings.invalid.duplicate'
      else seen.set(key, index)
    }
    const groups = Array.isArray(pkg && pkg.groups) ? pkg.groups : []
    const hasLines = groups.some((group) => Array.isArray(group && group.lines) && group.lines.length)
    if (!groups.length || !hasLines) errors[`packages.${index}.groups`] = 'settings.invalid.required'
    groups.forEach((group, gi) => {
      if (!str(group && group.heading).trim()) errors[`packages.${index}.groups.${gi}.heading`] = 'settings.invalid.required'
      const lines = Array.isArray(group && group.lines) ? group.lines : []
      if (!lines.length) errors[`packages.${index}.groups.${gi}.lines`] = 'settings.invalid.required'
      lines.forEach((line, li) => {
        if (!str(line && line.description).trim()) errors[`packages.${index}.groups.${gi}.lines.${li}.description`] = 'settings.invalid.required'
        else if (str(line.description).trim().length > 200) errors[`packages.${index}.groups.${gi}.lines.${li}.description`] = 'settings.invalid.tooLong'
        if (!SERVICE_CATEGORIES.includes(line && line.category)) errors[`packages.${index}.groups.${gi}.lines.${li}.category`] = 'settings.invalid.required'
        const qty = Number(line && line.qty)
        if (!Number.isFinite(qty) || qty <= 0) errors[`packages.${index}.groups.${gi}.lines.${li}.qty`] = 'settings.invalid.qty'
        const price = line && line.defaultPrice
        if (price !== '' && price !== null && price !== undefined) {
          if (!Number.isFinite(Number(price)) || Number(price) < 0) errors[`packages.${index}.groups.${gi}.lines.${li}.defaultPrice`] = 'settings.invalid.price'
        }
        const tax = line && line.taxPercent
        if (tax !== '' && tax !== null && tax !== undefined) {
          if (!Number.isFinite(Number(tax)) || Number(tax) < 0 || Number(tax) > 100) errors[`packages.${index}.groups.${gi}.lines.${li}.taxPercent`] = 'settings.invalid.ratePercent'
        }
      })
    })
  })
  return errors
}

// Return the placeholder names in a template that are not supported.
export function findUnknownPlaceholders(template) {
  const found = []
  const text = str(template)
  const re = /\{([^{}]*)\}/g
  let match = re.exec(text)
  while (match) {
    const name = match[1].trim()
    if (!PLACEHOLDER_KEYS.includes(name)) found.push(name)
    match = re.exec(text)
  }
  // Any single braces left without a pair also count as a mistake.
  const withoutPairs = text.replace(/\{[^{}]*\}/g, '')
  if (/[{}]/.test(withoutPairs)) found.push('{')
  return found
}

export function validateWhatsApp(whatsapp) {
  const errors = {}
  const w = whatsapp || {}
  for (const key of WHATSAPP_KEYS) {
    if (!str(w[key]).trim()) errors[key] = 'settings.invalid.required'
    else if (findUnknownPlaceholders(w[key]).length > 0) errors[key] = 'settings.invalid.placeholder'
  }
  return errors
}

// ---------- Formatting helpers ----------

export function fillTemplate(template, values) {
  const text = str(template)
  const map = values || {}
  return text.replace(/\{\s*(customer|vehicle|amount|shop)\s*\}/g, (_, name) => str(map[name]))
}

// Example: ("JMS", "26-27", 1, 4) -> "JMS/26-27/0001"
export function buildDocumentNumber(prefix, fyShort, serial, digits = 4) {
  const cleanPrefix = str(prefix).trim().toUpperCase()
  const pad = Number.isInteger(Number(digits)) ? Number(digits) : 4
  return `${cleanPrefix}/${fyShort}/${String(serial).padStart(pad, '0')}`
}

export function validateLogoDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return false
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)
}

// ---------- Numbering, conflict and preview helpers ----------

// Revision of a settings document: the saved updatedAt timestamp in milliseconds.
// Returns 0 when the document has no timestamp yet. Pure and unit-tested.
export function settingsRevision(stored) {
  const value = stored && stored.updatedAt
  if (!value) return 0
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (typeof value === 'number') return value
  if (typeof value.seconds === 'number') {
    return value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1000000)
  }
  return 0
}

// Next serial for a document series. A started counter (value 1 or more) goes up
// by one. A new, unused series starts at the configured starting number.
export function nextSerialFromCounter(counterValue, startNumber) {
  const current = Number(counterValue)
  if (Number.isFinite(current) && current >= 1) return Math.floor(current) + 1
  const start = Number(startNumber)
  return Number.isInteger(start) && start >= 1 ? start : 1
}

// Numbering fields to lock once a series has issued a document.
// counters keys: invoice, creditNote, nonGst, estimate, quotation, receipt, jobCard.
// When quotations share the estimate series, the quotation lock follows the
// estimate counter. A separate quotation series has its own lock.
export function numberingLocks(counters, quotationMode = 'shared') {
  const c = counters || {}
  const started = (entry) => Boolean(entry) && Number(entry.value) >= 1
  const quotationLock = quotationMode === 'separate' ? started(c.quotation) : started(c.estimate)
  return {
    invoice: started(c.invoice),
    creditNote: started(c.creditNote),
    nonGst: started(c.nonGst),
    estimate: started(c.estimate),
    quotation: quotationLock,
    receipt: started(c.receipt),
    jobCard: started(c.jobCard),
  }
}

// Once a separate quotation series has issued a document, keep the choice on
// Separate so new quotations do not jump into the estimate series.
export function quotationModeLocked(counters, quotationMode = 'shared') {
  const c = counters || {}
  return quotationMode === 'separate' && Boolean(c.quotation) && Number(c.quotation.value) >= 1
}

// Resolve one logical document series to its prefix, start number and counter
// document name. Quotations can share the estimate series or use their own.
export function resolveNumberingSeries(kind, numbering) {
  const n = numbering || {}
  const mode = n.quotationMode === 'separate' ? 'separate' : 'shared'
  switch (kind) {
    case 'invoice':
      return { prefix: n.invoicePrefix, start: n.invoiceStart, counterKey: 'invoice' }
    case 'nonGst':
      return { prefix: n.nonGstPrefix, start: n.nonGstStart, counterKey: 'nonGstReceipt' }
    case 'creditNote':
      return { prefix: n.creditNotePrefix, start: n.creditNoteStart, counterKey: 'creditNote' }
    case 'estimate':
      return { prefix: n.estimatePrefix, start: n.estimateStart, counterKey: 'estimate' }
    case 'quotation':
      return mode === 'separate'
        ? { prefix: n.quotationPrefix, start: n.quotationStart, counterKey: 'quotation' }
        : { prefix: n.estimatePrefix, start: n.estimateStart, counterKey: 'estimate' }
    case 'receipt':
      return { prefix: n.receiptPrefix, start: n.receiptStart, counterKey: 'receipt' }
    case 'jobCard':
      return { prefix: n.jobCardPrefix, start: n.jobCardStart, counterKey: 'jobCard' }
    default:
      throw new Error(`Unknown numbering series: ${kind}`)
  }
}

// Counter document id for a series on a document date. The financial year
// comes from the date, and quotations follow the estimate counter when the
// numbering mode is shared.
export function counterDocumentId(kind, numbering, date) {
  const series = resolveNumberingSeries(kind, numbering)
  return `${series.counterKey}_${financialYearForDocumentDate(date)}`
}

// Financial year of a document date in India local time. A document date is a
// YYYY-MM-DD string, so this is exact and never depends on the server or
// browser timezone. A Date is converted with its IST calendar day first.
export function financialYearForDocumentDate(date) {
  const text = date == null ? '' : String(date).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return financialYearShortFromDateKey(text)
  return financialYearShort(date == null ? new Date() : date)
}

// Full numbering plan for one document series on its document date.
// The financial year comes from the document date (April to March) in India
// local time, not the computer clock, so a retrospective document uses its own
// FY counter. The serial always continues an existing counter and starts at the
// configured start number when the counter is missing. Old issued numbers never
// change.
export function documentNumbering({ kind, numbering, date, counterValue } = {}) {
  const n = numbering || {}
  const series = resolveNumberingSeries(kind, n)
  const fy = financialYearForDocumentDate(date)
  const rawDigits = Number(n.digits)
  const digits = Number.isInteger(rawDigits) && rawDigits >= 3 && rawDigits <= 6 ? rawDigits : 4
  const prefix = str(series.prefix).trim().toUpperCase()
  const serial = nextSerialFromCounter(counterValue, series.start)
  return {
    fy,
    counterKey: series.counterKey,
    counterId: `${series.counterKey}_${fy}`,
    prefix,
    start: series.start,
    digits,
    serial,
    number: buildDocumentNumber(prefix, fy, serial, digits),
  }
}

// Next document number for a preview. Does not write or consume a number.
export function nextDocumentPreview({ prefix, fyShort, digits, start, counter }) {
  const cleanPrefix = str(prefix).trim().toUpperCase() || 'INV'
  const pad = Number.isInteger(Number(digits)) && Number(digits) >= 3 && Number(digits) <= 6 ? Number(digits) : 4
  const serial = nextSerialFromCounter(counter && counter.value, start)
  return { serial, number: buildDocumentNumber(cleanPrefix, fyShort, serial, pad) }
}

export const SETTINGS_SAMPLE_TAXABLE = 1000.35

const r2 = (value) => Math.round((Number(value) || 0) * 100) / 100

// Example invoice preview for the Invoice & Tax screen. Built from the unsaved
// draft only: it never saves settings and never consumes a document number.
export function buildSettingsInvoicePreview({ tax, numbering, fyShort, counters } = {}) {
  const t = tax || {}
  const n = numbering || {}
  const rates = Array.isArray(t.rates) ? t.rates : []
  const defaultRate = rates.find((rate) => rate && rate.id === t.defaultRateId) || rates[0] || null
  const ratePercent = defaultRate && Number.isFinite(Number(defaultRate.percent)) ? Number(defaultRate.percent) : 0
  const taxable = SETTINGS_SAMPLE_TAXABLE
  const gst = r2((taxable * ratePercent) / 100)
  const treatment = t.defaultTreatment === 'igst' ? 'igst' : 'cgst_sgst'
  let gstRows
  if (treatment === 'igst') {
    gstRows = [{ kind: 'igst', label: `IGST (${ratePercent}%)`, percent: ratePercent, amount: gst }]
  } else {
    const half = r2(ratePercent / 2)
    const first = r2(gst / 2)
    const second = r2(gst - first)
    gstRows = [
      { kind: 'cgst', label: `CGST (${half}%)`, percent: half, amount: first },
      { kind: 'sgst', label: `SGST (${half}%)`, percent: half, amount: second },
    ]
  }
  const beforeRound = r2(taxable + gst)
  const roundOn = Boolean(t.roundOff)
  const grandTotal = roundOn ? Math.round(beforeRound) : beforeRound
  const roundOff = r2(grandTotal - beforeRound)
  const roundDirection = roundOff > 0 ? 'increase' : roundOff < 0 ? 'decrease' : 'none'
  const c = counters || {}
  const counterFor = (kind) => {
    const series = resolveNumberingSeries(kind, n)
    return c[series.counterKey === 'nonGstReceipt' ? 'nonGst' : series.counterKey]
  }
  const numberFor = (kind) => {
    const series = resolveNumberingSeries(kind, n)
    return nextDocumentPreview({
      prefix: series.prefix,
      fyShort,
      digits: n.digits,
      start: series.start,
      counter: counterFor(kind),
    }).number
  }
  const numbers = {
    invoice: numberFor('invoice'),
    estimate: numberFor('estimate'),
    quotation: numberFor('quotation'),
    receipt: numberFor('receipt'),
    jobCard: numberFor('jobCard'),
    creditNote: numberFor('creditNote'),
    nonGst: t.nonGstReceiptEnabled ? numberFor('nonGst') : '',
  }
  return {
    taxable,
    ratePercent,
    rateLabel: defaultRate ? str(defaultRate.label) : '',
    treatment,
    gst,
    gstRows,
    beforeRound,
    roundOn,
    roundOff,
    roundDirection,
    grandTotal: r2(grandTotal),
    numbers,
  }
}

// Terms text copied onto a new document from the saved Settings policies.
// One policy per line; empty fields are skipped. Pure and unit-tested.
export function composePolicyTerms(policies, kind = 'invoice') {
  const p = policies || {}
  const first = kind === 'invoice' ? p.salesInvoiceTerms : kind === 'quotation' ? p.quotationFooter : p.estimateFooter
  return [first, p.warranty, p.oldPartsPolicy, p.paymentTerms, p.vehicleParkingPolicy, p.jurisdiction]
    .map((value) => str(value).trim())
    .filter(Boolean)
    .join('\n')
}

// Live invoice footer preview for the Footer & Policies screen. Uses the saved
// layout checkboxes of the invoice and the unsaved policy text. Pure.
export function buildPolicyPreview(policies, documentConfig) {
  const p = policies || {}
  const s = (documentConfig && documentConfig.sections) || {}
  const blocks = []
  if (s.terms) {
    const terms = str(p.salesInvoiceTerms).trim()
    if (terms) blocks.push({ key: 'terms', text: terms })
    const payment = str(p.paymentTerms).trim()
    if (payment) blocks.push({ key: 'paymentTerms', text: payment })
  }
  const warranty = str(p.warranty).trim()
  if (s.warranty && warranty) blocks.push({ key: 'warranty', text: warranty })
  const returnPolicy = str(p.returnPolicy).trim()
  if (s.returnPolicy && returnPolicy) blocks.push({ key: 'returnPolicy', text: returnPolicy })
  if (s.footer) {
    const message = str(p.invoiceFooterMessage).trim()
    if (message) blocks.push({ key: 'invoiceFooterMessage', text: message })
    const slogan = str(p.footerSlogan).trim()
    if (slogan) blocks.push({ key: 'footerSlogan', text: slogan })
  }
  return blocks
}
