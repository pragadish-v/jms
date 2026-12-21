import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getVehicle } from '../services/firebase/vehicles.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import VehicleForm from '../components/records/VehicleForm.jsx'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

export default function VehicleEditPage() {
  const { vehicleId } = useParams()
  const [vehicle, setVehicle] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    getVehicle(vehicleId)
      .then((result) => {
        if (!active) return
        setVehicle(result)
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
  if (!vehicle) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
          <p className="text-sm font-medium text-slate-900">{t('vehicles.notFound')}</p>
          <Link
            to="/customers"
            className="mt-4 inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700"
          >
            {t('customers.backToList')}
          </Link>
        </div>
      </div>
    )
  }

  return (
    <VehicleForm
      key={vehicle.id}
      vehicleId={vehicle.id}
      initial={{
        customerId: vehicle.customerId || '',
        customerName: vehicle.customerName || '',
        regNo: vehicle.regNo || '',
        make: vehicle.make || '',
        model: vehicle.model || '',
        year: vehicle.year ? String(vehicle.year) : '',
      }}
    />
  )
}
