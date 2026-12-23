import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Pencil, User, Car } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import { useSync } from '../contexts/SyncContext.jsx'
import { useToast } from '../contexts/ToastContext.jsx'
import { getJobCard } from '../services/firebase/jobCards.js'
import { getCustomer } from '../services/firebase/customers.js'
import { getVehicle } from '../services/firebase/vehicles.js'
import { updateJobCard } from '../services/firebase/jobCards.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import { JOB_CARD_STATUSES } from '../utils/jobCards.js'
import { formatDate } from '../utils/format.js'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50'

export default function JobCardDetailPage() {
  const { jobCardId } = useParams()
  const { user } = useAuth()
  const { runSave } = useSync()
  const { showToast } = useToast()
  const [jobCard, setJobCard] = useState(null)
  const [customer, setCustomer] = useState(null)
  const [vehicle, setVehicle] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [changing, setChanging] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    getJobCard(jobCardId)
      .then(async (result) => {
        if (!active) return
        if (!result) {
          setJobCard(null)
          setLoading(false)
          return
        }
        setJobCard(result)
        const [customerResult, vehicleResult] = await Promise.all([
          result.customerId ? getCustomer(result.customerId).catch(() => null) : Promise.resolve(null),
          result.vehicleId ? getVehicle(result.vehicleId).catch(() => null) : Promise.resolve(null),
        ])
        if (!active) return
        setCustomer(customerResult)
        setVehicle(vehicleResult)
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
  }, [jobCardId, reloadKey])

  const changeStatus = async (nextStatus) => {
    if (!jobCard || changing || nextStatus === jobCard.status) return
    setChanging(true)
    try {
      const email = (user && user.email) || ''
      await runSave(() => updateJobCard(jobCard.id, { status: nextStatus }, email))
      setJobCard((current) => (current ? { ...current, status: nextStatus } : current))
      showToast(t('jobs.updated'))
    } catch (err) {
      setError(recordErrorMessage(err))
    } finally {
      setChanging(false)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl">
        <LoadingCard label={t('records.loading')} />
      </div>
    )
  }
  if (error) {
    return (
      <div className="mx-auto max-w-3xl">
        <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
      </div>
    )
  }
  if (!jobCard) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
        <p className="text-sm font-medium text-slate-900">{t('jobs.notFound')}</p>
        <Link to="/jobs" className={`${PRIMARY} mt-4`}>
          {t('jobs.backToList')}
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        to="/jobs"
        className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('jobs.backToList')}
      </Link>

      <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-900">
            {jobCard.jobCardNo || t('records.noNumber')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{t(`jobs.status.${jobCard.status}`)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/estimates/new?job=${jobCard.id}`} className={`${PRIMARY} flex-1 sm:flex-none`}>
            {t('jobs.createEstimate')}
          </Link>
          <Link to={`/invoices/new?job=${jobCard.id}`} className={`${PRIMARY} flex-1 sm:flex-none`}>
            {t('jobs.createBill')}
          </Link>
          <Link to={`/jobs/${jobCard.id}/edit`} className={`${SECONDARY} flex-1 sm:flex-none`}>
            <Pencil className="h-4 w-4" aria-hidden="true" />
            {t('jobs.edit')}
          </Link>
        </div>
      </div>

      <div className="mt-5 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-500">{t('jobs.form.complaint')}</dt>
            <dd className="mt-0.5 whitespace-pre-line text-sm text-slate-900">{jobCard.complaint || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">{t('jobs.form.status')}</dt>
            <dd className="mt-0.5">
              <select
                value={jobCard.status}
                disabled={changing}
                onChange={(event) => void changeStatus(event.target.value)}
                className="min-h-10 rounded-xl bg-white px-3 text-sm ring-1 ring-slate-300"
              >
                {JOB_CARD_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {t(`jobs.status.${status}`)}
                  </option>
                ))}
              </select>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">{t('jobs.form.odometer')}</dt>
            <dd className="mt-0.5 text-sm text-slate-900">
              {jobCard.odometer === null || jobCard.odometer === undefined ? '—' : jobCard.odometer}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">{t('jobs.form.fuelLevel')}</dt>
            <dd className="mt-0.5 text-sm text-slate-900">
              {jobCard.fuelLevel ? t(`jobs.fuel.${jobCard.fuelLevel}`) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">{t('customers.form.name')}</dt>
            <dd className="mt-0.5 text-sm text-slate-900">
              {customer ? (
                <Link to={`/customers/${customer.id}`} className="font-medium text-brand-800 underline">
                  {customer.name}
                </Link>
              ) : (
                jobCard.customerName || '—'
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">{t('vehicles.form.regNo')}</dt>
            <dd className="mt-0.5 text-sm font-medium tracking-wide text-slate-900">
              {vehicle ? (
                <Link to={`/vehicles/${vehicle.id}`} className="font-medium text-brand-800 underline">
                  {vehicle.regNo}
                </Link>
              ) : (
                jobCard.vehicleRegNo || '—'
              )}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-slate-500">{t('jobs.form.inspectionNotes')}</dt>
            <dd className="mt-0.5 whitespace-pre-line text-sm text-slate-900">
              {jobCard.inspectionNotes || '—'}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-slate-500">{t('jobs.form.serviceNotes')}</dt>
            <dd className="mt-0.5 whitespace-pre-line text-sm text-slate-900">
              {jobCard.serviceNotes || '—'}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  )
}
