import { useEffect, useState } from 'react'
import { useSettings } from '../contexts/SettingsContext.jsx'
import { useToast } from '../contexts/ToastContext.jsx'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Car, ChevronRight, FileText, MessageCircle, Pencil, Plus, ReceiptIndianRupee } from 'lucide-react'
import { getCustomerOverview } from '../services/firebase/customers.js'
import {
  docAmount,
  docDateValue,
  invoiceBalance,
  recordErrorMessage,
} from '../utils/customerVehicle.js'
import { formatCurrency, formatDate } from '../utils/format.js'
import { buildWhatsAppUrl, buildReceiptMessage } from '../utils/share.js'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50'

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

// Customer page: details, vehicles, job cards, estimates, invoices, payments
// and outstanding balance. One-time reads only, each list limited to 20.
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

export default function CustomerDetailPage() {
  const { customerId } = useParams()
  const { settings } = useSettings()
  const { showToast } = useToast()
  const [data, setData] = useState(null)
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
    getCustomerOverview(customerId)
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
  }, [customerId, reloadKey])

  // Keep customer money and lists fresh when the user returns to the tab.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setReloadKey((key) => key + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  if (loading) {
    return (
      <div>
        <LoadingCard label={t('records.loading')} />
      </div>
    )
  }
  if (error) {
    return (
      <div>
        <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
      </div>
    )
  }
  if (notFound || !data) {
    return (
      <div className="rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
        <p className="text-sm font-medium text-slate-900">{t('customers.notFound')}</p>
        <Link to="/customers" className={`${PRIMARY} mt-4`}>
          {t('customers.backToList')}
        </Link>
      </div>
    )
  }

  const { customer, vehicles, jobCards, estimates, invoices, payments, outstanding } = data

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
          <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-900">
            {customer.name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{customer.mobile}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/invoices/new?customer=${customer.id}`} className={`${PRIMARY} flex-1 sm:flex-none`}>
            <ReceiptIndianRupee className="h-4 w-4" aria-hidden="true" />
            {t('invoices.new')}
          </Link>
          <Link to={`/customers/${customer.id}/edit`} className={`${SECONDARY} flex-1 sm:flex-none`}>
            <Pencil className="h-4 w-4" aria-hidden="true" />
            {t('customers.edit')}
          </Link>
          <Link to={`/vehicles/new?customer=${customer.id}`} className={`${SECONDARY} flex-1 sm:flex-none`}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('customers.addVehicle')}
          </Link>
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            {t('customers.details')}
          </h2>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-slate-500">{t('customers.form.mobile')}</dt>
              <dd className="mt-0.5 text-sm text-slate-900">{customer.mobile}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('customers.form.gstin')}</dt>
              <dd className="mt-0.5 text-sm text-slate-900">{customer.gstin || '—'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-slate-500">{t('customers.form.address')}</dt>
              <dd className="mt-0.5 whitespace-pre-line text-sm text-slate-900">
                {customer.address || '—'}
              </dd>
            </div>
          </dl>
        </div>
        <div className="rounded-2xl bg-brand-800 p-5 text-white shadow-card">
          <p className="text-sm text-brand-100">{t('customers.outstanding')}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight">
            {formatCurrency(outstanding)}
          </p>
        </div>
      </div>

      <div className="mt-5 space-y-5">
        <SectionCard title={t('customers.vehicles')}>
          {vehicles.length === 0 ? (
            <EmptyRow text={t('customers.noVehicles')} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {vehicles.map((vehicle) => (
                <li key={vehicle.id}>
                  <Link
                    to={`/vehicles/${vehicle.id}`}
                    className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-slate-50 sm:px-5"
                  >
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"
                      aria-hidden="true"
                    >
                      <Car className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold tracking-wide text-slate-900">
                        {vehicle.regNo}
                      </span>
                      <span className="block truncate text-sm text-slate-600">
                        {[vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(' ')}
                      </span>
                    </span>
                    <ChevronRight
                      className="h-5 w-5 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t('customers.jobCards')}>
          {jobCards.length === 0 ? (
            <EmptyRow text={t('customers.noJobCards')} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {jobCards.map((job) => (
                <li key={job.id} className="px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-slate-900">
                    {job.id ? (
                      <Link to={`/jobs/${job.id}`} className="text-brand-800 hover:underline">
                        {job.jobCardNo || t('records.noNumber')}
                      </Link>
                    ) : (
                      job.jobCardNo || t('records.noNumber')
                    )}
                  </p>
                    <p className="text-xs text-slate-500">{formatDate(docDateValue(job))}</p>
                  </div>
                  {job.complaint ? (
                    <p className="mt-1 text-sm text-slate-600">{job.complaint}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t('customers.estimates')}>
          {estimates.length === 0 ? (
            <EmptyRow text={t('customers.noEstimates')} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {estimates.map((estimate) => {
                const amount = docAmount(estimate)
                return (
                  <li key={estimate.id} className="px-4 py-3 sm:px-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          to={`/estimates/${estimate.id}`}
                          className="block truncate text-sm font-medium text-brand-800 hover:underline"
                        >
                          {estimate.estimateNo || t('records.noNumber')}
                        </Link>
                        <p className="text-xs text-slate-500">
                          {formatDate(docDateValue(estimate))}
                        </p>
                      </div>
                      {amount !== null ? (
                        <p className="text-sm font-medium text-slate-900">
                          {formatCurrency(amount)}
                        </p>
                      ) : null}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t('customers.invoices')}>
          {invoices.length === 0 ? (
            <EmptyRow text={t('customers.noInvoices')} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {invoices.map((invoice) => (
                <li key={invoice.id} className="px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/invoices/${invoice.id}`}
                        className="block truncate text-sm font-medium text-brand-800 hover:underline"
                      >
                        {invoice.invoiceNo || t('records.noNumber')}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {formatDate(docDateValue(invoice))}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-medium text-slate-900">
                        {formatCurrency(docAmount(invoice) || 0)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {t('customers.balance')}: {formatCurrency(invoiceBalance(invoice))}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t('customers.payments')}>
          {payments.length === 0 ? (
            <EmptyRow text={t('customers.noPayments')} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {payments.map((payment) => {
                const invoices = data ? data.invoices : []
                const vehicles = data ? data.vehicles : []
                const invoice = invoices.find((item) => item.id === payment.invoiceId) || null
                const vehicle = invoice ? vehicles.find((v) => v.id === invoice.vehicleId) || null : null
                const buildReceiptFile = async () => {
                  const { generateReceiptPdf } = await import('../pdf/invoice.js')
                  const blob = await generateReceiptPdf(payment, invoice, settings, data.customer, vehicle)
                  return new File([blob], `${payment.receiptNo || 'receipt'}.pdf`, { type: 'application/pdf' })
                }
                const downloadReceipt = async () => {
                  if (receiptBusy) return
                  setReceiptBusy(`${payment.id}:download`)
                  try {
                    saveFile(await buildReceiptFile())
                  } catch (err) {
                    console.error('Receipt PDF failed:', err)
                    showToast(err && err.message ? err.message : t('invoices.receipt.failed'))
                  } finally {
                    setReceiptBusy('')
                  }
                }
                const shareReceipt = async () => {
                  if (receiptBusy) return
                  setReceiptBusy(`${payment.id}:share`)
                  try {
                    const file = await buildReceiptFile()
                    const message = buildReceiptMessage(settings, payment, invoice, data.customer, vehicle)
                    if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
                      try {
                        await navigator.share({ files: [file], title: payment.receiptNo || 'Receipt', text: message })
                        return
                      } catch (err) {
                        if (err && err.name === 'AbortError') return
                      }
                    }
                    saveFile(file)
                    openWhatsApp(data.customer.mobile || '', message)
                  } catch (err) {
                    console.error('Receipt share failed:', err)
                    showToast(err && err.message ? err.message : t('invoices.receipt.failed'))
                  } finally {
                    setReceiptBusy('')
                  }
                }
                return (
                  <li key={payment.id} className="px-4 py-3 sm:px-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {payment.receiptNo || t('records.noNumber')}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatDate(docDateValue(payment))}
                          {payment.method ? ` · ${t(`invoices.payment.method.${payment.method}`)}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-slate-900">
                          {formatCurrency(payment.amount || 0)}
                        </p>
                        <button
                          type="button"
                          onClick={() => void downloadReceipt()}
                          disabled={Boolean(receiptBusy)}
                          aria-label={t('invoices.receipt.download')}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                        >
                          <FileText className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void shareReceipt()}
                          disabled={Boolean(receiptBusy)}
                          aria-label={t('invoices.receipt.share')}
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
      </div>
    </div>
  )
}
