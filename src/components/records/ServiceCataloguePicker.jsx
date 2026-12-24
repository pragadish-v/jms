import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Package, Plus, Search, Wrench, X } from 'lucide-react'
import { useSettings } from '../../contexts/SettingsContext.jsx'
import {
  searchCatalogEntries,
  lineFromCatalogEntry,
  lineFromSavedService,
  normalizeCatalogText,
} from '../../utils/serviceCatalog.js'
import { formatCurrency } from '../../utils/format.js'
import { t } from '../../i18n/index.js'

const PAGE = 60

function categoryLabel(category) {
  return t(`settings.services.categoryValue.${category}`)
}

function groupLabel(group) {
  const key = `catalog.group.${group}`
  const value = t(key)
  return value === key ? group : value
}

function priceText(value) {
  if (value === '' || value === null || value === undefined) return t('invoices.form.catalogPriceBlank')
  const number = Number(value)
  return Number.isFinite(number) ? formatCurrency(number) : t('invoices.form.catalogPriceBlank')
}

function matchesTokens(tokens, text) {
  if (!tokens.length) return true
  const haystack = normalizeCatalogText(text)
  return tokens.every((token) => haystack.includes(token))
}

// Service catalogue drawer. One search box finds saved services, catalogue
// items and packages together. Tap an item to add it to the bill and close.
// Use the box on the right of each row to pick more than one item, then press
// "Add selected". The drawer stays open until the user closes it.
export default function ServiceCataloguePicker({ items, onAddLine, onAddPackage, onClose }) {
  const { settings } = useSettings()
  const [search, setSearch] = useState('')
  const [groupFilter, setGroupFilter] = useState('all')
  const [targetIndex, setTargetIndex] = useState(Math.max(0, (items || []).length - 1))
  const [selected, setSelected] = useState([])
  const [visible, setVisible] = useState(PAGE)
  const searchRef = useRef(null)

  const savedServices = useMemo(
    () => (settings && Array.isArray(settings.services) ? settings.services.filter((s) => s && s.active !== false) : []),
    [settings],
  )
  const catalog = useMemo(
    () => (settings && Array.isArray(settings.serviceCatalog) ? settings.serviceCatalog : []),
    [settings],
  )
  const packages = useMemo(
    () => (settings && Array.isArray(settings.servicePackages) ? settings.servicePackages.filter((p) => p && p.active !== false) : []),
    [settings],
  )

  const groupIds = useMemo(() => {
    const ids = []
    const seen = new Set()
    catalog.forEach((entry) => {
      if (entry && entry.group && !seen.has(entry.group)) {
        seen.add(entry.group)
        ids.push(entry.group)
      }
    })
    return ids
  }, [catalog])

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (searchRef.current) searchRef.current.focus()
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
    }
  }, [onClose])

  useEffect(() => {
    setVisible(PAGE)
  }, [search, groupFilter])

  const tokens = useMemo(() => normalizeCatalogText(search).split(/\s+/).filter(Boolean), [search])

  const filteredSaved = useMemo(
    () => savedServices.filter((service) => matchesTokens(tokens, service.name)),
    [savedServices, tokens],
  )

  const filteredPackages = useMemo(
    () =>
      packages.filter((pkg) => {
        if (!tokens.length) return true
        const lines = (Array.isArray(pkg.groups) ? pkg.groups : []).flatMap((group) => [
          group && group.heading,
          ...((group && Array.isArray(group.lines) ? group.lines : []).map((line) => line && line.description)),
        ])
        return matchesTokens(tokens, [pkg.name, ...lines].join(' '))
      }),
    [packages, tokens],
  )

  const filteredCatalog = useMemo(
    () => searchCatalogEntries(catalog, search, groupFilter),
    [catalog, search, groupFilter],
  )

  // Avoid showing the same name twice when a saved service is also in the catalogue.
  const savedKeys = useMemo(
    () => new Set(filteredSaved.map((s) => normalizeCatalogText(s.name))),
    [filteredSaved],
  )
  const dedupedCatalog = useMemo(
    () => filteredCatalog.filter((entry) => !savedKeys.has(normalizeCatalogText(entry.name))),
    [filteredCatalog, savedKeys],
  )

  const totalCount = filteredPackages.length + filteredSaved.length + dedupedCatalog.length
  let budget = visible
  const shownPackages = filteredPackages.slice(0, Math.max(0, budget))
  budget -= shownPackages.length
  const shownSaved = filteredSaved.slice(0, Math.max(0, budget))
  budget -= shownSaved.length
  const shownCatalog = dedupedCatalog.slice(0, Math.max(0, budget))
  const shownCount = shownPackages.length + shownSaved.length + shownCatalog.length

  const groupOptions = (items || []).map((group, index) => ({
    index,
    label: String(group && group.heading ? group.heading : '').trim() || `${t('invoices.form.items')} ${index + 1}`,
  }))

  const toggleSelected = (key) => {
    setSelected((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]))
  }

  const addLineNow = (line) => {
    onAddLine(targetIndex, line)
    onClose()
  }

  const addPackageNow = (pkg) => {
    onAddPackage(pkg)
    onClose()
  }

  const addSelected = () => {
    if (selected.length === 0) return
    for (const key of selected) {
      const [kind, ...rest] = key.split(':')
      const id = rest.join(':')
      if (kind === 'package') {
        const pkg = packages.find((item) => item.id === id)
        if (pkg) onAddPackage(pkg)
      } else if (kind === 'saved') {
        const service = savedServices.find((item) => item.id === id)
        if (service) onAddLine(targetIndex, lineFromSavedService(service))
      } else if (kind === 'catalog') {
        const entry = catalog.find((item) => item.id === id)
        if (entry) onAddLine(targetIndex, lineFromCatalogEntry(entry))
      }
    }
    onClose()
  }

  const renderRow = ({ rowKey, title, sub, price, badge, badgeClass, onAdd, ariaLabel }) => {
    const isSelected = selected.includes(rowKey)
    return (
      <li key={rowKey} className="flex items-stretch gap-2">
        <button
          type="button"
          onClick={onAdd}
          aria-label={ariaLabel}
          className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 rounded-xl px-3 py-2 text-left ring-1 ring-slate-200 hover:bg-slate-50 active:bg-slate-100"
        >
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-slate-900">{title}</span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${badgeClass}`}>
                {badge}
              </span>
            </span>
            {sub ? <span className="mt-0.5 block truncate text-xs text-slate-500">{sub}</span> : null}
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold tabular-nums text-slate-800">
            {price}
            <Plus className="h-4 w-4 text-brand-700" aria-hidden="true" />
          </span>
        </button>
        <button
          type="button"
          onClick={() => toggleSelected(rowKey)}
          aria-pressed={isSelected}
          aria-label={`${isSelected ? 'Unselect' : 'Select'} ${title}`}
          className={`flex min-h-14 w-12 shrink-0 items-center justify-center rounded-xl ring-1 transition-colors ${
            isSelected
              ? 'bg-brand-800 text-white ring-brand-800'
              : 'bg-white text-slate-400 ring-slate-200 hover:bg-slate-50 hover:text-slate-600'
          }`}
        >
          {isSelected ? <Check className="h-5 w-5" aria-hidden="true" /> : <span className="h-4 w-4 rounded border border-current" aria-hidden="true" />}
        </button>
      </li>
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('invoices.form.catalogButton')}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="flex h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:h-[85dvh] sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">{t('invoices.form.catalogButton')}</h2>
            <p className="text-xs text-slate-500">Tap an item to add it to the bill. Tick boxes to add more than one.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
            aria-label={t('invoices.form.catalogClose')}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Search */}
        <div className="border-b border-slate-100 px-4 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('invoices.form.catalogSearch')}
              aria-label={t('invoices.form.catalogSearch')}
              autoComplete="off"
              className="min-h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select
              value={groupFilter}
              onChange={(event) => setGroupFilter(event.target.value)}
              aria-label={t('invoices.form.catalogAllGroups')}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-700"
            >
              <option value="all">{t('invoices.form.catalogAllGroups')}</option>
              {groupIds.map((group) => (
                <option key={group} value={group}>{groupLabel(group)}</option>
              ))}
            </select>
            {groupOptions.length > 1 && (
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                {t('invoices.form.catalogAddTo')}
                <select
                  value={targetIndex}
                  onChange={(event) => setTargetIndex(Number(event.target.value))}
                  className="min-h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-700"
                >
                  {groupOptions.map((option) => (
                    <option key={option.index} value={option.index}>{option.label}</option>
                  ))}
                </select>
              </label>
            )}
            <span className="ml-auto text-xs text-slate-500">{totalCount} found</span>
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {totalCount === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">{t('invoices.form.catalogNoResults')}</p>
          ) : (
            <div className="space-y-4">
              {shownPackages.length > 0 && (
                <section>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {t('invoices.form.catalogPackages')} ({filteredPackages.length})
                  </h3>
                  <ul className="space-y-1.5">
                    {shownPackages.map((pkg) => {
                      const lineCount = (Array.isArray(pkg.groups) ? pkg.groups : [])
                        .reduce((count, group) => count + ((group && Array.isArray(group.lines)) ? group.lines.length : 0), 0)
                      return renderRow({
                        rowKey: `package:${pkg.id}`,
                        title: pkg.name,
                        sub: groupLabel(pkg.group),
                        price: `${lineCount} items`,
                        badge: 'Package',
                        badgeClass: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
                        onAdd: () => addPackageNow(pkg),
                        ariaLabel: `Add package ${pkg.name}`,
                      })
                    })}
                  </ul>
                </section>
              )}

              {shownSaved.length > 0 && (
                <section>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Saved services ({filteredSaved.length})
                  </h3>
                  <ul className="space-y-1.5">
                    {shownSaved.map((service) =>
                      renderRow({
                        rowKey: `saved:${service.id}`,
                        title: service.name,
                        sub: categoryLabel(service.category),
                        price: priceText(service.defaultPrice),
                        badge: 'Service',
                        badgeClass: 'bg-brand-50 text-brand-800 ring-1 ring-brand-100',
                        onAdd: () => addLineNow(lineFromSavedService(service)),
                        ariaLabel: `Add ${service.name}`,
                      }),
                    )}
                  </ul>
                </section>
              )}

              {shownCatalog.length > 0 && (
                <section>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Service catalogue ({dedupedCatalog.length})
                  </h3>
                  <ul className="space-y-1.5">
                    {shownCatalog.map((entry) =>
                      renderRow({
                        rowKey: `catalog:${entry.id}`,
                        title: entry.name,
                        sub: [categoryLabel(entry.category), groupLabel(entry.group)].filter(Boolean).join(' · '),
                        price: priceText(entry.defaultPrice),
                        badge: 'Item',
                        badgeClass: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
                        onAdd: () => addLineNow(lineFromCatalogEntry(entry)),
                        ariaLabel: `Add ${entry.name}`,
                      }),
                    )}
                  </ul>
                </section>
              )}

              {totalCount > shownCount && (
                <button
                  type="button"
                  onClick={() => setVisible((count) => count + PAGE)}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-xl px-4 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50"
                >
                  Show more ({totalCount - shownCount})
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 border-t border-slate-200 px-4 py-3">
          {selected.length > 0 && (
            <span className="mr-auto hidden text-xs text-slate-500 sm:block">
              <Package className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
              {selected.length} selected
            </span>
          )}
          <button
            type="button"
            onClick={addSelected}
            disabled={selected.length === 0}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-800 px-4 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add selected{selected.length > 0 ? ` (${selected.length})` : ''}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-12 flex-1 items-center justify-center rounded-xl px-4 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 sm:flex-none"
          >
            {t('invoices.form.catalogClose')}
          </button>
        </div>
      </div>
    </div>
  )
}
