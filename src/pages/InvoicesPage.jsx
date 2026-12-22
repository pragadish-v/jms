import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Plus, Search } from 'lucide-react'
import useDebouncedValue from '../hooks/useDebouncedValue.js'
import { useToast } from '../contexts/ToastContext.jsx'
import { listInvoices, searchInvoices } from '../services/firebase/invoices.js'
import { docAmount, recordErrorMessage } from '../utils/customerVehicle.js'
import { invoiceStatusLabel } from '../utils/invoices.js'
import { formatDate, formatCurrency } from '../utils/format.js'
import { InfoNote, inputClass } from '../components/settings/Fields.jsx'
import LoadError from '../components/records/LoadError.jsx'
import { t } from '../i18n/index.js'

const PAGE_SIZE = 20
const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50'

const FILTERS = [
  { value: '', labelKey: 'invoices.filterAll' },
  { value: 'unpaid', labelKey: 'invoices.status.unpaid' },
  { value: 'partial', labelKey: 'invoices.status.partial' },
  { value: 'paid', labelKey: 'invoices.status.paid' },
]

// Invoices list with prefix search, status filter and one-time paginated reads.
export default function InvoicesPage() {
  const { showToast } = useToast()
  const [term, setTerm] = useState('')
  const debounced = useDebouncedValue(term)
  const [filter, setFilter] = useState('')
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
      ? searchInvoices(searchText, { maxResults: PAGE_SIZE }).then((list) => ({ items: list, cursor: null }))
      : listInvoices({ pageSize: PAGE_SIZE, status: filter || null })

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
  }, [searchText, filter, reloadKey])

  const loadMore = async () => {
    if (loadingMore || !cursor || searchText) return
    const id = listId.current
    setLoadingMore(true)
    try {
      const page = await listInvoices({ pageSize: PAGE_SIZE, cursor, status: filter || null })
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
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t('nav.invoices')}</h1>
          <p className="mt-1 text-sm text-slate-600">{t('page.invoices.desc')}</p>
        </div>
        <Link to="/invoices/new" className={PRIMARY}>
          <Plus className="h-4 w-4" aria-hidden="true" /> {t('invoices.new')}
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
          placeholder={t('invoices.search')}
          aria-label={t('invoices.search')}
          autoComplete="off"
          className={`${inputClass(false)} pl-9`}
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t('invoices.filterLabel')}>
        {FILTERS.map((f) => {
          const active = filter === f.value
          return (
            <button
              key={f.value || 'all'}
              type="button"
              onClick={() => setFilter(f.value)}
              aria-pressed={active}
              className={`inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium ${
                active
                  ? 'bg-brand-800 text-white'
                  : 'bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50'
              }`}
            >
              {t(f.labelKey)}
            </button>
          )
        })}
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
          <InfoNote>{searchText || filter ? t('invoices.noResults') : t('invoices.empty')}</InfoNote>
        </div>
      ) : (
        <>
          <div className="mt-4 overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200">
            <ul className="divide-y divide-slate-100">
              {items.map((invoice) => {
                const amount = docAmount(invoice)
                const balance = Number(invoice.balance) || 0
                return (
                  <li key={invoice.id}>
                    <Link
                      to={`/invoices/${invoice.id}`}
                      className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 active:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-700"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-brand-800">
                          {invoice.invoiceNo || t('records.noNumber')}
                        </span>
                        <span className="block truncate text-sm text-slate-700">
                          {invoice.customerName} · {invoice.vehicleRegNo}
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          {formatDate(invoice.date)} · {invoiceStatusLabel(invoice.status)}
                          {balance > 0 ? ` · ${t('invoices.balance')}: ${formatCurrency(balance)}` : ''}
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
