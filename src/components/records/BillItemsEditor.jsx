import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Plus, Trash2, Wrench } from 'lucide-react'
import { useSettings } from '../../contexts/SettingsContext.jsx'
import {
  SERVICE_CATEGORIES,
  addCatalogLine,
  addPackageGroups,
  normalizeCatalogText,
  searchCatalogEntries,
  lineFromCatalogEntry,
  lineFromSavedService,
} from '../../utils/serviceCatalog.js'
import { isNoChargeLine } from '../../utils/estimates.js'
import { formatCurrency } from '../../utils/format.js'
import { fieldError, inputClass } from '../settings/Fields.jsx'
import ServiceCataloguePicker from './ServiceCataloguePicker.jsx'
import { t } from '../../i18n/index.js'

const DEFAULT_GST_BY_CATEGORY = { spares: 28, labour: 18, machineries: 18, tinkering: 18, painting: 18 }
const defaultGstPercent = (category) => DEFAULT_GST_BY_CATEGORY[String(category || '').toLowerCase()] ?? 18
const EMPTY_LINE = { description: '', hsnSac: '', category: 'labour', qty: '1', rate: '', gstPercent: defaultGstPercent('labour'), priceMode: 'priced' }
const EMPTY_GROUP = { heading: '', lines: [{ ...EMPTY_LINE }] }

// Small field label shown above inputs on tablets and phones. On wide screens
// the single header row above the items labels the same columns.
function Cell({ label, children, className = '' }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500 xl:hidden">
        {label}
      </span>
      {children}
    </div>
  )
}

// Items editor shared by Create Bill and Create Estimate.
// Flat list by default (one simple list of items). Groups are optional and
// start collapsed only when the user chooses to hide them. Descriptions have
// a searchable autocomplete from saved services and the service catalogue.
export default function BillItemsEditor({
  items,
  computedItems = [],
  errors = {},
  updateItems,
  ns = 'invoices.form',
  billType = 'gst',
}) {
  const { settings } = useSettings()
  const defaultHsn = (category) => {
    const tax = (settings && settings.tax) || {}
    const isSpares = String(category || '').toLowerCase() === 'spares'
    return String((isSpares ? tax.hsnGoods : tax.sacServices) || '').trim()
  }
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [collapsed, setCollapsed] = useState({})
  const [suggestAt, setSuggestAt] = useState('')

  const groups = Array.isArray(items) && items.length > 0 ? items : [EMPTY_GROUP]
  const multi = groups.length > 1

  const savedServices = useMemo(
    () => (settings && Array.isArray(settings.services) ? settings.services.filter((s) => s && s.active !== false) : []),
    [settings],
  )
  const catalog = useMemo(
    () => (settings && Array.isArray(settings.serviceCatalog) ? settings.serviceCatalog : []),
    [settings],
  )
  const gstRates = settings && settings.tax && Array.isArray(settings.tax.rates) ? settings.tax.rates : []

  const patchGroup = (gi, patch) => {
    updateItems((current) =>
      (current.length ? current : [EMPTY_GROUP]).map((group, index) => (index === gi ? { ...group, ...patch } : group)),
    )
  }

  const patchLine = (gi, li, patch) => {
    updateItems((current) =>
      (current.length ? current : [EMPTY_GROUP]).map((group, index) => {
        if (index !== gi) return group
        const lines = Array.isArray(group.lines) && group.lines.length ? group.lines : [{ ...EMPTY_LINE }]
        return { ...group, lines: lines.map((line, lineIndex) => (lineIndex === li ? { ...line, ...patch } : line)) }
      }),
    )
  }

  const addLine = (gi) => {
    updateItems((current) =>
      (current.length ? current : [EMPTY_GROUP]).map((group, index) =>
        index === gi ? { ...group, lines: [...(group.lines || []), { ...EMPTY_LINE, hsnSac: defaultHsn('labour') }] } : group,
      ),
    )
  }

  const addGroup = () => {
    updateItems((current) => [...(current.length ? current : [EMPTY_GROUP]), { ...EMPTY_GROUP, lines: [{ ...EMPTY_LINE, hsnSac: defaultHsn('labour') }] }])
    setCollapsed({})
  }

  const removeGroup = (gi) => {
    updateItems((current) => {
      const next = (current.length ? current : [EMPTY_GROUP]).filter((_, index) => index !== gi)
      return next.length ? next : [{ ...EMPTY_GROUP, lines: [{ ...EMPTY_LINE }] }]
    })
  }

  const removeLine = (gi, li) => {
    updateItems((current) =>
      (current.length ? current : [EMPTY_GROUP]).map((group, index) => {
        if (index !== gi) return group
        const lines = (group.lines || []).filter((_, lineIndex) => lineIndex !== li)
        return { ...group, lines: lines.length ? lines : [{ ...EMPTY_LINE }] }
      }),
    )
  }

  // Type-ahead suggestions for the item description from saved services and
  // the built-in service catalogue.
  const suggestions = useMemo(() => {
    if (!suggestAt) return []
    const [gi, li] = suggestAt.split('-').map(Number)
    const group = groups[gi]
    const line = group && Array.isArray(group.lines) ? group.lines[li] : null
    const term = String((line && line.description) || '').trim()
    const tokens = normalizeCatalogText(term).split(/\s+/).filter(Boolean)
    if (tokens.length === 0) return []
    const out = []
    const seen = new Set()
    const push = (suggestion) => {
      const key = normalizeCatalogText(suggestion.name)
      if (!key || seen.has(key)) return
      seen.add(key)
      out.push(suggestion)
    }
    for (const service of savedServices) {
      if (out.length >= 8) break
      const haystack = normalizeCatalogText(service.name)
      if (tokens.every((token) => haystack.includes(token))) {
        push({
          key: `saved-${service.id}`,
          name: service.name,
          kind: 'Service',
          category: service.category,
          price: service.defaultPrice,
          line: lineFromSavedService(service),
        })
      }
    }
    for (const entry of searchCatalogEntries(catalog, term, 'all')) {
      if (out.length >= 8) break
      push({
        key: `catalog-${entry.id}`,
        name: entry.name,
        kind: 'Catalogue',
        category: entry.category,
        price: entry.defaultPrice,
        line: lineFromCatalogEntry(entry),
      })
    }
    return out.slice(0, 8)
  }, [suggestAt, groups, savedServices, catalog])

  const applySuggestion = (gi, li, suggestion) => {
    const currentLine = groups[gi] && Array.isArray(groups[gi].lines) ? groups[gi].lines[li] : null
    patchLine(gi, li, {
      description: suggestion.line.description,
      category: suggestion.line.category,
      rate: suggestion.line.rate,
      gstPercent: suggestion.line.gstPercent,
      ...(currentLine && String(currentLine.hsnSac || '').trim() ? {} : { hsnSac: defaultHsn(suggestion.line.category) }),
      priceMode: 'priced',
    })
    setSuggestAt('')
  }

  const toggleNoCharge = (gi, li, checked) => {
    patchLine(gi, li, { priceMode: checked ? 'included' : 'priced' })
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{t(`${ns}.items`)}</h2>
          <p className="mt-0.5 text-xs text-slate-500">Type a service or part, or pick from the service catalogue.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={addGroup}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-brand-800 ring-1 ring-slate-200 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t(`${ns}.addGroup`)}
          </button>
          <button
            type="button"
            onClick={() => setCatalogOpen(true)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-800 px-4 text-sm font-semibold text-white hover:bg-brand-700"
          >
            <Wrench className="h-4 w-4" aria-hidden="true" />
            {t('invoices.form.catalogButton')}
          </button>
        </div>
      </div>

      {errors.items && (
        <p className="mt-2 text-sm font-medium text-red-600" role="alert">{t(errors.items)}</p>
      )}

      <div className="mt-3 space-y-3">
        {groups.map((group, gi) => {
          const groupLines = Array.isArray(group.lines) && group.lines.length ? group.lines : [EMPTY_LINE]
          const showGroupHeader = multi || String(group.heading || '').trim() !== ''
          const isCollapsed = Boolean(collapsed[gi])
          const groupSubtotal = computedItems[gi] ? computedItems[gi].subtotal : 0
          return (
            <div
              key={gi}
              className={multi ? 'rounded-2xl border border-slate-200 bg-slate-50/60 p-3 sm:p-4' : ''}
            >
              {showGroupHeader && (
                <div className="flex items-center gap-2">
                  {multi && (
                    <button
                      type="button"
                      onClick={() => setCollapsed((current) => ({ ...current, [gi]: !current[gi] }))}
                      aria-expanded={!isCollapsed}
                      aria-label={isCollapsed ? 'Show group items' : 'Hide group items'}
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-white"
                    >
                      {isCollapsed ? <ChevronDown className="h-5 w-5" aria-hidden="true" /> : <ChevronUp className="h-5 w-5" aria-hidden="true" />}
                    </button>
                  )}
                  <div className="min-w-0 flex-1">
                    <input
                      type="text"
                      value={group.heading ?? ''}
                      onChange={(event) => patchGroup(gi, { heading: event.target.value })}
                      placeholder={t(`${ns}.groupHeading`)}
                      aria-label={t(`${ns}.groupHeading`)}
                      className={inputClass(Boolean(errors[`items.${gi}.heading`]))}
                    />
                    {errors[`items.${gi}.heading`] && (
                      <p className="mt-1 text-xs font-medium text-red-600" role="alert">{t(errors[`items.${gi}.heading`])}</p>
                    )}
                  </div>
                  {(multi || String(group.heading || '').trim() !== '') && (
                    <button
                      type="button"
                      onClick={() => removeGroup(gi)}
                      aria-label={t(`${ns}.removeGroup`)}
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}

              {!isCollapsed && (
                <>
                  {/* Column headings for wide screens */}
                  {groupLines.length > 0 && (
                    <div className="mt-2 hidden grid-cols-[minmax(0,1fr)_8rem_4.5rem_5.75rem_5.25rem_5rem_6.5rem_2.75rem] items-center gap-2 px-1 pb-1 text-[11px] font-medium uppercase tracking-wide text-slate-500 xl:grid">
                      <span>{t(`${ns}.description`)}</span>
                      <span>{t(`${ns}.category`)}</span>
                      <span className="text-right">{t(`${ns}.qty`)}</span>
                      <span className="text-right">{t(`${ns}.rate`)}</span>
                      <span className="text-right">{t(`${ns}.gst`)}</span>
                      <span className="text-center">{t(`${ns}.included`)}</span>
                      <span className="text-right">{t(`${ns}.amount`)}</span>
                      <span><span className="sr-only">{t(`${ns}.removeLine`)}</span></span>
                    </div>
                  )}

                  <div className={multi ? 'mt-2 space-y-3' : 'mt-2 space-y-3 xl:space-y-0 xl:overflow-hidden xl:rounded-2xl xl:border xl:border-slate-200 xl:bg-white'}>
                    {groupLines.map((line, li) => {
                      const computedGroup = computedItems[gi]
                      const computed = (computedGroup && computedGroup.lines && computedGroup.lines[li]) || {}
                      const noCharge = isNoChargeLine(line)
                      const gstOff = noCharge || billType === 'non_gst'
                      const fieldKey = `${gi}-${li}`
                      const showSuggestions = suggestAt === fieldKey && suggestions.length > 0
                      const rateEmpty = line.rate === '' || line.rate === null || line.rate === undefined
                      const amountLabel = noCharge
                        ? t(`${ns}.incl`)
                        : rateEmpty
                          ? '—'
                          : formatCurrency(computed.amount != null ? computed.amount : 0)
                      return (
                        <div
                          key={li}
                          className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-white p-3 xl:grid-cols-[minmax(0,1fr)_8rem_4.5rem_5.75rem_5.25rem_5rem_6.5rem_2.75rem] xl:items-center xl:gap-2 xl:rounded-none xl:border-0 xl:border-b xl:border-slate-100 xl:p-2 xl:last:border-b-0"
                        >
                          {/* Description with type-ahead */}
                          <div className="col-span-2 min-w-0 xl:col-span-1">
                            <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500 xl:hidden">
                              {t(`${ns}.description`)}
                            </span>
                            <div className="relative flex items-start gap-2">
                              <div className="relative min-w-0 flex-1">
                                <input
                                  type="text"
                                  value={line.description ?? ''}
                                  onChange={(event) => {
                                    patchLine(gi, li, { description: event.target.value })
                                    setSuggestAt(fieldKey)
                                  }}
                                  onFocus={() => setSuggestAt(fieldKey)}
                                  onBlur={() => {
                                    // Let a click on a suggestion finish before the list closes.
                                    window.setTimeout(() => {
                                      setSuggestAt((current) => (current === fieldKey ? '' : current))
                                    }, 150)
                                  }}
                                  placeholder="Search or type a service or part"
                                  aria-label={t(`${ns}.description`)}
                                  autoComplete="off"
                                  maxLength={200}
                                  className={inputClass(Boolean(fieldError(errors, `items.${gi}.${li}.description`)))}
                                />
                                {showSuggestions && (
                                  <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl bg-white py-1 shadow-lg ring-1 ring-slate-200">
                                    {suggestions.map((suggestion) => (
                                      <li key={suggestion.key}>
                                        <button
                                          type="button"
                                          onMouseDown={(event) => event.preventDefault()}
                                          onClick={() => applySuggestion(gi, li, suggestion)}
                                          className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left hover:bg-slate-50"
                                        >
                                          <span className="min-w-0">
                                            <span className="block truncate text-sm font-medium text-slate-900">{suggestion.name}</span>
                                            <span className="block truncate text-xs text-slate-500">
                                              {t(`settings.services.categoryValue.${suggestion.category}`)} · {suggestion.kind}
                                            </span>
                                          </span>
                                          <span className="shrink-0 text-xs text-slate-500">
                                            {suggestion.price !== '' && suggestion.price != null
                                              ? formatCurrency(Number(suggestion.price))
                                              : t('invoices.form.catalogPriceBlank')}
                                          </span>
                                        </button>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                              {billType !== 'non_gst' && (
                                <input
                                  type="text"
                                  aria-label="HSN/SAC"
                                  placeholder="HSN/SAC"
                                  value={line.hsnSac ?? ''}
                                  onChange={(event) => patchLine(gi, li, { hsnSac: event.target.value })}
                                  className={`${inputClass(false)} mt-1`}
                                  maxLength={20}
                                />
                              )}
                              {/* Remove button on the description row for tablets and phones */}
                              <button
                                type="button"
                                onClick={() => removeLine(gi, li)}
                                aria-label={t(`${ns}.removeLine`)}
                                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700 xl:hidden"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                            {fieldError(errors, `items.${gi}.${li}.description`) && (
                              <p className="mt-1 text-xs font-medium text-red-600" role="alert">
                                {t(fieldError(errors, `items.${gi}.${li}.description`))}
                              </p>
                            )}
                          </div>

                          <Cell label={t(`${ns}.category`)}>
                            <select
                              aria-label={t(`${ns}.category`)}
                              value={line.category || 'labour'}
                              onChange={(event) => {
                                const category = event.target.value
                                patchLine(gi, li, {
                                  category,
                                  gstPercent: defaultGstPercent(category),
                                  ...(String(line.hsnSac || '').trim() ? {} : { hsnSac: defaultHsn(category) }),
                                })
                              }}
                              className={inputClass(false)}
                            >
                              {SERVICE_CATEGORIES.map((category) => (
                                <option key={category} value={category}>
                                  {t(`settings.services.categoryValue.${category}`)}
                                </option>
                              ))}
                            </select>
                          </Cell>

                          <Cell label={t(`${ns}.qty`)}>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              step="1"
                              aria-label={t(`${ns}.qty`)}
                              value={line.qty ?? ''}
                              onChange={(event) => patchLine(gi, li, { qty: event.target.value })}
                              className={`${inputClass(Boolean(fieldError(errors, `items.${gi}.${li}.qty`)))} text-right tabular-nums`}
                            />
                          </Cell>

                          <Cell label={t(`${ns}.rate`)}>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              inputMode="decimal"
                              aria-label={t(`${ns}.rate`)}
                              value={line.rate ?? ''}
                              readOnly={noCharge}
                              placeholder={noCharge ? t(`${ns}.incl`) : ''}
                              onChange={(event) => patchLine(gi, li, { rate: event.target.value })}
                              onFocus={() => {
                                if (noCharge) patchLine(gi, li, { priceMode: 'priced' })
                              }}
                              style={noCharge ? { backgroundColor: '#f1f5f9', color: '#94a3b8' } : undefined}
                              className={`${inputClass(Boolean(fieldError(errors, `items.${gi}.${li}.rate`)))} text-right tabular-nums${noCharge ? ' cursor-pointer' : ''}`}
                            />
                          </Cell>

                          <Cell label={t(`${ns}.gst`)}>
                            <select
                              aria-label={t(`${ns}.gst`)}
                              value={billType === 'non_gst' ? '0' : line.gstPercent === null || line.gstPercent === '' || line.gstPercent === undefined ? '' : line.gstPercent}
                              onChange={(event) => patchLine(gi, li, { gstPercent: event.target.value })}
                              disabled={gstOff}
                              className={`${inputClass(Boolean(fieldError(errors, `items.${gi}.${li}.gst`)))} text-right tabular-nums${gstOff ? ' cursor-not-allowed opacity-50' : ''}`}
                            >
                              <option value="">{t(`${ns}.gstDefault`)}</option>
                              {gstRates.map((rate) => (
                                <option key={rate.id} value={rate.percent}>{rate.label}</option>
                              ))}
                            </select>
                          </Cell>

                          <Cell label={t(`${ns}.included`)}>
                            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-700 xl:justify-center">
                              <input
                                type="checkbox"
                                checked={noCharge}
                                onChange={(event) => toggleNoCharge(gi, li, event.target.checked)}
                                aria-label={t(`${ns}.included`)}
                                className="h-5 w-5 accent-brand-800"
                              />
                              <span className="sr-only">{t(`${ns}.included`)}</span>
                            </label>
                          </Cell>

                          <Cell label={t(`${ns}.amount`)} className="text-right">
                            <span className="block py-2 text-sm font-semibold tabular-nums text-slate-900 xl:py-0">
                              {amountLabel}
                            </span>
                          </Cell>

                          <div className="hidden justify-center xl:flex">
                            <button
                              type="button"
                              onClick={() => removeLine(gi, li)}
                              aria-label={t(`${ns}.removeLine`)}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>

                          {(fieldError(errors, `items.${gi}.${li}.qty`) || fieldError(errors, `items.${gi}.${li}.rate`) || fieldError(errors, `items.${gi}.${li}.gst`)) && (
                            <p role="alert" className="col-span-full mt-1 text-xs font-medium text-red-600 xl:col-span-8">
                              {t(fieldError(errors, `items.${gi}.${li}.qty`) || fieldError(errors, `items.${gi}.${li}.rate`) || fieldError(errors, `items.${gi}.${li}.gst`))}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>

                  <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      type="button"
                      onClick={() => addLine(gi)}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 text-sm font-medium text-brand-800 hover:bg-brand-50"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      {t(`${ns}.addLine`)}
                    </button>
                    {multi && (
                      <p className="text-sm font-semibold tabular-nums text-slate-700">
                        {t(`${ns}.groupSubtotal`)}: {formatCurrency(groupSubtotal)}
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          )
        })}
      </div>

      {catalogOpen && (
        <ServiceCataloguePicker
          items={groups}
          onAddLine={(targetIndex, line) => updateItems((current) => addCatalogLine(current.length ? current : [EMPTY_GROUP], targetIndex, line))}
          onAddPackage={(pkg) => updateItems((current) => addPackageGroups(current.length ? current : [EMPTY_GROUP], pkg))}
          onClose={() => setCatalogOpen(false)}
        />
      )}
    </div>
  )
}
