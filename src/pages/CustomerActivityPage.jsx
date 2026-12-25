import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Car,
  ChevronRight,
  ClipboardList,
  FilePlus2,
  FileText,
  MessageCircle,
  ReceiptIndianRupee,
  User,
} from 'lucide-react'
import { useSettings } from '../contexts/SettingsContext.jsx'
import { useToast } from '../contexts/ToastContext.jsx'
import { getCustomerOverview } from '../services/firebase/customers.js'
import { getVehicleOverview } from '../services/firebase/vehicles.js'
import { invoiceBalance, recordErrorMessage } from '../utils/customerVehicle.js'
import { invoiceStatusLabel } from '../utils/invoices.js'
import { formatCurrency, formatDate } from '../utils/format.js'
import { buildWhatsAppUrl, buildReceiptMessage } from '../utils/share.js'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { InfoNote } from '../components/settings/Fields.jsx'
import { t } from '../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50'

function saveFile(file) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

function openWhatsApp(mobile, message) {
  window.open(buildWhatsAppUrl(mobile, message), '_blank', 'noopener,noreferrer')
}

function jobStatusLabel(status) {
  const key = `jobs.status.${status}`
  const text = t(key)
  return text === key ? String(status || '') : text
}

function SectionCard({ title, children }) {
  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200">
      <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold uppercase tracking-wide text-slate-500 sm:px-5">
        {title}
      </h2>
      {children}
    </section>
  )
}

function EmptyRow({ text }) {
  return <p className="px-4 py-4 text-sm text-slate-500 sm:px-5">{text}</p>
}

// Activity view for one customer across all vehicles. When a vehicle is
// selected, that vehicle's job cards, invoices and receipts show first.
// Reuses the customer and vehicle overview reads; no extra collections.
export default function CustomerActivityPage() {
  const { customerId } = useParams()
  const [searchParams] = useSearchParams()
  const vehicleParam = (searchParams.get('vehicle') || '').trim()
  const { settings } = useSettings()
  const { showToast } = useToast()
  const [data, setData] = useState(null)
  const [vehicleData, setVehicleData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notFound, setNotFound] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [receiptBusy, setReceiptBusy] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    setNotFound(false)
    Promise.all([
      getCustomerOverview(customerId),
      vehicleParam ? getVehicleOverview(vehicleParam).catch(() => null) : Promise.resolve(null),
    ])
      .then(([overview, vehicleOverview]) => {
        if (!active) return
        if (!overview) {
          setNotFound(true)
          setData(null)
          setVehicleData(null)
        } else {
          setData(overview)
          setVehicleData(vehicleOverview)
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
  }, [customerId, vehicleParam, reloadKey])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setReloadKey((key) => key + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  if (loading) return <div><LoadingCard label={t('records.loading')} /></div>
  if (error) return <div><LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} /></div>
  if (notFound || !data) {
    return (
      <div className="rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
        <p className="text-sm font-medium text-slate-900">{t('customers.notFound')}</p>
        <Link to="/customers" className={`${PRIMARY} mt-4`}>{t('customers.backToList')}</Link>
      </div>
    )
  }

  const { customer, vehicles, jobCards, invoices, payments, outstanding } = data
  const selectedVehicle = vehicleParam ? (vehicleData && vehicleData.vehicle) || vehicles.find((v) => v.id === vehicleParam) || null : null
  const selectedId = selectedVehicle ? selectedVehicle.id : ''
  const selectedFirst = (items, vehicleIdOf) => {
    if (!selectedId) return items
    return [
      ...items.filter((item) => vehicleIdOf(item) === selectedId),
      ...items.filter((item) => vehicleIdOf(item) !== selectedId),
    ]
  }
  const sortedVehicles = selectedFirst(vehicles, (v) => v.id)
  const sortedJobs = selectedFirst(jobCards, (j) => j.vehicleId)
  const sortedInvoices = selectedFirst(invoices, (i) => i.vehicleId)
  const invoiceById = new Map(invoices.map((invoice) => [invoice.id, invoice]))
  const sortedPayments = selectedFirst(payments, (p) => {
    const invoice = invoiceById.get(p.invoiceId)
    return invoice ? invoice.vehicleId : ''
  })

  const buildReceiptFile = async (paymentRecord) => {
    const { generateReceiptPdf } = await import('../pdf/invoice.js')
    const invoice = invoiceById.get(paymentRecord.invoiceId) || null
    const vehicle = invoice ? vehicles.find((v) => v.id === invoice.vehicleId) || null : null
    const blob = await generateReceiptPdf(paymentRecord, invoice, settings, customer, vehicle)
    return new File([blob], `${paymentRecord.receiptNo || 'receipt'}.pdf`, { type: 'application/pdf' })
  }

  const downloadReceipt = async (paymentRecord) => {
    if (receiptBusy) return
    setReceiptBusy(`${paymentRecord.id}:download`)
    try {
      saveFile(await buildReceiptFile(paymentRecord))
    } catch (err) {
      console.error('Receipt PDF failed:', err)
      showToast(recordErrorMessage(err) || t('invoices.receipt.failed'))
    } finally {
      setReceiptBusy('')
    }
  }

  const shareReceipt = async (paymentRecord) => {
    if (receiptBusy) return
    setReceiptBusy(`${paymentRecord.id}:share`)
    try {
      const file = await buildReceiptFile(paymentRecord)
      const invoice = invoiceById.get(paymentRecord.invoiceId) || null
      const vehicle = invoice ? vehicles.find((v) => v.id === invoice.vehicleId) || null : null
      const message = buildReceiptMessage(settings, paymentRecord, invoice, customer, vehicle)
      if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: paymentRecord.receiptNo || 'Receipt', text: message })
          return
        } catch (err) {
          if (err && err.name === 'AbortError') return
        }
      }
      saveFile(file)
      openWhatsApp(customer.mobile || '', message)
    } catch (err) {
      console.error('Receipt share failed:', err)
      showToast(recordErrorMessage(err) || t('invoices.receipt.failed'))
    } finally {
      setReceiptBusy('')
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {t('activity.back')}
      </Link>

      <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-900">{customer.name}</h1>
          <p className="mt-1 text-sm text-slate-600">{t('activity.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/invoices/new?customer=${customerId}`} className={PRIMARY}>
            <FilePlus2 className="h-4 w-4" aria-hidden="true" /> {t('invoices.new')}
          </Link>
          <Link to={`/jobs/new?customer=${customerId}`} className={SECONDARY}>
            <ClipboardList className="h-4 w-4" aria-hidden="true" /> {t('jobs.new')}
          </Link>
          <Link to={`/customers/${customerId}`} className={SECONDARY}>
            <User className="h-4 w-4" aria-hidden="true" /> {t('activity.customerDetails')}
          </Link>
        </div>
      </div>

      {selectedVehicle && (
        <div className="mt-4 flex flex-col gap-2 rounded-2xl bg-brand-50 p-4 ring-1 ring-brand-200 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-medium text-brand-900">
            {t('activity.vehicleFirst', { regNo: selectedVehicle.regNo })}
          </p>
          <Link to={`/customers/${customerId}/activity`} className="text-sm font-semibold text-brand-800 underline">
            {t('activity.showAllVehicles')}
          </Link>
        </div>
      )}

      <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
        <dl className="grid gap-3 sm:grid-cols-2">
          <div><dt className="text-xs text-slate-500">{t('customers.form.mobile')}</dt><dd className="mt-0.5 text-sm text-slate-900">{customer.mobile || '—'}</dd></div>
          <div><dt className="text-xs text-slate-500">{t('customers.outstanding')}</dt><dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(outstanding)}</dd></div>
          {customer.gstin && <div><dt className="text-xs text-slate-500">{t('customers.form.gstin')}</dt><dd className="mt-0.5 text-sm text-slate-900">{customer.gstin}</dd></div>}
          {customer.address && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">{t('customers.form.address')}</dt><dd className="mt-0.5 whitespace-pre-line text-sm text-slate-900">{customer.address}</dd></div>}
        </dl>
      </div>

      <div className="mt-4 space-y-4">
        <SectionCard title={t('customers.vehicles')}>
          {sortedVehicles.length === 0 ? <EmptyRow text={t('customers.noVehicles')} /> : (
            <ul className="divide-y divide-slate-100">
              {sortedVehicles.map((vehicle) => (
                <li key={vehicle.id}>
                  <Link
                    to={`/customers/${customerId}/activity?vehicle=${vehicle.id}`}
                    className={`flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-slate-50 sm:px-5 ${vehicle.id === selectedId ? 'bg-brand-50' : ''}`}
                  >
                    <Car className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold tracking-wide text-slate-900">{vehicle.regNo}</span>
                      <span className="block truncate text-xs text-slate-500">{[vehicle.make, vehicle.model].filter(Boolean).join(' ')}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t('customers.jobCards')}>
          {sortedJobs.length === 0 ? <EmptyRow text={t('customers.noJobCards')} /> : (
            <ul className="divide-y divide-slate-100">
              {sortedJobs.map((job) => (
                <li key={job.id}>
                  <Link
                    to={`/jobs/${job.id}`}
                    className={`flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-slate-50 sm:px-5 ${selectedId && job.vehicleId === selectedId ? 'bg-brand-50' : ''}`}
                  >
                    <ClipboardList className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-brand-800">{job.jobCardNo || t('records.noNumber')}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {[job.vehicleRegNo, formatDate(job.date || job.createdAt), jobStatusLabel(job.status)].filter(Boolean).join(' · ')}
                      </span>
                      {job.complaint && <span className="block truncate text-xs text-slate-600">{job.complaint}</span>}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t('customers.invoices')}>
          {sortedInvoices.length === 0 ? <EmptyRow text={t('customers.noInvoices')} /> : (
            <ul className="divide-y divide-slate-100">
              {sortedInvoices.map((invoice) => (
                <li key={invoice.id}>
                  <Link
                    to={`/invoices/${invoice.id}`}
                    className={`flex min-h-16 items-center gap-3 px-4 py-2.5 hover:bg-slate-50 sm:px-5 ${selectedId && invoice.vehicleId === selectedId ? 'bg-brand-50' : ''}`}
                  >
                    <ReceiptIndianRupee className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-brand-800">{invoice.invoiceNo || t('records.noNumber')}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {[invoice.vehicleRegNo, formatDate(invoice.date), invoiceStatusLabel(invoice.status)].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(invoice.grandTotal)}</span>
                      <span className="block text-xs text-slate-500 tabular-nums">{t('reports.balance')}: {formatCurrency(invoiceBalance(invoice))}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t('customers.payments')}>
          {sortedPayments.length === 0 ? <EmptyRow text={t('customers.noPayments')} /> : (
            <ul className="divide-y divide-slate-100">
              {sortedPayments.map((payment) => {
                const invoice = invoiceById.get(payment.invoiceId)
                return (
                  <li
                    key={payment.id}
                    className={`px-4 py-3 sm:px-5 ${selectedId && invoice && invoice.vehicleId === selectedId ? 'bg-brand-50' : ''}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">{payment.receiptNo || t('records.noNumber')}</p>
                        <p className="text-xs text-slate-500">
                          {[payment.date ? formatDate(payment.date) : '', t(`invoices.payment.method.${payment.method}`), payment.invoiceNo].filter(Boolean).join(' · ')}
                        </p>
                        {payment.notes && <p className="truncate text-xs text-slate-500">{payment.notes}</p>}
                      </div>
                      <span className="text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(payment.amount)}</span>
                      <div className="flex shrink-0 items-center gap-1">
                        {payment.invoiceId && (
                          <Link
                            to={`/invoices/${payment.invoiceId}#payments`}
                            className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-semibold text-brand-800 hover:bg-brand-50"
                          >
                            {t('activity.openInvoice')}
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => void downloadReceipt(payment)}
                          disabled={Boolean(receiptBusy)}
                          aria-label={t('invoices.receipt.download')}
                          title={t('invoices.receipt.download')}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                        >
                          <FileText className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void shareReceipt(payment)}
                          disabled={Boolean(receiptBusy)}
                          aria-label={t('invoices.receipt.share')}
                          title={t('invoices.receipt.share')}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                        >
                          <MessageCircle className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </SectionCard>

        <InfoNote>{t('activity.note')}</InfoNote>
      </div>
    </div>
  )
}
