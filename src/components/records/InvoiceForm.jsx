import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { useSync } from '../../contexts/SyncContext.jsx'
import { useToast } from '../../contexts/ToastContext.jsx'
import { useSettings } from '../../contexts/SettingsContext.jsx'
import useFormDraft from '../../hooks/useFormDraft.js'
import { createInvoice } from '../../services/firebase/invoices.js'
import { listVehiclesByCustomer } from '../../services/firebase/vehicles.js'
import { recordErrorMessage } from '../../utils/customerVehicle.js'
import {
  INVOICE_CATEGORIES,
  computeInvoiceTotals,
  invoiceTaxRows,
  isNonGstAllowed,
  normalizeInvoiceInput,
  validateInvoice,
} from '../../utils/invoices.js'
import { isNoChargeLine } from '../../utils/estimates.js'
import { addCatalogLine, addPackageGroups } from '../../utils/serviceCatalog.js'
import { formatCurrency } from '../../utils/format.js'
import CustomerPicker from './CustomerPicker.jsx'
import ServiceCataloguePicker from './ServiceCataloguePicker.jsx'
import { FormField, InfoNote, TextArea, TextInput, fieldError, inputClass } from '../settings/Fields.jsx'
import { t } from '../../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-xl bg-brand-800 px-6 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none'
const SECONDARY =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-xl px-5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 sm:flex-none'

// Desktop item table: one grid template for the header and every item row.
// # | Description | Category | Qty | Rate | Amount | GST % | No charge | Delete
// Narrow enough to fit beside the sidebar on a 1280px laptop without sideways scroll.
const ITEM_COLS = '1.5rem minmax(10rem, 1fr) 7rem 4rem 5.5rem 6.5rem 4.5rem 5rem 2.5rem'
const ITEM_ROW = 'grid items-center gap-x-2'

const EMPTY_LINE = { description: '', category: 'labour', qty: '1', rate: '', gstPercent: '', priceMode: 'priced' }
const EMPTY_GROUP = { heading: '', lines: [{ ...EMPTY_LINE }] }

const EMPTY_INVOICE = {
  customerId: '',
  customerName: '',
  vehicleId: '',
  vehicleRegNo: '',
  odometer: '',
  date: new Date().toISOString().slice(0, 10),
  items: [{ ...EMPTY_GROUP, lines: [{ ...EMPTY_LINE }] }],
  discount: '',
  terms: '',
  taxTreatment: '',
  billType: 'gst',
  status: 'unpaid',
}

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
  const [catalogOpen, setCatalogOpen] = useState(false)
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

  const setVehicle = (event) => {
    const vehicleId = event.target.value
    const vehicle = vehicles.find((v) => v.id === vehicleId)
    setValues((c) => ({
      ...c,
      vehicleId,
      vehicleRegNo: vehicle ? vehicle.regNo : c.vehicleRegNo,
    }))
    setErrors((c) => ({ ...c, vehicleId: undefined }))
    setSaveError('')
  }

  const updateGroup = (gi, patch) => {
    setValues((c) => {
      const groups = [...(c.items || [])]
      groups[gi] = { ...groups[gi], ...patch }
      return { ...c, items: groups }
    })
  }
  const updateLine = (gi, li, patch) => {
    setValues((c) => {
      const groups = [...(c.items || [])]
      const lines = [...(groups[gi].lines || [])]
      lines[li] = { ...lines[li], ...patch }
      groups[gi] = { ...groups[gi], lines }
      return { ...c, items: groups }
    })
    setSaveError('')
    const fields = 'priceMode' in patch
      ? ['description', 'qty', 'rate', 'gst']
      : Object.keys(patch).map((key) => (key === 'gstPercent' ? 'gst' : key))
    setErrors((c) => {
      const keys = fields.map((field) => `items.${gi}.${li}.${field}`).filter((key) => c[key])
      if (keys.length === 0) return c
      const next = { ...c }
      keys.forEach((key) => { delete next[key] })
      return next
    })
  }
  const addGroup = () => {
    setValues((c) => ({ ...c, items: [...(c.items || []), { heading: '', lines: [{ ...EMPTY_LINE }] }] }))
  }
  const removeGroup = (gi) => {
    setValues((c) => {
      const groups = (c.items || []).filter((_, i) => i !== gi)
      return { ...c, items: groups.length ? groups : [{ ...EMPTY_GROUP, lines: [{ ...EMPTY_LINE }] }] }
    })
  }
  const addLine = (gi) => {
    setValues((c) => {
      const groups = [...(c.items || [])]
      groups[gi] = { ...groups[gi], lines: [...(groups[gi].lines || []), { ...EMPTY_LINE }] }
      return { ...c, items: groups }
    })
  }
  const removeLine = (gi, li) => {
    setValues((c) => {
      const groups = [...(c.items || [])]
      const lines = (groups[gi].lines || []).filter((_, i) => i !== li)
      groups[gi] = { ...groups[gi], lines: lines.length ? lines : [{ ...EMPTY_LINE }] }
      return { ...c, items: groups }
    })
  }

  const nonGstAllowed = isNonGstAllowed(settings)
  // Bill without GST can be chosen when the option is on in Settings.
  const billType = values.billType === 'non_gst' && nonGstAllowed ? 'non_gst' : 'gst'
  const normalized = normalizeInvoiceInput({ ...values, billType })
  const totals = computeInvoiceTotals(normalized, settings)
  const defaultTreatment =
    settings && settings.tax && settings.tax.defaultTreatment === 'igst' ? 'igst' : 'cgst_sgst'
  const taxTreatment =
    values.taxTreatment === 'igst' || values.taxTreatment === 'cgst_sgst'
      ? values.taxTreatment
      : defaultTreatment
  const gstRates = (settings && settings.tax && Array.isArray(settings.tax.rates)) ? settings.tax.rates : []
  const savedServices = (settings && Array.isArray(settings.services)) ? settings.services.filter((s) => s && s.active !== false) : []

  const applySavedService = (gi, li, serviceId) => {
    const service = savedServices.find((s) => s.id === serviceId)
    if (!service) return
    updateLine(gi, li, {
      description: service.name,
      category: service.category,
      rate: service.defaultPrice,
      gstPercent: service.taxPercent,
      priceMode: 'priced',
    })
  }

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
      const payload = { ...values, taxTreatment, billType, ...totals }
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

  // ----- Item line helpers -----
  const lineError = (gi, li, field) => errors[`items.${gi}.${li}.${field}`]

  const rateProps = (gi, li, line) => {
    const noCharge = isNoChargeLine(line)
    return {
      type: 'number',
      min: '0',
      step: '0.01',
      inputMode: 'decimal',
      value: line.rate ?? '',
      readOnly: noCharge,
      placeholder: noCharge ? t('invoices.form.incl') : '',
      onChange: (event) => updateLine(gi, li, { rate: event.target.value }),
      // Tapping or focusing the greyed rate removes No charge and keeps the focus here.
      onFocus: () => { if (noCharge) updateLine(gi, li, { priceMode: 'priced' }) },
      style: noCharge ? { backgroundColor: '#f1f5f9', color: '#94a3b8' } : undefined,
      className: `${inputClass(Boolean(lineError(gi, li, 'rate')))} text-right tabular-nums${noCharge ? ' cursor-pointer' : ''}`,
    }
  }

  const toggleNoCharge = (gi, li, checked) => {
    updateLine(gi, li, { priceMode: checked ? 'included' : 'priced' })
  }

  const amountText = (line, computed, noCharge) => {
    if (noCharge) return t('invoices.form.incl')
    if (line.rate === '' || line.rate === null || line.rate === undefined) return '—'
    return formatCurrency(computed && computed.amount != null ? computed.amount : 0)
  }

  const categorySelect = (gi, li, line, id) => (
    <select
      id={id}
      aria-label={t('invoices.form.category')}
      value={line.category || 'labour'}
      onChange={(event) => updateLine(gi, li, { category: event.target.value })}
      className={inputClass(false)}
    >
      {INVOICE_CATEGORIES.map((c) => (
        <option key={c} value={c}>{t(`settings.services.categoryValue.${c}`)}</option>
      ))}
    </select>
  )

  const gstSelect = (gi, li, line, noCharge, id) => {
    const gstOff = noCharge || billType === 'non_gst'
    return (
    <select
      id={id}
      aria-label={t('invoices.form.gst')}
      value={billType === 'non_gst' ? '0' : line.gstPercent === null || line.gstPercent === '' || line.gstPercent === undefined ? '' : line.gstPercent}
      onChange={(event) => updateLine(gi, li, { gstPercent: event.target.value })}
      disabled={gstOff}
      className={`${inputClass(false)} text-right tabular-nums${gstOff ? ' cursor-not-allowed opacity-50' : ''}`}
    >
      <option value="">{t('invoices.form.gstDefault')}</option>
      {gstRates.map((r) => <option key={r.id} value={r.percent}>{r.label}</option>)}
    </select>
    )
  }

  return (
    <div className="mx-auto max-w-6xl">
      <Link to="/invoices" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('records.back')}
      </Link>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
        {t('invoices.form.newTitle')}
      </h1>

      <div className="mt-5 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-6">
        <div className="grid gap-4">
          <FormField label={t('customers.form.name')} htmlFor="inv-customer" error={fieldError(errors, 'customerId') || fieldError(errors, 'customerName')} required>
            {lockCustomer && presetCustomer ? (
              <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200">
                <p className="text-sm font-medium text-slate-900">{presetCustomer.name}</p>
              </div>
            ) : (
              <CustomerPicker id="inv-customer" selected={values.customerId ? { id: values.customerId, name: values.customerName } : null} onChange={setCustomer} />
            )}
          </FormField>

          <FormField label={t('vehicles.form.regNo')} htmlFor="inv-vehicle" error={fieldError(errors, 'vehicleId') || fieldError(errors, 'vehicleRegNo')} required>
            {lockVehicle && presetVehicle ? (
              <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200">
                <p className="text-sm font-medium tracking-wide text-slate-900">{presetVehicle.regNo}</p>
              </div>
            ) : (
              <select id="inv-vehicle" value={values.vehicleId} onChange={setVehicle} disabled={!values.customerId || vehiclesLoading} className={inputClass(Boolean(errors.vehicleId || errors.vehicleRegNo))}>
                <option value="">{vehiclesLoading ? t('records.loading') : t('jobs.form.chooseVehicle')}</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>{v.regNo} · {[v.make, v.model].filter(Boolean).join(' ')}</option>
                ))}
              </select>
            )}
          </FormField>

          {values.customerId && !lockVehicle && vehicles.length === 0 && !vehiclesLoading && (
            <InfoNote><p>{t('jobs.form.noVehicles')}</p></InfoNote>
          )}

          <fieldset className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <legend className="px-1 text-sm font-semibold text-slate-800">{t('invoices.form.billType')}</legend>
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              <label className={`flex cursor-pointer items-start gap-3 rounded-xl bg-white p-3 ring-1 ${billType === 'gst' ? 'ring-brand-700' : 'ring-slate-200'}`}>
                <input
                  type="radio"
                  name="inv-bill-type"
                  value="gst"
                  checked={billType === 'gst'}
                  onChange={() => setValues((c) => ({ ...c, billType: 'gst' }))}
                  className="mt-0.5 h-5 w-5 accent-brand-800"
                />
                <span>
                  <span className="block text-sm font-semibold text-slate-900">{t('invoices.form.billTypeGst')}</span>
                  <span className="block text-xs text-slate-500">{t('invoices.form.billTypeGstHint')}</span>
                </span>
              </label>
              <label
                className={`flex items-start gap-3 rounded-xl bg-white p-3 ring-1 ${
                  billType === 'non_gst' ? 'ring-brand-700' : 'ring-slate-200'
                } ${nonGstAllowed ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'}`}
                aria-disabled={!nonGstAllowed}
              >
                <input
                  type="radio"
                  name="inv-bill-type"
                  value="non_gst"
                  checked={billType === 'non_gst'}
                  disabled={!nonGstAllowed}
                  onChange={() => setValues((c) => ({ ...c, billType: 'non_gst' }))}
                  className="mt-0.5 h-5 w-5 accent-brand-800"
                />
                <span>
                  <span className="block text-sm font-semibold text-slate-900">{t('invoices.form.billTypeNonGst')}</span>
                  <span className="block text-xs text-slate-500">
                    {nonGstAllowed
                      ? t('invoices.form.billTypeNonGstReady')
                      : t('invoices.form.billTypeNonGstNote')}
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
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

          <InfoNote><p>{t('invoices.form.statusNote')}</p></InfoNote>
        </div>

        {/* Items */}
        <div className="mt-6 border-t border-slate-200 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{t('invoices.form.items')}</h2>
            <button type="button" onClick={addGroup} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-brand-800 hover:bg-brand-50">
              <Plus className="h-4 w-4" aria-hidden="true" /> {t('invoices.form.addGroup')}
            </button>
            <button type="button" onClick={() => setCatalogOpen((v) => !v)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50">
              <Plus className="h-4 w-4" aria-hidden="true" /> {t('invoices.form.catalogButton')}
            </button>
          </div>
          {catalogOpen && (
            <ServiceCataloguePicker
              items={values.items || []}
              onAddLine={(targetIndex, line) => setValues((c) => ({ ...c, items: addCatalogLine(c.items || [], targetIndex, line) }))}
              onAddPackage={(pkg) => setValues((c) => ({ ...c, items: addPackageGroups(c.items || [], pkg) }))}
              onClose={() => setCatalogOpen(false)}
            />
          )}
          {errors.items && <p className="mt-1 text-xs font-medium text-red-600" role="alert">{t(errors.items)}</p>}

          <div className="mt-3 space-y-4">
            {(values.items || []).map((group, gi) => (
              <div key={gi} className="min-w-0 rounded-xl p-3 ring-1 ring-slate-200 sm:p-4">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={group.heading ?? ''}
                    onChange={(e) => updateGroup(gi, { heading: e.target.value })}
                    placeholder={t('invoices.form.groupHeading')}
                    aria-label={t('invoices.form.groupHeading')}
                    className={inputClass(Boolean(errors[`items.${gi}.heading`]))}
                  />
                  <button
                    type="button"
                    onClick={() => removeGroup(gi)}
                    aria-label={t('invoices.form.removeGroup')}
                    className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                {errors[`items.${gi}.heading`] && <p className="mt-1 text-xs font-medium text-red-600" role="alert">{t(errors[`items.${gi}.heading`])}</p>}

                {/* Stacked item cards below 1280px, where the table would scroll sideways */}
                <div className="mt-3 space-y-3 xl:hidden">
                  {(group.lines || []).map((line, li) => {
                    const computed = (totals.items[gi] && totals.items[gi].lines && totals.items[gi].lines[li]) || {}
                    const noCharge = isNoChargeLine(line)
                    return (
                      <div key={li} className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-500">#{li + 1}</span>
                          <button
                            type="button"
                            onClick={() => removeLine(gi, li)}
                            aria-label={t('invoices.form.removeLine')}
                            className="-mr-1 -mt-1 inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                        <div className="mt-1 grid gap-3">
                          {savedServices.length > 0 && (
                            <FormField label={t('invoices.form.savedService')} htmlFor={`m-inv-svc-${gi}-${li}`}>
                              <select
                                id={`m-inv-svc-${gi}-${li}`}
                                value=""
                                onChange={(e) => applySavedService(gi, li, e.target.value)}
                                className={inputClass(false)}
                              >
                                <option value="">{t('invoices.form.chooseSavedService')}</option>
                                {savedServices.map((s) => (
                                  <option key={s.id} value={s.id}>{s.name} · {formatCurrency(s.defaultPrice)}</option>
                                ))}
                              </select>
                            </FormField>
                          )}
                          <FormField label={t('invoices.form.description')} htmlFor={`m-inv-desc-${gi}-${li}`} error={fieldError(errors, `items.${gi}.${li}.description`)}>
                            <input
                              id={`m-inv-desc-${gi}-${li}`}
                              type="text"
                              value={line.description ?? ''}
                              onChange={(e) => updateLine(gi, li, { description: e.target.value })}
                              className={inputClass(Boolean(lineError(gi, li, 'description')))}
                              maxLength={200}
                            />
                          </FormField>
                          <FormField label={t('invoices.form.category')} htmlFor={`m-inv-cat-${gi}-${li}`}>
                            {categorySelect(gi, li, line, `m-inv-cat-${gi}-${li}`)}
                          </FormField>
                          <div className="grid grid-cols-2 gap-3">
                            <div className="min-w-0">
                              <FormField label={t('invoices.form.qty')} htmlFor={`m-inv-qty-${gi}-${li}`} error={fieldError(errors, `items.${gi}.${li}.qty`)}>
                                <input
                                  id={`m-inv-qty-${gi}-${li}`}
                                  type="number"
                                  inputMode="numeric"
                                  min="0"
                                  step="1"
                                  value={line.qty ?? ''}
                                  onChange={(e) => updateLine(gi, li, { qty: e.target.value })}
                                  className={`${inputClass(Boolean(lineError(gi, li, 'qty')))} text-right tabular-nums`}
                                />
                              </FormField>
                            </div>
                            <div className="min-w-0">
                              <FormField label={t('invoices.form.rate')} htmlFor={`m-inv-rate-${gi}-${li}`} error={fieldError(errors, `items.${gi}.${li}.rate`)}>
                                <input id={`m-inv-rate-${gi}-${li}`} {...rateProps(gi, li, line)} />
                              </FormField>
                            </div>
                          </div>
                          <FormField label={t('invoices.form.gst')} htmlFor={`m-inv-gst-${gi}-${li}`}>
                            {gstSelect(gi, li, line, noCharge, `m-inv-gst-${gi}-${li}`)}
                          </FormField>
                          <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-1">
                            <label htmlFor={`m-inv-nc-${gi}-${li}`} className="flex min-h-12 cursor-pointer items-center gap-2 text-sm text-slate-700">
                              <input
                                id={`m-inv-nc-${gi}-${li}`}
                                type="checkbox"
                                checked={noCharge}
                                onChange={(e) => toggleNoCharge(gi, li, e.target.checked)}
                                className="h-5 w-5 accent-brand-800"
                              />
                              {t('invoices.form.included')}
                            </label>
                            <div className="text-right">
                              <span className="block text-xs text-slate-500">{t('invoices.form.amount')}</span>
                              <span className="block whitespace-nowrap text-sm font-semibold tabular-nums text-slate-900">
                                {amountText(line, computed, noCharge)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                  <button
                    type="button"
                    onClick={() => addLine(gi)}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 text-sm font-medium text-brand-800 hover:bg-brand-50"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" /> {t('invoices.form.addLine')}
                  </button>
                </div>

                {/* Laptop and desktop (1280px and up): shared grid table */}
                <div className="mt-3 hidden overflow-x-auto xl:block">
                  <div className="min-w-[52rem]" role="table" aria-label={t('invoices.form.items')}>
                    <div
                      role="row"
                      style={{ gridTemplateColumns: ITEM_COLS }}
                      className={`${ITEM_ROW} border-b border-slate-200 pb-1.5 text-xs font-medium text-slate-500`}
                    >
                      <span role="columnheader">#</span>
                      <span role="columnheader">{t('invoices.form.description')}</span>
                      <span role="columnheader">{t('invoices.form.category')}</span>
                      <span role="columnheader" className="text-right">{t('invoices.form.qty')}</span>
                      <span role="columnheader" className="text-right">{t('invoices.form.rate')}</span>
                      <span role="columnheader" className="text-right">{t('invoices.form.amount')}</span>
                      <span role="columnheader" className="text-right">{t('invoices.form.gst')}</span>
                      <span role="columnheader" className="text-center">{t('invoices.form.included')}</span>
                      <span role="columnheader"><span className="sr-only">{t('invoices.form.removeLine')}</span></span>
                    </div>
                    {(group.lines || []).map((line, li) => {
                      const computed = (totals.items[gi] && totals.items[gi].lines && totals.items[gi].lines[li]) || {}
                      const noCharge = isNoChargeLine(line)
                      const rowError =
                        lineError(gi, li, 'rate') || lineError(gi, li, 'qty') || lineError(gi, li, 'description')
                      return (
                        <div
                          key={li}
                          role="row"
                          style={{ gridTemplateColumns: ITEM_COLS }}
                          className={`${ITEM_ROW} border-b border-slate-100 py-2`}
                        >
                          <span role="cell" className="text-xs tabular-nums text-slate-500">{li + 1}</span>
                          <div role="cell" className="min-w-0 space-y-1">
                            {savedServices.length > 0 && (
                              <select
                                aria-label={t('invoices.form.savedService')}
                                value=""
                                onChange={(e) => applySavedService(gi, li, e.target.value)}
                                className={inputClass(false)}
                              >
                                <option value="">{t('invoices.form.chooseSavedService')}</option>
                                {savedServices.map((s) => (
                                  <option key={s.id} value={s.id}>{s.name}</option>
                                ))}
                              </select>
                            )}
                            <input
                              type="text"
                              aria-label={t('invoices.form.description')}
                              value={line.description ?? ''}
                              onChange={(e) => updateLine(gi, li, { description: e.target.value })}
                              className={inputClass(Boolean(lineError(gi, li, 'description')))}
                              maxLength={200}
                            />
                          </div>
                          <div role="cell" className="min-w-0">
                            {categorySelect(gi, li, line, `d-inv-cat-${gi}-${li}`)}
                          </div>
                          <div role="cell" className="min-w-0">
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              step="1"
                              aria-label={t('invoices.form.qty')}
                              value={line.qty ?? ''}
                              onChange={(e) => updateLine(gi, li, { qty: e.target.value })}
                              className={`${inputClass(Boolean(lineError(gi, li, 'qty')))} text-right tabular-nums`}
                            />
                          </div>
                          <div role="cell" className="min-w-0">
                            <input aria-label={t('invoices.form.rate')} {...rateProps(gi, li, line)} />
                          </div>
                          <div role="cell" className="whitespace-nowrap text-right text-sm font-medium tabular-nums text-slate-900">
                            {amountText(line, computed, noCharge)}
                          </div>
                          <div role="cell" className="min-w-0">
                            {gstSelect(gi, li, line, noCharge, `d-inv-gst-${gi}-${li}`)}
                          </div>
                          <div role="cell" className="flex justify-center">
                            <label className="inline-flex min-h-10 cursor-pointer items-center justify-center">
                              <input
                                type="checkbox"
                                checked={noCharge}
                                onChange={(e) => toggleNoCharge(gi, li, e.target.checked)}
                                aria-label={t('invoices.form.included')}
                                className="h-5 w-5 accent-brand-800"
                              />
                            </label>
                          </div>
                          <div role="cell" className="flex justify-center">
                            <button
                              type="button"
                              onClick={() => removeLine(gi, li)}
                              aria-label={t('invoices.form.removeLine')}
                              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                          {rowError && (
                            <p role="alert" className="col-span-full mt-1 text-xs font-medium text-red-600">{t(rowError)}</p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>

                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <button
                    type="button"
                    onClick={() => addLine(gi)}
                    className="hidden min-h-10 items-center gap-1 rounded-lg px-2 text-sm font-medium text-brand-800 hover:bg-brand-50 xl:inline-flex"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" /> {t('invoices.form.addLine')}
                  </button>
                  <p className="text-sm font-semibold tabular-nums text-slate-700">
                    {t('invoices.form.groupSubtotal')}: {formatCurrency(totals.items[gi] ? totals.items[gi].subtotal : 0)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Summary */}
        <div className="mt-6 border-t border-slate-200 pt-4">
          <div className="ml-auto max-w-sm space-y-1 text-sm font-medium text-slate-900">
            <div className="flex justify-between gap-4 rounded-lg bg-brand-50 px-2 py-1 text-brand-900"><span>{t('invoices.form.billType')}</span><span>{billType === 'non_gst' ? t('invoices.form.billTypeNonGst') : t('invoices.form.billTypeGst')}</span></div>
            <div className="flex justify-between gap-4"><span>{t('invoices.form.subtotal')}</span><span className="tabular-nums">{totals.subtotal.toFixed(2)}</span></div>
            {invoiceTaxRows(totals.gstByRate, taxTreatment).map((row) => (
              <div key={`${row.kind}-${row.percent}`} className="flex justify-between gap-4"><span>{t(`invoices.form.taxKind.${row.kind}`)} {row.percent}%</span><span className="tabular-nums">{row.amount.toFixed(2)}</span></div>
            ))}
            <div className="flex justify-between gap-4"><span>{t('invoices.form.totalGst')}</span><span className="tabular-nums">{totals.totalGst.toFixed(2)}</span></div>
            <div className="flex justify-between items-center gap-4">
              <span>{t('invoices.form.discount')}</span>
              <input type="number" min="0" step="0.01" value={values.discount} onChange={set('discount')} className={inputClass(Boolean(errors.discount)) + ' w-28 text-right'} />
            </div>
            <div className="flex justify-between gap-4"><span>{t('invoices.form.roundOff')}</span><span className="tabular-nums">{totals.roundOff.toFixed(2)}</span></div>
            <div className="flex justify-between gap-4 text-base font-bold text-slate-900"><span>{t('invoices.form.grandTotal')}</span><span className="tabular-nums">{totals.grandTotal.toFixed(2)}</span></div>
            <div className="flex justify-between gap-4 text-slate-700"><span>{t('invoices.paid')}</span><span className="tabular-nums">0.00</span></div>
            <div className="flex justify-between gap-4 font-semibold text-slate-900"><span>{t('invoices.balance')}</span><span className="tabular-nums">{totals.grandTotal.toFixed(2)}</span></div>
            {settings && settings.policies && settings.policies.showCategorySubtotals && (
              <>
                <div className="mt-1 border-t border-slate-200 pt-1 text-sm font-semibold text-slate-900"><span>Of which:</span></div>
                <div className="flex justify-between gap-4 pl-3 text-sm font-semibold text-slate-900"><span>{t('settings.services.categoryValue.spares')}</span><span className="tabular-nums">{totals.sparesSubtotal.toFixed(2)}</span></div>
                <div className="flex justify-between gap-4 pl-3 text-sm font-semibold text-slate-900"><span>{t('settings.services.categoryValue.labour')}</span><span className="tabular-nums">{totals.labourSubtotal.toFixed(2)}</span></div>
                <div className="flex justify-between gap-4 pl-3 text-sm font-semibold text-slate-900"><span>{t('settings.services.categoryValue.machineries')}</span><span className="tabular-nums">{totals.machineriesSubtotal.toFixed(2)}</span></div>
                <div className="flex justify-between gap-4 pl-3 text-sm font-semibold text-slate-900"><span>{t('settings.services.categoryValue.tinkering')}</span><span className="tabular-nums">{totals.tinkeringSubtotal.toFixed(2)}</span></div>
                <div className="flex justify-between gap-4 pl-3 text-sm font-semibold text-slate-900"><span>{t('settings.services.categoryValue.painting')}</span><span className="tabular-nums">{totals.paintingSubtotal.toFixed(2)}</span></div>
              </>
            )}
          </div>
        </div>

        <div className="mt-4 grid gap-4">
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
          <FormField label={t('invoices.form.terms')} htmlFor="inv-terms">
            <TextArea id="inv-terms" value={values.terms} onChange={set('terms')} rows={3} maxLength={4000} />
          </FormField>
        </div>

        <div className="mt-6 border-t border-slate-200 pt-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-h-5 text-sm">
              {saveError ? <p role="alert" className="font-medium text-red-700">{saveError}</p> : dirty ? <p className="text-amber-700">{t('settings.unsaved')}</p> : null}
            </div>
            <div className="flex gap-2">
              <Link to="/invoices" className={SECONDARY}>{t('common.cancel')}</Link>
              <button type="button" onClick={() => void save()} disabled={saving} className={PRIMARY}>
                {saving ? t('settings.saving') : t('settings.save')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
