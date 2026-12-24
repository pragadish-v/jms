import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPdfRows, buildPdfSummary } from '../src/pdf/estimate.js'

test('buildPdfRows numbers groups and skips empty ones', () => {
  const estimate = {
    items: [
      { heading: 'Engine', lines: [{ description: 'Oil change', category: 'labour', qty: 1, rate: 100, amount: 100, gstPercent: 18 }] },
      { heading: 'Empty', lines: [] },
      { heading: 'Body', lines: [{ description: 'Paint touchup', category: 'labour', qty: 2, rate: 50, amount: 100, gstPercent: 18 }] },
    ],
  }
  const rows = buildPdfRows(estimate)
  assert.equal(rows.filter((r) => r.type === 'group').length, 2)
  assert.equal(rows[0].number, 1)
  assert.equal(rows[0].heading, 'Engine')
  assert.equal(rows[1].number, undefined)
  assert.equal(rows[2].number, 2)
  assert.equal(rows[2].heading, 'Body')
})

test('buildPdfRows marks no-charge lines as Incl.', () => {
  const estimate = {
    items: [
      { heading: 'G', lines: [{ description: 'Free check', category: 'labour', qty: 1, rate: 0, amount: 0, gstPercent: 0, priceMode: 'included' }] },
    ],
  }
  const rows = buildPdfRows(estimate)
  const line = rows[1]
  assert.equal(line.rate, 'Incl.')
  assert.equal(line.amount, 'Incl.')
  assert.equal(line.gst, '')
})

test('buildPdfRows shows rate blank when missing', () => {
  const estimate = {
    items: [
      { heading: 'G', lines: [{ description: 'Item', category: 'spares', qty: 1, rate: '', amount: '', gstPercent: 18 }] },
    ],
  }
  const rows = buildPdfRows(estimate)
  assert.equal(rows[1].rate, '')
  assert.equal(rows[1].amount, '')
  assert.equal(rows[1].gst, '18%')
})

test('buildPdfRows group subtotal in Amount column', () => {
  const estimate = {
    items: [{ heading: 'G', lines: [{ description: 'A', category: 'labour', qty: 1, rate: 100, amount: 100, gstPercent: 18 }], subtotal: 95 }],
  }
  const rows = buildPdfRows(estimate)
  assert.equal(rows[0].subtotal, 95)
})

test('non-GST invoice rows hide GST and the summary uses a plain subtotal label', () => {
  const invoice = {
    billType: 'non_gst',
    subtotal: 1000,
    gstByRate: [],
    totalGst: 0,
    discount: 0,
    roundOff: 0,
    grandTotal: 1000,
    items: [
      {
        heading: 'Engine',
        subtotal: 1000,
        lines: [
          { description: 'Oil', category: 'spares', qty: 1, rate: 1000, amount: 1000, gstPercent: 18, priceMode: 'priced' },
        ],
      },
    ],
  }
  const rows = buildPdfRows(invoice)
  assert.equal(rows[1].amount, '1,000.00')
  assert.equal(rows[1].gst, '')
  const summary = buildPdfSummary(invoice, {})
  assert.equal(summary[0].label, 'Subtotal')
  assert.ok(!summary.some((row) => row.label.startsWith('GST')))
  assert.equal(summary[summary.length - 1].value, 1000)
})

test('buildPdfSummary single rate uses totalGst', () => {
  const estimate = { subtotal: 100, gstByRate: [{ percent: 18, amount: 18 }], totalGst: 18, discount: 0, roundOff: 0, grandTotal: 118 }
  const rows = buildPdfSummary(estimate, {})
  const gst = rows.find((r) => r.label.startsWith('GST'))
  assert.equal(gst.label, 'GST (18%)')
  assert.equal(gst.value, 18)
  assert.equal(rows[rows.length - 1].label, 'Grand Total')
  assert.equal(rows[rows.length - 1].value, 118)
})

test('buildPdfSummary multiple rates list each', () => {
  const estimate = { subtotal: 100, gstByRate: [{ percent: 5, amount: 5 }, { percent: 18, amount: 18 }], totalGst: 23, discount: 0, roundOff: 0, grandTotal: 123 }
  const rows = buildPdfSummary(estimate, {})
  const gstRows = rows.filter((r) => r.label.startsWith('GST'))
  assert.equal(gstRows.length, 2)
})

test('buildPdfSummary omits zero discount and round off', () => {
  const estimate = { subtotal: 100, gstByRate: [], totalGst: 0, discount: 0, roundOff: 0, grandTotal: 100, sparesSubtotal: 60, labourSubtotal: 40, machineriesSubtotal: 0 }
  const rows = buildPdfSummary(estimate, { policies: { showCategorySubtotals: true } })
  assert.ok(!rows.some((r) => r.label === 'Discount'))
  assert.ok(!rows.some((r) => r.label === 'Round Off'))
  assert.ok(!rows.some((r) => r.label === 'Spares'))
})
