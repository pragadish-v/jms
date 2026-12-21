import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getJobCard } from '../services/firebase/jobCards.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import JobCardForm from '../components/records/JobCardForm.jsx'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

export default function JobCardEditPage() {
  const { jobCardId } = useParams()
  const [jobCard, setJobCard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    getJobCard(jobCardId)
      .then((result) => {
        if (!active) return
        setJobCard(result)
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

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl">
        <LoadingCard label={t('records.loading')} />
      </div>
    )
  }
  if (error) {
    return (
      <div className="mx-auto max-w-2xl">
        <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
      </div>
    )
  }
  if (!jobCard) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
          <p className="text-sm font-medium text-slate-900">{t('jobs.notFound')}</p>
          <Link to="/jobs" className="mt-4 inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700">
            {t('jobs.backToList')}
          </Link>
        </div>
      </div>
    )
  }

  return (
    <JobCardForm
      key={jobCard.id}
      jobCardId={jobCard.id}
      initial={{
        customerId: jobCard.customerId || '',
        customerName: jobCard.customerName || '',
        vehicleId: jobCard.vehicleId || '',
        vehicleRegNo: jobCard.vehicleRegNo || '',
        complaint: jobCard.complaint || '',
        odometer: jobCard.odometer === null || jobCard.odometer === undefined ? '' : String(jobCard.odometer),
        fuelLevel: jobCard.fuelLevel || '',
        status: jobCard.status || 'received',
        inspectionNotes: jobCard.inspectionNotes || '',
        serviceNotes: jobCard.serviceNotes || '',
      }}
    />
  )
}
