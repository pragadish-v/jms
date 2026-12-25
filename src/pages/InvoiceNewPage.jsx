import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { getCustomer } from '../services/firebase/customers.js'
import { getVehicle } from '../services/firebase/vehicles.js'
import { getJobCard } from '../services/firebase/jobCards.js'
import { getEstimate } from '../services/firebase/estimates.js'
import { useSettings } from '../contexts/SettingsContext.jsx'
import { composePolicyTerms } from '../utils/settings.js'
import { businessDate } from '../utils/format.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import InvoiceForm from '../components/records/InvoiceForm.jsx'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

const TODAY = businessDate()

const EMPTY_INVOICE = {
  customerId: '',
  customerName: '',
  vehicleId: '',
  vehicleRegNo: '',
  odometer: '',
  jobCardNo: '',
  mechanic: '',
  nextService: '',
  date: TODAY,
  items: [{ heading: '', lines: [{ description: '', category: 'labour', qty: '1', rate: '', gstPercent: '', priceMode: 'priced' }] }],
  discount: '',
  terms: '',
  taxTreatment: '',
  billType: 'gst',
  status: 'unpaid',
}

export default function InvoiceNewPage() {
  const { settings, loading: settingsLoading } = useSettings()
  const defaultTerms = composePolicyTerms(settings && settings.policies, 'invoice')
  const [searchParams] = useSearchParams()
  const customerIdParam = (searchParams.get('customer') || '').trim()
  const vehicleIdParam = (searchParams.get('vehicle') || '').trim()
  const jobCardIdParam = (searchParams.get('job') || '').trim()
  const estimateIdParam = (searchParams.get('estimate') || '').trim()
  const hasParam = Boolean(customerIdParam || vehicleIdParam || jobCardIdParam || estimateIdParam)
  const [presetCustomer, setPresetCustomer] = useState(null)
  const [presetVehicle, setPresetVehicle] = useState(null)
  const [presetOdometer, setPresetOdometer] = useState('')
  const [presetJobCardNo, setPresetJobCardNo] = useState('')
  const [presetMechanic, setPresetMechanic] = useState('')
  const [presetNextService, setPresetNextService] = useState('')
  const [presetItems, setPresetItems] = useState(null)
  const [presetTerms, setPresetTerms] = useState('')
  const [presetDiscount, setPresetDiscount] = useState('')
  const [loading, setLoading] = useState(hasParam)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!hasParam) return undefined
    let active = true
    setLoading(true)
    setError('')
    const load = async () => {
      try {
        let customer = null
        let vehicle = null
        let odometer = ''
        let items = null
        let terms = defaultTerms
        let discount = ''
        let jobCardNo = ''
        let mechanic = ''
        let nextService = ''
        if (estimateIdParam) {
          const estimate = await getEstimate(estimateIdParam)
          if (!estimate) throw new Error('not-found')
          if (estimate.vehicleId) vehicle = await getVehicle(estimate.vehicleId)
          if (estimate.customerId) customer = await getCustomer(estimate.customerId)
          if (estimate.odometer !== null && estimate.odometer !== undefined) odometer = String(estimate.odometer)
          if (Array.isArray(estimate.items) && estimate.items.length > 0) items = estimate.items
          terms = estimate.terms || defaultTerms
          discount = estimate.discount != null ? String(estimate.discount) : ''
          jobCardNo = estimate.jobCardNo || ''
          mechanic = estimate.mechanic || ''
          nextService = estimate.nextService || ''
        } else if (jobCardIdParam) {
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
        setPresetMechanic(mechanic)
        setPresetNextService(nextService)
        setPresetItems(items)
        setPresetTerms(terms)
        setPresetDiscount(discount)
        setLoading(false)
      } catch (err) {
        if (!active) return
        setError(recordErrorMessage(err.code ? err : { code: 'not-found' }))
        setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [hasParam, customerIdParam, vehicleIdParam, jobCardIdParam, estimateIdParam, reloadKey, defaultTerms])

  if (settingsLoading) {
    return <div className="mx-auto max-w-2xl"><LoadingCard label={t('records.loading')} /></div>
  }
  if (!hasParam) {
    return <InvoiceForm initial={{ ...EMPTY_INVOICE, terms: defaultTerms }} />
  }
  if (loading) {
    return <div className="mx-auto max-w-2xl"><LoadingCard label={t('records.loading')} /></div>
  }
  // A customer-only shortcut still needs a vehicle choice from that customer.
  const vehicleRequired = Boolean(vehicleIdParam || jobCardIdParam || estimateIdParam)
  if (error || !presetCustomer || (vehicleRequired && !presetVehicle)) {
    return <div className="mx-auto max-w-2xl"><Link to="/invoices" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" />{t('records.back')}</Link><LoadError message={error || t('customers.notFound')} onRetry={() => setReloadKey((k) => k + 1)} /></div>
  }
  const initial = {
    ...EMPTY_INVOICE,
    customerId: presetCustomer.id,
    customerName: presetCustomer.name,
    vehicleId: presetVehicle ? presetVehicle.id : '',
    vehicleRegNo: presetVehicle ? presetVehicle.regNo : '',
    odometer: presetOdometer,
    jobCardNo: presetJobCardNo,
    mechanic: presetMechanic,
    nextService: presetNextService,
    items: presetItems || EMPTY_INVOICE.items,
    terms: presetTerms,
    discount: presetDiscount,
  }
  return <InvoiceForm initial={initial} presetCustomer={presetCustomer} presetVehicle={presetVehicle} lockCustomer lockVehicle={Boolean(presetVehicle)} />
}
