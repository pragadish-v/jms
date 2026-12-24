import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, FileSpreadsheet, Share2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import { useToast } from '../contexts/ToastContext.jsx'
import { useSettings } from '../contexts/SettingsContext.jsx'
import { loadReportData, REPORT_ROW_LIMIT } from '../services/firebase/reports.js'
import { recordErrorMessage } from '../utils/customerVehicle.js'
import {
  REPORT_PRESETS,
  rangeForPreset,
  rangeIsValid,
  buildReport,
  buildReportXlsx,
  countText,
  reportFilename,
  paymentMethodLabel,
  billTypeLabel,
} from '../utils/reports.js'
import { formatCurrency, formatDate, formatDateTime } from '../utils/format.js'
import { invoiceStatusLabel } from '../utils/invoices.js'
import { FormField, InfoNote, inputClass } from '../components/settings/Fields.jsx'
import LoadError from '../components/records/LoadError.jsx'
import { t } from '../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50'

const PRESET_LABELS = {
  thisMonth: 'reports.preset.thisMonth',
  lastMonth: 'reports.preset.lastMonth',
  thisFY: 'reports.preset.thisFY',
  custom: 'reports.preset.custom',
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

function SummaryCard({ label, value, hint }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 break-words text-xl font-semibold tabular-nums text-slate-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

// Reports: revenue, payments, outstanding and stock for a date range.
// Read-only. Data loads when the range changes; PDF and Excel are made in the browser.
export default function ReportsPage() {
  const { user } = useAuth()
  const { showToast } = useToast()
  const { settings } = useSettings()
  const [preset, setPreset] = useState('thisMonth')
  const [range, setRange] = useState(() => rangeForPreset('thisMonth'))
  const [billTypeFilter, setBillTypeFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [raw, setRaw] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [exporting, setExporting] = useState('')
  const runId = useRef(0)
  const valid = rangeIsValid(range.from, range.to)

  useEffect(() => {
    if (!valid) {
      setRaw(null)
      setError('')
      setLoading(false)
      return undefined
    }
    const id = ++runId.current
    let active = true
    setLoading(true)
    setError('')
    loadReportData(range.from, range.to)
      .then((result) => {
        if (!active || id !== runId.current) return
        setRaw(result)
        setLoading(false)
      })
      .catch((err) => {
        if (!active || id !== runId.current) return
        setError(recordErrorMessage(err))
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [range.from, range.to, valid, reloadKey])

  const businessName = (settings && settings.profile && settings.profile.businessName) || ''
  const email = (user && user.email) || ''
  const showCreditNotes = !(
    settings && settings.tax && settings.tax.showCreditNotesSeparately === false
  )
  const report = raw && valid
    ? buildReport(raw, range, { showCreditNotes, billType: billTypeFilter, status: statusFilter })
    : null
  const creditNotesShown = !report || report.showCreditNotes

  const choosePreset = (value) => {
    setPreset(value)
    if (value !== 'custom') setRange(rangeForPreset(value))
  }

  const makeExcelFile = () => {
    const bytes = buildReportXlsx({
      ...report,
      generatedAt: formatDateTime(new Date()),
      generatedBy: email,
      businessName,
    })
    const filename = reportFilename(range.from, range.to, 'xlsx')
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    return { blob, filename, file: new File([blob], filename, { type: blob.type }) }
  }

  const exportExcel = () => {
    if (!report || exporting) return
    setExporting('xlsx')
    try {
      const { blob, filename } = makeExcelFile()
      saveBlob(blob, filename)
      showToast(t('reports.excelDone'))
    } catch (err) {
      console.error('Excel export failed:', err)
      showToast(t('reports.exportFailed'))
    } finally {
      setExporting('')
    }
  }

  // Share the Excel file directly on phones that support file share.
  // Elsewhere (or if sharing fails), download it instead.
  const shareExcel = async () => {
    if (!report || exporting) return
    setExporting('share')
    try {
      const { file, blob, filename } = makeExcelFile()
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({ files: [file], title: filename })
          showToast(t('reports.excelShared'))
          return
        } catch (err) {
          if (err && err.name === 'AbortError') return
        }
      }
      saveBlob(blob, filename)
      showToast(t('reports.excelDone'))
    } catch (err) {
      console.error('Excel share failed:', err)
      showToast(t('reports.exportFailed'))
    } finally {
      setExporting('')
    }
  }

  const exportPdf = async () => {
    if (!report || exporting) return
    setExporting('pdf')
    try {
      const { generateReportPdf } = await import('../pdf/report.js')
      const blob = await generateReportPdf(
        { ...report, generatedAt: formatDateTime(new Date()), generatedBy: email },
        settings,
      )
      saveBlob(blob, reportFilename(range.from, range.to, 'pdf'))
    } catch (err) {
      console.error('Report PDF failed:', err)
      showToast(t('reports.exportFailed'))
    } finally {
      setExporting('')
    }
  }

  const revenue = report ? report.revenue : null
  const methods = report ? report.methods : []
  const outstanding = report ? report.outstanding : null
  const stock = report ? report.stock : null
  const billTypes = report && Array.isArray(report.billTypes) ? report.billTypes : []
  const gstBills =
    billTypes.find((row) => row.billType === 'gst') || { count: 0, invoiced: 0, totalGst: 0 }
  const nonGstBills =
    billTypes.find((row) => row.billType === 'non_gst') || { count: 0, invoiced: 0, totalGst: 0 }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t('nav.reports')}</h1>
          <p className="mt-1 text-sm text-slate-600">{t('page.reports.desc')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void exportPdf()} disabled={!report || loading || Boolean(exporting)} className={PRIMARY}>
            <Download className="h-4 w-4" aria-hidden="true" /> {exporting === 'pdf' ? t('records.loading') : t('reports.downloadPdf')}
          </button>
          <button type="button" onClick={exportExcel} disabled={!report || loading || Boolean(exporting)} className={SECONDARY}>
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" /> {exporting === 'xlsx' ? t('records.loading') : t('reports.exportExcel')}
          </button>
          <button type="button" onClick={() => void shareExcel()} disabled={!report || loading || Boolean(exporting)} className={SECONDARY}>
            <Share2 className="h-4 w-4" aria-hidden="true" /> {exporting === 'share' ? t('records.loading') : t('reports.shareExcel')}
          </button>
        </div>
      </div>

      {/* Period controls */}
      <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
        <p className="text-sm font-semibold text-slate-900">{t('reports.period')}</p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t('reports.period')}>
          {REPORT_PRESETS.map((value) => {
            const active = preset === value
            return (
              <button
                key={value}
                type="button"
                onClick={() => choosePreset(value)}
                aria-pressed={active}
                className={`inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium ${
                  active ? 'bg-brand-800 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50'
                }`}
              >
                {t(PRESET_LABELS[value])}
              </button>
            )
          })}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <FormField label={t('reports.from')} htmlFor="report-from">
            <input
              id="report-from"
              type="date"
              value={range.from}
              onChange={(event) => {
                setPreset('custom')
                setRange((current) => ({ ...current, from: event.target.value }))
              }}
              className={inputClass(false)}
            />
          </FormField>
          <FormField label={t('reports.to')} htmlFor="report-to">
            <input
              id="report-to"
              type="date"
              value={range.to}
              onChange={(event) => {
                setPreset('custom')
                setRange((current) => ({ ...current, to: event.target.value }))
              }}
              className={inputClass(false)}
            />
          </FormField>
        </div>
        {!valid && (
          <p className="mt-3 text-sm font-medium text-red-700" role="alert">{t('reports.invalidRange')}</p>
        )}
        <div className="mt-4 grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2">
          <FormField label={t('reports.billType')} htmlFor="report-bill-type">
            <select
              id="report-bill-type"
              value={billTypeFilter}
              onChange={(event) => setBillTypeFilter(event.target.value)}
              className={inputClass(false)}
            >
              <option value="">{t('reports.filter.allBills')}</option>
              <option value="gst">{t('reports.billType.gst')}</option>
              <option value="non_gst">{t('reports.billType.non_gst')}</option>
            </select>
          </FormField>
          <FormField label={t('reports.paymentStatus')} htmlFor="report-payment-status">
            <select
              id="report-payment-status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className={inputClass(false)}
            >
              <option value="">{t('reports.filter.allStatuses')}</option>
              <option value="unpaid">{t('invoices.status.unpaid')}</option>
              <option value="partial">{t('invoices.status.partial')}</option>
              <option value="paid">{t('invoices.status.paid')}</option>
            </select>
          </FormField>
        </div>
        <div className="mt-3"><InfoNote>{t('reports.filterNote')}</InfoNote></div>
      </div>

      {!valid ? null : loading ? (
        <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200" aria-busy="true">
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-16 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
          <p className="mt-3 text-sm text-slate-500">{t('records.loading')}</p>
        </div>
      ) : error ? (
        <div className="mt-4">
          <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
        </div>
      ) : report ? (
        <>
          {(raw.invoicesTruncated || raw.paymentsTruncated || raw.creditNotesTruncated) && (
            <div className="mt-4">
              <InfoNote>{t('reports.rangeLimit', { count: REPORT_ROW_LIMIT })}</InfoNote>
            </div>
          )}

          {/* Summary cards */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <SummaryCard
              label={t('reports.invoiced')}
              value={formatCurrency(revenue.invoiced)}
              hint={countText('reports.invoiceCount', revenue.invoiceCount)}
            />
            <SummaryCard
              label={t('reports.received')}
              value={formatCurrency(revenue.received)}
              hint={countText('reports.paymentCount', revenue.paymentsCount)}
            />
            {creditNotesShown && (
              <SummaryCard
                label={t('reports.credited')}
                value={formatCurrency(revenue.credited)}
                hint={countText('reports.creditNoteCount', revenue.creditNoteCount)}
              />
            )}
            <SummaryCard
              label={t('reports.outstanding')}
              value={formatCurrency(outstanding.total)}
              hint={countText('reports.invoiceCount', outstanding.count)}
            />
          </div>

          <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
            <dl className="grid gap-3 sm:grid-cols-3">
              <div>
                <dt className="text-xs text-slate-500">{t('reports.gst')}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(revenue.totalGst)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{t('reports.discount')}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(revenue.discount)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{t('reports.outstandingInPeriod')}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(revenue.balance)}</dd>
              </div>
            </dl>
            <dl className="mt-4 grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500">{billTypeLabel('gst')}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
                  {formatCurrency(gstBills.invoiced)}{' '}
                  <span className="font-normal text-slate-500">
                    · {countText('reports.invoiceCount', gstBills.count)}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{billTypeLabel('non_gst')}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
                  {formatCurrency(nonGstBills.invoiced)}{' '}
                  <span className="font-normal text-slate-500">
                    · {countText('reports.invoiceCount', nonGstBills.count)}
                  </span>
                </dd>
              </div>
            </dl>
          </div>

          {/* Category totals */}
          {Array.isArray(report.categories) && report.categories.some((row) => row.amount !== 0) && (
            <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{t('reports.categories')}</h2>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                {report.categories.filter((row) => row.amount !== 0).map((row) => (
                  <div key={row.category} className="flex items-center justify-between gap-4">
                    <dt className="text-sm text-slate-600">{t(`settings.services.categoryValue.${row.category}`)}</dt>
                    <dd className="text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(row.amount)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {/* Tax summary by rate */}
          <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{t('reports.taxSummary')}</h2>
            {report.tax.rows.length === 0 ? (
              <div className="mt-3"><InfoNote>{t('reports.taxSummaryEmpty')}</InfoNote></div>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                      <th className="py-2 pr-2 font-medium">{t('reports.rate')}</th>
                      <th className="py-2 px-2 text-right font-medium">{t('reports.cgst')}</th>
                      <th className="py-2 px-2 text-right font-medium">{t('reports.sgst')}</th>
                      <th className="py-2 px-2 text-right font-medium">{t('reports.igst')}</th>
                      <th className="py-2 pl-2 text-right font-medium">{t('reports.total')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.tax.rows.map((row) => (
                      <tr key={row.percent} className="border-b border-slate-100 text-slate-800">
                        <td className="py-2 pr-2">{row.percent}%</td>
                        <td className="py-2 px-2 text-right tabular-nums">{formatCurrency(row.cgst)}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{formatCurrency(row.sgst)}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{formatCurrency(row.igst)}</td>
                        <td className="py-2 pl-2 text-right font-medium tabular-nums text-slate-900">{formatCurrency(row.total)}</td>
                      </tr>
                    ))}
                    <tr className="text-slate-900">
                      <td className="py-2 pr-2 font-semibold">{t('reports.total')}</td>
                      <td className="py-2 px-2 text-right font-semibold tabular-nums">{formatCurrency(report.tax.totals.cgst)}</td>
                      <td className="py-2 px-2 text-right font-semibold tabular-nums">{formatCurrency(report.tax.totals.sgst)}</td>
                      <td className="py-2 px-2 text-right font-semibold tabular-nums">{formatCurrency(report.tax.totals.igst)}</td>
                      <td className="py-2 pl-2 text-right font-semibold tabular-nums">{formatCurrency(report.tax.totals.total)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Credit notes in the period */}
          {creditNotesShown && (
            <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{t('reports.credited')}</h2>
              {report.creditNoteList.length === 0 ? (
                <div className="mt-3"><InfoNote>{t('reports.noCreditNotes')}</InfoNote></div>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {report.creditNoteList.map((note) => (
                    <li key={note.id || note.creditNoteNo} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900">{note.creditNoteNo || t('records.noNumber')}</p>
                        <p className="truncate text-xs text-slate-500">
                          {formatDate(note.date)}
                          {note.invoiceNo ? ` · ${note.invoiceNo}` : ''}
                          {note.customerName ? ` · ${note.customerName}` : ''}
                          {note.reason ? ` · ${note.reason}` : ''}
                        </p>
                      </div>
                      <span className="shrink-0 font-medium tabular-nums text-slate-900">{formatCurrency(note.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Payments by method */}
          <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{t('reports.byMethod')}</h2>
            {methods.length === 0 ? (
              <div className="mt-3"><InfoNote>{t('reports.noPayments')}</InfoNote></div>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                      <th className="py-2 pr-2 font-medium">{t('reports.method')}</th>
                      <th className="py-2 px-2 text-right font-medium">{t('reports.count')}</th>
                      <th className="py-2 pl-2 text-right font-medium">{t('reports.amount')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {methods.map((row) => (
                      <tr key={row.method} className="border-b border-slate-100 text-slate-800">
                        <td className="py-2 pr-2">{paymentMethodLabel(row.method)}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{row.count}</td>
                        <td className="py-2 pl-2 text-right font-medium tabular-nums text-slate-900">{formatCurrency(row.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Outstanding invoices */}
          <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{t('reports.outstandingTitle')}</h2>
            {outstanding.rows.length === 0 ? (
              <div className="mt-3"><InfoNote>{t('reports.outstandingEmpty')}</InfoNote></div>
            ) : (
              <>
                <ul className="mt-2 divide-y divide-slate-100">
                  {outstanding.rows.map((row) => (
                    <li key={row.id || row.invoiceNo}>
                      <Link
                        to={row.id ? `/invoices/${row.id}` : '/invoices'}
                        className="flex min-h-16 items-center gap-3 py-2.5 hover:bg-slate-50"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-brand-800">{row.invoiceNo || t('records.noNumber')}</span>
                          <span className="block truncate text-sm text-slate-700">{row.customerName} · {row.vehicleRegNo}</span>
                          <span className="block truncate text-xs text-slate-500">
                            {formatDate(row.date)} · {invoiceStatusLabel(row.status)}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(row.balance)}</span>
                          <span className="block text-xs text-slate-500 tabular-nums">
                            {t('reports.paid')}: {formatCurrency(row.paidAmount)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-sm font-medium text-slate-700 tabular-nums">
                  {countText('reports.outstandingTotal', outstanding.count, { total: formatCurrency(outstanding.total) })}
                </p>
                {raw.outstandingTruncated && (
                  <div className="mt-3"><InfoNote>{t('reports.outstandingTop', { count: outstanding.count })}</InfoNote></div>
                )}
              </>
            )}
          </div>

          {/* Stock in hand */}
          <div className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{t('reports.stockTitle')}</h2>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-xs text-slate-500">{t('reports.parts')}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">{stock.partCount}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{t('reports.lowStock')}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">{stock.lowCount}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{t('reports.stockCost')}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(stock.purchaseValue)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{t('reports.stockSelling')}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(stock.sellingValue)}</dd>
              </div>
            </dl>

            <h3 className="mt-5 text-sm font-semibold text-slate-800">{t('reports.lowStock')}</h3>
            {stock.low.length === 0 ? (
              <div className="mt-3"><InfoNote>{t('reports.lowStockEmpty')}</InfoNote></div>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {stock.low.map((part) => (
                  <li key={part.id || part.name}>
                    <Link
                      to={part.id ? `/parts/${part.id}` : '/parts'}
                      className="flex min-h-14 items-center gap-3 py-2 hover:bg-slate-50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-900">{part.name}</span>
                        <span className="block text-xs text-slate-500 tabular-nums">
                          {t('reports.qty')}: {part.qty} · {t('reports.minQty')}: {part.minQty}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-sm tabular-nums text-slate-700">{formatCurrency(part.sellingPrice)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {raw.partsTruncated && (
              <div className="mt-3"><InfoNote>{t('reports.partsLimit', { count: raw.parts.length })}</InfoNote></div>
            )}
          </div>

          <div className="mt-4 space-y-3">
            <InfoNote>{t('reports.auditorNote')}</InfoNote>
            <InfoNote>{t('reports.note')}</InfoNote>
          </div>
        </>
      ) : null}
    </div>
  )
}
