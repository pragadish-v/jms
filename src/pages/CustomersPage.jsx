import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Car, ChevronRight, Plus, Search, Users } from 'lucide-react'
import useDebouncedValue from '../hooks/useDebouncedValue.js'
import { listCustomers, searchCustomers } from '../services/firebase/customers.js'
import { listVehicles, searchVehicles } from '../services/firebase/vehicles.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import { InfoNote, inputClass } from '../components/settings/Fields.jsx'
import LoadError from '../components/records/LoadError.jsx'
import { t } from '../i18n/index.js'

const PAGE_SIZE = 20

const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50'

// Customers and vehicles list with prefix search.
// One-time paginated reads only. No whole-collection download.
export default function CustomersPage() {
  const [tab, setTab] = useState('customers')
  const [term, setTerm] = useState('')
  const debounced = useDebouncedValue(term, 350)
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
      ? tab === 'customers'
        ? searchCustomers(searchText, { pageSize: PAGE_SIZE }).then((list) => ({ search: true, list }))
        : searchVehicles(searchText).then((list) => ({ search: true, list }))
      : tab === 'customers'
        ? listCustomers({ pageSize: PAGE_SIZE }).then((page) => ({ search: false, page }))
        : listVehicles({ pageSize: PAGE_SIZE }).then((page) => ({ search: false, page }))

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
        setError(recordErrorMessage(err))
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [tab, searchText, reloadKey])

  const changeTab = (next) => {
    if (next === tab) return
    setTab(next)
    setTerm('')
  }

  const loadMore = async () => {
    if (moreLock.current || loadingMore || !cursor || searchText) return
    moreLock.current = true
    setLoadingMore(true)
    setError('')
    try {
      const page =
        tab === 'customers'
          ? await listCustomers({ pageSize: PAGE_SIZE, cursor })
          : await listVehicles({ pageSize: PAGE_SIZE, cursor })
      setItems((current) => [...current, ...page.items])
      setCursor(page.cursor)
    } catch (err) {
      setError(recordErrorMessage(err))
    } finally {
      moreLock.current = false
      setLoadingMore(false)
    }
  }

  const searchPlaceholder =
    tab === 'customers' ? t('customers.searchCustomers') : t('customers.searchVehicles')
  const emptyText = searchText
    ? tab === 'customers'
      ? t('customers.noResults')
      : t('customers.vehiclesNoResults')
    : tab === 'customers'
      ? t('customers.empty')
      : t('customers.vehiclesEmpty')

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {t('customers.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{t('customers.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/customers/new" className={`${PRIMARY} flex-1 sm:flex-none`}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('customers.new')}
          </Link>
          <Link to="/vehicles/new" className={`${SECONDARY} flex-1 sm:flex-none`}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('customers.newVehicle')}
          </Link>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label={t('customers.title')}
          className="inline-flex self-start rounded-xl bg-slate-100 p-1"
        >
          {['customers', 'vehicles'].map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => changeTab(id)}
              className={`min-h-11 rounded-lg px-4 text-sm font-medium ${
                tab === id ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(`customers.tab.${id}`)}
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
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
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
      ) : items.length === 0 ? (
        <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-6">
          <InfoNote>{emptyText}</InfoNote>
        </div>
      ) : (
        <>
          <div className="mt-4 overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200">
            <ul className="divide-y divide-slate-100">
              {items.map((item) =>
                tab === 'customers' ? (
                  <li key={item.id}>
                    <Link
                      to={`/customers/${item.id}`}
                      className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-slate-50"
                    >
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"
                        aria-hidden="true"
                      >
                        <Users className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-900">
                          {item.name}
                        </span>
                        <span className="block truncate text-sm text-slate-600">
                          {item.mobile}
                          {item.address ? ` · ${item.address}` : ''}
                        </span>
                      </span>
                      <ChevronRight
                        className="h-5 w-5 shrink-0 text-slate-400"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ) : (
                  <li key={item.id}>
                    <Link
                      to={`/vehicles/${item.id}`}
                      className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-slate-50"
                    >
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"
                        aria-hidden="true"
                      >
                        <Car className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold tracking-wide text-slate-900">
                          {item.regNo}
                        </span>
                        <span className="block truncate text-sm text-slate-600">
                          {[[item.make, item.model, item.year].filter(Boolean).join(' '), item.customerName, item.customerMobile]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                      <ChevronRight
                        className="h-5 w-5 shrink-0 text-slate-400"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ),
              )}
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
