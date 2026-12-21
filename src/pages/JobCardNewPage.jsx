import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { getCustomer } from '../services/firebase/customers.js'
import { getVehicle } from '../services/firebase/vehicles.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import JobCardForm from '../components/records/JobCardForm.jsx'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

const EMPTY_JOB = {
  customerId: '',
  customerName: '',
  vehicleId: '',
  vehicleRegNo: '',
  complaint: '',
  odometer: '',
  fuelLevel: '',
  status: 'received',
  inspectionNotes: '',
  serviceNotes: '',
}

export default function JobCardNewPage() {
  const [searchParams] = useSearchParams()
  const customerIdParam = (searchParams.get('customer') || '').trim()
  const vehicleIdParam = (searchParams.get('vehicle') || '').trim()
  const [presetCustomer, setPresetCustomer] = useState(null)
  const [presetVehicle, setPresetVehicle] = useState(null)
  const [loading, setLoading] = useState(Boolean(customerIdParam || vehicleIdParam))
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!customerIdParam && !vehicleIdParam) return undefined
    let active = true
    setLoading(true)
    setError('')
    const load = async () => {
      try {
        let customer = null
        let vehicle = null
        if (vehicleIdParam) {
          vehicle = await getVehicle(vehicleIdParam)
          if (!vehicle) throw new Error('not-found')
          if (vehicle.customerId) customer = await getCustomer(vehicle.customerId)
        } else if (customerIdParam) {
          customer = await getCustomer(customerIdParam)
          if (!customer) throw new Error('not-found')
        }
        if (!active) return
        setPresetCustomer(customer)
        setPresetVehicle(vehicle)
        setLoading(false)
      } catch (err) {
        if (!active) return
        setError(recordErrorMessage(err.code ? err : { code: 'not-found' }))
        setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [customerIdParam, vehicleIdParam, reloadKey])

  if (!customerIdParam && !vehicleIdParam) {
    return <JobCardForm initial={EMPTY_JOB} />
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl">
        <LoadingCard label={t('records.loading')} />
      </div>
    )
  }

  if (error || (customerIdParam && !presetCustomer) || (vehicleIdParam && !presetVehicle)) {
    return (
      <div className="mx-auto max-w-2xl">
        <Link
          to="/jobs"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('records.back')}
        </Link>
        <LoadError message={error || t('customers.notFound')} onRetry={() => setReloadKey((key) => key + 1)} />
      </div>
    )
  }

  const initial = {
    ...EMPTY_JOB,
    customerId: presetCustomer ? presetCustomer.id : '',
    customerName: presetCustomer ? presetCustomer.name : '',
    vehicleId: presetVehicle ? presetVehicle.id : '',
    vehicleRegNo: presetVehicle ? presetVehicle.regNo : '',
  }

  return (
    <JobCardForm
      initial={initial}
      presetCustomer={presetCustomer}
      presetVehicle={presetVehicle}
      lockCustomer={Boolean(presetCustomer && customerIdParam)}
      lockVehicle={Boolean(presetVehicle && vehicleIdParam)}
    />
  )
}
