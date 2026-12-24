import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BarChart3,
  ChevronRight,
  ClipboardList,
  FilePlus2,
  FileText,
  Plus,
  ReceiptIndianRupee,
  Search,
  UserPlus,
} from 'lucide-react'
import useDebouncedValue from '../hooks/useDebouncedValue.js'
import { loadDashboardData } from '../services/firebase/dashboard.js'
import { searchCustomersPage } from '../services/firebase/customers.js'
import { searchVehiclesPage } from '../services/firebase/vehicles.js'
import { searchInvoices } from '../services/firebase/invoices.js'
import { searchEstimates } from '../services/firebase/estimates.js'
import { searchJobCards } from '../services/firebase/jobCards.js'
import { REPORT_ROW_LIMIT } from '../services/firebase/reports.js'
import { buildDashboard } from '../utils/dashboard.js'
import { rangeForPreset } from '../utils/reports.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import { formatCurrency, formatDate } from '../utils/format.js'
import { invoiceStatusLabel } from '../utils/invoices.js'
import { estimateDocumentTypeLabel } from '../utils/estimates.js'
import { InfoNote, inputClass } from '../components/settings/Fields.jsx'
import LoadError from '../components/records/LoadError.jsx'
import { t } from '../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50'

const QUICK_ACTIONS = [
  { to: '/invoices/new', labelKey: 'invoices.new', icon: FilePlus2, primary: true },
  { to: '/jobs/new', labelKey: 'jobs.new', icon: ClipboardList },
  { to: '/estimates/new', labelKey: 'estimates.new', icon: FileText },
  { to: '/customers/new', labelKey: 'customers.new', icon: UserPlus },
  { to: '/reports', labelKey: 'nav.reports', icon: BarChart3 },
]

function Card({ title, action, children }) {
  return (
    <section className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

function StatCard({ label, value, hint }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 break-words text-xl font-semibold tabular-nums text-slate-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

function SearchGroup({ title, items, render }) {
  if (items.length === 0) return null
  return (
    <div className="mt-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <ul className="mt-1 divide-y divide-slate-100">
        {items.map(render)}
      </ul>
    </div>
  )
}

function ResultRow({ to, title, sub, right }) {
  return (
    <li>
      <Link to={to} className="flex min-h-14 items-center gap-3 py-2 hover:bg-slate-50">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-brand-800">{title}</span>
          {sub && <span className="block truncate text-xs text-slate-600">{sub}</span>}
        </span>
        {right && <span className="shrink-0 text-right text-sm font-medium tabular-nums text-slate-700">{right}</span>}
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
      </Link>
    </li>
  )
}

// Dashboard: search first, then quick actions, today's summary, this month's
// totals, outstanding invoices, low stock and the latest invoices. Read-only.
export default function DashboardPage() {
  const [raw, setRaw] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const [term, setTerm] = useState('')
  const debounced = useDebouncedValue(term)
  const searchText = debounced.trim()
  const [customerResults, setCustomerResults] = useState({ items: [], cursor: null })
  const [vehicleResults, setVehicleResults] = useState({ items: [], cursor: null })
  const [invoiceResults, setInvoiceResults] = useState([])
  const [estimateResults, setEstimateResults] = useState([])
  const [jobResults, setJobResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [loadingMore, setLoadingMore] = useState('')
  const [searchError, setSearchError] = useState('')
  const searchId = useRef(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    const range = rangeForPreset('thisMonth')
    loadDashboardData(range.from, range.to)
      .then((result) => {
        if (!active) return
        setRaw(result)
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
  }, [reloadKey])

  // Keep the dashboard in sync when the user returns to the tab (mobile or desktop).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setReloadKey((key) => key + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  useEffect(() => {
    const id = ++searchId.current
    let active = true
    if (!searchText) {
      setCustomerResults({ items: [], cursor: null })
      setVehicleResults({ items: [], cursor: null })
      setInvoiceResults([])
      setEstimateResults([])
      setJobResults([])
      setSearching(false)
      setSearchError('')
      return undefined
    }
    setSearching(true)
    setSearchError('')
    Promise.allSettled([
      searchCustomersPage(searchText, { pageSize: 20 }),
      searchVehiclesPage(searchText, { pageSize: 20 }),
      searchInvoices(searchText, { maxResults: 10 }),
      searchEstimates(searchText, { maxResults: 10 }),
      searchJobCards(searchText, { maxResults: 10 }),
    ]).then((settled) => {
      if (!active || id !== searchId.current) return
      const failed = settled.some((result) => result.status === 'rejected')
      if (failed) {
        for (const result of settled) {
          if (result.status === 'rejected') console.error('Dashboard search failed:', result.reason)
        }
      }
      const customers = settled[0].status === 'fulfilled' ? settled[0].value : { items: [], cursor: null }
      const vehicles = settled[1].status === 'fulfilled' ? settled[1].value : { items: [], cursor: null }
      setCustomerResults({ items: customers.items || [], cursor: customers.cursor || null })
      setVehicleResults({ items: vehicles.items || [], cursor: vehicles.cursor || null })
      setInvoiceResults(settled[2].status === 'fulfilled' && Array.isArray(settled[2].value) ? settled[2].value : [])
      setEstimateResults(settled[3].status === 'fulfilled' && Array.isArray(settled[3].value) ? settled[3].value : [])
      setJobResults(settled[4].status === 'fulfilled' && Array.isArray(settled[4].value) ? settled[4].value : [])
      setSearchError(failed ? t('dashboard.searchFailed') : '')
      setSearching(false)
    })
    return () => {
      active = false
    }
  }, [searchText])

  const loadMore = async (kind) => {
    if (loadingMore || !searchText) return
    const id = searchId.current
    const current = kind === 'customers' ? customerResults : vehicleResults
    if (!current.cursor) return
    setLoadingMore(kind)
    try {
      const page = kind === 'customers'
        ? await searchCustomersPage(searchText, { pageSize: 20, cursor: current.cursor })
        : await searchVehiclesPage(searchText, { pageSize: 20, cursor: current.cursor })
      if (id !== searchId.current) return
      const merge = (previous) => {
        const seen = new Set(previous.items.map((item) => item.id))
        return {
          items: [...previous.items, ...(page.items || []).filter((item) => !seen.has(item.id))],
          cursor: page.cursor || null,
        }
      }
      if (kind === 'customers') setCustomerResults(merge)
      else setVehicleResults(merge)
    } catch (err) {
      console.error('Dashboard load more failed:', err)
      setSearchError(t('dashboard.searchFailed'))
    } finally {
      setLoadingMore('')
    }
  }

  const board = raw ? buildDashboard(raw, new Date()) : null
  const noResults =
    customerResults.items.length === 0 &&
    vehicleResults.items.length === 0 &&
    invoiceResults.length === 0 &&
    estimateResults.length === 0 &&
    jobResults.length === 0

  return (
    <div className="mx-auto max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t('nav.dashboard')}</h1>
        <p className="mt-1 text-sm text-slate-600">{t('page.dashboard.desc')}</p>
      </div>

      {/* Search first */}
      <div className="relative mt-4">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder={t('dashboard.search')}
          aria-label={t('dashboard.search')}
          autoComplete="off"
          className={`${inputClass(false)} pl-9`}
        />
      </div>
      {searchText && (
        <div className="mt-3 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
          {searching ? (
            <p className="text-sm text-slate-500">{t('records.loading')}</p>
          ) : searchError ? (
            <p className="text-sm text-red-700" role="alert">{searchError}</p>
          ) : noResults ? (
            <InfoNote>{t('dashboard.searchEmpty')}</InfoNote>
          ) : (
            <>
              <SearchGroup
                title={t('dashboard.customers')}
                items={customerResults.items}
                render={(item) => (
                  <ResultRow
                    key={item.id}
                    to={`/customers/${item.id}/activity`}
                    title={item.name}
                    sub={item.mobile}
                  />
                )}
              />
              {customerResults.cursor && (
                <button
                  type="button"
                  onClick={() => void loadMore('customers')}
                  disabled={Boolean(loadingMore)}
                  className="mt-2 inline-flex min-h-12 w-full items-center justify-center rounded-xl px-4 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50"
                >
                  {loadingMore === 'customers' ? t('records.loading') : t('records.loadMore')}
                </button>
              )}
              <SearchGroup
                title={t('dashboard.vehicles')}
                items={vehicleResults.items}
                render={(item) => (
                  <ResultRow
                    key={item.id}
                    to={item.customerId ? `/customers/${item.customerId}/activity?vehicle=${item.id}` : `/vehicles/${item.id}`}
                    title={item.regNo}
                    sub={[item.customerName, item.customerMobile, item.make, item.model]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                )}
              />
              {vehicleResults.cursor && (
                <button
                  type="button"
                  onClick={() => void loadMore('vehicles')}
                  disabled={Boolean(loadingMore)}
                  className="mt-2 inline-flex min-h-12 w-full items-center justify-center rounded-xl px-4 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50"
                >
                  {loadingMore === 'vehicles' ? t('records.loading') : t('records.loadMore')}
                </button>
              )}
              <SearchGroup
                title={t('dashboard.invoices')}
                items={invoiceResults}
                render={(item) => (
                  <ResultRow
                    key={item.id}
                    to={`/invoices/${item.id}`}
                    title={item.invoiceNo}
                    sub={[item.customerName, item.vehicleRegNo, formatDate(item.date)].filter(Boolean).join(' · ')}
                    right={formatCurrency(item.grandTotal)}
                  />
                )}
              />
              <SearchGroup
                title={t('dashboard.estimates')}
                items={estimateResults}
                render={(item) => (
                  <ResultRow
                    key={item.id}
                    to={`/estimates/${item.id}`}
                    title={item.estimateNo}
                    sub={[estimateDocumentTypeLabel(item.documentType), item.customerName, item.vehicleRegNo, formatDate(item.date)].filter(Boolean).join(' · ')}
                    right={formatCurrency(item.grandTotal)}
                  />
                )}
              />
              <SearchGroup
                title={t('dashboard.jobCards')}
                items={jobResults}
                render={(item) => (
                  <ResultRow
                    key={item.id}
                    to={`/jobs/${item.id}`}
                    title={item.jobCardNo}
                    sub={[item.customerName, item.vehicleRegNo, item.status].filter(Boolean).join(' · ')}
                  />
                )}
              />
            </>
          )}
        </div>
      )}

      {/* Quick actions */}
      <div className="mt-4 flex flex-wrap gap-2">
        {QUICK_ACTIONS.map(({ to, labelKey, icon: Icon, primary }) => (
          <Link key={to} to={to} className={primary ? PRIMARY : SECONDARY}>
            <Icon className="h-4 w-4" aria-hidden="true" />
            {t(labelKey)}
          </Link>
        ))}
      </div>

      {loading ? (
        <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200" aria-busy="true">
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-16 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
          <p className="mt-3 text-sm text-slate-500">{t('records.loading')}</p>
        </div>
      ) : error ? (
        <div className="mt-4">
          <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
        </div>
      ) : board ? (
        <>
          {(raw.invoicesTruncated || raw.paymentsTruncated || raw.creditNotesTruncated) && (
            <div className="mt-4">
              <InfoNote>{t('reports.rangeLimit', { count: REPORT_ROW_LIMIT })}</InfoNote>
            </div>
          )}

          {/* Today */}
          <Card title={`${t('dashboard.today')} · ${formatDate(board.today.date)}`}>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <StatCard
                label={t('dashboard.invoicedToday')}
                value={formatCurrency(board.today.invoiced)}
                hint={board.today.invoiceCount === 1 ? t('reports.invoiceCountOne') : t('reports.invoiceCount', { count: board.today.invoiceCount })}
              />
              <StatCard
                label={t('dashboard.receivedToday')}
                value={formatCurrency(board.today.received)}
                hint={board.today.paymentCount === 1 ? t('reports.paymentCountOne') : t('reports.paymentCount', { count: board.today.paymentCount })}
              />
            </div>
          </Card>

          {/* This month */}
          <Card title={t('dashboard.thisMonth')}>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <StatCard
                label={t('reports.invoiced')}
                value={formatCurrency(board.month.invoiced)}
                hint={board.month.invoiceCount === 1 ? t('reports.invoiceCountOne') : t('reports.invoiceCount', { count: board.month.invoiceCount })}
              />
              <StatCard
                label={t('reports.received')}
                value={formatCurrency(board.month.received)}
                hint={board.month.paymentCount === 1 ? t('reports.paymentCountOne') : t('reports.paymentCount', { count: board.month.paymentCount })}
              />
              <StatCard label={t('reports.gst')} value={formatCurrency(board.month.totalGst)} />
              <StatCard
                label={t('reports.outstanding')}
                value={formatCurrency(board.outstanding.total)}
                hint={board.outstanding.count === 1 ? t('reports.invoiceCountOne') : t('reports.invoiceCount', { count: board.outstanding.count })}
              />
            </div>
          </Card>

          {/* Outstanding invoices */}
          <Card
            title={t('reports.outstandingTitle')}
            action={
              <Link to="/invoices" className="inline-flex min-h-10 items-center text-sm font-medium text-brand-800 hover:underline">
                {t('dashboard.viewAllInvoices')}
              </Link>
            }
          >
            {board.outstanding.rows.length === 0 ? (
              <div className="mt-3"><InfoNote>{t('reports.outstandingEmpty')}</InfoNote></div>
            ) : (
              <>
                <ul className="mt-2 divide-y divide-slate-100">
                  {board.outstanding.rows.slice(0, 5).map((row) => (
                    <li key={row.id || row.invoiceNo}>
                      <Link
                        to={row.id ? `/invoices/${row.id}` : '/invoices'}
                        className="flex min-h-16 items-center gap-3 py-2.5 hover:bg-slate-50"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-brand-800">{row.invoiceNo || t('records.noNumber')}</span>
                          <span className="block truncate text-sm text-slate-700">{row.customerName} · {row.vehicleRegNo}</span>
                          <span className="block truncate text-xs text-slate-500">
                            {formatDate(row.date)} · {invoiceStatusLabel(row.status)}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(row.balance)}</span>
                          <span className="block text-xs text-slate-500 tabular-nums">
                            {t('reports.paid')}: {formatCurrency(row.paidAmount)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-sm font-medium tabular-nums text-slate-700">
                  {board.outstanding.count === 1
                    ? t('reports.outstandingTotalOne', { total: formatCurrency(board.outstanding.total) })
                    : t('reports.outstandingTotal', { count: board.outstanding.count, total: formatCurrency(board.outstanding.total) })}
                </p>
                {raw.outstandingTruncated && (
                  <div className="mt-3"><InfoNote>{t('reports.outstandingTop', { count: board.outstanding.count })}</InfoNote></div>
                )}
              </>
            )}
          </Card>

          {/* Low stock */}
          <Card
            title={t('dashboard.lowStockTitle')}
            action={
              <Link to="/parts" className="inline-flex min-h-10 items-center text-sm font-medium text-brand-800 hover:underline">
                {t('dashboard.viewAllParts')}
              </Link>
            }
          >
            {board.stock.low.length === 0 ? (
              <div className="mt-3"><InfoNote>{t('reports.lowStockEmpty')}</InfoNote></div>
            ) : (
              <>
                <p className="mt-2 text-sm text-slate-600">
                  {t('dashboard.lowStockCount', { count: board.stock.lowCount })}
                </p>
                <ul className="mt-2 divide-y divide-slate-100">
                  {board.stock.low.slice(0, 5).map((part) => (
                    <li key={part.id || part.name}>
                      <Link
                        to={part.id ? `/parts/${part.id}` : '/parts'}
                        className="flex min-h-14 items-center gap-3 py-2 hover:bg-slate-50"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-slate-900">{part.name}</span>
                          <span className="block text-xs text-slate-500 tabular-nums">
                            {t('reports.qty')}: {part.qty} · {t('reports.minQty')}: {part.minQty}
                          </span>
                        </span>
                        <span className="shrink-0 text-right text-sm tabular-nums text-slate-700">{formatCurrency(part.sellingPrice)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {raw.partsTruncated && (
              <div className="mt-3"><InfoNote>{t('reports.partsLimit', { count: raw.parts.length })}</InfoNote></div>
            )}
          </Card>

          {/* Recent invoices */}
          <Card
            title={t('dashboard.recent')}
            action={
              <Link to="/invoices" className="inline-flex min-h-10 items-center text-sm font-medium text-brand-800 hover:underline">
                {t('dashboard.viewAllInvoices')}
              </Link>
            }
          >
            {board.recent.length === 0 ? (
              <div className="mt-3"><InfoNote>{t('invoices.empty')}</InfoNote></div>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {board.recent.map((invoice) => (
                  <ResultRow
                    key={invoice.id || invoice.invoiceNo}
                    to={invoice.id ? `/invoices/${invoice.id}` : '/invoices'}
                    title={invoice.invoiceNo || t('records.noNumber')}
                    sub={`${invoice.customerName} · ${formatDate(invoice.date)} · ${invoiceStatusLabel(invoice.status)}`}
                    right={formatCurrency(invoice.grandTotal)}
                  />
                ))}
              </ul>
            )}
          </Card>

          <div className="mt-4">
            <InfoNote>{t('dashboard.note')}</InfoNote>
          </div>
        </>
      ) : null}
    </div>
  )
}
