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
import { listCustomers, searchCustomers } from '../services/firebase/customers.js'
import { listVehicles, searchVehicles } from '../services/firebase/vehicles.js'
import { listInvoices, searchInvoices } from '../services/firebase/invoices.js'
import { listJobCards, searchJobCards } from '../services/firebase/jobCards.js'
import { digitsOnly } from '../utils/format.js'
import { REPORT_ROW_LIMIT } from '../services/firebase/reports.js'
import { buildDashboard } from '../utils/dashboard.js'
import { rangeForPreset } from '../utils/reports.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import { formatCurrency, formatDate } from '../utils/format.js'
import { invoiceStatusLabel } from '../utils/invoices.js'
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
  const [results, setResults] = useState(null)
  const [searching, setSearching] = useState(false)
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
      setResults(null)
      setSearching(false)
      setSearchError('')
      return undefined
    }
    setSearching(true)
    setSearchError('')
    Promise.allSettled([
      searchCustomers(searchText, { pageSize: 5 }),
      searchVehicles(searchText, { maxResults: 5 }),
      searchInvoices(searchText, { maxResults: 5 }),
      searchJobCards(searchText, { maxResults: 5 }),
    ])
      .then(async (settled) => {
        if (!active || id !== searchId.current) return
        const prefix = {
          customers: settled[0].status === 'fulfilled' ? settled[0].value : [],
          vehicles: settled[1].status === 'fulfilled' ? settled[1].value : [],
          invoices: settled[2].status === 'fulfilled' ? settled[2].value : [],
          jobCards: settled[3].status === 'fulfilled' ? settled[3].value : [],
        }
        const failed = settled.some((result) => result.status === 'rejected')
        if (failed) {
          for (const result of settled) {
            if (result.status === 'rejected') console.error('Dashboard search failed:', result.reason)
          }
        }
        const hasAny = Object.values(prefix).some((items) => items.length > 0)
        let final = prefix
        let fallback = false
        // Only try a partial match when prefix search found nothing and the
        // term is long enough to be useful. This avoids extra reads for
        // one- or two-letter terms.
        if (!hasAny && searchText.length >= 3) {
          const needle = searchText.toLowerCase()
          const needlePrefix = needle.slice(0, Math.min(4, needle.length))
          const needleDigits = digitsOnly(searchText)
          const [custPage, vehPage, invPage, jobPage] = await Promise.all([
            listCustomers({ pageSize: 100 }),
            listVehicles({ pageSize: 100 }),
            listInvoices({ pageSize: 100 }),
            listJobCards({ pageSize: 100 }),
          ])
          const customers = custPage.items
            .filter(
              (item) =>
                (item.name || '').toLowerCase().includes(needle) ||
                (needlePrefix.length >= 3 &&
                  (item.name || '').toLowerCase().startsWith(needlePrefix)) ||
                (needleDigits && (item.mobile || '').includes(needleDigits)),
            )
            .slice(0, 5)
          const vehicles = vehPage.items
            .filter(
              (item) =>
                (item.regNo || '').toLowerCase().includes(needle) ||
                (item.make || '').toLowerCase().includes(needle) ||
                (item.model || '').toLowerCase().includes(needle) ||
                (item.customerName || '').toLowerCase().includes(needle) ||
                (needlePrefix.length >= 3 &&
                  (item.customerName || '').toLowerCase().startsWith(needlePrefix)),
            )
            .slice(0, 5)
          const invoices = invPage.items
            .filter(
              (item) =>
                (item.invoiceNo || '').toLowerCase().includes(needle) ||
                (item.customerName || '').toLowerCase().includes(needle) ||
                (item.vehicleRegNo || '').toLowerCase().includes(needle) ||
                (needlePrefix.length >= 3 &&
                  (item.customerName || '').toLowerCase().startsWith(needlePrefix)),
            )
            .slice(0, 5)
          const jobCards = jobPage.items
            .filter(
              (item) =>
                (item.jobCardNo || '').toLowerCase().includes(needle) ||
                (item.customerName || '').toLowerCase().includes(needle) ||
                (item.vehicleRegNo || '').toLowerCase().includes(needle) ||
                (needlePrefix.length >= 3 &&
                  (item.customerName || '').toLowerCase().startsWith(needlePrefix)),
            )
            .slice(0, 5)
          final = { customers, vehicles, invoices, jobCards }
          fallback = Object.values(final).some((items) => items.length > 0)
        }
        if (!active || id !== searchId.current) return
        setResults({ ...final, fallback })
        setSearchError(failed ? 'Some search results could not be loaded.' : '')
        setSearching(false)
      })
    return () => {
      active = false
    }
  }, [searchText])

  const board = raw ? buildDashboard(raw, new Date()) : null
  const noResults =
    results &&
    results.customers.length === 0 &&
    results.vehicles.length === 0 &&
    results.invoices.length === 0 &&
    results.jobCards.length === 0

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
          ) : results ? (
            <>
              <SearchGroup
                title={results.fallback ? `${t('dashboard.customers')} · ${t('dashboard.partialMatch')}` : t('dashboard.customers')}
                items={results.customers}
                render={(item) => (
                  <ResultRow
                    key={item.id}
                    to={`/customers/${item.id}`}
                    title={item.name}
                    sub={item.mobile}
                  />
                )}
              />
              <SearchGroup
                title={results.fallback ? `${t('dashboard.vehicles')} · ${t('dashboard.partialMatch')}` : t('dashboard.vehicles')}
                items={results.vehicles}
                render={(item) => (
                  <ResultRow
                    key={item.id}
                    to={`/vehicles/${item.id}`}
                    title={item.regNo}
                    sub={[item.make, item.model, item.customerName].filter(Boolean).join(' · ')}
                  />
                )}
              />
              <SearchGroup
                title={results.fallback ? `${t('dashboard.invoices')} · ${t('dashboard.partialMatch')}` : t('dashboard.invoices')}
                items={results.invoices}
                render={(item) => (
                  <ResultRow
                    key={item.id}
                    to={`/invoices/${item.id}`}
                    title={item.invoiceNo || t('records.noNumber')}
                    sub={`${item.customerName || ''} · ${formatDate(item.date)}`}
                    right={formatCurrency(item.grandTotal)}
                  />
                )}
              />
              <SearchGroup
                title={results.fallback ? `${t('dashboard.jobCards')} · ${t('dashboard.partialMatch')}` : t('dashboard.jobCards')}
                items={results.jobCards}
                render={(item) => (
                  <ResultRow
                    key={item.id}
                    to={`/jobs/${item.id}`}
                    title={item.jobCardNo || t('records.noNumber')}
                    sub={[item.customerName, item.vehicleRegNo].filter(Boolean).join(' · ')}
                  />
                )}
              />
            </>
          ) : null}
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
              <Link to="/invoices" className="text-sm font-medium text-brand-800 hover:underline">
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
              <Link to="/parts" className="text-sm font-medium text-brand-800 hover:underline">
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
              <Link to="/invoices" className="text-sm font-medium text-brand-800 hover:underline">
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
