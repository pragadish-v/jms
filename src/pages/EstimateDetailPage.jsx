import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Download, FilePlus2, Pencil, Printer, Share2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import { useSync } from '../contexts/SyncContext.jsx'
import { useToast } from '../contexts/ToastContext.jsx'
import { useSettings } from '../contexts/SettingsContext.jsx'
import { getEstimate } from '../services/firebase/estimates.js'
import { getCustomer } from '../services/firebase/customers.js'
import { getVehicle } from '../services/firebase/vehicles.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import { formatDate, formatCurrency, toWhatsAppNumber } from '../utils/format.js'
import { fillTemplate } from '../utils/settings.js'
import { estimateDocumentTypeLabel } from '../utils/estimates.js'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

const PRIMARY = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700'
const SECONDARY = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50'

export default function EstimateDetailPage() {
  const { estimateId } = useParams()
  const { user } = useAuth()
  const { runSave } = useSync()
  const { showToast } = useToast()
  const { settings } = useSettings()
  const [estimate, setEstimate] = useState(null)
  const [customer, setCustomer] = useState(null)
  const [vehicle, setVehicle] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [downloading, setDownloading] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [printing, setPrinting] = useState(false)
  // One lock per open page: a second click can not start a second bill.
  const [converting, setConverting] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    getEstimate(estimateId)
      .then(async (result) => {
        if (!active) return
        if (!result) { setEstimate(null); setLoading(false); return }
        setEstimate(result)
        const [c, v] = await Promise.all([
          result.customerId ? getCustomer(result.customerId).catch(() => null) : Promise.resolve(null),
          result.vehicleId ? getVehicle(result.vehicleId).catch(() => null) : Promise.resolve(null),
        ])
        if (!active) return
        setCustomer(c)
        setVehicle(v)
        setLoading(false)
      })
      .catch((err) => {
        if (!active) return
        setError(recordErrorMessage(err))
        setLoading(false)
      })
    return () => { active = false }
  }, [estimateId, reloadKey])

  const buildPdfFile = async () => {
    const { generateEstimatePdf } = await import('../pdf/estimate.js')
    const blob = await generateEstimatePdf(estimate, settings, customer, vehicle)
    return new File([blob], `${estimate.estimateNo || 'estimate'}.pdf`, { type: 'application/pdf' })
  }

  const printPdf = async () => {
    if (!estimate || printing || sharing || downloading) return
    setPrinting(true)
    try {
      const file = await buildPdfFile()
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
          console.error('Estimate print failed:', err)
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
      console.error('PDF print failed:', err)
      showToast(recordErrorMessage(err) || t('estimates.printFailed'))
    } finally {
      setPrinting(false)
    }
  }

  const sharePdf = async () => {
    if (!estimate || sharing || downloading || printing) return
    setSharing(true)
    try {
      const file = await buildPdfFile()
      const mobile = (customer && customer.mobile) || estimate.customerMobile || ''
      const template = (settings && settings.whatsapp && settings.whatsapp.quotationReady) || ''
      const message = fillTemplate(template, {
        customer: (customer && customer.name) || estimate.customerName || '',
        vehicle: (vehicle && vehicle.regNo) || estimate.vehicleRegNo || '',
        amount: formatCurrency(estimate.grandTotal),
        shop: (settings && settings.profile && settings.profile.businessName) || '',
      })
      if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: estimate.estimateNo || 'Estimate', text: message })
          return
        } catch (err) {
          if (err && err.name === 'AbortError') return
          // Fall through to the download + WhatsApp fallback.
        }
      }
      // Fallback: download the PDF, then open WhatsApp with the saved template.
      await downloadPdf()
      const url = `https://wa.me/${toWhatsAppNumber(mobile)}?text=${encodeURIComponent(message)}`
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      console.error('PDF share failed:', err)
      showToast(recordErrorMessage(err) || t('estimates.sharePdfFailed'))
    } finally {
      setSharing(false)
    }
  }

  const downloadPdf = async () => {
    if (!estimate || downloading || printing) return
    setDownloading(true)
    try {
      const file = await buildPdfFile()
      const url = URL.createObjectURL(file)
      const a = document.createElement('a')
      a.href = url
      a.download = file.name
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('PDF download failed:', err)
      showToast((err && err.message) ? err.message : recordErrorMessage(err))
    } finally {
      setDownloading(false)
    }
  }

  if (loading) return <div className="mx-auto max-w-4xl"><LoadingCard label={t('records.loading')} /></div>
  if (error) return <div className="mx-auto max-w-4xl"><LoadError message={error} onRetry={() => setReloadKey((k) => k + 1)} /></div>
  if (!estimate) return <div className="mx-auto max-w-4xl rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200"><p className="text-sm font-medium text-slate-900">{t('estimates.notFound')}</p><Link to="/estimates" className={`${PRIMARY} mt-4`}>{t('estimates.backToList')}</Link></div>

  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/estimates" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> {t('estimates.backToList')}
      </Link>
      <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-900">{estimate.estimateNo || t('records.noNumber')}</h1>
          <p className="mt-1 text-sm text-slate-600">{estimateDocumentTypeLabel(estimate.documentType)} · {t(`estimates.status.${estimate.status}`)} · {formatDate(estimate.date)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={sharePdf} disabled={sharing || downloading || printing} className={PRIMARY}>
            <Share2 className="h-4 w-4" /> {sharing ? t('records.loading') : t('estimates.sharePdf')}
          </button>
          <button type="button" onClick={printPdf} disabled={printing || sharing || downloading} className={SECONDARY}>
            <Printer className="h-4 w-4" /> {printing ? t('records.loading') : t('estimates.print')}
          </button>
          <button type="button" onClick={downloadPdf} disabled={downloading || sharing || printing} className={SECONDARY}>
            <Download className="h-4 w-4" /> {downloading ? t('records.loading') : t('estimates.downloadPdf')}
          </button>
          <Link to={`/estimates/${estimate.id}/edit`} className={SECONDARY}>
            <Pencil className="h-4 w-4" /> {t('estimates.edit')}
          </Link>
          <Link
            to={`/invoices/new?estimate=${estimate.id}`}
            onClick={(event) => {
              if (converting) {
                event.preventDefault()
                return
              }
              setConverting(true)
            }}
            aria-disabled={converting}
            className={`${PRIMARY} ${converting ? 'opacity-50' : ''}`}
          >
            <FilePlus2 className="h-4 w-4" aria-hidden="true" /> {t('estimates.createBill')}
          </Link>
        </div>
      </div>

      <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200">
        {t('estimates.createBillHint', { number: estimate.estimateNo || '' })}
      </div>

      <div className="mt-5 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
        <dl className="grid gap-3 sm:grid-cols-2">
          <div><dt className="text-xs text-slate-500">{t('customers.form.name')}</dt><dd className="mt-0.5 text-sm text-slate-900">{customer ? customer.name : estimate.customerName}</dd></div>
          <div><dt className="text-xs text-slate-500">{t('vehicles.form.regNo')}</dt><dd className="mt-0.5 text-sm font-medium tracking-wide text-slate-900">{vehicle ? vehicle.regNo : estimate.vehicleRegNo}</dd></div>
          <div><dt className="text-xs text-slate-500">{t('estimates.form.validTill')}</dt><dd className="mt-0.5 text-sm text-slate-900">{formatDate(estimate.validTill)}</dd></div>
          <div><dt className="text-xs text-slate-500">{t('estimates.form.grandTotal')}</dt><dd className="mt-0.5 text-sm font-semibold text-slate-900">{formatCurrency(estimate.grandTotal)}</dd></div>
        </dl>
        <div className="mt-4">
          <p className="text-xs text-slate-500">{t('estimates.form.terms')}</p>
          <p className="mt-0.5 whitespace-pre-line text-sm text-slate-900">{estimate.terms || '—'}</p>
        </div>
      </div>
    </div>
  )
}
