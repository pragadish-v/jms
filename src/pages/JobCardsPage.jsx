import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardList, Plus } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import { useSync } from '../contexts/SyncContext.jsx'
import { useToast } from '../contexts/ToastContext.jsx'
import { listJobCards, updateJobCard } from '../services/firebase/jobCards.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import { JOB_CARD_STATUSES } from '../utils/jobCards.js'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700'

export default function JobCardsPage() {
  const { user } = useAuth()
  const { runSave } = useSync()
  const { showToast } = useToast()
  const [columns, setColumns] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [changingId, setChangingId] = useState('')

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
        <div className="mt-5 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-6">
          <p className="text-sm text-slate-600">{t('jobs.empty')}</p>
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto pb-2">
          <div className="flex min-w-max gap-4">
            {JOB_CARD_STATUSES.map((status) => {
              const items = columns[status] || []
              return (
                <section
                  key={status}
                  className="w-72 shrink-0 overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200"
                >
                  <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <h2 className="text-sm font-semibold text-slate-900">{t(`jobs.status.${status}`)}</h2>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                      {items.length}
                    </span>
                  </header>
                  <div className="max-h-[60vh] space-y-3 overflow-y-auto p-3">
                    {items.length === 0 ? (
                      <p className="px-1 py-2 text-xs text-slate-500">{t('jobs.columnEmpty')}</p>
                    ) : (
                      items.map((job) => (
                        <article
                          key={job.id}
                          className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              to={`/jobs/${job.id}`}
                              className="text-sm font-semibold text-brand-800 hover:underline"
                            >
                              {job.jobCardNo || t('records.noNumber')}
                            </Link>
                            <span className="text-xs text-slate-500">{t('jobs.status.' + job.status)}</span>
                          </div>
                          <p className="mt-1 truncate text-sm font-medium text-slate-900">
                            {job.customerName || '—'}
                          </p>
                          <p className="truncate text-xs tracking-wide text-slate-600">
                            {job.vehicleRegNo || '—'}
                          </p>
                          {job.complaint ? (
                            <p className="mt-1 line-clamp-2 text-xs text-slate-600">{job.complaint}</p>
                          ) : null}
                          <div className="mt-2">
                            <select
                              value={job.status}
                              disabled={changingId === job.id}
                              onChange={(event) => void changeStatus(job, event.target.value)}
                              className="min-h-9 w-full rounded-lg bg-white px-2 text-xs ring-1 ring-slate-300"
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
                      ))
                    )}
                  </div>
                </section>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
