import test from 'node:test'
import assert from 'node:assert/strict'
import { createDefaultSettings } from '../src/config/businessDefaults.js'
import { normalizeSettings } from '../src/utils/settings.js'
import {
  DEFAULT_SERVICE_CATALOG,
  DEFAULT_SERVICE_PACKAGES,
  CATALOG_GROUP_IDS,
} from '../src/config/serviceCatalog.js'
import {
  normalizeCatalogText,
  searchCatalogEntries,
  addCatalogLine,
  addPackageGroups,
  isBlankGroup,
  duplicateCatalogEntries,
  duplicatePackageEntries,
  lineFromCatalogEntry,
} from '../src/utils/serviceCatalog.js'
import {
  normalizeEstimateInput,
  validateEstimate,
  computeEstimateTotals,
} from '../src/utils/estimates.js'

test('built-in catalogue has unique normalized names', () => {
  assert.equal(duplicateCatalogEntries(DEFAULT_SERVICE_CATALOG).length, 0)
})

test('built-in packages have unique names', () => {
  assert.equal(duplicatePackageEntries(DEFAULT_SERVICE_PACKAGES).length, 0)
})

test('every catalogue group id is known', () => {
  for (const entry of DEFAULT_SERVICE_CATALOG) {
    assert.ok(CATALOG_GROUP_IDS.includes(entry.group), entry.name)
  }
})

test('required packages exist', () => {
  const names = DEFAULT_SERVICE_PACKAGES.map((p) => p.name)
  for (const required of ['Engine Full Service', 'Brake Full Service', 'Kilometre Service', 'General Check-up']) {
    assert.ok(names.includes(required), required)
  }
})

test('no prices are invented in defaults', () => {
  for (const entry of DEFAULT_SERVICE_CATALOG) {
    assert.equal(entry.defaultPrice, '', entry.name)
    assert.equal(entry.taxPercent, '', entry.name)
  }
  for (const pkg of DEFAULT_SERVICE_PACKAGES) {
    for (const group of pkg.groups) {
      for (const line of group.lines) {
        assert.equal(line.defaultPrice, '', `${pkg.name}: ${line.description}`)
        assert.equal(line.taxPercent, '', `${pkg.name}: ${line.description}`)
      }
    }
  }
})

test('spelling variants find the same catalogue entry', () => {
  const matches = searchCatalogEntries(DEFAULT_SERVICE_CATALOG, 'break oil', 'all')
  assert.ok(matches.some((entry) => entry.name === 'Brake Oil'))
  const coolant = searchCatalogEntries(DEFAULT_SERVICE_CATALOG, 'coolent', 'all')
  assert.ok(coolant.some((entry) => entry.name === 'Coolant'))
  const gear = searchCatalogEntries(DEFAULT_SERVICE_CATALOG, 'geare oil', 'all')
  assert.ok(gear.some((entry) => entry.name === 'Gear Oil'))
})

test('addCatalogLine replaces a blank group and appends to a filled group', () => {
  const blank = [{ heading: '', lines: [{ description: '', category: 'labour', qty: 1, rate: '', gstPercent: '', priceMode: 'priced' }] }]
  const line = { description: 'Engine Oil', category: 'spares', qty: 1, rate: '', gstPercent: '', priceMode: 'priced' }
  const replaced = addCatalogLine(blank, 0, line)
  assert.equal(replaced.length, 1)
  assert.equal(replaced[0].lines.length, 1)
  assert.equal(replaced[0].lines[0].description, 'Engine Oil')
  const filled = [{ heading: 'Group', lines: [line] }]
  const appended = addCatalogLine(filled, 0, { ...line, description: 'Air Filter' })
  assert.equal(appended[0].lines.length, 2)
})

test('addPackageGroups replaces a blank default group', () => {
  const blank = [{ heading: '', lines: [{ description: '', category: 'labour', qty: 1, rate: '', gstPercent: '', priceMode: 'priced' }] }]
  const pkg = DEFAULT_SERVICE_PACKAGES.find((p) => p.name === 'General Check-up')
  const result = addPackageGroups(blank, pkg)
  assert.ok(result.length >= 1)
  assert.equal(result[0].heading, 'GENERAL CHECK UP')
})

test('normalizeSettings keeps an emptied saved list empty but fills missing defaults', () => {
  const empty = normalizeSettings({ services: [], serviceCatalog: [], servicePackages: [] })
  assert.deepEqual(empty.services, [])
  assert.deepEqual(empty.serviceCatalog, [])
  assert.deepEqual(empty.servicePackages, [])
  const missing = normalizeSettings({ services: [{ name: 'General service', defaultPrice: 1500, taxPercent: 18 }] })
  assert.ok(Array.isArray(missing.serviceCatalog) && missing.serviceCatalog.length > 0)
  assert.ok(Array.isArray(missing.servicePackages) && missing.servicePackages.length > 0)
})

test('default settings include catalogue and packages', () => {
  const s = createDefaultSettings()
  assert.ok(Array.isArray(s.serviceCatalog) && s.serviceCatalog.length > 100)
  assert.ok(Array.isArray(s.servicePackages) && s.servicePackages.length >= 8)
})

test('normalizeCatalogText maps spelling variants', () => {
  assert.equal(normalizeCatalogText('Break Oil'), 'brake oil')
  assert.equal(normalizeCatalogText('Coolent'), 'coolant')
})

test('catalogue and package lines work in estimates as they do in invoices', () => {
  const entry = { name: 'Brake Oil', group: 'brake', category: 'spares', defaultPrice: 250, taxPercent: 18, active: true }
  const pkg = {
    id: 'pkg_test',
    name: 'Brake Full Service',
    group: 'brake',
    active: true,
    groups: [{ heading: 'BRAKE', lines: [{ description: 'Brake Oil', category: 'spares', qty: 2, defaultPrice: 250, taxPercent: 18 }] }],
  }
  const items = addCatalogLine([], 0, lineFromCatalogEntry(entry))
  assert.equal(items[0].lines[0].description, 'Brake Oil')
  assert.equal(items[0].lines[0].rate, 250)
  assert.equal(items[0].lines[0].gstPercent, 18)
  const withPkg = addPackageGroups(items, pkg)
  assert.ok(withPkg.some((g) => g.heading === 'BRAKE'))
  const settings = createDefaultSettings()
  const normalized = normalizeEstimateInput({
    customerId: 'c1', customerName: 'Asha', vehicleId: 'v1', vehicleRegNo: 'KL01AB1234',
    date: '2026-12-24', items: items.map((g) => ({ heading: g.heading || 'General', lines: g.lines })),
  })
  assert.deepEqual(validateEstimate(normalized, settings), {})
  const totals = computeEstimateTotals(normalized, settings)
  assert.equal(totals.subtotal, 250)
  assert.equal(totals.totalGst, 45)
  assert.equal(totals.sparesSubtotal, 250)
})

test('editing the shared catalogue never changes a saved estimate or invoice', () => {
  const savedEstimate = {
    id: 'est_saved',
    items: [{ heading: 'Brake', lines: [{ description: 'Brake Oil', category: 'spares', qty: 1, rate: 250, gstPercent: 18, priceMode: 'priced' }] }],
  }
  const snapshot = JSON.stringify(savedEstimate)
  const edited = { ...DEFAULT_SERVICE_CATALOG[0], defaultPrice: 9999, taxPercent: 28 }
  const line = lineFromCatalogEntry(edited)
  assert.equal(line.description, edited.name)
  assert.equal(JSON.stringify(savedEstimate), snapshot)
  assert.equal(savedEstimate.items[0].lines[0].rate, 250)
})
