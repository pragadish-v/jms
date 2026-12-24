import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Plus, Search } from 'lucide-react'
import useDebouncedValue from '../hooks/useDebouncedValue.js'
import { useToast } from '../contexts/ToastContext.jsx'
import { listEstimates, searchEstimates } from '../services/firebase/estimates.js'
import { docAmount, recordErrorMessage } from '../utils/customerVehicle.js'
import { formatDate, formatCurrency } from '../utils/format.js'
import { estimateDocumentTypeLabel } from '../utils/estimates.js'
import { InfoNote, inputClass } from '../components/settings/Fields.jsx'
import LoadError from '../components/records/LoadError.jsx'
import { t } from '../i18n/index.js'

const PAGE_SIZE = 20
const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50'

// Estimates list with prefix search. One-time paginated reads only.
// The whole card is one router link so tap, click and keyboard all open it.
export default function EstimatesPage() {
  const { showToast } = useToast()
  const [term, setTerm] = useState('')
  const debounced = useDebouncedValue(term)
  const [items, setItems] = useState([])
  const [cursor, setCursor] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const listId = useRef(0)
  const searchText = debounced.trim()

  useEffect(() => {
    const id = ++listId.current
    let active = true
    setLoading(true)
    setError('')
    setItems([])
    setCursor(null)

    const load = searchText
      ? searchEstimates(searchText, { maxResults: PAGE_SIZE }).then((list) => ({ items: list, cursor: null }))
      : listEstimates({ pageSize: PAGE_SIZE })

    load
      .then(({ items: list, cursor: nextCursor }) => {
        if (!active) return
        setItems(list)
        setCursor(nextCursor)
        setLoading(false)
      })
      .catch((err) => {
        if (!active) return
        setError(recordErrorMessage(err))
        setLoading(false)
      })

    return () => {
      active = false
    }
  }, [searchText, reloadKey])

  const loadMore = async () => {
    if (loadingMore || !cursor || searchText) return
    const id = listId.current
    setLoadingMore(true)
    try {
      const page = await listEstimates({ pageSize: PAGE_SIZE, cursor })
      if (id !== listId.current) return
      setItems((prev) => [...prev, ...page.items])
      setCursor(page.cursor)
    } catch (err) {
      if (id === listId.current) showToast(recordErrorMessage(err))
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t('nav.estimates')}</h1>
          <p className="mt-1 text-sm text-slate-600">{t('page.estimates.desc')}</p>
        </div>
        <Link to="/estimates/new" className={PRIMARY}>
          <Plus className="h-4 w-4" aria-hidden="true" /> {t('estimates.new')}
        </Link>
      </div>

      <div className="relative mt-4">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder={t('estimates.search')}
          aria-label={t('estimates.search')}
          autoComplete="off"
          className={`${inputClass(false)} pl-9`}
        />
      </div>

      {loading ? (
        <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200" aria-busy="true">
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-16 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
          <p className="mt-3 text-sm text-slate-500">{t('records.loading')}</p>
        </div>
      ) : error ? (
        <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : items.length === 0 ? (
        <div className="mt-4 rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
          <InfoNote>{searchText ? t('estimates.noResults') : t('estimates.empty')}</InfoNote>
        </div>
      ) : (
        <>
          <div className="mt-4 overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200">
            <ul className="divide-y divide-slate-100">
              {items.map((est) => {
                const amount = docAmount(est)
                return (
                  <li key={est.id}>
                    <Link
                      to={`/estimates/${est.id}`}
                      className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 active:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-700"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-brand-800">
                          {est.estimateNo || t('records.noNumber')}
                        </span>
                        <span className="block truncate text-sm text-slate-700">
                          {est.customerName} · {est.vehicleRegNo}
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          {formatDate(est.date)} · {estimateDocumentTypeLabel(est.documentType)} · {t(`estimates.status.${est.status}`)}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-sm font-medium tabular-nums text-slate-900">
                        {amount != null ? formatCurrency(amount) : '—'}
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
          {cursor && !searchText && (
            <div className="mt-4 flex justify-center">
              <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className={SECONDARY}>
                {loadingMore ? t('records.loading') : t('records.loadMore')}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
