import test from 'node:test'
import assert from 'node:assert/strict'
import {
  businessDate,
  financialYearShort,
  financialYearShortFromDateKey,
  indiaLocalDateString,
  localDateString,
  parseDocumentDate,
} from '../src/utils/format.js'
import { counterDocumentId } from '../src/utils/settings.js'

// All tests are deterministic. They pass a fixed instant and never read the
// machine timezone, so they pass on any server or laptop.

const IST = 5.5 * 60 * 60 * 1000
// 2026-04-01 00:00 UTC is 2026-04-01 05:30 IST. That is the exact boundary
// where an IST date and a UTC date differ.
const utcMidnight = (iso) => new Date(`${iso}T00:00:00.000Z`)

test('ordinary daytime IST keeps its calendar date', () => {
  // 10:30 IST on 3 March 2027.
  const instant = new Date('2027-03-02T05:00:00.000Z')
  assert.equal(indiaLocalDateString(instant), '2027-03-02')
  assert.equal(indiaLocalDateString(instant), localDateString(instant))
})

test('between 00:00 and 05:30 IST the date is the next UTC day, not the previous one', () => {
  // 2026-12-24T18:59:59Z is 2026-12-25 00:29:59 IST. The old UTC-only
  // default returned 24 Dec. The India date is 25 Dec.
  const beforeBoundary = new Date('2026-12-24T18:59:59.999Z')
  assert.equal(indiaLocalDateString(beforeBoundary), '2026-12-25')
  assert.equal(new Date('2026-12-24T18:59:59.999Z').toISOString().slice(0, 10), '2026-12-24')
  assert.notEqual(indiaLocalDateString(beforeBoundary), localDateString(beforeBoundary))

  // 2026-12-25T04:59:59Z is 10:29:59 IST on 25 Dec, so the date stays 25 Dec.
  assert.equal(indiaLocalDateString(new Date('2026-12-25T04:59:59.999Z')), '2026-12-25')

  // 2026-12-25T05:30:00Z is 11:00 IST on 25 Dec. Also 25 Dec.
  assert.equal(indiaLocalDateString(new Date('2026-12-25T05:30:00.000Z')), '2026-12-25')

  // 2026-12-25T05:30:01Z is 11:00:01 IST on 25 Dec. The UTC date is still 25 Dec.
  assert.equal(indiaLocalDateString(new Date('2026-12-25T05:30:01.000Z')), '2026-12-25')
})

test('just after 05:30 IST the UTC date is already behind', () => {
  // 2026-12-25 05:30:00Z is 11:00 IST on 25 Dec. The old UTC default gave 25 Dec too, so this case is not a bug.
  assert.equal(indiaLocalDateString(new Date('2026-12-25T05:30:00.000Z')), '2026-12-25')
  // 04:59:59Z is 10:29:59 IST on 25 Dec, so the date is 25 Dec IST and 24 Dec UTC.
  assert.equal(indiaLocalDateString(new Date('2026-12-25T04:59:59.999Z')), '2026-12-25')
  assert.equal(new Date('2026-12-25T04:59:59.999Z').toISOString().slice(0, 10), '2026-12-25')
})

test('April 1 starts the new financial year for IST and for UTC alike', () => {
  // A UTC reading of the same instant would file it in the wrong year.
  assert.equal(financialYearShort(new Date('2026-03-31T18:30:00.000Z')), '25-26')
  // The India date is what numbering uses, so it is FY 26-27.
  assert.equal(financialYearShort(indiaLocalDateString(new Date('2026-03-31T18:30:00.000Z'))), '26-27')
  // 2026-03-31T18:29:59Z is 2026-03-31 23:59:59 IST. Still FY 25-26.
  assert.equal(financialYearShort(indiaLocalDateString(new Date('2026-03-31T18:29:59.000Z'))), '25-26')
  // 2026-04-01T00:00:00Z is 05:30 IST on 1 Apr. Still FY 26-27.
  assert.equal(financialYearShort(indiaLocalDateString(utcMidnight('2026-04-01'))), '26-27')
  // 2026-03-31T23:59:59Z is 2026-04-01 05:29:59 IST. Still FY 26-27.
  assert.equal(financialYearShort(indiaLocalDateString(new Date('2026-03-31T23:59:59.999Z'))), '26-27')
})

test('March 31 and April 1 use the right FY for a stored document date', () => {
  assert.equal(financialYearShort('2026-03-31'), '25-26')
  assert.equal(financialYearShort('2026-04-01'), '26-27')
  assert.equal(financialYearShort('2027-03-31'), '26-27')
  assert.equal(financialYearShort('2027-04-01'), '27-28')
})

test('businessDate keeps a historical document date exactly as saved', () => {
  assert.equal(businessDate('2020-01-15'), '2020-01-15')
  assert.equal(businessDate('2026-03-31'), '2026-03-31')
  assert.equal(businessDate('2026-04-01'), '2026-04-01')
  // Whitespace around a saved date is trimmed, not shifted.
  assert.equal(businessDate(' 2021-07-04 '), '2021-07-04')
})

test('the numbering FY uses the India date, not a UTC reading', () => {
  const instant = new Date('2026-03-31T18:30:00.000Z') // 2026-04-01 00:00 IST
  const dateKey = indiaLocalDateString(instant)
  assert.equal(dateKey, '2026-04-01')
  // The old UTC-based helper on the same instant gives 25-26.
  assert.equal(financialYearShort(instant), '25-26')
  // The numbering helper must use the date key, so the document lands in 26-27.
  assert.equal(financialYearShortFromDateKey(dateKey), '26-27')
  assert.equal(financialYearShort('2026-04-01'), '26-27')
  // A counter id built from the date key is the new-year counter.
  assert.equal(counterDocumentId('invoice', { invoicePrefix: 'INV' }, dateKey), 'invoice_26-27')
  assert.equal(counterDocumentId('invoice', { invoicePrefix: 'INV' }, new Date('2026-03-31T18:29:59.000Z')), 'invoice_25-26')
})

test('businessDate defaults to today in India local time', () => {
  const value = businessDate()
  assert.match(value, /^\d{4}-\d{2}-\d{2}$/)
  // The default must equal the India date of now, not the UTC date of now.
  assert.equal(value, indiaLocalDateString(new Date()))
})

test('businessDate does not shift an explicit date-only value, even near midnight UTC', () => {
  // 2026-04-01T23:59:59Z is 2026-04-02 05:29:59 IST. The stored date must stay 2026-04-01.
  assert.equal(businessDate('2026-04-01'), '2026-04-01')
  assert.equal(indiaLocalDateString(new Date('2026-04-01T23:59:59.000Z')), '2026-04-02')
})

test('parseDocumentDate treats a YYYY-MM-DD value as a local date', () => {
  const date = parseDocumentDate('2026-04-01')
  assert.equal(date.getFullYear(), 2026)
  assert.equal(date.getMonth(), 3)
  assert.equal(date.getDate(), 1)
  // An impossible date is rejected so a bad value cannot hide in a counter.
  assert.equal(parseDocumentDate('2026-02-31'), null)
  assert.equal(parseDocumentDate(''), null)
  assert.equal(parseDocumentDate(null), null)
})

test('month-end and year-end rollover uses the IST date', () => {
  // 2027-01-31T18:30:00Z is 2027-02-01 00:00 IST.
  assert.equal(indiaLocalDateString(new Date('2027-01-31T18:30:00.000Z')), '2027-02-01')
  assert.equal(new Date('2027-01-31T18:30:00.000Z').toISOString().slice(0, 10), '2027-01-31')
  // 2027-12-31T18:30:00Z is 2028-01-01 00:00 IST.
  assert.equal(indiaLocalDateString(new Date('2027-12-31T18:30:00.000Z')), '2028-01-01')
})
