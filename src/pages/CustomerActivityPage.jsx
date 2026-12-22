import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Car,
  ChevronRight,
  Download,
  ReceiptIndianRupee,
  Share2,
} from 'lucide-react'
import { useSettings } from '../contexts/SettingsContext.jsx'
import { useToast } from '../contexts/ToastContext.jsx'
import { getCustomerOverview } from '../services/firebase/customers.js'
import { buildWhatsAppUrl, buildInvoiceMessage, buildReceiptMessage } from '../utils/share.js'
import {
  docAmount,
  docDateValue,
  invoiceBalance,
  recordErrorMessage,
} from '../utils/customerVehicle.js'
import { invoiceStatusLabel } from '../utils/invoices.js'
import { formatCurrency, formatDate } from '../utils/format.js'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50'
const SMALL_BUTTON =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-white px-3 text-xs font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50'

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

// Customer activity: one screen across all vehicles of a customer. Shows
// vehicles, job cards, invoices and payment receipts. Each row opens its
// detail page; invoices and receipts can also download or share the PDF.
export default function CustomerActivityPage() {
  const { customerId } = useParams()
  const { settings } = useSettings()
  const { showToast } = useToast()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notFound, setNotFound] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [busy, setBusy] = useState('')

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

  // Keep activity fresh when the user returns to the tab.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setReloadKey((key) => key + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  if (loading) {
    return <LoadingCard label={t('records.loading')} />
  }
  if (error) {
    return <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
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

  const { customer, vehicles, jobCards, invoices, payments, outstanding } = data
  const invoiceById = new Map(invoices.map((invoice) => [invoice.id, invoice]))
  const vehicleById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]))
  const totalInvoiced = invoices.reduce((sum, invoice) => sum + (docAmount(invoice) || 0), 0)

  const buildInvoiceFile = async (invoice) => {
    const { generateInvoicePdf } = await import('../pdf/invoice.js')
    const vehicle = vehicleById.get(invoice.vehicleId) || null
    const blob = await generateInvoicePdf(invoice, settings, customer, vehicle)
    return new File([blob], `${invoice.invoiceNo || 'invoice'}.pdf`, { type: 'application/pdf' })
  }

  const buildReceiptFile = async (payment) => {
    const invoice = invoiceById.get(payment.invoiceId)
    if (!invoice) throw new Error('invoice-not-loaded')
    const { generateReceiptPdf } = await import('../pdf/invoice.js')
    const vehicle = vehicleById.get(invoice.vehicleId) || null
    const blob = await generateReceiptPdf(payment, invoice, settings, customer, vehicle)
    return new File([blob], `${payment.receiptNo || 'receipt'}.pdf`, { type: 'application/pdf' })
  }

  const downloadInvoicePdf = async (invoice) => {
    if (busy) return
    setBusy(`invoice:${invoice.id}:download`)
    try {
      saveFile(await buildInvoiceFile(invoice))
    } catch (err) {
      console.error('Invoice PDF failed:', err)
      showToast(recordErrorMessage(err) || t('invoices.sharePdfFailed'))
    } finally {
      setBusy('')
    }
  }

  const shareInvoicePdf = async (invoice) => {
    if (busy) return
    setBusy(`invoice:${invoice.id}:share`)
    try {
      const file = await buildInvoiceFile(invoice)
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({ files: [file], title: invoice.invoiceNo || 'Invoice' })
          return
        } catch (err) {
          if (err && err.name === 'AbortError') return
        }
      }
      // Fallback: download the PDF, then open WhatsApp with the saved template.
      saveFile(file)
      const vehicle = vehicleById.get(invoice.vehicleId) || null
      openWhatsApp(customer.mobile, buildInvoiceMessage(settings, invoice, customer, vehicle))
    } catch (err) {
      console.error('Invoice PDF share failed:', err)
      showToast(recordErrorMessage(err) || t('invoices.sharePdfFailed'))
    } finally {
      setBusy('')
    }
  }

  const downloadReceipt = async (payment) => {
    if (busy) return
    setBusy(`receipt:${payment.id}:download`)
    try {
      saveFile(await buildReceiptFile(payment))
    } catch (err) {
      console.error('Receipt PDF failed:', err)
      showToast(recordErrorMessage(err) || t('invoices.receipt.failed'))
    } finally {
      setBusy('')
    }
  }

  const shareReceipt = async (payment) => {
    if (busy) return
    setBusy(`receipt:${payment.id}:share`)
    try {
      const file = await buildReceiptFile(payment)
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({ files: [file], title: payment.receiptNo || 'Receipt' })
          return
        } catch (err) {
          if (err && err.name === 'AbortError') return
        }
      }
      saveFile(file)
      const invoice = invoiceById.get(payment.invoiceId)
      const vehicle = invoice ? vehicleById.get(invoice.vehicleId) || null : null
      openWhatsApp(customer.mobile, buildReceiptMessage(settings, payment, invoice, customer, vehicle))
    } catch (err) {
      console.error('Receipt share failed:', err)
      showToast(recordErrorMessage(err) || t('invoices.receipt.failed'))
    } finally {
      setBusy('')
    }
  }

  return (
    <div>
      <Link
        to={`/customers/${customer.id}`}
        className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('customers.details')}
      </Link>

      <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
            {t('customers.activity.title')}
          </p>
          <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-900">
            {customer.name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{customer.mobile}</p>
        </div>
        <Link to="/jobs" className={`${SECONDARY} flex-1 sm:flex-none`}>
          {t('jobs.title')}
        </Link>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl bg-brand-800 p-5 text-white shadow-card">
          <p className="text-sm text-brand-100">{t('customers.outstanding')}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight">
            {formatCurrency(outstanding)}
          </p>
        </div>
        <div className="rounded-2xl bg-white p-5 shadow-card ring-1 ring-slate-200">
          <p className="text-sm text-slate-500">{t('vehicles.totalInvoiced')}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            {formatCurrency(totalInvoiced)}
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
                    <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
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
                <li key={job.id}>
                  <Link
                    to={`/jobs/${job.id}`}
                    className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-slate-50 sm:px-5"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-brand-800">
                        {job.jobCardNo || t('records.noNumber')}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        {formatDate(docDateValue(job))}
                        {job.vehicleRegNo ? ` · ${job.vehicleRegNo}` : ''}
                        {job.status ? ` · ${t(`jobs.status.${job.status}`)}` : ''}
                      </span>
                      {job.complaint ? (
                        <span className="block truncate text-sm text-slate-600">{job.complaint}</span>
                      ) : null}
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
                  </Link>
                </li>
              ))}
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
                  <Link
                    to={`/invoices/${invoice.id}`}
                    className="flex min-h-10 items-center gap-3 hover:text-brand-800"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-900">
                        {invoice.invoiceNo || t('records.noNumber')}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        {formatDate(docDateValue(invoice))}
                        {invoice.vehicleRegNo ? ` · ${invoice.vehicleRegNo}` : ''} ·{' '}
                        {invoiceStatusLabel(invoice.status)}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-medium tabular-nums text-slate-900">
                        {formatCurrency(docAmount(invoice) || 0)}
                      </span>
                      <span className="block text-xs text-slate-500 tabular-nums">
                        {t('customers.balance')}: {formatCurrency(invoiceBalance(invoice))}
                      </span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
                  </Link>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void downloadInvoicePdf(invoice)}
                      disabled={Boolean(busy)}
                      className={SMALL_BUTTON}
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {t('invoices.downloadPdf')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void shareInvoicePdf(invoice)}
                      disabled={Boolean(busy)}
                      className={SMALL_BUTTON}
                    >
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                      {t('invoices.sharePdf')}
                    </button>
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
                const invoice = invoiceById.get(payment.invoiceId)
                return (
                  <li key={payment.id} className="px-4 py-3 sm:px-5">
                    <Link
                      to={payment.invoiceId ? `/invoices/${payment.invoiceId}` : '/invoices'}
                      className="flex min-h-10 items-center gap-3 hover:text-brand-800"
                    >
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"
                        aria-hidden="true"
                      >
                        <ReceiptIndianRupee className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-900">
                          {payment.receiptNo || t('records.noNumber')}
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          {formatDate(docDateValue(payment))}
                          {payment.method ? ` · ${t(`invoices.payment.method.${payment.method}`)}` : ''}
                          {payment.invoiceNo ? ` · ${payment.invoiceNo}` : ''}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-medium tabular-nums text-slate-900">
                        {formatCurrency(payment.amount || 0)}
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
                    </Link>
                    {invoice ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void downloadReceipt(payment)}
                          disabled={Boolean(busy)}
                          className={SMALL_BUTTON}
                        >
                          <Download className="h-4 w-4" aria-hidden="true" />
                          {t('invoices.receipt.download')}
                        </button>
                        <button
                          type="button"
                          onClick={() => void shareReceipt(payment)}
                          disabled={Boolean(busy)}
                          className={SMALL_BUTTON}
                        >
                          <Share2 className="h-4 w-4" aria-hidden="true" />
                          {t('invoices.receipt.share')}
                        </button>
                      </div>
                    ) : null}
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
