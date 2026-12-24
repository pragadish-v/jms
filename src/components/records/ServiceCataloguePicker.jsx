import { useMemo, useState } from 'react'
import { Plus, Search, X } from 'lucide-react'
import { useSettings } from '../../contexts/SettingsContext.jsx'
import {
  searchCatalogEntries,
  lineFromCatalogEntry,
  lineFromSavedService,
  normalizeCatalogText,
} from '../../utils/serviceCatalog.js'
import { formatCurrency } from '../../utils/format.js'
import { t } from '../../i18n/index.js'

export default function ServiceCataloguePicker({ items, onAddLine, onAddPackage, onClose }) {
  const { settings } = useSettings()
  const [search, setSearch] = useState('')
  const [groupFilter, setGroupFilter] = useState('all')
  const [targetIndex, setTargetIndex] = useState(Math.max(0, (items || []).length - 1))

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

  const groupLabels = (group) => t(`catalog.group.${group}`) || group

  const filteredSaved = useMemo(() => {
    const tokens = normalizeCatalogText(search).split(/\s+/).filter(Boolean)
    return savedServices.filter((service) => {
      if (!tokens.length) return true
      const haystack = normalizeCatalogText(service.name)
      return tokens.every((token) => haystack.includes(token))
    })
  }, [savedServices, search])

  const filteredCatalog = useMemo(() => {
    return searchCatalogEntries(catalog, search, groupFilter)
  }, [catalog, search, groupFilter])

  // Avoid showing the same name twice when a saved service duplicates a catalogue entry.
  const savedKeys = useMemo(() => new Set(filteredSaved.map((s) => normalizeCatalogText(s.name))), [filteredSaved])
  const dedupedCatalog = useMemo(
    () => filteredCatalog.filter((entry) => !savedKeys.has(normalizeCatalogText(entry.name))),
    [filteredCatalog, savedKeys],
  )

  const groupOptions = (items || []).map((group, index) => ({
    index,
    label: String(group && group.heading ? group.heading : '').trim() || `${t('invoices.form.items')} ${index + 1}`,
  }))

  return (
    <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{t('invoices.form.catalogButton')}</h3>
        <button type="button" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100" aria-label={t('invoices.form.catalogClose')}>
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Packages */}
      {packages.length > 0 && (
        <div className="mt-3">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{t('invoices.form.catalogPackages')}</p>
          <div className="flex flex-wrap gap-2">
            {packages.map((pkg) => (
              <button
                key={pkg.id}
                type="button"
                onClick={() => onAddPackage(pkg)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-medium text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50"
              >
                <Plus className="h-3.5 w-3.5" /> {pkg.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search + group filter */}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('invoices.form.catalogSearch')}
            className="min-h-11 w-full rounded-lg border border-slate-300 pl-10 pr-3 text-base"
          />
        </div>
        <select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} className="min-h-11 rounded-lg border border-slate-300 px-3 text-base">
          <option value="all">{t('invoices.form.catalogAllGroups')}</option>
          {groupIds.map((g) => <option key={g} value={g}>{groupLabels(g)}</option>)}
        </select>
      </div>

      {/* Target group */}
      {groupOptions.length > 1 && (
        <div className="mt-2 flex items-center gap-2 text-sm">
          <span className="text-slate-600">{t('invoices.form.catalogAddTo')}:</span>
          <select value={targetIndex} onChange={(e) => setTargetIndex(Number(e.target.value))} className="min-h-9 rounded-lg border border-slate-300 px-2 text-sm">
            {groupOptions.map((opt) => <option key={opt.index} value={opt.index}>{opt.label}</option>)}
          </select>
        </div>
      )}

      {/* Results */}
      <div className="mt-3 max-h-72 space-y-1 overflow-y-auto">
        {filteredSaved.map((service) => (
          <button
            key={`saved-${service.id}`}
            type="button"
            onClick={() => onAddLine(targetIndex, lineFromSavedService(service))}
            className="flex w-full items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-left text-sm ring-1 ring-slate-200 hover:bg-slate-50"
          >
            <span className="truncate font-medium text-slate-900">{service.name}</span>
            <span className="shrink-0 text-xs text-slate-500">
              {service.defaultPrice !== '' && service.defaultPrice != null ? formatCurrency(Number(service.defaultPrice)) : t('invoices.form.catalogPriceBlank')}
            </span>
          </button>
        ))}
        {dedupedCatalog.map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => onAddLine(targetIndex, lineFromCatalogEntry(entry))}
            className="flex w-full items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-left text-sm ring-1 ring-slate-200 hover:bg-slate-50"
          >
            <span className="truncate font-medium text-slate-900">{entry.name}</span>
            <span className="shrink-0 text-xs text-slate-500">
              {entry.defaultPrice !== '' && entry.defaultPrice != null ? formatCurrency(Number(entry.defaultPrice)) : t('invoices.form.catalogPriceBlank')}
            </span>
          </button>
        ))}
        {filteredSaved.length === 0 && dedupedCatalog.length === 0 && (
          <p className="py-4 text-center text-sm text-slate-500">{t('invoices.form.catalogNoResults')}</p>
        )}
      </div>

      <div className="mt-3 flex justify-end">
        <button type="button" onClick={onClose} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-4 text-sm font-medium text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50">
          {t('invoices.form.catalogClose')}
        </button>
      </div>
    </div>
  )
}
