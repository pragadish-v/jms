import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { getEstimate } from '../services/firebase/estimates.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import EstimateForm from '../components/records/EstimateForm.jsx'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

export default function EstimateEditPage() {
  const { estimateId } = useParams()
  const [estimate, setEstimate] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    getEstimate(estimateId)
      .then((result) => {
        if (!active) return
        if (!result) { setEstimate(null); setLoading(false); return }
        setEstimate(result)
        setLoading(false)
      })
      .catch((err) => {
        if (!active) return
        setError(recordErrorMessage(err))
        setLoading(false)
      })
    return () => { active = false }
  }, [estimateId, reloadKey])

  if (loading) return <div className="mx-auto max-w-4xl"><LoadingCard label={t('records.loading')} /></div>
  if (error) return <div className="mx-auto max-w-4xl"><LoadError message={error} onRetry={() => setReloadKey((k) => k + 1)} /></div>
  if (!estimate) return <div className="mx-auto max-w-4xl rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200"><p className="text-sm font-medium text-slate-900">{t('estimates.notFound')}</p><Link to="/estimates" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mt-4">{t('records.back')}</Link></div>

  const initial = {
    customerId: estimate.customerId || '',
    customerName: estimate.customerName || '',
    vehicleId: estimate.vehicleId || '',
    vehicleRegNo: estimate.vehicleRegNo || '',
    odometer: estimate.odometer === null || estimate.odometer === undefined ? '' : String(estimate.odometer),
    jobCardNo: estimate.jobCardNo || '',
    mechanic: estimate.mechanic || '',
    nextService: estimate.nextService || '',
    date: estimate.date || '',
    validTill: estimate.validTill || '',
    items: Array.isArray(estimate.items) ? estimate.items : [],
    discount: estimate.discount != null ? String(estimate.discount) : '',
    terms: estimate.terms || '',
    status: estimate.status || 'draft',
    version: estimate.version,
  }

  return <EstimateForm estimateId={estimate.id} initial={initial} />
}
