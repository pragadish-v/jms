import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Package, Plus, Search } from 'lucide-react'
import useDebouncedValue from '../hooks/useDebouncedValue.js'
import { listParts, searchParts } from '../services/firebase/parts.js'
import { isLowStock, partErrorMessage } from '../utils/parts.js'
import { InfoNote, inputClass } from '../components/settings/Fields.jsx'
import LoadError from '../components/records/LoadError.jsx'
import { t } from '../i18n/index.js'

const PAGE_SIZE = 20

const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50'

// Spare parts list with prefix search and a low-stock filter.
// One-time paginated reads only. No whole-collection download.
export default function PartsPage() {
  const [term, setTerm] = useState('')
  const debounced = useDebouncedValue(term, 350)
  const [lowOnly, setLowOnly] = useState(false)
  const [items, setItems] = useState([])
  const [cursor, setCursor] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const moreLock = useRef(false)
  const searchText = debounced.trim()

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    setItems([])
    setCursor(null)
    const run = searchText
      ? searchParts(searchText, { pageSize: PAGE_SIZE }).then((list) => ({ search: true, list }))
      : listParts({ pageSize: PAGE_SIZE }).then((page) => ({ search: false, page }))

    run
      .then((result) => {
        if (!active) return
        if (result.search) {
          setItems(result.list)
          setCursor(null)
        } else {
          setItems(result.page.items)
          setCursor(result.page.cursor)
        }
        setLoading(false)
      })
      .catch((err) => {
        if (!active) return
        setError(partErrorMessage(err))
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [searchText, reloadKey])

  const loadMore = async () => {
    if (moreLock.current || loadingMore || !cursor || searchText) return
    moreLock.current = true
    setLoadingMore(true)
    setError('')
    try {
      const page = await listParts({ pageSize: PAGE_SIZE, cursor })
      setItems((current) => [...current, ...page.items])
      setCursor(page.cursor)
    } catch (err) {
      setError(partErrorMessage(err))
    } finally {
      moreLock.current = false
      setLoadingMore(false)
    }
  }

  const shown = lowOnly ? items.filter(isLowStock) : items
  const emptyText = searchText
    ? t('parts.noResults')
    : lowOnly
      ? t('parts.emptyFiltered')
      : t('parts.empty')

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {t('parts.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{t('parts.subtitle')}</p>
        </div>
        <Link to="/parts/new" className={`${PRIMARY} flex-1 sm:flex-none`}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('parts.new')}
        </Link>
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label={t('parts.title')}
          className="inline-flex self-start rounded-xl bg-slate-100 p-1"
        >
          {[
            { id: false, label: t('parts.filterAll') },
            { id: true, label: t('parts.filterLow') },
          ].map((option) => (
            <button
              key={String(option.id)}
              type="button"
              aria-pressed={lowOnly === option.id}
              onClick={() => setLowOnly(option.id)}
              className={`min-h-11 rounded-lg px-4 text-sm font-medium ${
                lowOnly === option.id
                  ? 'bg-white text-brand-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="relative sm:w-96">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder={t('parts.search')}
            aria-label={t('parts.search')}
            autoComplete="off"
            className={`${inputClass(false)} pl-9`}
          />
        </div>
      </div>

      {loading ? (
        <div
          className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200"
          aria-busy="true"
        >
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-16 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
          <p className="mt-3 text-sm text-slate-500">{t('records.loading')}</p>
        </div>
      ) : error ? (
        <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : shown.length === 0 ? (
        <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-6">
          <InfoNote>{emptyText}</InfoNote>
        </div>
      ) : (
        <>
          <div className="mt-4 overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200">
            <ul className="divide-y divide-slate-100">
              {shown.map((part) => (
                <li key={part.id}>
                  <Link
                    to={`/parts/${part.id}`}
                    className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-slate-50"
                  >
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"
                      aria-hidden="true"
                    >
                      <Package className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">
                        {part.name}
                      </span>
                      <span className="block truncate text-sm text-slate-600">
                        {[part.brand, part.partNumber].filter(Boolean).join(' · ') || '—'}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-semibold text-slate-900">
                        {part.qty ?? 0}
                      </span>
                      <span className="block text-xs text-slate-500">{t('parts.qtyNow')}</span>
                    </span>
                    {isLowStock(part) && (
                      <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                        {t('parts.lowStock')}
                      </span>
                    )}
                    <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {!searchText && cursor && (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className={SECONDARY}
              >
                {loadingMore ? t('records.loading') : t('records.loadMore')}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
