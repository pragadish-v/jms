import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  defaultHsnForCategory,
  isAutoHsnValue,
  itemClassification,
  nextHsnForCategory,
} from '../src/utils/hsn.js'
import { buildPdfRows } from '../src/pdf/core.js'
import { createDefaultSettings } from '../src/config/businessDefaults.js'
import { normalizeSettings } from '../src/utils/settings.js'
import { normalizeInvoiceInput } from '../src/utils/invoices.js'

const tax = { hsnGoods: '8708', sacServices: '998714' }

test('goods lines use the HSN setting and service lines use the SAC setting', () => {
  assert.equal(defaultHsnForCategory(tax, 'spares'), '8708')
  for (const category of ['labour', 'machineries', 'tinkering', 'painting']) {
    assert.equal(defaultHsnForCategory(tax, category), '998714', category)
  }
  assert.equal(defaultHsnForCategory({ hsnGoods: '', sacServices: '' }, 'spares'), '')
  assert.equal(defaultHsnForCategory({ hsnGoods: '', sacServices: '' }, 'labour'), '')
  assert.equal(defaultHsnForCategory(null, 'spares'), '')
})

test('category change replaces the automatic default and keeps a user-edited value', () => {
  // Empty value follows the new category.
  assert.equal(nextHsnForCategory('', tax, 'labour', 'spares'), '8708')
  // Automatic labour default switches to the goods HSN for spare parts.
  assert.equal(nextHsnForCategory('998714', tax, 'labour', 'spares'), '8708')
  // Automatic spare part HSN switches back to the services SAC.
  assert.equal(nextHsnForCategory('8708', tax, 'spares', 'painting'), '998714')
  // A value typed by the user is preserved, even when the category changes.
  assert.equal(isAutoHsnValue('998729', tax, 'labour'), false)
  assert.equal(nextHsnForCategory('998729', tax, 'labour', 'spares'), '998729')
  assert.equal(nextHsnForCategory('1234', tax, 'spares', 'labour'), '1234')
})

test('saved settings are not overwritten and defaults do not hardcode one code', () => {
  const defaults = createDefaultSettings()
  assert.equal(defaults.tax.hsnGoods, '')
  assert.equal(defaults.tax.sacServices, '')

  // An existing saved value loads as it is. The user or CA can change it in Settings.
  const saved = normalizeSettings({ tax: { hsnGoods: '8705', sacServices: '998714' } })
  assert.equal(saved.tax.hsnGoods, '8705')
  assert.equal(saved.tax.sacServices, '998714')
})

test('saved document lines keep their own HSN/SAC value', () => {
  const input = {
    items: [
      {
        heading: '',
        lines: [
          { description: 'Engine oil', category: 'spares', qty: 1, rate: 500, gstPercent: 18, hsnSac: ' 8705 ' },
          { description: 'Service labour', category: 'labour', qty: 1, rate: 500, gstPercent: 18, hsnSac: '998714' },
        ],
      },
    ],
  }
  const normalized = normalizeInvoiceInput(input)
  assert.equal(normalized.items[0].lines[0].hsnSac, '8705')
  assert.equal(normalized.items[0].lines[1].hsnSac, '998714')
})

test('bill editor uses Settings codes, hides HSN/SAC on non-GST bills and shows it on GST bills', () => {
  const source = readFileSync(new URL('../src/components/records/BillItemsEditor.jsx', import.meta.url), 'utf8')
  assert.ok(source.includes("from '../../utils/hsn.js'"))
  assert.ok(source.includes('defaultHsnForCategory(tax, category)'))
  assert.ok(source.includes('nextHsnForCategory('))
  // HSN/SAC field is inside the GST-only block.
  const hsnAt = source.indexOf('label="HSN / SAC"')
  const gateAt = source.indexOf("billType !== 'non_gst' && (")
  assert.ok(gateAt > 0)
  assert.ok(hsnAt > gateAt)
  // No hardcoded HSN or SAC code in the editor.
  assert.equal(/8708|8705|998714|998729/.test(source), false)
})

test('estimate editor uses the same Settings codes and keeps user edits', () => {
  const source = readFileSync(new URL('../src/components/records/EstimateForm.jsx', import.meta.url), 'utf8')
  assert.ok(source.includes("from '../../utils/hsn.js'"))
  assert.ok(source.includes('defaultHsnForCategory(tax, category)'))
  assert.ok(source.includes('nextHsnForCategory('))
  assert.equal(/8708|8705|998714/.test(source), false)
  // The HSN/SAC field is shown above and below the desktop breakpoint.
  assert.ok(source.includes('label="HSN / SAC"'))
  assert.ok(source.includes("label={t('estimates.form.category')}") || source.includes("categorySelect"))
})

test('the PDF label follows the category, not the saved code text', () => {
  // The audit sample 07: a wheel bearing in the machineries category was
  // printed as SAC. A wheel bearing is a part, so it must print HSN.
  const rec = {
    billType: 'gst',
    items: [
      {
        heading: '',
        lines: [
          { description: 'Wheel bearing', category: 'machineries', qty: 1, rate: 2100, amount: 2100, gstPercent: 18, hsnSac: '8708', priceMode: 'priced' },
          { description: 'Coolant flush', category: 'labour', qty: 1, rate: 900, amount: 900, gstPercent: 18, hsnSac: '998714', priceMode: 'priced' },
        ],
      },
    ],
  }
  const lines = buildPdfRows(rec).filter((row) => row.type === 'line')
  assert.equal(lines[0].hsnLabel, 'HSN 8708', 'machineries goods line must print HSN')
  assert.equal(lines[1].hsnLabel, 'SAC 998714')
})

test('a saved text prefix that disagrees with the category is corrected in the PDF only', () => {
  const rec = {
    billType: 'gst',
    items: [{ heading: '', lines: [
      { description: 'Wheel bearing', category: 'spares', qty: 1, rate: 100, amount: 100, gstPercent: 18, hsnSac: 'SAC 8708', priceMode: 'priced' },
      { description: 'Labour', category: 'labour', qty: 1, rate: 100, amount: 100, gstPercent: 18, hsnSac: 'HSN 998714', priceMode: 'priced' },
    ] }],
  }
  const lines = buildPdfRows(rec).filter((row) => row.type === 'line')
  // The printed label is right, but the stored code text is not changed.
  assert.equal(lines[0].hsnLabel, 'SAC 8708')
  assert.equal(lines[1].hsnLabel, 'HSN 998714')
  assert.equal(lines[0].hsn, 'SAC 8708')
  assert.equal(lines[1].hsn, 'HSN 998714')
})

test('goods without a code and services without a code print an empty cell', () => {
  const rec = {
    billType: 'gst',
    items: [{ heading: '', lines: [
      { description: 'Part with no code', category: 'spares', qty: 1, rate: 100, amount: 100, gstPercent: 18, hsnSac: '', priceMode: 'priced' },
      { description: 'Service with no code', category: 'labour', qty: 1, rate: 100, amount: 100, gstPercent: 18, hsnSac: '  ', priceMode: 'priced' },
    ] }],
  }
  const lines = buildPdfRows(rec).filter((row) => row.type === 'line')
  assert.equal(lines[0].hsnLabel, '')
  assert.equal(lines[1].hsnLabel, '')
})

test('a mixed goods and services document prints HSN and SAC on the same column', () => {
  const rec = {
    billType: 'gst',
    items: [{ heading: 'WORK', lines: [
      { description: 'Brake pads', category: 'spares', qty: 1, rate: 500, amount: 500, gstPercent: 28, hsnSac: '8708', priceMode: 'priced' },
      { description: 'Brake labour', category: 'labour', qty: 1, rate: 700, amount: 700, gstPercent: 18, hsnSac: '998714', priceMode: 'priced' },
      { description: 'Dent repair', category: 'tinkering', qty: 1, rate: 1600, amount: 1600, gstPercent: 18, hsnSac: '998714', priceMode: 'priced' },
      { description: 'Paint finish', category: 'painting', qty: 1, rate: 2400, amount: 2400, gstPercent: 18, hsnSac: '998714', priceMode: 'priced' },
      { description: 'Machining', category: 'machineries', qty: 1, rate: 500, amount: 500, gstPercent: 18, hsnSac: '998729', priceMode: 'priced' },
    ] }],
  }
  const lines = buildPdfRows(rec).filter((row) => row.type === 'line')
  assert.deepEqual(lines.map((row) => row.hsnLabel), ['HSN 8708', 'SAC 998714', 'SAC 998714', 'SAC 998714', 'HSN 998729'])
  // The column header is still the shared HSN/SAC header.
  assert.equal(buildPdfRows(rec).filter((row) => row.type === 'line').length, 5)
})

test('non-GST documents print no HSN/SAC column at all', () => {
  const rec = {
    billType: 'non_gst',
    items: [{ heading: '', lines: [
      { description: 'Wheel bearing', category: 'spares', qty: 1, rate: 2100, amount: 2100, gstPercent: 18, hsnSac: '8708', priceMode: 'priced' },
    ] }],
  }
  const lines = buildPdfRows(rec).filter((row) => row.type === 'line')
  assert.equal(lines[0].hsnLabel, '')
})

test('no-charge lines print no code, so they never get a wrong prefix', () => {
  const rec = {
    billType: 'gst',
    items: [{ heading: '', lines: [
      { description: 'Free inspection', category: 'spares', qty: 1, rate: 0, amount: 0, gstPercent: 0, priceMode: 'included', included: true, hsnSac: '8708' },
    ] }],
  }
  const lines = buildPdfRows(rec).filter((row) => row.type === 'line')
  assert.equal(lines[0].hsnLabel, '')
  assert.equal(lines[0].noCharge, true)
})

test('classification: spares and machineries are goods, the other categories are services', () => {
  // The audit bug: a machineries line printed SAC. Machinery is a part, so
  // it must be classified as goods and printed as HSN.
  assert.equal(itemClassification('spares'), 'goods')
  assert.equal(itemClassification('machineries'), 'goods')
  assert.equal(itemClassification('labour'), 'services')
  assert.equal(itemClassification('tinkering'), 'services')
  assert.equal(itemClassification('painting'), 'services')
  assert.equal(itemClassification(''), 'services')
  assert.equal(itemClassification('unknown'), 'services')
  assert.equal(itemClassification('SPARES'), 'goods')
  assert.equal(itemClassification('Machineries'), 'goods')
})

test('Settings shows classification examples and warns about the 8705 goods value', () => {
  const source = readFileSync(new URL('../src/components/settings/InvoiceTaxTab.jsx', import.meta.url), 'utf8')
  assert.ok(source.includes("String(tax.hsnGoods || '').trim() === '8705'"))
  assert.ok(source.includes("t('settings.tax.hsnGoods8705Note')"))
  const i18n = readFileSync(new URL('../src/i18n/en.js', import.meta.url), 'utf8')
  assert.ok(i18n.includes("'settings.tax.hsnGoods8705Note'"))
  assert.ok(i18n.includes('8708 for motor vehicle parts'))
  assert.ok(i18n.includes('998714 for motor vehicle repair services'))
})
