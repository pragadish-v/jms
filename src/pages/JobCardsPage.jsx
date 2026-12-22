import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardList, Plus } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import { useSync } from '../contexts/SyncContext.jsx'
import { useToast } from '../contexts/ToastContext.jsx'
import { listJobCards, updateJobCard } from '../services/firebase/jobCards.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import { JOB_CARD_STATUSES } from '../utils/jobCards.js'
import { formatDate } from '../utils/format.js'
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

function statusStyle(status) {
  return STATUS_STYLE[status] || 'bg-slate-100 text-slate-700 ring-slate-200'
}

function JobCardItem({ job, changingId, onChangeStatus }) {
  const created = job.createdAt && job.createdAt.toDate ? job.createdAt.toDate() : null
  const createdLabel = created ? formatDate(created.toISOString().slice(0, 10)) : ''
  const isBusy = changingId === job.id

  return (
    <article className="group rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 transition hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <Link
          to={`/jobs/${job.id}`}
          className="min-w-0 text-base font-semibold tracking-tight text-brand-800 hover:underline"
        >
          {job.jobCardNo || t('records.noNumber')}
        </Link>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${statusStyle(job.status)}`}
        >
          {t('jobs.status.' + job.status)}
        </span>
      </div>

      <p className="mt-2 truncate text-sm font-semibold text-slate-900">
        {job.customerName || '—'}
      </p>
      <p className="mt-0.5 truncate text-xs font-medium tracking-wide text-slate-600">
        {job.vehicleRegNo || '—'}
      </p>

      {job.complaint ? (
        <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-600">
          {job.complaint}
        </p>
      ) : null}

      {createdLabel ? (
        <p className="mt-2 text-[11px] font-medium text-slate-500">
          {t('jobs.createdOn', { date: createdLabel })}
        </p>
      ) : null}

      <div className="mt-3">
        <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
          {t('jobs.changeStatus')}
        </label>
        <select
          value={job.status}
          disabled={isBusy}
          onChange={(event) => void onChangeStatus(job, event.target.value)}
          className="min-h-10 w-full rounded-xl bg-slate-50 px-3 text-sm text-slate-800 ring-1 ring-slate-300 disabled:opacity-60"
          aria-label={t('jobs.changeStatus')}
        >
          {JOB_CARD_STATUSES.map((statusOption) => (
            <option key={statusOption} value={statusOption}>
              {t(`jobs.status.${statusOption}`)}
            </option>
          ))}
        </select>
      </div>
    </article>
  )
}

export default function JobCardsPage() {
  const { user } = useAuth()
  const { runSave } = useSync()
  const { showToast } = useToast()
  const [columns, setColumns] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [changingId, setChangingId] = useState('')
  const [selectedStatus, setSelectedStatus] = useState(JOB_CARD_STATUSES[0])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all(
      JOB_CARD_STATUSES.map((status) =>
        listJobCards({ pageSize: 20, status }).then((page) => ({ status, items: page.items })),
      ),
    )
      .then((results) => {
        if (!active) return
        const next = {}
        for (const result of results) next[result.status] = result.items
        setColumns(next)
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

  if (loading) {
    return <LoadingCard label={t('records.loading')} />
  }
  if (error && Object.keys(columns).length === 0) {
    return <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
  }

  const total = Object.values(columns).reduce((sum, items) => sum + (items ? items.length : 0), 0)

  return (
    <div>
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

      {error && (
        <div className="mt-4">
          <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
        </div>
      )}

      {total === 0 && !error ? (
        <div className="mt-5 rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
          <div className="flex items-center gap-3 text-slate-500">
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
            <p className="text-sm">{t('jobs.empty')}</p>
          </div>
        </div>
      ) : (
        <>
          {/* Mobile: status tabs + single column list */}
          <div className="mt-5 md:hidden">
            <div className="flex gap-2 overflow-x-auto pb-2">
              {JOB_CARD_STATUSES.map((status) => {
                const count = (columns[status] || []).length
                const active = selectedStatus === status
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setSelectedStatus(status)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition ${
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
              {(columns[selectedStatus] || []).length === 0 ? (
                <p className="py-2 text-xs text-slate-500">{t('jobs.columnEmpty')}</p>
              ) : (
                (columns[selectedStatus] || []).map((job) => (
                  <JobCardItem
                    key={job.id}
                    job={job}
                    changingId={changingId}
                    onChangeStatus={changeStatus}
                  />
                ))
              )}
            </div>
          </div>

          {/* Desktop: Kanban columns */}
          <div className="mt-5 hidden overflow-x-auto pb-2 md:block">
            <div className="flex min-w-max gap-4">
              {JOB_CARD_STATUSES.map((status) => {
                const items = columns[status] || []
                return (
                  <section
                    key={status}
                    className="w-80 shrink-0 overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200"
                  >
                    <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                      <h2 className="text-sm font-semibold text-slate-900">
                        {t(`jobs.status.${status}`)}
                      </h2>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                        {items.length}
                      </span>
                    </header>
                    <div className="max-h-[62vh] space-y-3 overflow-y-auto p-3">
                      {items.length === 0 ? (
                        <p className="px-1 py-2 text-xs text-slate-500">{t('jobs.columnEmpty')}</p>
                      ) : (
                        items.map((job) => (
                          <JobCardItem
                            key={job.id}
                            job={job}
                            changingId={changingId}
                            onChangeStatus={changeStatus}
                          />
                        ))
                      )}
                    </div>
                  </section>
                )
              })}
            </div>
          </div>
        </>
      )}
    </div>
  )
}