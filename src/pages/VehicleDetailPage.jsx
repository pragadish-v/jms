import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ChevronRight, FilePlus2, Pencil, User } from 'lucide-react'
import { getVehicleOverview } from '../services/firebase/vehicles.js'
import { docAmount, recordErrorMessage } from '../utils/customerVehicle.js'
import { formatCurrency, formatDate } from '../utils/format.js'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { InfoNote } from '../components/settings/Fields.jsx'
import { t } from '../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50'

// Vehicle page: details, owner link and the full service history
// (job cards with complaints, estimates and invoices with costs and parts used).
export default function VehicleDetailPage() {
  const { vehicleId } = useParams()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notFound, setNotFound] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    setNotFound(false)
    getVehicleOverview(vehicleId)
      .then((result) => {
        if (!active) return
        if (!result) {
          setNotFound(true)
          setData(null)
        } else {
          setData(result)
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
  }, [vehicleId, reloadKey])

  if (loading) {
    return <LoadingCard label={t('records.loading')} />
  }
  if (error) {
    return <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
  }
  if (notFound || !data) {
    return (
      <div className="rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
        <p className="text-sm font-medium text-slate-900">{t('vehicles.notFound')}</p>
        <Link to="/customers" className={`${PRIMARY} mt-4`}>
          {t('customers.backToList')}
        </Link>
      </div>
    )
  }

  const { vehicle, invoices, timeline } = data
  const totalInvoiced = invoices.reduce((sum, invoice) => sum + (docAmount(invoice) || 0), 0)

  return (
    <div>
      <Link
        to="/customers"
        className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('customers.backToList')}
      </Link>

      <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-semibold tracking-wide text-slate-900">
            {vehicle.regNo}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {[vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(' ')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {vehicle.customerId ? (
            <Link
              to={`/invoices/new?vehicle=${vehicle.id}`}
              className={`${PRIMARY} flex-1 sm:flex-none`}
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              {t('invoices.new')}
            </Link>
          ) : null}
          <Link to={`/vehicles/${vehicle.id}/edit`} className={`${SECONDARY} flex-1 sm:flex-none`}>
            <Pencil className="h-4 w-4" aria-hidden="true" />
            {t('vehicles.edit')}
          </Link>
          {vehicle.customerId ? (
            <Link
              to={`/customers/${vehicle.customerId}`}
              className={`${SECONDARY} flex-1 sm:flex-none`}
            >
              <User className="h-4 w-4" aria-hidden="true" />
              {t('vehicles.viewOwner')}
            </Link>
          ) : null}
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            {t('vehicles.details')}
          </h2>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-slate-500">{t('vehicles.form.regNo')}</dt>
              <dd className="mt-0.5 text-sm font-medium tracking-wide text-slate-900">
                {vehicle.regNo}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('vehicles.owner')}</dt>
              <dd className="mt-0.5 text-sm text-slate-900">
                {vehicle.customerId ? (
                  <Link
                    to={`/customers/${vehicle.customerId}`}
                    className="inline-flex items-center gap-1 font-medium text-brand-800 underline"
                  >
                    {vehicle.customerName || t('records.noNumber')}
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('vehicles.form.make')}</dt>
              <dd className="mt-0.5 text-sm text-slate-900">{vehicle.make || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('vehicles.form.model')}</dt>
              <dd className="mt-0.5 text-sm text-slate-900">{vehicle.model || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('vehicles.form.year')}</dt>
              <dd className="mt-0.5 text-sm text-slate-900">{vehicle.year || '—'}</dd>
            </div>
          </dl>
        </div>
        <div className="rounded-2xl bg-brand-800 p-5 text-white shadow-card">
          <p className="text-sm text-brand-100">{t('vehicles.totalInvoiced')}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight">
            {formatCurrency(totalInvoiced)}
          </p>
        </div>
      </div>

      <section className="mt-5 overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200">
        <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold uppercase tracking-wide text-slate-500 sm:px-5">
          {t('vehicles.history')}
        </h2>
        {timeline.length === 0 ? (
          <div className="p-4 sm:p-5">
            <InfoNote>{t('vehicles.historyEmpty')}</InfoNote>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {timeline.map((row) => (
              <li key={`${row.kind}-${row.id}`} className="px-4 py-3 sm:px-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {t(`vehicles.kind.${row.kind}`)}
                  </span>
                  <span className="text-sm font-semibold text-slate-900">
                    {row.number || t('records.noNumber')}
                  </span>
                  <span className="ml-auto text-xs text-slate-500">
                    {formatDate(row.dateValue)}
                  </span>
                </div>
                {row.complaint ? (
                  <p className="mt-1 text-sm text-slate-700">{row.complaint}</p>
                ) : null}
                {row.amount !== null || row.parts.length > 0 ? (
                  <div className="mt-1 space-y-0.5 text-sm text-slate-600">
                    {row.amount !== null ? (
                      <p>
                        {t('vehicles.amount')}: {formatCurrency(row.amount)}
                      </p>
                    ) : null}
                    {row.parts.length > 0 ? (
                      <p>
                        {t('vehicles.partsUsed')}:{' '}
                        {row.parts
                          .map(
                            (part) =>
                              `${part.description}${part.qty !== null ? ` x ${part.qty}` : ''}`,
                          )
                          .join(', ')}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
