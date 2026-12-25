// Shared formatting and normalization helpers. Pure functions, unit-tested.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// Format a number in the Indian grouping system: 125000 -> "1,25,000.00".
export function formatIndianNumber(value, decimals = 2) {
  const num = Number(value)
  if (!Number.isFinite(num)) return ''
  const negative = num < 0
  const fixed = Math.abs(num).toFixed(decimals)
  const [whole, fraction] = fixed.split('.')
  const lastThree = whole.slice(-3)
  const rest = whole.slice(0, -3)
  const grouped = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + lastThree : lastThree
  const sign = negative ? '-' : ''
  return decimals > 0 ? `${sign}${grouped}.${fraction}` : `${sign}${grouped}`
}

// "Rs 1,25,000.00" style amount used on documents.
export function formatCurrency(value, decimals = 2) {
  if (value === null || value === undefined || value === '') return ''
  const num = Number(value)
  if (!Number.isFinite(num)) return ''
  return `Rs ${formatIndianNumber(num, decimals)}`
}

function toDate(value) {
  if (value instanceof Date) return value
  if (value && typeof value.toDate === 'function') return value.toDate()
  if (typeof value === 'number' || typeof value === 'string') {
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) return date
  }
  return null
}

// 18-Dec-2026
export function formatDate(value) {
  const date = toDate(value)
  if (!date) return ''
  const day = String(date.getDate()).padStart(2, '0')
  const month = MONTHS[date.getMonth()]
  return `${day}-${month}-${date.getFullYear()}`
}

// 18-Dec-2026 14:35
export function formatDateTime(value) {
  const date = toDate(value)
  if (!date) return ''
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${formatDate(date)} ${hours}:${minutes}`
}

// Parse a YYYY-MM-DD document date as a local date, so the financial year
// does not shift with time zones. Returns null for empty or invalid input.
export function parseDocumentDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (value && typeof value.toDate === 'function') {
    const date = value.toDate()
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null
  }
  const text = typeof value === 'string' ? value.trim() : ''
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (match) {
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    if (Number.isNaN(date.getTime())) return null
    // Reject rolled dates such as 2027-02-31.
    if (
      date.getFullYear() !== Number(match[1]) ||
      date.getMonth() !== Number(match[2]) - 1 ||
      date.getDate() !== Number(match[3])
    ) {
      return null
    }
    return date
  }
  return toDate(value)
}

// Local calendar date key: YYYY-MM-DD in the computer's own timezone.
export function localDateString(value = new Date()) {
  const date = parseDocumentDate(value)
  if (!date) return ''
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

// India is UTC+05:30 with no daylight saving. The calendar date of a new bill,
// estimate, payment or credit note must be that date, not the UTC date.
// Between 00:00 and 05:30 IST the UTC day is still the previous day, so a
// toISOString().slice(0, 10) default is wrong there.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000

// India local calendar date key: YYYY-MM-DD in IST. Pure and deterministic,
// so tests can fix the input and never depend on the machine timezone.
export function indiaLocalDateString(value = new Date()) {
  const date = parseDocumentDate(value)
  if (!date) return ''
  const ist = new Date(date.getTime() + IST_OFFSET_MS)
  const month = String(ist.getUTCMonth() + 1).padStart(2, '0')
  const day = String(ist.getUTCDate()).padStart(2, '0')
  return `${ist.getUTCFullYear()}-${month}-${day}`
}

// India local calendar date, as the date part used in business documents.
// Default is now. Never shifts a date-only value: a YYYY-MM-DD string is
// returned unchanged, so historical document dates stay exactly as saved.
export function businessDate(value = new Date()) {
  const text = value == null ? '' : String(value).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
  return indiaLocalDateString(value instanceof Date ? value : new Date())
}

// Same as indiaLocalDateString, kept as an alias for existing imports.
export const localIndiaDateString = indiaLocalDateString

// Financial year label with April start: 18-Dec-2026 -> "2026-27" style short "26-27".
// A document date in YYYY-MM-DD form is read as a local date.
export function financialYearShort(value = new Date()) {
  const date = parseDocumentDate(value) || new Date()
  const year = date.getFullYear()
  const startYear = date.getMonth() + 1 >= 4 ? year : year - 1
  const short = (y) => String(y % 100).padStart(2, '0')
  return `${short(startYear)}-${short(startYear + 1)}`
}

// Financial year of a YYYY-MM-DD date key in India local time. The date text
// is already the calendar date, so a UTC timestamp cannot shift the year.
export function financialYearShortFromDateKey(text) {
  const parsed = parseDocumentDate(text)
  return financialYearShort(parsed || text)
}

export function financialYearLong(value = new Date()) {
  const date = parseDocumentDate(value) || new Date()
  const year = date.getFullYear()
  const startYear = date.getMonth() + 1 >= 4 ? year : year - 1
  return `${startYear}-${startYear + 1}`
}

// Mobile numbers are stored as digits only.
export function digitsOnly(value) {
  return String(value ?? '').replace(/\D+/g, '')
}

// Normalize an Indian mobile number to 10 digits when possible.
// Accepts "+91 98765 43210", "09876543210", "9876543210".
export function normalizeMobile(value, countryCode = '91') {
  let digits = digitsOnly(value)
  const cc = digitsOnly(countryCode)
  if (digits.startsWith('00' + cc)) digits = digits.slice(cc.length + 2)
  if (digits.length === 10 + cc.length && digits.startsWith(cc)) digits = digits.slice(cc.length)
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  return digits
}

// WhatsApp number with default country code: 9876543210 -> 919876543210.
export function toWhatsAppNumber(value, countryCode = '91') {
  const mobile = normalizeMobile(value, countryCode)
  if (!mobile) return ''
  if (mobile.length === 10) return digitsOnly(countryCode) + mobile
  return mobile
}

// Registration numbers are stored uppercase with only letters and numbers.
// Spaces, hyphens, dots, slashes and other formatting characters are removed.
export function normalizeRegNo(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
}

// Names are also stored lowercase for prefix search.
export function normalizeName(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ')
}

export function normalizeNameLower(value) {
  return normalizeName(value).toLowerCase()
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function twoDigits(n) {
  if (n < 20) return ONES[n]
  const tens = Math.floor(n / 10)
  const ones = n % 10
  return ones ? `${TENS[tens]}-${ONES[ones]}` : TENS[tens]
}

function threeDigits(n) {
  const hundreds = Math.floor(n / 100)
  const rest = n % 100
  const parts = []
  if (hundreds) parts.push(`${ONES[hundreds]} Hundred`)
  if (rest) parts.push(twoDigits(rest))
  return parts.join(' ')
}

// Indian system: Crore, Lakh, Thousand, Hundred.
export function numberToIndianWords(value) {
  const num = Math.floor(Math.abs(Number(value) || 0))
  if (num === 0) return 'Zero'
  const parts = []
  const crore = Math.floor(num / 10000000)
  const lakh = Math.floor((num % 10000000) / 100000)
  const thousand = Math.floor((num % 100000) / 1000)
  const rest = num % 1000
  if (crore) parts.push(`${numberToIndianWords(crore)} Crore`)
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`)
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`)
  if (rest) parts.push(threeDigits(rest))
  return parts.join(' ')
}

// "Rupees One Lakh Twenty-Five Thousand Only" (includes paise when present).
export function amountInWords(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return ''
  const rounded = Math.round(Math.abs(num) * 100) / 100
  const rupees = Math.floor(rounded)
  const paise = Math.round((rounded - rupees) * 100)
  let words = `Rupees ${numberToIndianWords(rupees)}`
  if (paise > 0) words += ` and ${twoDigits(paise)} Paise`
  return `${num < 0 ? 'Minus ' : ''}${words} Only`
}
