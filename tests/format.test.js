import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatIndianNumber,
  formatCurrency,
  formatDate,
  financialYearShort,
  normalizeMobile,
  toWhatsAppNumber,
  normalizeRegNo,
  normalizeNameLower,
  amountInWords,
} from '../src/utils/format.js'
import { getMissingFirebaseKeys } from '../src/services/firebase/config.js'

test('Indian number grouping', () => {
  assert.equal(formatIndianNumber(125000, 2), '1,25,000.00')
  assert.equal(formatIndianNumber(12345678, 2), '1,23,45,678.00')
  assert.equal(formatIndianNumber(999, 0), '999')
  assert.equal(formatIndianNumber(0, 2), '0.00')
  assert.equal(formatIndianNumber(-1500, 0), '-1,500')
  assert.equal(formatIndianNumber('abc'), '')
})

test('Currency format', () => {
  assert.equal(formatCurrency(125000), 'Rs 1,25,000.00')
  assert.equal(formatCurrency(0), 'Rs 0.00')
  assert.equal(formatCurrency(''), '')
})

test('Date format is 18-Dec-2026', () => {
  assert.equal(formatDate(new Date(2026, 11, 18)), '18-Dec-2026')
  assert.equal(formatDate('2026-01-05T10:00:00'), '05-Jan-2026')
  assert.equal(formatDate(null), '')
})

test('Financial year starts in April', () => {
  assert.equal(financialYearShort(new Date(2026, 11, 18)), '26-27')
  assert.equal(financialYearShort(new Date(2026, 3, 1)), '26-27')
  assert.equal(financialYearShort(new Date(2026, 2, 31)), '25-26')
})

test('Mobile normalization and WhatsApp number', () => {
  assert.equal(normalizeMobile('98765 43210'), '9876543210')
  assert.equal(normalizeMobile('+91 98765 43210'), '9876543210')
  assert.equal(normalizeMobile('09876543210'), '9876543210')
  assert.equal(normalizeMobile('919876543210'), '9876543210')
  assert.equal(toWhatsAppNumber('9876543210'), '919876543210')
  assert.equal(toWhatsAppNumber(''), '')
})

test('Registration and name normalization', () => {
  assert.equal(normalizeRegNo('tn 09 ab-1234'), 'TN09AB1234')
  assert.equal(normalizeRegNo('TN 09 DH 2007'), 'TN09DH2007')
  assert.equal(normalizeRegNo('tn-09/dh.2007'), 'TN09DH2007')
  assert.equal(normalizeRegNo(' tn_09 (dh) 2007 '), 'TN09DH2007')
  assert.equal(normalizeNameLower('  Ravi   Kumar '), 'ravi kumar')
})

test('Amount in words (Indian system)', () => {
  assert.equal(amountInWords(0), 'Rupees Zero Only')
  assert.equal(amountInWords(125000), 'Rupees One Lakh Twenty-Five Thousand Only')
  assert.equal(amountInWords(12345678), 'Rupees One Crore Twenty-Three Lakh Forty-Five Thousand Six Hundred Seventy-Eight Only')
  assert.equal(amountInWords(2500.5), 'Rupees Two Thousand Five Hundred and Fifty Paise Only')
  assert.equal(amountInWords(105), 'Rupees One Hundred Five Only')
  assert.equal(amountInWords('x'), '')
})

test('Missing Firebase keys are reported', () => {
  const missing = getMissingFirebaseKeys({})
  assert.equal(missing.length, 4)
  assert.deepEqual(
    getMissingFirebaseKeys({
      VITE_FIREBASE_API_KEY: 'a',
      VITE_FIREBASE_AUTH_DOMAIN: 'b',
      VITE_FIREBASE_PROJECT_ID: 'c',
      VITE_FIREBASE_APP_ID: 'd',
    }),
    [],
  )
})
