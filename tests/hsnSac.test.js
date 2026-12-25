import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  defaultHsnForCategory,
  isAutoHsnValue,
  nextHsnForCategory,
} from '../src/utils/hsn.js'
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

test('Settings shows classification examples and warns about the 8705 goods value', () => {
  const source = readFileSync(new URL('../src/components/settings/InvoiceTaxTab.jsx', import.meta.url), 'utf8')
  assert.ok(source.includes("String(tax.hsnGoods || '').trim() === '8705'"))
  assert.ok(source.includes("t('settings.tax.hsnGoods8705Note')"))
  const i18n = readFileSync(new URL('../src/i18n/en.js', import.meta.url), 'utf8')
  assert.ok(i18n.includes("'settings.tax.hsnGoods8705Note'"))
  assert.ok(i18n.includes('8708 for motor vehicle parts'))
  assert.ok(i18n.includes('998714 for motor vehicle repair services'))
})
