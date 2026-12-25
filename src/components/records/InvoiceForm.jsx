import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { useSync } from '../../contexts/SyncContext.jsx'
import { useToast } from '../../contexts/ToastContext.jsx'
import { useSettings } from '../../contexts/SettingsContext.jsx'
import useFormDraft from '../../hooks/useFormDraft.js'
import { createInvoice } from '../../services/firebase/invoices.js'
import { listVehiclesByCustomer } from '../../services/firebase/vehicles.js'
import { recordErrorMessage } from '../../utils/customerVehicle.js'
import {
  computeInvoiceTotals,
  invoiceTaxRows,
  isNonGstAllowed,
  normalizeInvoiceInput,
  validateInvoice,
} from '../../utils/invoices.js'
import { formatCurrency } from '../../utils/format.js'
import CustomerPicker from './CustomerPicker.jsx'
import VehiclePicker from './VehiclePicker.jsx'
import BillItemsEditor from './BillItemsEditor.jsx'
import { FormField, InfoNote, TextArea, TextInput, fieldError, inputClass } from '../settings/Fields.jsx'
import { t } from '../../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-xl bg-brand-800 px-6 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none'
const SECONDARY =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-xl px-5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 sm:flex-none'

// A flat bill needs no group heading from the user. When there is no heading,
// this default heading is stored so the bill and PDF have a clean section name.
const DEFAULT_HEADING = 'General Service'

const DEFAULT_GST_BY_CATEGORY = { spares: 28, labour: 18, machineries: 18, tinkering: 18, painting: 18 }
const defaultGstPercent = (category) => DEFAULT_GST_BY_CATEGORY[String(category || '').toLowerCase()] ?? 18
const EMPTY_LINE = { description: '', hsnSac: '', category: 'labour', qty: '1', rate: '', gstPercent: defaultGstPercent('labour'), priceMode: 'priced' }
const EMPTY_GROUP = { heading: '', lines: [{ ...EMPTY_LINE }] }

const EMPTY_INVOICE = {
  customerId: '',
  customerName: '',
  vehicleId: '',
  vehicleRegNo: '',
  odometer: '',
  jobCardNo: '',
  mechanic: '',
  nextService: '',
  date: new Date().toISOString().slice(0, 10),
  items: [{ ...EMPTY_GROUP, lines: [{ ...EMPTY_LINE }] }],
  discount: '',
  terms: '',
  taxTreatment: '',
  billType: 'gst',
  status: 'unpaid',
}

function SummaryRow({ label, value, strong = false }) {
  return (
    <div className={`flex items-center justify-between gap-4 ${strong ? 'text-base font-bold text-slate-900' : 'text-sm text-slate-700'}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}

// Create Bill: a simple, mobile-first invoice workflow.
// 1. Customer and vehicle, 2. Bill items, 3. Service catalogue drawer,
// 4. Optional groups, 5. Summary, 6. Save Bill. After saving, the bill page
// shows Print, Download PDF, Share PDF and Record payment.
export default function InvoiceForm({ initial, presetCustomer = null, presetVehicle = null, lockCustomer = false, lockVehicle = false }) {
  // Keep a saved draft with the customer/vehicle it was typed for, so a
  // shortcut from another customer never picks up the wrong draft.
  const formId = presetCustomer
    ? `invoice-new:${presetCustomer.id}:${presetVehicle ? presetVehicle.id : 'any'}`
    : 'invoice-new'
  const baseline = initial || EMPTY_INVOICE
  const { values, setValues, dirty, clear } = useFormDraft(formId, baseline)
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [vehicles, setVehicles] = useState([])
  const [vehiclesLoading, setVehiclesLoading] = useState(false)
  const lock = useRef(false)
  const { user } = useAuth()
  const { runSave } = useSync()
  const { showToast } = useToast()
  const { settings } = useSettings()
  const navigate = useNavigate()

  useEffect(() => {
    const customerId = (values.customerId || '').trim()
    if (!customerId) { setVehicles([]); return undefined }
    let active = true
    setVehiclesLoading(true)
    listVehiclesByCustomer(customerId)
      .then((list) => { if (!active) return; setVehicles(list); setVehiclesLoading(false) })
      .catch(() => { if (!active) return; setVehicles([]); setVehiclesLoading(false) })
    return () => { active = false }
  }, [values.customerId])

  useEffect(() => {
    if (!values.vehicleId) return
    if (vehicles.length === 0) return
    if (vehicles.some((v) => v.id === values.vehicleId)) return
    setValues((c) => ({ ...c, vehicleId: '', vehicleRegNo: '' }))
  }, [vehicles, values.vehicleId, setValues])

  const set = (key) => (event) => {
    const value = event.target.value
    setValues((c) => ({ ...c, [key]: value }))
    setSaveError('')
    if (errors[key]) setErrors((c) => ({ ...c, [key]: undefined }))
  }

  const setCustomer = (customer) => {
    setValues((c) => ({
      ...c,
      customerId: customer ? customer.id : '',
      customerName: customer ? customer.name : '',
      vehicleId: '',
      vehicleRegNo: '',
    }))
    setErrors((c) => ({ ...c, customerId: undefined, vehicleId: undefined }))
    setSaveError('')
  }

  const setVehicle = (vehicle) => {
    setValues((c) => ({
      ...c,
      vehicleId: vehicle ? vehicle.id : '',
      vehicleRegNo: vehicle ? vehicle.regNo : c.vehicleRegNo,
    }))
    setErrors((c) => ({ ...c, vehicleId: undefined }))
    setSaveError('')
  }

  // All item edits go through this one helper. It clears item field errors
  // until the next Save, so old red marks disappear as the user types.
  const updateItems = (updater) => {
    setValues((c) => ({ ...c, items: updater(Array.isArray(c.items) ? c.items : []) }))
    setSaveError('')
    setErrors((c) => {
      const keys = Object.keys(c).filter((key) => key.startsWith('items.'))
      if (keys.length === 0) return c
      const next = { ...c }
      keys.forEach((key) => { delete next[key] })
      return next
    })
  }

  const nonGstAllowed = isNonGstAllowed(settings)
  // Bill without GST can be chosen when the option is on in Settings.
  const billType = values.billType === 'non_gst' && nonGstAllowed ? 'non_gst' : 'gst'
  const rawItems = Array.isArray(values.items) ? values.items : []
  const itemsForBill = rawItems.map((group) => ({
    ...group,
    heading: String((group && group.heading) || '').trim() || DEFAULT_HEADING,
  }))
  const normalized = normalizeInvoiceInput({ ...values, items: itemsForBill, billType })
  const totals = computeInvoiceTotals(normalized, settings)
  const defaultTreatment =
    settings && settings.tax && settings.tax.defaultTreatment === 'igst' ? 'igst' : 'cgst_sgst'
  const taxTreatment =
    values.taxTreatment === 'igst' || values.taxTreatment === 'cgst_sgst'
      ? values.taxTreatment
      : defaultTreatment
  const taxableAmount = Math.max(0, (Number(totals.subtotal) || 0) - (Number(totals.discount) || 0))

  const save = async () => {
    if (lock.current || saving) return
    const found = validateInvoice(normalized, settings)
    setErrors(found)
    if (Object.keys(found).length > 0) { setSaveError(t('settings.fixErrors')); return }
    lock.current = true
    setSaving(true)
    setSaveError('')
    try {
      const email = (user && user.email) || ''
      const payload = { ...values, items: normalized.items, taxTreatment, billType, ...totals }
      const saved = await runSave(() => createInvoice(payload, email, settings))
      clear()
      showToast(t('invoices.created'))
      navigate(`/invoices/${saved.id}`, { replace: true })
    } catch (error) {
      const code = error && error.code ? String(error.code) : ''
      if (code === 'not-found' && error.field === 'customer') {
        setErrors({ customerId: 'invoices.invalid.customer' }); setSaveError(t('records.error.notFound'))
      } else if (code === 'not-found' && error.field === 'vehicle') {
        setErrors({ vehicleId: 'invoices.invalid.vehicle' }); setSaveError(t('records.error.notFound'))
      } else if (code === 'invalid-argument' && error.fields) {
        setErrors(error.fields); setSaveError(t('settings.fixErrors'))
      } else {
        setSaveError(recordErrorMessage(error))
      }
    } finally {
      lock.current = false
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <Link to="/invoices" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('records.back')}
      </Link>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
        {t('invoices.form.newTitle')}
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        Pick the customer and vehicle, add items, then save the bill.
      </p>

      {/* 1. Customer and vehicle */}
      <section className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-xs font-bold text-brand-800 ring-1 ring-brand-100" aria-hidden="true">1</span>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Customer &amp; vehicle</h2>
        </div>

        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <FormField
            label={t('customers.form.name')}
            htmlFor="inv-customer"
            error={fieldError(errors, 'customerId') || fieldError(errors, 'customerName')}
            required
          >
            {lockCustomer && presetCustomer ? (
              <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200">
                <p className="text-sm font-medium text-slate-900">{presetCustomer.name}</p>
              </div>
            ) : (
              <CustomerPicker
                id="inv-customer"
                selected={values.customerId ? { id: values.customerId, name: values.customerName } : null}
                onChange={setCustomer}
              />
            )}
          </FormField>

          <div>
            <FormField
              label={t('vehicles.form.regNo')}
              htmlFor="inv-vehicle"
              error={fieldError(errors, 'vehicleId') || fieldError(errors, 'vehicleRegNo')}
              required
            >
              {lockVehicle && presetVehicle ? (
                <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200">
                  <p className="text-sm font-medium tracking-wide text-slate-900">{presetVehicle.regNo}</p>
                </div>
              ) : (
                <VehiclePicker
                  id="inv-vehicle"
                  vehicles={vehicles}
                  loading={vehiclesLoading}
                  disabled={!values.customerId}
                  selectedId={values.vehicleId}
                  onSelect={setVehicle}
                  hasError={Boolean(errors.vehicleId || errors.vehicleRegNo)}
                />
              )}
            </FormField>
            {values.customerId && !lockVehicle && vehicles.length === 0 && !vehiclesLoading && (
              <p className="mt-1.5 text-xs text-slate-500">{t('jobs.form.noVehicles')}</p>
            )}
            {values.customerId && !lockVehicle && (
              <p className="mt-1.5 text-xs text-slate-500">
                <Link
                  to={`/vehicles/new?customer=${encodeURIComponent(values.customerId)}`}
                  className="py-1.5 font-medium text-brand-700 underline"
                >
                  {t('customers.newVehicle')}
                </Link>
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <fieldset className="sm:col-span-2">
            <legend className="mb-1 block text-sm font-medium text-slate-700">{t('invoices.form.billType')}</legend>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                role="radio"
                aria-checked={billType === 'gst'}
                onClick={() => setValues((c) => ({ ...c, billType: 'gst' }))}
                className={`min-h-12 rounded-xl px-3 text-sm font-semibold ring-1 transition-colors ${
                  billType === 'gst'
                    ? 'bg-brand-800 text-white ring-brand-800'
                    : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
                }`}
              >
                {t('invoices.form.billTypeGst')}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={billType === 'non_gst'}
                disabled={!nonGstAllowed}
                onClick={() => setValues((c) => ({ ...c, billType: 'non_gst' }))}
                className={`min-h-12 rounded-xl px-3 text-sm font-semibold ring-1 transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  billType === 'non_gst'
                    ? 'bg-brand-800 text-white ring-brand-800'
                    : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
                }`}
              >
                {t('invoices.form.billTypeNonGst')}
              </button>
            </div>
            {!nonGstAllowed && (
              <p className="mt-1 text-xs text-slate-500">{t('invoices.form.billTypeNonGstNote')}</p>
            )}
          </fieldset>

          <FormField label={t('invoices.form.date')} htmlFor="inv-date">
            <TextInput id="inv-date" type="date" value={values.date} onChange={set('date')} />
          </FormField>
          <FormField label={t('invoices.form.kilometres')} htmlFor="inv-odometer" error={fieldError(errors, 'odometer')}>
            <TextInput
              id="inv-odometer"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={values.odometer ?? ''}
              onChange={set('odometer')}
              error={errors.odometer}
            />
          </FormField>
        </div>
      </section>

      {/* 2. Bill items and 3. Service catalogue drawer */}
      <section className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
        <BillItemsEditor
          items={rawItems}
          computedItems={totals.items}
          errors={errors}
          updateItems={updateItems}
          ns="invoices.form"
          billType={billType}
        />
      </section>

      {/* 5. Bill summary */}
      <section className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{t('invoices.totals')}</h2>
        <div className="mt-3 max-w-lg space-y-2 lg:ml-auto">
          <div className="flex items-center justify-between gap-4 rounded-lg bg-brand-50 px-3 py-2 text-sm font-medium text-brand-900">
            <span>{t('invoices.form.billType')}</span>
            <span>{billType === 'non_gst' ? t('invoices.form.billTypeNonGst') : t('invoices.form.billTypeGst')}</span>
          </div>
          <SummaryRow label={t('invoices.form.subtotal')} value={formatCurrency(totals.subtotal)} />

          <div className="flex items-center justify-between gap-4 text-sm text-slate-700">
            <label htmlFor="inv-discount">{t('invoices.form.discount')}</label>
            <input
              id="inv-discount"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={values.discount}
              onChange={set('discount')}
              className={`${inputClass(Boolean(errors.discount))} w-32 text-right`}
            />
          </div>
          {errors.discount && (
            <p className="text-xs font-medium text-red-600" role="alert">{t(errors.discount)}</p>
          )}

          <SummaryRow label="Taxable amount" value={formatCurrency(taxableAmount)} />
          {billType !== 'non_gst' && invoiceTaxRows(totals.gstByRate, taxTreatment).map((row) => (
            <SummaryRow
              key={`${row.kind}-${row.percent}`}
              label={`${t(`invoices.form.taxKind.${row.kind}`)} ${row.percent}%`}
              value={formatCurrency(row.amount)}
            />
          ))}
          <SummaryRow label={t('invoices.form.totalGst')} value={formatCurrency(totals.totalGst)} />
          <SummaryRow label={t('invoices.form.roundOff')} value={formatCurrency(totals.roundOff)} />

          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-brand-800 px-4 py-3 text-white">
            <span className="text-sm font-medium text-brand-100">{t('invoices.form.grandTotal')}</span>
            <span className="text-2xl font-bold tabular-nums">{formatCurrency(totals.grandTotal)}</span>
          </div>

          <SummaryRow label={t('invoices.paid')} value={formatCurrency(0)} />
          <SummaryRow label={t('invoices.balance')} value={formatCurrency(totals.grandTotal)} strong />

          {settings && settings.policies && settings.policies.showCategorySubtotals && (
            <div className="mt-2 border-t border-slate-200 pt-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Of which</p>
              <div className="mt-1 space-y-1">
                <SummaryRow label={t('settings.services.categoryValue.spares')} value={formatCurrency(totals.sparesSubtotal)} />
                <SummaryRow label={t('settings.services.categoryValue.labour')} value={formatCurrency(totals.labourSubtotal)} />
                <SummaryRow label={t('settings.services.categoryValue.machineries')} value={formatCurrency(totals.machineriesSubtotal)} />
                <SummaryRow label={t('settings.services.categoryValue.tinkering')} value={formatCurrency(totals.tinkeringSubtotal)} />
                <SummaryRow label={t('settings.services.categoryValue.painting')} value={formatCurrency(totals.paintingSubtotal)} />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Extra details */}
      <section className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
        <div className="grid gap-4">
          <FormField
            label={t('invoices.form.taxTreatment')}
            htmlFor="inv-tax-treatment"
            hint={t('invoices.form.taxTreatmentHint')}
            error={fieldError(errors, 'taxTreatment')}
          >
            <select
              id="inv-tax-treatment"
              value={taxTreatment}
              onChange={(event) => setValues((c) => ({ ...c, taxTreatment: event.target.value }))}
              className={inputClass(Boolean(errors.taxTreatment))}
            >
              <option value="cgst_sgst">{t('settings.tax.treatment.cgst_sgst')}</option>
              <option value="igst">{t('settings.tax.treatment.igst')}</option>
            </select>
          </FormField>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label={t('invoices.form.jobCardNo')} htmlFor="inv-job-card" error={fieldError(errors, 'jobCardNo')}>
              <TextInput id="inv-job-card" value={values.jobCardNo ?? ''} onChange={set('jobCardNo')} maxLength={40} />
            </FormField>
            <FormField label={t('invoices.form.mechanic')} htmlFor="inv-mechanic" error={fieldError(errors, 'mechanic')}>
              <TextInput id="inv-mechanic" value={values.mechanic ?? ''} onChange={set('mechanic')} maxLength={80} />
            </FormField>
            <FormField label={t('invoices.form.nextService')} htmlFor="inv-next-service" error={fieldError(errors, 'nextService')}>
              <TextInput id="inv-next-service" value={values.nextService ?? ''} onChange={set('nextService')} maxLength={40} />
            </FormField>
          </div>
          <FormField label={t('invoices.form.terms')} htmlFor="inv-terms" error={fieldError(errors, 'terms')}>
            <TextArea id="inv-terms" value={values.terms} onChange={set('terms')} rows={3} maxLength={4000} />
          </FormField>
          <InfoNote><p>{t('invoices.form.statusNote')}</p></InfoNote>
        </div>
      </section>

      {/* 6. Save */}
      <section className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-h-5 text-sm">
            {saveError ? (
              <p role="alert" className="font-medium text-red-700">{saveError}</p>
            ) : dirty ? (
              <p className="text-amber-700">{t('settings.unsaved')}</p>
            ) : null}
          </div>
          <div className="flex gap-2">
            <Link to="/invoices" className={SECONDARY}>{t('common.cancel')}</Link>
            <button type="button" onClick={() => void save()} disabled={saving} className={PRIMARY}>
              {saving ? t('settings.saving') : 'Save Bill'}
            </button>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          After saving, print, download PDF, share on WhatsApp or record a payment from the bill page.
        </p>
      </section>
    </div>
  )
}
