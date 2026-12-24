import {
  CATALOG_GROUP_IDS,
  DEFAULT_SERVICE_CATALOG,
  DEFAULT_SERVICE_PACKAGES,
} from '../config/serviceCatalog.js'

// One shared billing category list for invoices, estimates, quotations,
// the service catalogue and Settings > Services.
export const SERVICE_CATEGORIES = ['spares', 'labour', 'machineries', 'tinkering', 'painting']

export const CATALOG_GROUP_LABEL_KEYS = {
  engine: 'catalog.group.engine',
  brake: 'catalog.group.brake',
  suspension: 'catalog.group.suspension',
  steering: 'catalog.group.steering',
  electrical: 'catalog.group.electrical',
  ac: 'catalog.group.ac',
  radiator: 'catalog.group.radiator',
  tinkering: 'catalog.group.tinkering',
  general_checkup: 'catalog.group.general_checkup',
  clutch_transmission: 'catalog.group.clutch_transmission',
  wheel: 'catalog.group.wheel',
  doors: 'catalog.group.doors',
  body: 'catalog.group.body',
  exhaust: 'catalog.group.exhaust',
  timing_belt: 'catalog.group.timing_belt',
  other: 'catalog.group.other',
}

const SPELLING_MAP = {
  break: 'brake',
  coolent: 'coolant',
  geare: 'gear',
  geeres: 'grease',
  griece: 'grease',
  greece: 'grease',
  grece: 'grease',
  greese: 'grease',
  stearing: 'steering',
  watter: 'water',
  wipper: 'wiper',
  reare: 'rear',
  batery: 'battery',
  tencener: 'tensioner',
  alingent: 'alignment',
  alenment: 'alignment',
  alinement: 'alignment',
  alinment: 'alignment',
  sylinder: 'cylinder',
  clinder: 'cylinder',
  flued: 'fluid',
  past: 'paste',
  beding: 'beading',
  tinkring: 'tinkering',
  tinkiring: 'tinkering',
  tinkring: 'tinkering',
  chease: 'chassis',
  drishaft: 'driveshaft',
  remot: 'remote',
  frent: 'front',
  tyer: 'tyre',
  boonet: 'bonnet',
  solinoid: 'solenoid',
  rectifer: 'rectifier',
  sestem: 'system',
  electrol: 'electrical',
  radater: 'radiator',
  realy: 'relay',
  plof: 'flap',
  flop: 'flap',
  leth: 'lathe',
  pypas: 'bypass',
  retten: 'return',
  weldind: 'welding',
  orin: 'oring',
  dick: 'deck',
  dicky: 'dicky',
  radator: 'radiator',
  sestem: 'system',
  'break': 'brake',
}

export function normalizeCatalogText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((token) => SPELLING_MAP[token] || token)
    .join(' ')
}

export function cloneCatalogEntry(entry, index) {
  return {
    id: String(entry && entry.id ? entry.id : `cat_${index + 1}`),
    name: String(entry && entry.name ? entry.name : '').trim(),
    group: CATALOG_GROUP_IDS.includes(entry && entry.group) ? entry.group : 'other',
    category: SERVICE_CATEGORIES.includes(entry && entry.category) ? entry.category : 'labour',
    aliases: Array.isArray(entry && entry.aliases)
      ? entry.aliases.map((alias) => String(alias || '').trim()).filter(Boolean)
      : [],
    defaultPrice: (entry && entry.defaultPrice === '' || entry && entry.defaultPrice == null)
      ? ''
      : Number(entry.defaultPrice),
    taxPercent: (entry && entry.taxPercent === '' || entry && entry.taxPercent == null)
      ? ''
      : Number(entry.taxPercent),
    active: entry ? entry.active !== false : true,
  }
}

export function clonePackageLine(line, index) {
  return {
    description: String(line && line.description ? line.description : '').trim(),
    category: SERVICE_CATEGORIES.includes(line && line.category) ? line.category : 'labour',
    qty: Math.max(1, Number.isFinite(Number(line && line.qty)) ? Number(line.qty) : 1),
    defaultPrice: (line && line.defaultPrice === '' || line && line.defaultPrice == null)
      ? ''
      : Number(line.defaultPrice),
    taxPercent: (line && line.taxPercent === '' || line && line.taxPercent == null)
      ? ''
      : Number(line.taxPercent),
  }
}

export function clonePackageGroup(group, index) {
  const lines = Array.isArray(group && group.lines) ? group.lines : []
  return {
    heading: String(group && group.heading ? group.heading : '').trim(),
    lines: lines.map(clonePackageLine),
  }
}

export function clonePackage(pkg, index) {
  const groups = Array.isArray(pkg && pkg.groups) ? pkg.groups : []
  const normalizedGroups = groups.map(clonePackageGroup).filter((group) => group.lines.length)
  return {
    id: String(pkg && pkg.id ? pkg.id : `pkg_${index + 1}`),
    name: String(pkg && pkg.name ? pkg.name : '').trim(),
    group: CATALOG_GROUP_IDS.includes(pkg && pkg.group) ? pkg.group : 'other',
    active: pkg ? pkg.active !== false : true,
    groups: normalizedGroups.length ? normalizedGroups : [{ heading: String(pkg && pkg.name ? pkg.name : '').trim(), lines: [] }],
  }
}

export function cloneDefaultCatalog() {
  return DEFAULT_SERVICE_CATALOG.map((entry, index) => cloneCatalogEntry(entry, index))
}

export function cloneDefaultPackages() {
  return DEFAULT_SERVICE_PACKAGES.map((pkg, index) => clonePackage(pkg, index))
}

export function normalizeCatalogEntries(value) {
  if (!Array.isArray(value)) return cloneDefaultCatalog()
  return value.map(cloneCatalogEntry)
}

export function normalizePackages(value) {
  if (!Array.isArray(value)) return cloneDefaultPackages()
  const normalized = value.map(clonePackage)
  return normalized
}

export function searchCatalogEntries(entries, query, group) {
  const normalizedQuery = normalizeCatalogText(query)
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean)
  return (Array.isArray(entries) ? entries : [])
    .filter((entry) => entry && entry.active !== false)
    .filter((entry) => !group || group === 'all' || entry.group === group)
    .filter((entry) => {
      if (!tokens.length) return true
      const haystack = normalizeCatalogText([entry.name, ...(entry.aliases || [])].join(' '))
      return tokens.every((token) => haystack.includes(token))
    })
    .sort((a, b) => {
      if (tokens.length) {
        const aName = normalizeCatalogText(a.name)
        const bName = normalizeCatalogText(b.name)
        const aStarts = tokens.every((token) => aName.startsWith(token)) ? 1 : 0
        const bStarts = tokens.every((token) => bName.startsWith(token)) ? 1 : 0
        if (aStarts !== bStarts) return bStarts - aStarts
      }
      if (a.name.length !== b.name.length) return a.name.length - b.name.length
      return String(a.name).localeCompare(String(b.name))
    })
}

export function lineFromCatalogEntry(entry) {
  return {
    description: String(entry && entry.name ? entry.name : '').trim(),
    category: SERVICE_CATEGORIES.includes(entry && entry.category) ? entry.category : 'labour',
    qty: 1,
    rate: entry && entry.defaultPrice === '' ? '' : Number(entry.defaultPrice),
    gstPercent: entry && entry.taxPercent === '' ? '' : Number(entry.taxPercent),
    priceMode: 'priced',
  }
}

export function lineFromSavedService(service) {
  return {
    description: String(service && service.name ? service.name : '').trim(),
    category: SERVICE_CATEGORIES.includes(service && service.category) ? service.category : 'labour',
    qty: 1,
    rate: service && service.defaultPrice === '' ? '' : Number(service.defaultPrice),
    gstPercent: service && service.taxPercent === '' ? '' : Number(service.taxPercent),
    priceMode: 'priced',
  }
}

export function groupsFromPackage(pkg) {
  return (pkg && Array.isArray(pkg.groups) ? pkg.groups : [])
    .map((group) => ({
      heading: String(group && group.heading ? group.heading : pkg && pkg.name ? pkg.name : '').trim(),
      lines: Array.isArray(group && group.lines)
        ? group.lines.map((line) => ({
            description: String(line && line.description ? line.description : '').trim(),
            category: SERVICE_CATEGORIES.includes(line && line.category) ? line.category : 'labour',
            qty: Math.max(1, Number.isFinite(Number(line && line.qty)) ? Number(line.qty) : 1),
            rate: line && line.defaultPrice === '' ? '' : Number(line.defaultPrice),
            gstPercent: line && line.taxPercent === '' ? '' : Number(line.taxPercent),
            priceMode: 'priced',
          }))
        : [],
    }))
    .filter((group) => group.lines.length)
}

export function isBlankLine(line) {
  return (
    !line ||
    (String(line.description || '').trim() === '' &&
      (line.rate === '' || line.rate == null) &&
      (line.gstPercent === '' || line.gstPercent == null))
  )
}

export function isBlankGroup(group) {
  if (!group) return true
  if (String(group.heading || '').trim() !== '') return false
  if (!Array.isArray(group.lines) || !group.lines.length) return true
  return group.lines.every(isBlankLine)
}

export function addCatalogLine(items, targetIndex, line) {
  const current = Array.isArray(items) ? items.map((group) => ({ ...group, lines: Array.isArray(group.lines) ? group.lines.map((item) => ({ ...item })) : [] })) : []
  if (!current.length) {
    return [{ heading: '', lines: [line] }]
  }
  const index = Number.isInteger(targetIndex) && targetIndex >= 0 && targetIndex < current.length
    ? targetIndex
    : current.length - 1
  if (isBlankGroup(current[index])) {
    current[index] = { heading: '', lines: [line] }
  } else {
    current[index].lines = [...current[index].lines, line]
  }
  return current
}

export function addPackageGroups(items, pkg) {
  const groups = groupsFromPackage(pkg)
  if (!groups.length) return items
  const current = Array.isArray(items) ? items.map((group) => ({ ...group, lines: Array.isArray(group.lines) ? group.lines.map((item) => ({ ...item })) : [] })) : []
  if (current.length === 1 && isBlankGroup(current[0])) {
    return groups
  }
  return [...current, ...groups]
}

export function duplicateCatalogEntries(entries) {
  const seen = new Map()
  const duplicates = []
  ;(Array.isArray(entries) ? entries : []).forEach((entry, index) => {
    const key = normalizeCatalogText(entry && entry.name)
    if (!key) return
    if (seen.has(key)) duplicates.push({ name: entry.name, index, firstIndex: seen.get(key) })
    else seen.set(key, index)
  })
  return duplicates
}

export function duplicatePackageEntries(packages) {
  const seen = new Map()
  const duplicates = []
  ;(Array.isArray(packages) ? packages : []).forEach((pkg, index) => {
    const key = normalizeCatalogText(pkg && pkg.name)
    if (!key) return
    if (seen.has(key)) duplicates.push({ name: pkg.name, index, firstIndex: seen.get(key) })
    else seen.set(key, index)
  })
  return duplicates
}
