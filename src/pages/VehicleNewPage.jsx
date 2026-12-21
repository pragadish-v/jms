import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { getCustomer } from '../services/firebase/customers.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import VehicleForm from '../components/records/VehicleForm.jsx'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

const EMPTY_VEHICLE = {
  customerId: '',
  customerName: '',
  regNo: '',
  make: '',
  model: '',
  year: '',
}

// New vehicle. When the link carries ?customer=<id> (from a customer page),
// the owner is fixed to that customer. Otherwise the owner is picked by search.
export default function VehicleNewPage() {
  const [searchParams] = useSearchParams()
  const customerId = (searchParams.get('customer') || '').trim()
  const [preset, setPreset] = useState(null)
  const [loading, setLoading] = useState(Boolean(customerId))
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!customerId) return undefined
    let active = true
    setLoading(true)
    setError('')
    getCustomer(customerId)
      .then((customer) => {
        if (!active) return
        if (!customer) setError(t('customers.notFound'))
        else setPreset(customer)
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
  }, [customerId, reloadKey])

  if (!customerId) {
    return <VehicleForm initial={EMPTY_VEHICLE} />
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl">
        <LoadingCard label={t('records.loading')} />
      </div>
    )
  }

  if (error || !preset) {
    return (
      <div className="mx-auto max-w-2xl">
        <Link
          to="/customers"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('customers.backToList')}
        </Link>
        <LoadError
          message={error || t('customers.notFound')}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      </div>
    )
  }

  return (
    <VehicleForm
      initial={{ ...EMPTY_VEHICLE, customerId: preset.id, customerName: preset.name }}
      presetCustomer={preset}
      lockCustomer
    />
  )
}
