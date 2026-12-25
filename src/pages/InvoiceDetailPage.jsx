import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ReceiptIndianRupee, FileMinus, Download, Share2, FileText, MessageCircle, Printer } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import { useSync } from '../contexts/SyncContext.jsx'
import { useToast } from '../contexts/ToastContext.jsx'
import { useSettings } from '../contexts/SettingsContext.jsx'
import {
  getInvoice,
  listPayments,
  listCreditNotes,
  recordPayment,
  createCreditNote,
  PAYMENT_METHODS,
} from '../services/firebase/invoices.js'
import { getCustomer } from '../services/firebase/customers.js'
import { getVehicle } from '../services/firebase/vehicles.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import { invoiceBalance } from '../utils/customerVehicle.js'
import { invoiceStatusLabel, invoiceTaxRows, INVOICE_STATUSES } from '../utils/invoices.js'
import { formatDate, formatCurrency } from '../utils/format.js'
import { buildWhatsAppUrl, buildInvoiceMessage, buildReceiptMessage } from '../utils/share.js'
import { businessDate } from '../utils/format.js'
import { FormField, InfoNote, inputClass } from '../components/settings/Fields.jsx'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

const TODAY = businessDate()
const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50'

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

const STATUS_STYLE = {
  unpaid: 'bg-red-50 text-red-700 ring-red-200',
  partial: 'bg-amber-50 text-amber-800 ring-amber-200',
  paid: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
}

function itemAmount(line) {
  if (line && Number.isFinite(Number(line.amount))) return Number(line.amount)
  const qty = Number(line && line.qty) || 0
  const rate = Number(line && line.rate) || 0
  return Math.round(qty * rate * 100) / 100
}

export default function InvoiceDetailPage() {
  const { invoiceId } = useParams()
  const { user } = useAuth()
  const { runSave } = useSync()
  const { showToast } = useToast()
  const { settings } = useSettings()
  const [invoice, setInvoice] = useState(null)
  const [customer, setCustomer] = useState(null)
  const [vehicle, setVehicle] = useState(null)
  const [payments, setPayments] = useState([])
  const [creditNotes, setCreditNotes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const paymentsSectionRef = useRef(null)
  const [justPaidId, setJustPaidId] = useState('')

  const [payment, setPayment] = useState({ amount: '', method: 'cash', date: TODAY, notes: '' })
  const [paymentErrors, setPaymentErrors] = useState({})
  const [paymentError, setPaymentError] = useState('')
  const [paying, setPaying] = useState(false)
  const [downloadingInvoice, setDownloadingInvoice] = useState(false)
  const [sharingInvoice, setSharingInvoice] = useState(false)
  const [printingInvoice, setPrintingInvoice] = useState(false)
  const [receiptBusy, setReceiptBusy] = useState('')

  const [credit, setCredit] = useState({ amount: '', date: TODAY, reason: '' })
  const [creditErrors, setCreditErrors] = useState({})
  const [creditError, setCreditError] = useState('')
  const [crediting, setCrediting] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    getInvoice(invoiceId)
      .then(async (result) => {
        if (!active) return
        if (!result) { setInvoice(null); setLoading(false); return }
        setInvoice(result)
        const [c, v, payPage, creditPage] = await Promise.all([
          result.customerId ? getCustomer(result.customerId).catch(() => null) : Promise.resolve(null),
          result.vehicleId ? getVehicle(result.vehicleId).catch(() => null) : Promise.resolve(null),
          listPayments(result.id).catch(() => ({ items: [] })),
          listCreditNotes(result.id).catch(() => ({ items: [] })),
        ])
        if (!active) return
        setCustomer(c)
        setVehicle(v)
        setPayments(payPage.items || [])
        setCreditNotes(creditPage.items || [])
        setLoading(false)
      })
      .catch((err) => {
        if (!active) return
        setError(recordErrorMessage(err))
        setLoading(false)
      })
    return () => { active = false }
  }, [invoiceId, reloadKey])

  const balance = invoice ? invoiceBalance(invoice) : 0
  const paid = invoice ? Number(invoice.paidAmount) || 0 : 0
  const settled = balance <= 0

  // Pre-fill the payment amount with the full balance so staff can save in one tap.
  useEffect(() => {
    if (balance > 0) {
      setPayment((c) => (c.amount === '' ? { ...c, amount: String(balance) } : c))
    }
  }, [balance])

  const mobileOf = () => (customer && customer.mobile) || ''

  const buildInvoiceFile = async () => {
    const { generateInvoicePdf } = await import('../pdf/invoice.js')
    const blob = await generateInvoicePdf(invoice, settings, customer, vehicle)
    return new File([blob], `${invoice.invoiceNo || 'invoice'}.pdf`, { type: 'application/pdf' })
  }

  const downloadInvoicePdf = async () => {
    if (!invoice || downloadingInvoice || sharingInvoice || printingInvoice) return
    setDownloadingInvoice(true)
    try {
      saveFile(await buildInvoiceFile())
    } catch (err) {
      console.error('Invoice PDF failed:', err)
      showToast(recordErrorMessage(err) || t('invoices.sharePdfFailed'))
    } finally {
      setDownloadingInvoice(false)
    }
  }

  const printInvoicePdf = async () => {
    if (!invoice || printingInvoice || sharingInvoice || downloadingInvoice) return
    setPrintingInvoice(true)
    try {
      const file = await buildInvoiceFile()
      const url = URL.createObjectURL(file)
      const frame = document.createElement('iframe')
      frame.setAttribute('aria-hidden', 'true')
      frame.style.position = 'fixed'
      frame.style.width = '0'
      frame.style.height = '0'
      frame.style.border = '0'
      frame.style.visibility = 'hidden'
      frame.onload = () => {
        try {
          const win = frame.contentWindow
          if (win) {
            win.focus()
            win.print()
          } else {
            window.open(url, '_blank', 'noopener,noreferrer')
          }
        } catch (err) {
          console.error('Invoice print failed:', err)
          window.open(url, '_blank', 'noopener,noreferrer')
        }
        window.setTimeout(() => {
          frame.remove()
          URL.revokeObjectURL(url)
        }, 60000)
      }
      frame.src = url
      document.body.appendChild(frame)
    } catch (err) {
      console.error('Invoice PDF failed:', err)
      showToast(recordErrorMessage(err) || t('invoices.printFailed'))
    } finally {
      setPrintingInvoice(false)
    }
  }

  const shareInvoicePdf = async () => {
    if (!invoice || sharingInvoice || downloadingInvoice || printingInvoice) return
    setSharingInvoice(true)
    try {
      const file = await buildInvoiceFile()
      const message = buildInvoiceMessage(settings, invoice, customer, vehicle)
      if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: invoice.invoiceNo || 'Invoice', text: message })
          return
        } catch (err) {
          if (err && err.name === 'AbortError') return
        }
      }
      // Fallback: download the PDF, then open WhatsApp with the saved template.
      saveFile(file)
      openWhatsApp(mobileOf(), message)
    } catch (err) {
      console.error('Invoice PDF share failed:', err)
      showToast(recordErrorMessage(err) || t('invoices.sharePdfFailed'))
    } finally {
      setSharingInvoice(false)
    }
  }

  const buildReceiptFile = async (paymentRecord) => {
    const { generateReceiptPdf } = await import('../pdf/invoice.js')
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
      openWhatsApp(mobileOf(), message)
    } catch (err) {
      console.error('Receipt share failed:', err)
      showToast(recordErrorMessage(err) || t('invoices.receipt.failed'))
    } finally {
      setReceiptBusy('')
    }
  }

  const printReceipt = async (paymentRecord) => {
    if (receiptBusy) return
    setReceiptBusy(`${paymentRecord.id}:print`)
    try {
      const file = await buildReceiptFile(paymentRecord)
      const url = URL.createObjectURL(file)
      const frame = document.createElement('iframe')
      frame.setAttribute('aria-hidden', 'true')
      frame.style.position = 'fixed'
      frame.style.width = '0'
      frame.style.height = '0'
      frame.style.border = '0'
      frame.style.visibility = 'hidden'
      frame.onload = () => {
        try {
          const win = frame.contentWindow
          if (win) {
            win.focus()
            win.print()
          } else {
            window.open(url, '_blank', 'noopener,noreferrer')
          }
        } catch (err) {
          console.error('Receipt print failed:', err)
          window.open(url, '_blank', 'noopener,noreferrer')
        }
        window.setTimeout(() => {
          frame.remove()
          URL.revokeObjectURL(url)
        }, 60000)
      }
      frame.src = url
      document.body.appendChild(frame)
    } catch (err) {
      console.error('Receipt PDF failed:', err)
      showToast(recordErrorMessage(err) || t('invoices.receipt.failed'))
    } finally {
      setReceiptBusy('')
    }
  }

  const submitPayment = async () => {
    if (!invoice || paying || settled) return
    const errors = {}
    const amount = Number(payment.amount)
    if (!Number.isFinite(amount) || amount <= 0 || amount > balance + 0.001) errors.amount = 'invoices.payment.invalidAmount'
    if (!PAYMENT_METHODS.includes(payment.method)) errors.method = 'invoices.payment.invalidMethod'
    if (!payment.date) errors.date = 'records.invalid.required'
    setPaymentErrors(errors)
    if (Object.keys(errors).length > 0) { setPaymentError(t('settings.fixErrors')); return }
    setPaying(true)
    setPaymentError('')
    try {
      const email = (user && user.email) || ''
      const result = await runSave(() => recordPayment(invoice.id, payment, email))
      setPayment({ amount: '', method: 'cash', date: TODAY, notes: '' })
      if (result && result.id) setJustPaidId(result.id)
      showToast(t('invoices.paymentSaved'))
      setReloadKey((k) => k + 1)
    } catch (err) {
      const code = err && err.code ? String(err.code) : ''
      if (code === 'invalid-argument' && err.fields) {
        setPaymentErrors(err.fields)
        setPaymentError(t('settings.fixErrors'))
      } else if (code === 'already-settled') {
        setPaymentError(t('invoices.payment.alreadySettled'))
        setReloadKey((k) => k + 1)
      } else {
        setPaymentError(recordErrorMessage(err))
      }
    } finally {
      setPaying(false)
    }
  }

  const submitCredit = async () => {
    if (!invoice || crediting || settled) return
    const errors = {}
    const amount = Number(credit.amount)
    if (!Number.isFinite(amount) || amount <= 0 || amount > balance + 0.001) errors.amount = 'invoices.creditNote.invalidAmount'
    if (!credit.date) errors.date = 'records.invalid.required'
    setCreditErrors(errors)
    if (Object.keys(errors).length > 0) { setCreditError(t('settings.fixErrors')); return }
    setCrediting(true)
    setCreditError('')
    try {
      const email = (user && user.email) || ''
      await runSave(() => createCreditNote(invoice.id, credit, email))
      setCredit({ amount: '', date: TODAY, reason: '' })
      showToast(t('invoices.creditNoteSaved'))
      setReloadKey((k) => k + 1)
    } catch (err) {
      const code = err && err.code ? String(err.code) : ''
      if (code === 'invalid-argument' && err.fields) {
        setCreditErrors(err.fields)
        setCreditError(t('settings.fixErrors'))
      } else if (code === 'already-settled') {
        setCreditError(t('invoices.creditNote.alreadySettled'))
        setReloadKey((k) => k + 1)
      } else {
        setCreditError(recordErrorMessage(err))
      }
    } finally {
      setCrediting(false)
    }
  }

  if (loading) return <div className="mx-auto max-w-4xl"><LoadingCard label={t('records.loading')} /></div>
  if (error) return <div className="mx-auto max-w-4xl"><LoadError message={error} onRetry={() => setReloadKey((k) => k + 1)} /></div>
  if (!invoice) {
    return (
      <div className="mx-auto max-w-4xl rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
        <p className="text-sm font-medium text-slate-900">{t('invoices.notFound')}</p>
        <Link to="/invoices" className={`${PRIMARY} mt-4`}>{t('invoices.backToList')}</Link>
      </div>
    )
  }

  const groups = Array.isArray(invoice.items) ? invoice.items : []
  const status = INVOICE_STATUSES.includes(invoice.status) ? invoice.status : 'unpaid'
  const taxRows = invoiceTaxRows(invoice.gstByRate, invoice.taxTreatment)

  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/invoices" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> {t('invoices.backToList')}
      </Link>

      <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-900">
            {invoice.invoiceNo || t('records.noNumber')}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${STATUS_STYLE[status]}`}>
              {invoiceStatusLabel(status)}
            </span>
            <span>{formatDate(invoice.date)}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void shareInvoicePdf()} disabled={sharingInvoice || downloadingInvoice || printingInvoice} className={PRIMARY}>
            <Share2 className="h-4 w-4" /> {sharingInvoice ? t('records.loading') : t('invoices.sharePdf')}
          </button>
          <button type="button" onClick={() => void printInvoicePdf()} disabled={printingInvoice || sharingInvoice || downloadingInvoice} className={SECONDARY}>
            <Printer className="h-4 w-4" /> {printingInvoice ? t('records.loading') : t('invoices.print')}
          </button>
          <button type="button" onClick={() => void downloadInvoicePdf()} disabled={downloadingInvoice || sharingInvoice || printingInvoice} className={SECONDARY}>
            <Download className="h-4 w-4" /> {downloadingInvoice ? t('records.loading') : t('invoices.downloadPdf')}
          </button>
        </div>
      </div>

      {!settled && (
        <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-brand-50 p-4 ring-1 ring-brand-200 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-brand-700">{t('invoices.balance')}</p>
            <p className="mt-0.5 text-2xl font-semibold tabular-nums text-brand-900">{formatCurrency(balance)}</p>
          </div>
          <button
            type="button"
            onClick={() => paymentsSectionRef.current && paymentsSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className={PRIMARY}
          >
            {t('invoices.payment.title')}
          </button>
        </div>
      )}

      <div className="mt-5 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
        <dl className="grid gap-3 sm:grid-cols-2">
          <div><dt className="text-xs text-slate-500">{t('customers.form.name')}</dt><dd className="mt-0.5 text-sm text-slate-900">{customer ? customer.name : invoice.customerName}</dd></div>
          <div><dt className="text-xs text-slate-500">{t('vehicles.form.regNo')}</dt><dd className="mt-0.5 text-sm font-medium tracking-wide text-slate-900">{vehicle ? vehicle.regNo : invoice.vehicleRegNo}</dd></div>
          <div><dt className="text-xs text-slate-500">{t('invoices.form.billType')}</dt><dd className="mt-0.5 text-sm text-slate-900">{invoice.billType === 'non_gst' ? t('invoices.form.billTypeNonGst') : t('invoices.form.billTypeGst')}</dd></div>
          {invoice.odometer !== null && invoice.odometer !== undefined && (
            <div><dt className="text-xs text-slate-500">{t('invoices.form.kilometres')}</dt><dd className="mt-0.5 text-sm text-slate-900">{invoice.odometer}</dd></div>
          )}
          <div><dt className="text-xs text-slate-500">{t('invoices.form.grandTotal')}</dt><dd className="mt-0.5 text-sm font-semibold text-slate-900">{formatCurrency(invoice.grandTotal)}</dd></div>
        </dl>
        <div className="mt-4">
          <p className="text-xs text-slate-500">{t('invoices.form.terms')}</p>
          <p className="mt-0.5 whitespace-pre-line text-sm text-slate-900">{invoice.terms || '—'}</p>
        </div>
      </div>

      {/* Items */}
      <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{t('invoices.items')}</h2>
        {groups.length === 0 ? (
          <div className="mt-3"><InfoNote><p>{t('invoices.itemsEmpty')}</p></InfoNote></div>
        ) : (
          <div className="mt-3 space-y-4">
            {groups.map((group, gi) => (
              <div key={gi}>
                {group.heading && <p className="text-sm font-semibold text-slate-800">{group.heading}</p>}
                <div className="mt-1 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                        <th className="py-1.5 pr-2 font-medium">{t('invoices.form.description')}</th>
                        <th className="py-1.5 px-2 text-right font-medium">{t('invoices.form.qty')}</th>
                        <th className="py-1.5 px-2 text-right font-medium">{t('invoices.form.rate')}</th>
                        <th className="py-1.5 px-2 text-right font-medium">{t('invoices.form.gst')}</th>
                        <th className="py-1.5 pl-2 text-right font-medium">{t('invoices.form.amount')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(group.lines || []).map((line, li) => {
                        const included = line && (line.included === true || line.priceMode === 'included')
                        return (
                          <tr key={li} className="border-b border-slate-100 text-slate-800">
                            <td className="py-1.5 pr-2">
                              <span className="block">{line.description}</span>
                              {line.category && (
                                <span className="block text-xs text-slate-500">{t(`settings.services.categoryValue.${line.category}`)}</span>
                              )}
                            </td>
                            <td className="py-1.5 px-2 text-right tabular-nums">{line.qty}</td>
                            <td className="py-1.5 px-2 text-right tabular-nums">{included ? t('invoices.form.incl') : (line.rate ?? '—')}</td>
                            <td className="py-1.5 px-2 text-right tabular-nums">{included ? '—' : `${line.gstPercent ?? 0}%`}</td>
                            <td className="py-1.5 pl-2 text-right tabular-nums">{included ? t('invoices.form.incl') : formatCurrency(itemAmount(line))}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Totals */}
        <div className="mt-5 border-t border-slate-200 pt-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{t('invoices.totals')}</h2>
          <dl className="ml-auto mt-2 max-w-sm space-y-1 text-sm">
            <div className="flex justify-between gap-4"><dt>{t('invoices.form.subtotal')}</dt><dd className="tabular-nums">{formatCurrency(invoice.subtotal)}</dd></div>
            {taxRows.map((row) => (
              <div key={`${row.kind}-${row.percent}`} className="flex justify-between gap-4"><dt>{t(`invoices.form.taxKind.${row.kind}`)} {row.percent}%</dt><dd className="tabular-nums">{formatCurrency(row.amount)}</dd></div>
            ))}
            <div className="flex justify-between gap-4"><dt>{t('invoices.form.totalGst')}</dt><dd className="tabular-nums">{formatCurrency(invoice.totalGst)}</dd></div>
            <div className="flex justify-between gap-4"><dt>{t('invoices.form.discount')}</dt><dd className="tabular-nums">{formatCurrency(invoice.discount || 0)}</dd></div>
            <div className="flex justify-between gap-4"><dt>{t('invoices.form.roundOff')}</dt><dd className="tabular-nums">{Number(invoice.roundOff || 0).toFixed(2)}</dd></div>
            <div className="flex justify-between gap-4 border-t border-slate-200 pt-1 text-base font-semibold"><dt>{t('invoices.form.grandTotal')}</dt><dd className="tabular-nums">{formatCurrency(invoice.grandTotal)}</dd></div>
            <div className="flex justify-between gap-4"><dt>{t('invoices.paid')}</dt><dd className="tabular-nums">{formatCurrency(paid)}</dd></div>
            <div className="flex justify-between gap-4 font-semibold text-brand-800"><dt>{t('invoices.balance')}</dt><dd className="tabular-nums">{formatCurrency(balance)}</dd></div>
          </dl>
        </div>
      </div>

      {/* Payments */}
      <div id="payments" ref={paymentsSectionRef} className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
          <ReceiptIndianRupee className="h-4 w-4" aria-hidden="true" /> {t('invoices.payments')}
        </h2>

        {justPaidId && (
          <div className="mt-3 flex flex-col gap-2 rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-200 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-medium text-emerald-800">{t('invoices.payment.savedSharePrompt')}</p>
            <div className="flex gap-2">
              {payments.filter((p) => p.id === justPaidId).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void shareReceipt(p)}
                  disabled={Boolean(receiptBusy)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" /> {t('invoices.receipt.share')}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setJustPaidId('')}
                className="inline-flex min-h-9 items-center rounded-lg px-3 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
              >
                {t('invoices.payment.savedShareDismiss')}
              </button>
            </div>
          </div>
        )}

        {payments.length === 0 ? (
          <div className="mt-3"><InfoNote><p>{t('invoices.paymentsEmpty')}</p></InfoNote></div>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-900">{p.receiptNo || t('records.noNumber')}</p>
                  <p className="text-xs text-slate-500">
                    {formatDate(p.date)} · {t(`invoices.payment.method.${p.method}`)}
                    {p.notes ? ` · ${p.notes}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="font-medium tabular-nums text-slate-900">{formatCurrency(p.amount)}</span>
                  <button
                    type="button"
                    onClick={() => void downloadReceipt(p)}
                    disabled={Boolean(receiptBusy)}
                    aria-label={t('invoices.receipt.download')}
                    title={t('invoices.receipt.download')}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                  >
                    <FileText className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void printReceipt(p)}
                    disabled={Boolean(receiptBusy)}
                    aria-label={t('invoices.receipt.print')}
                    title={t('invoices.receipt.print')}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                  >
                    <Printer className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void shareReceipt(p)}
                    disabled={Boolean(receiptBusy)}
                    aria-label={t('invoices.receipt.share')}
                    title={t('invoices.receipt.share')}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                  >
                    <MessageCircle className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {settled ? (
          <div className="mt-4"><InfoNote><p>{t('invoices.payment.settled')}</p></InfoNote></div>
        ) : (
          <div className="mt-5 border-t border-slate-200 pt-4">
            <h3 className="text-sm font-semibold text-slate-800">{t('invoices.payment.title')}</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <FormField label={t('invoices.payment.amount')} htmlFor="pay-amount" error={paymentErrors.amount ? t(paymentErrors.amount) : ''}>
                <input
                  id="pay-amount"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={payment.amount}
                  onChange={(e) => { setPayment((c) => ({ ...c, amount: e.target.value })); setPaymentErrors((c) => ({ ...c, amount: undefined })) }}
                  placeholder={String(balance)}
                  className={`${inputClass(Boolean(paymentErrors.amount))} text-right tabular-nums`}
                />
              </FormField>
              <FormField label={t('invoices.payment.method')} htmlFor="pay-method" error={paymentErrors.method ? t(paymentErrors.method) : ''}>
                <select
                  id="pay-method"
                  value={payment.method}
                  onChange={(e) => setPayment((c) => ({ ...c, method: e.target.value }))}
                  className={inputClass(Boolean(paymentErrors.method))}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>{t(`invoices.payment.method.${m}`)}</option>
                  ))}
                </select>
              </FormField>
              <FormField label={t('invoices.payment.date')} htmlFor="pay-date" error={paymentErrors.date ? t(paymentErrors.date) : ''}>
                <input
                  id="pay-date"
                  type="date"
                  value={payment.date}
                  onChange={(e) => setPayment((c) => ({ ...c, date: e.target.value }))}
                  className={inputClass(Boolean(paymentErrors.date))}
                />
              </FormField>
              {payment.method !== 'cash' && (
                <FormField label={t('invoices.payment.reference')} htmlFor="pay-notes" error={paymentErrors.notes ? t(paymentErrors.notes) : ''}>
                  <input
                    id="pay-notes"
                    type="text"
                    value={payment.notes}
                    maxLength={400}
                    placeholder={t('invoices.payment.referenceHint')}
                    onChange={(e) => setPayment((c) => ({ ...c, notes: e.target.value }))}
                    className={inputClass(Boolean(paymentErrors.notes))}
                  />
                </FormField>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPayment((c) => ({ ...c, amount: String(balance) }))}
                className="inline-flex min-h-9 items-center rounded-lg px-3 text-xs font-medium text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50"
              >
                {t('invoices.payment.payFull')}
              </button>
            </div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="min-h-5 text-sm font-medium text-red-700" role="alert">{paymentError}</p>
              <button type="button" onClick={() => void submitPayment()} disabled={paying} className={PRIMARY}>
                {paying ? t('settings.saving') : t('invoices.payment.save')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Credit notes */}
      <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
          <FileMinus className="h-4 w-4" aria-hidden="true" /> {t('invoices.creditNotes')}
        </h2>

        {creditNotes.length === 0 ? (
          <div className="mt-3"><InfoNote><p>{t('invoices.creditNotesEmpty')}</p></InfoNote></div>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {creditNotes.map((cn) => (
              <li key={cn.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-900">{cn.creditNoteNo || t('records.noNumber')}</p>
                  <p className="text-xs text-slate-500">
                    {formatDate(cn.date)}{cn.reason ? ` · ${cn.reason}` : ''}
                  </p>
                </div>
                <span className="shrink-0 font-medium tabular-nums text-slate-900">{formatCurrency(cn.amount)}</span>
              </li>
            ))}
          </ul>
        )}

        {settled ? null : (
          <div className="mt-5 border-t border-slate-200 pt-4">
            <h3 className="text-sm font-semibold text-slate-800">{t('invoices.creditNote.title')}</h3>
            <p className="mt-1 text-xs text-slate-500">{t('invoices.creditNote.helper')}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <FormField label={t('invoices.creditNote.amount')} htmlFor="cn-amount" error={creditErrors.amount ? t(creditErrors.amount) : ''}>
                <input
                  id="cn-amount"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={credit.amount}
                  onChange={(e) => { setCredit((c) => ({ ...c, amount: e.target.value })); setCreditErrors((c) => ({ ...c, amount: undefined })) }}
                  placeholder={String(balance)}
                  className={`${inputClass(Boolean(creditErrors.amount))} text-right tabular-nums`}
                />
              </FormField>
              <FormField label={t('invoices.creditNote.date')} htmlFor="cn-date" error={creditErrors.date ? t(creditErrors.date) : ''}>
                <input
                  id="cn-date"
                  type="date"
                  value={credit.date}
                  onChange={(e) => setCredit((c) => ({ ...c, date: e.target.value }))}
                  className={inputClass(Boolean(creditErrors.date))}
                />
              </FormField>
              <div className="sm:col-span-2">
                <FormField label={t('invoices.creditNote.reason')} htmlFor="cn-reason" error={creditErrors.reason ? t(creditErrors.reason) : ''}>
                  <input
                    id="cn-reason"
                    type="text"
                    value={credit.reason}
                    maxLength={400}
                    placeholder={t('invoices.creditNote.reasonHint')}
                    onChange={(e) => setCredit((c) => ({ ...c, reason: e.target.value }))}
                    className={inputClass(Boolean(creditErrors.reason))}
                  />
                </FormField>
              </div>
            </div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="min-h-5 text-sm font-medium text-red-700" role="alert">{creditError}</p>
              <button type="button" onClick={() => void submitCredit()} disabled={crediting} className={SECONDARY}>
                {crediting ? t('settings.saving') : t('invoices.creditNote.save')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
