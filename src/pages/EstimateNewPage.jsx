import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { getCustomer } from '../services/firebase/customers.js'
import { getVehicle } from '../services/firebase/vehicles.js'
import { getJobCard } from '../services/firebase/jobCards.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import { businessDate } from '../utils/format.js'
import EstimateForm from '../components/records/EstimateForm.jsx'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

const EMPTY_ESTIMATE = {
  customerId: '',
  customerName: '',
  vehicleId: '',
  vehicleRegNo: '',
  odometer: '',
  jobCardNo: '',
  mechanic: '',
  nextService: '',
  date: businessDate(),
  validTill: '',
  items: [{ heading: '', lines: [{ description: '', category: 'labour', qty: '1', rate: '', gstPercent: '', priceMode: 'priced' }] }],
  discount: '',
  terms: '',
  status: 'draft',
  documentType: 'estimate',
}

export default function EstimateNewPage() {
  const [searchParams] = useSearchParams()
  const customerIdParam = (searchParams.get('customer') || '').trim()
  const vehicleIdParam = (searchParams.get('vehicle') || '').trim()
  const jobCardIdParam = (searchParams.get('job') || '').trim()
  const [presetCustomer, setPresetCustomer] = useState(null)
  const [presetVehicle, setPresetVehicle] = useState(null)
  const [presetOdometer, setPresetOdometer] = useState('')
  const [presetJobCardNo, setPresetJobCardNo] = useState('')
  const [loading, setLoading] = useState(Boolean(customerIdParam || vehicleIdParam || jobCardIdParam))
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!customerIdParam && !vehicleIdParam && !jobCardIdParam) return undefined
    let active = true
    setLoading(true)
    setError('')
    const load = async () => {
      try {
        let customer = null
        let vehicle = null
        let odometer = ''
        let jobCardNo = ''
        if (jobCardIdParam) {
          const jobCard = await getJobCard(jobCardIdParam)
          if (!jobCard) throw new Error('not-found')
          if (jobCard.vehicleId) vehicle = await getVehicle(jobCard.vehicleId)
          if (jobCard.customerId) customer = await getCustomer(jobCard.customerId)
          if (jobCard.odometer !== null && jobCard.odometer !== undefined) odometer = String(jobCard.odometer)
          jobCardNo = jobCard.jobCardNo || ''
        } else if (vehicleIdParam) {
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
        setPresetOdometer(odometer)
        setPresetJobCardNo(jobCardNo)
        setLoading(false)
      } catch (err) {
        if (!active) return
        setError(recordErrorMessage(err.code ? err : { code: 'not-found' }))
        setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [customerIdParam, vehicleIdParam, jobCardIdParam, reloadKey])

  if (!customerIdParam && !vehicleIdParam && !jobCardIdParam) {
    return <EstimateForm initial={EMPTY_ESTIMATE} />
  }
  if (loading) {
    return <div className="mx-auto max-w-2xl"><LoadingCard label={t('records.loading')} /></div>
  }
  if (error || (customerIdParam && !presetCustomer) || (vehicleIdParam && !presetVehicle) || (jobCardIdParam && !presetVehicle)) {
    return <div className="mx-auto max-w-2xl"><Link to="/estimates" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" />{t('records.back')}</Link><LoadError message={error || t('customers.notFound')} onRetry={() => setReloadKey((k) => k + 1)} /></div>
  }
  const initial = {
    ...EMPTY_ESTIMATE,
    customerId: presetCustomer ? presetCustomer.id : '',
    customerName: presetCustomer ? presetCustomer.name : '',
    vehicleId: presetVehicle ? presetVehicle.id : '',
    vehicleRegNo: presetVehicle ? presetVehicle.regNo : '',
    odometer: presetOdometer,
    jobCardNo: presetJobCardNo,
  }
  const fromJob = Boolean(jobCardIdParam)
  return <EstimateForm initial={initial} presetCustomer={presetCustomer} presetVehicle={presetVehicle} lockCustomer={Boolean(presetCustomer && (customerIdParam || fromJob))} lockVehicle={Boolean(presetVehicle && (vehicleIdParam || fromJob))} />
}
