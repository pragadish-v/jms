// Settings helpers: merge saved data with defaults, validate each form, and
// build document numbers and WhatsApp messages. Pure functions, unit-tested.

import {
  DOCUMENT_TYPES,
  PLACEHOLDER_KEYS,
  NUMBERING_PREFIX_FIELDS,
  QR_KEYS,
  SECTION_KEYS,
  SERVICE_CATEGORIES,
  WHATSAPP_KEYS,
  createDefaultSettings,
  defaultDocuments,
} from '../config/businessDefaults.js'
import { normalizeMobile } from './format.js'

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
  return {
    ...base,
    profile: { ...base.profile, ...(src.profile && typeof src.profile === 'object' ? src.profile : {}) },
    logo: typeof src.logo === 'string' ? src.logo : base.logo,
    logoVersionId: str(src.logoVersionId),
    payment: { ...base.payment, ...(src.payment && typeof src.payment === 'object' ? src.payment : {}) },
    links: { ...base.links, ...(src.links && typeof src.links === 'object' ? src.links : {}) },
    tax: {
      ...base.tax,
      ...(src.tax && typeof src.tax === 'object' ? src.tax : {}),
      rates:
        storedRates && storedRates.length > 0
          ? storedRates.map(normalizeRate)
          : base.tax.rates.map((rate) => ({ ...rate })),
    },
    numbering: {
      ...base.numbering,
      ...(src.numbering && typeof src.numbering === 'object' ? src.numbering : {}),
    },
    policies: {
      ...base.policies,
      ...(src.policies && typeof src.policies === 'object' ? src.policies : {}),
    },
    services: Array.isArray(src.services) ? src.services.map(normalizeService) : [],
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
  const hsn = str(t.hsnGoods).trim()
  if (hsn && !HSN_RE.test(hsn)) errors['tax.hsnGoods'] = 'settings.invalid.hsn'
  const sac = str(t.sacServices).trim()
  if (sac && !SAC_RE.test(sac)) errors['tax.sacServices'] = 'settings.invalid.sac'
  return errors
}

export function validateNumbering(numbering) {
  const errors = {}
  const n = numbering || {}
  for (const field of NUMBERING_PREFIX_FIELDS) {
    if (!PREFIX_RE.test(str(n[field]).trim().toUpperCase())) {
      errors[`numbering.${field}`] = 'settings.invalid.prefix'
    }
  }
  const digits = Number(n.digits)
  if (!Number.isInteger(digits) || digits < 3 || digits > 6) {
    errors['numbering.digits'] = 'settings.invalid.digits'
  }
  return errors
}

export function validateServices(services) {
  const errors = {}
  const list = Array.isArray(services) ? services : []
  list.forEach((service, index) => {
    if (!str(service && service.name).trim()) errors[`${index}.name`] = 'settings.invalid.required'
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
