import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardList, MessageCircle, Phone, Plus, Search, X } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import { useSync } from '../contexts/SyncContext.jsx'
import { useToast } from '../contexts/ToastContext.jsx'
import useDebouncedValue from '../hooks/useDebouncedValue.js'
import { listJobCards, searchJobCards, updateJobCard } from '../services/firebase/jobCards.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import { JOB_CARD_STATUSES, mergeJobCardPage } from '../utils/jobCards.js'
import { formatDate, normalizeRegNo } from '../utils/format.js'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700'

const STATUS_STYLE = {
  draft: 'bg-slate-100 text-slate-700 ring-slate-200',
  received: 'bg-sky-50 text-sky-700 ring-sky-200',
  estimate_sent: 'bg-violet-50 text-violet-700 ring-violet-200',
  approved: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  in_progress: 'bg-amber-50 text-amber-800 ring-amber-200',
  ready: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  delivered: 'bg-green-50 text-green-700 ring-green-200',
}

const STATUS_DOT = {
  draft: 'bg-slate-400',
  received: 'bg-sky-500',
  estimate_sent: 'bg-violet-500',
  approved: 'bg-indigo-500',
  in_progress: 'bg-amber-500',
  ready: 'bg-emerald-500',
  delivered: 'bg-green-600',
}

const PAGE_SIZE = 20

function statusStyle(status) {
  return STATUS_STYLE[status] || 'bg-slate-100 text-slate-700 ring-slate-200'
}

function hasNotes(value) {
  const text = (value || '').trim()
  return text !== '' && text.toLowerCase() !== 'none'
}

function JobCardItem({ job, changingId, onChangeStatus, compact = false }) {
  const created = job.createdAt && job.createdAt.toDate ? job.createdAt.toDate() : null
  const createdLabel = created ? formatDate(created.toISOString().slice(0, 10)) : ''
  const isBusy = changingId === job.id
  const phone = (job.customerPhone || '').trim()
  const digits = phone.replace(/\D/g, '')
  const makeModel = [job.vehicleMake, job.vehicleModel].filter(Boolean).join(' ').trim()
  const actionBase = compact ? 'min-h-9' : 'min-h-11'
  const contactBase = compact ? 'h-9 w-9' : 'min-h-11 min-w-11'

  return (
    <article
      className={
        compact
          ? 'min-w-0 rounded-xl bg-white p-3 shadow-card ring-1 ring-slate-200'
          : 'rounded-2xl bg-white p-3 shadow-card ring-1 ring-slate-200 sm:p-4'
      }
    >
      <div className="flex items-start justify-between gap-2">
        <Link
          to={`/jobs/${job.id}`}
          className={`inline-flex min-w-0 items-center font-bold tracking-tight text-brand-800 hover:underline ${
            compact ? 'min-h-9 text-sm' : 'min-h-11 text-base'
          }`}
        >
          {job.jobCardNo || t('records.noNumber')}
        </Link>
        <select
          value={job.status}
          disabled={isBusy}
          onChange={(event) => void onChangeStatus(job, event.target.value)}
          className={`shrink-0 rounded-full border-0 py-1 text-[11px] font-semibold ring-1 ${statusStyle(job.status)} disabled:opacity-60 ${
            compact ? 'min-h-9 min-w-0 max-w-[8.75rem] pl-2.5 pr-2' : 'min-h-10 px-3'
          }`}
          aria-label={t('jobs.changeStatus')}
        >
          {JOB_CARD_STATUSES.map((statusOption) => (
            <option key={statusOption} value={statusOption}>
              {t(`jobs.status.${statusOption}`)}
            </option>
          ))}
        </select>
      </div>

      {compact ? (
        <p className="mt-1 line-clamp-2 break-words text-sm font-bold leading-5 text-slate-900" title={job.customerName || ''}>
          {job.customerName || '—'}
        </p>
      ) : (
        <p className="mt-1.5 truncate text-sm font-bold text-slate-900" title={job.customerName || ''}>
          {job.customerName || '—'}
        </p>
      )}

      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
        {makeModel ? <span className="truncate font-medium">{makeModel}</span> : null}
        {makeModel && job.vehicleRegNo ? <span className="text-slate-400">•</span> : null}
        {job.vehicleRegNo ? (
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold tracking-wide text-slate-700 ring-1 ring-slate-200">
            {job.vehicleRegNo}
          </span>
        ) : null}
      </div>

      <div className={compact ? 'mt-2' : 'mt-2'}>
        {hasNotes(job.serviceNotes) ? (
          <p className="line-clamp-2 text-xs leading-5 text-slate-600">{job.serviceNotes}</p>
        ) : (
          <p className="text-xs italic text-slate-400">{t('jobs.noServiceNotes')}</p>
        )}
      </div>

      {compact ? (
        <div className="mt-2.5 border-t border-slate-100 pt-2.5">
          {createdLabel ? (
            <p className="text-[11px] font-medium text-slate-500">{t('jobs.createdOn', { date: createdLabel })}</p>
          ) : null}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Link
              to={`/jobs/${job.id}`}
              className={`inline-flex ${actionBase} items-center justify-center whitespace-nowrap rounded-lg bg-slate-100 px-2.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-200`}
            >
              {t('jobs.edit')}
            </Link>
            <Link
              to={`/estimates/new?job=${job.id}`}
              className={`inline-flex ${actionBase} items-center justify-center whitespace-nowrap rounded-lg bg-brand-50 px-2.5 text-[11px] font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-100`}
            >
              {t('jobs.createEstimate')}
            </Link>
            {digits ? (
              <>
                <a
                  href={`https://wa.me/${digits}`}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex ${contactBase} items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100`}
                  aria-label="WhatsApp"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                </a>
                <a
                  href={`tel:${phone}`}
                  className={`inline-flex ${contactBase} items-center justify-center rounded-lg bg-sky-50 text-sky-700 ring-1 ring-sky-200 hover:bg-sky-100`}
                  aria-label="Call"
                >
                  <Phone className="h-4 w-4" aria-hidden="true" />
                </a>
              </>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-500">
            {createdLabel ? t('jobs.createdOn', { date: createdLabel }) : ''}
          </span>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <Link
              to={`/jobs/${job.id}`}
              className={`inline-flex ${actionBase} items-center justify-center whitespace-nowrap rounded-lg bg-slate-100 px-2.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-200`}
            >
              {t('jobs.edit')}
            </Link>
            <Link
              to={`/estimates/new?job=${job.id}`}
              className={`inline-flex ${actionBase} items-center justify-center whitespace-nowrap rounded-lg bg-brand-50 px-2.5 text-[11px] font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-100`}
            >
              {t('jobs.createEstimate')}
            </Link>
            {digits ? (
              <>
                <a
                  href={`https://wa.me/${digits}`}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex ${contactBase} items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100`}
                  aria-label="WhatsApp"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                </a>
                <a
                  href={`tel:${phone}`}
                  className={`inline-flex ${contactBase} items-center justify-center rounded-lg bg-sky-50 text-sky-700 ring-1 ring-sky-200 hover:bg-sky-100`}
                  aria-label="Call"
                >
                  <Phone className="h-4 w-4" aria-hidden="true" />
                </a>
              </>
            ) : null}
          </div>
        </div>
      )}
    </article>
  )
}

export default function JobCardsPage() {
  const { user } = useAuth()
  const { runSave } = useSync()
  const { showToast } = useToast()
  const [columns, setColumns] = useState({})
  const [cursors, setCursors] = useState({})
  const [loadingMore, setLoadingMore] = useState('')
  const [moreError, setMoreError] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [changingId, setChangingId] = useState('')
  const [selectedStatus, setSelectedStatus] = useState(JOB_CARD_STATUSES[0])
  const [searchQuery, setSearchQuery] = useState('')
  const debouncedQuery = useDebouncedValue(searchQuery, 350)
  const searchText = debouncedQuery.trim()
  const [searchResults, setSearchResults] = useState([])
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    setMoreError('')
    Promise.all(
      JOB_CARD_STATUSES.map((status) =>
        listJobCards({ pageSize: PAGE_SIZE, status }).then((page) => ({ status, items: page.items, cursor: page.cursor })),
      ),
    )
      .then((results) => {
        if (!active) return
        const next = {}
        const nextCursors = {}
        for (const result of results) {
          next[result.status] = result.items
          nextCursors[result.status] = result.cursor || null
        }
        setColumns(next)
        setCursors(nextCursors)
        const firstNonEmpty = JOB_CARD_STATUSES.find((status) => (next[status] || []).length > 0)
        if (firstNonEmpty) setSelectedStatus(firstNonEmpty)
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

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setReloadKey((key) => key + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  // Load the next page of one status column. Every column keeps its own cursor,
  // so an old card in one column is reachable without loading the others.
  const loadMore = async (status) => {
    if (loadingMore || !cursors[status]) return
    setLoadingMore(status)
    setMoreError('')
    try {
      const page = await listJobCards({ pageSize: PAGE_SIZE, status, cursor: cursors[status] })
      setColumns((previous) => ({
        ...previous,
        [status]: mergeJobCardPage(previous[status] || [], page.items),
      }))
      setCursors((previous) => ({ ...previous, [status]: page.cursor || null }))
    } catch (err) {
      setMoreError(recordErrorMessage(err))
    } finally {
      setLoadingMore('')
    }
  }

  const changeStatus = async (job, nextStatus) => {
    if (changingId || nextStatus === job.status) return
    setChangingId(job.id)
    try {
      const email = (user && user.email) || ''
      await runSave(() => updateJobCard(job.id, { status: nextStatus }, email))
      setReloadKey((key) => key + 1)
      showToast(t('jobs.updated'))
    } catch (err) {
      setError(recordErrorMessage(err))
    } finally {
      setChangingId('')
    }
  }

  // Search the full job card list on the server while typing. Result rows are
  // merged with the cards already on screen, so the board updates at once.
  useEffect(() => {
    let active = true
    if (!searchText) {
      setSearchResults([])
      setSearching(false)
      return undefined
    }
    setSearching(true)
    searchJobCards(searchText, { maxResults: 60 })
      .then((list) => {
        if (!active) return
        setSearchResults(Array.isArray(list) ? list : [])
        setSearching(false)
      })
      .catch((err) => {
        if (!active) return
        console.error('Job card search failed:', err)
        setSearchResults([])
        setSearching(false)
      })
    return () => {
      active = false
    }
  }, [searchText, reloadKey])

  const matchesSearch = (job) => {
    const raw = searchQuery.trim()
    if (!raw) return true
    const q = raw.toLowerCase()
    const fields = [
      job.jobCardNo,
      job.customerName,
      job.vehicleModel,
      job.vehicleMake,
      job.vehicleRegNo,
      job.customerPhone,
    ]
    if (fields.some((value) => value && String(value).toLowerCase().includes(q))) return true
    const qReg = normalizeRegNo(raw)
    return Boolean(qReg) && /^[A-Z0-9]+$/.test(qReg) && normalizeRegNo(job.vehicleRegNo || '').includes(qReg)
  }

  const filteredColumns = useMemo(() => {
    const next = {}
    for (const status of JOB_CARD_STATUSES) {
      const seen = new Set()
      const base = []
      const add = (job) => {
        if (!job || seen.has(job.id)) return
        seen.add(job.id)
        base.push(job)
      }
      if (searchText) {
        ;(columns[status] || []).forEach(add)
        ;(searchResults || []).filter((job) => job.status === status).forEach(add)
      } else {
        ;(columns[status] || []).forEach(add)
      }
      next[status] = base.filter(matchesSearch)
    }
    return next
  }, [columns, searchQuery, searchText, searchResults])

  if (loading) {
    return <LoadingCard label={t('records.loading')} />
  }
  if (error && Object.keys(columns).length === 0) {
    return <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
  }

  const total = Object.values(columns).reduce((sum, items) => sum + (items ? items.length : 0), 0)
  const filteredTotal = Object.values(filteredColumns).reduce((sum, items) => sum + (items ? items.length : 0), 0)

  return (
    <div className="min-w-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t('jobs.title')}</h1>
          <p className="mt-1 text-sm text-slate-600">{t('jobs.subtitle')}</p>
        </div>
        <Link to="/jobs/new" className={`${PRIMARY} flex-1 sm:flex-none`}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('jobs.new')}
        </Link>
      </div>

      <div className="mt-4 relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder={t('jobs.search')}
          className="min-h-12 w-full rounded-xl bg-white pl-10 pr-10 text-sm text-slate-800 ring-1 ring-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-800"
        />
        {searchQuery ? (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Clear search"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {error && (
        <div className="mt-4">
          <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
        </div>
      )}
      {searching && searchText && (
        <p className="mt-2 text-xs text-slate-500" role="status">{t('records.loading')}</p>
      )}
      {moreError && (
        <p className="mt-2 text-xs font-medium text-red-700" role="alert">{moreError}</p>
      )}

      {total === 0 && !error ? (
        <div className="mt-5 rounded-2xl bg-white p-8 text-center shadow-card ring-1 ring-slate-200">
          <ClipboardList className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-slate-700">{t('jobs.empty')}</p>
        </div>
      ) : filteredTotal === 0 ? (
        <div className="mt-5 rounded-2xl bg-white p-8 text-center shadow-card ring-1 ring-slate-200">
          <Search className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-slate-700">{t('jobs.noResults')}</p>
        </div>
      ) : (
        <>
          {/* Mobile: status tabs + single column list */}
          <div className="mt-4 md:hidden">
            <div className="flex items-center gap-2 overflow-x-auto pb-2 pr-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {JOB_CARD_STATUSES.map((status) => {
                const count = (filteredColumns[status] || []).length
                const active = selectedStatus === status
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setSelectedStatus(status)}
                    className={`inline-flex min-h-10 shrink-0 items-center rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 transition whitespace-nowrap ${
                      active
                        ? 'bg-brand-800 text-white ring-brand-800'
                        : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {t(`jobs.status.${status}`)} ({count})
                  </button>
                )
              })}
            </div>
            <div className="space-y-3">
              {(filteredColumns[selectedStatus] || []).length === 0 ? (
                <p className="py-2 text-xs text-slate-500">{t('jobs.columnEmpty')}</p>
              ) : (
                (filteredColumns[selectedStatus] || []).map((job) => (
                  <JobCardItem
                    key={job.id}
                    job={job}
                    changingId={changingId}
                    onChangeStatus={changeStatus}
                  />
                ))
              )}
            </div>
            {cursors[selectedStatus] ? (
              <button
                type="button"
                onClick={() => void loadMore(selectedStatus)}
                disabled={Boolean(loadingMore)}
                className="mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-xl px-4 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50"
              >
                {loadingMore === selectedStatus ? t('records.loading') : t('records.loadMore')}
              </button>
            ) : null}
          </div>

          {/* Desktop: responsive horizontal Kanban board, one column per status.
              Columns grow to fill a wide screen and scroll sideways on a narrow
              one. There is no inner vertical scroll; the page scrolls normally. */}
          <div className="mt-5 hidden min-w-0 md:block">
            <p className="mb-2 text-xs text-slate-500 xl:hidden">{t('jobs.boardHint')}</p>
            <div className="min-w-0 overflow-x-auto pb-2 [scrollbar-width:thin]">
              <div className="grid auto-cols-[minmax(14.5rem,1fr)] grid-flow-col items-start gap-3">
                {JOB_CARD_STATUSES.map((status) => {
                  const items = filteredColumns[status] || []
                  return (
                    <section
                      key={status}
                      className="flex min-w-0 flex-col rounded-2xl bg-slate-50 ring-1 ring-slate-200"
                    >
                      <header className="flex items-center justify-between gap-2 rounded-t-2xl border-b border-slate-200 bg-white px-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[status] || 'bg-slate-400'}`}
                            aria-hidden="true"
                          />
                          <h2 className="truncate text-[13px] font-semibold text-slate-900">
                            {t(`jobs.status.${status}`)}
                          </h2>
                        </div>
                        <span className="inline-flex min-w-6 shrink-0 justify-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600">
                          {items.length}
                        </span>
                      </header>
                      <div className="space-y-2.5 p-2.5">
                        {items.length === 0 ? (
                          <p className="px-1 py-1 text-xs text-slate-500">{t('jobs.columnEmpty')}</p>
                        ) : (
                          items.map((job) => (
                            <JobCardItem
                              key={job.id}
                              job={job}
                              changingId={changingId}
                              onChangeStatus={changeStatus}
                              compact
                            />
                          ))
                        )}
                        {cursors[status] ? (
                          <button
                            type="button"
                            onClick={() => void loadMore(status)}
                            disabled={Boolean(loadingMore)}
                            className="inline-flex min-h-9 w-full items-center justify-center rounded-lg bg-white px-2.5 text-[11px] font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50"
                          >
                            {loadingMore === status ? t('records.loading') : t('records.loadMore')}
                          </button>
                        ) : null}
                      </div>
                    </section>
                  )
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}