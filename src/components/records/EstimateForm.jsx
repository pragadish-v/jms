import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { useSync } from '../../contexts/SyncContext.jsx'
import { useToast } from '../../contexts/ToastContext.jsx'
import { useSettings } from '../../contexts/SettingsContext.jsx'
import useFormDraft from '../../hooks/useFormDraft.js'
import { createEstimate, updateEstimate } from '../../services/firebase/estimates.js'
import { listVehiclesByCustomer } from '../../services/firebase/vehicles.js'
import { recordErrorMessage } from '../../utils/customerVehicle.js'
import {
  ESTIMATE_CATEGORIES,
  ESTIMATE_STATUSES,
  computeEstimateTotals,
  isNoChargeLine,
  normalizeEstimateInput,
  validateEstimate,
} from '../../utils/estimates.js'
import { addCatalogLine, addPackageGroups } from '../../utils/serviceCatalog.js'
import { formatCurrency } from '../../utils/format.js'
import CustomerPicker from './CustomerPicker.jsx'
import VehiclePicker from './VehiclePicker.jsx'
import ServiceCataloguePicker from './ServiceCataloguePicker.jsx'
import { FormField, InfoNote, TextArea, TextInput, fieldError, inputClass } from '../settings/Fields.jsx'
import { t } from '../../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-xl bg-brand-800 px-6 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none'
const SECONDARY =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-xl px-5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 sm:flex-none'

// Desktop item table: one grid template for the header and every item row.
// # | Description | Category | Qty | Rate | Amount | GST % | No charge | Delete
const ITEM_COLS = '1.5rem minmax(10rem, 1fr) 7rem 4rem 5.5rem 6.5rem 4.5rem 5rem 2.5rem'
const ITEM_ROW = 'grid items-center gap-x-2'

const DEFAULT_GST_BY_CATEGORY = { spares: 28, labour: 18, machineries: 18, tinkering: 18, painting: 18 }
const defaultGstPercent = (category) => DEFAULT_GST_BY_CATEGORY[String(category || '').toLowerCase()] ?? 18
const EMPTY_LINE = { description: '', hsnSac: '', category: 'labour', qty: '1', rate: '', gstPercent: defaultGstPercent('labour'), priceMode: 'priced' }
const EMPTY_GROUP = { heading: '', lines: [{ ...EMPTY_LINE }] }

const EMPTY_ESTIMATE = {
  customerId: '',
  customerName: '',
  vehicleId: '',
  vehicleRegNo: '',
  odometer: '',
  jobCardNo: '',
  mechanic: '',
  nextService: '',
  date: new Date().toISOString().slice(0, 10),
  validTill: '',
  items: [{ ...EMPTY_GROUP, lines: [{ ...EMPTY_LINE }] }],
  discount: '',
  terms: '',
  status: 'draft',
  documentType: 'estimate',
}

export default function EstimateForm({ estimateId = '', initial, presetCustomer = null, presetVehicle = null, lockCustomer = false, lockVehicle = false }) {
  const isEdit = Boolean(estimateId)
  const formId = isEdit ? `estimate-edit-${estimateId}` : 'estimate-new'
  const baseline = initial || EMPTY_ESTIMATE
  const { values, setValues, dirty, clear } = useFormDraft(formId, baseline)
  const [errors, setErrors] = useState({})
  const [catalogOpen, setCatalogOpen] = useState(false)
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
  const defaultHsn = (category) => {
    const tax = (settings && settings.tax) || {}
    const isSpares = String(category || '').toLowerCase() === 'spares'
    return String((isSpares ? tax.hsnGoods : tax.sacServices) || '').trim()
  }

  const cancelTo = isEdit ? `/estimates/${estimateId}` : '/estimates'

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
    setValues((c) => ({ ...c, items: [...(c.items || []), { heading: '', lines: [{ ...EMPTY_LINE, hsnSac: defaultHsn('labour') }] }] }))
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
      groups[gi] = { ...groups[gi], lines: [...(groups[gi].lines || []), { ...EMPTY_LINE, hsnSac: defaultHsn('labour') }] }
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

  const normalized = normalizeEstimateInput(values)
  const totals = computeEstimateTotals(normalized, settings)
  const gstRates = (settings && settings.tax && Array.isArray(settings.tax.rates)) ? settings.tax.rates : []
  const save = async () => {
    if (lock.current || saving) return
    const found = validateEstimate(normalized)
    setErrors(found)
    if (Object.keys(found).length > 0) { setSaveError(t('settings.fixErrors')); return }
    lock.current = true
    setSaving(true)
    setSaveError('')
    try {
      const email = (user && user.email) || ''
      const payload = { ...values, ...totals }
      const saved = isEdit
        ? await runSave(() => updateEstimate(estimateId, payload, email, initial && initial.version, settings))
        : await runSave(() => createEstimate(payload, email, settings))
      clear()
      showToast(t(isEdit ? 'estimates.updated' : 'estimates.created'))
      navigate(`/estimates/${saved.id}`, { replace: true })
    } catch (error) {
      const code = error && error.code ? String(error.code) : ''
      if (code === 'not-found' && error.field === 'customer') {
        setErrors({ customerId: 'estimates.invalid.customer' }); setSaveError(t('records.error.notFound'))
      } else if (code === 'not-found' && error.field === 'vehicle') {
        setErrors({ vehicleId: 'estimates.invalid.vehicle' }); setSaveError(t('records.error.notFound'))
      } else if (code === 'invalid-argument' && error.fields) {
        setErrors(error.fields); setSaveError(t('settings.fixErrors'))
      } else if (code === 'conflict') {
        setSaveError(t('estimates.error.conflict'))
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
      placeholder: noCharge ? t('estimates.form.incl') : '',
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
    if (noCharge) return t('estimates.form.incl')
    if (line.rate === '' || line.rate === null || line.rate === undefined) return '—'
    return formatCurrency(computed && computed.amount != null ? computed.amount : 0)
  }

  const categorySelect = (gi, li, line, id) => (
    <select
      id={id}
      aria-label={t('estimates.form.category')}
      value={line.category || 'labour'}
      onChange={(event) => {
        const category = event.target.value
        updateLine(gi, li, {
          category,
          gstPercent: defaultGstPercent(category),
          ...(String(line.hsnSac || '').trim() ? {} : { hsnSac: defaultHsn(category) }),
        })
      }}
      className={inputClass(false)}
    >
      {ESTIMATE_CATEGORIES.map((c) => (
        <option key={c} value={c}>{t(`settings.services.categoryValue.${c}`)}</option>
      ))}
    </select>
  )

  const gstSelect = (gi, li, line, noCharge, id) => (
    <select
      id={id}
      aria-label={t('estimates.form.gst')}
      value={line.gstPercent === null || line.gstPercent === '' || line.gstPercent === undefined ? '' : line.gstPercent}
      onChange={(event) => updateLine(gi, li, { gstPercent: event.target.value })}
      disabled={noCharge}
      className={`${inputClass(false)} text-right tabular-nums${noCharge ? ' cursor-not-allowed opacity-50' : ''}`}
    >
      <option value="">{t('estimates.form.gstDefault')}</option>
      {gstRates.map((r) => <option key={r.id} value={r.percent}>{r.label}</option>)}
    </select>
  )

  return (
    <div className="mx-auto max-w-6xl">
      <Link to={cancelTo} className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('records.back')}
      </Link>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
        {t(isEdit ? 'estimates.form.editTitle' : 'estimates.form.newTitle')}
      </h1>

      <div className="mt-5 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-6">
        <div className="grid gap-4">
          <FormField label={t('customers.form.name')} htmlFor="est-customer" error={fieldError(errors, 'customerId') || fieldError(errors, 'customerName')} required>
            {lockCustomer && presetCustomer ? (
              <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200">
                <p className="text-sm font-medium text-slate-900">{presetCustomer.name}</p>
              </div>
            ) : (
              <CustomerPicker id="est-customer" selected={values.customerId ? { id: values.customerId, name: values.customerName } : null} onChange={setCustomer} />
            )}
          </FormField>

          <FormField label={t('vehicles.form.regNo')} htmlFor="est-vehicle" error={fieldError(errors, 'vehicleId') || fieldError(errors, 'vehicleRegNo')} required>
            {lockVehicle && presetVehicle ? (
              <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200">
                <p className="text-sm font-medium tracking-wide text-slate-900">{presetVehicle.regNo}</p>
              </div>
            ) : (
              <VehiclePicker
                id="est-vehicle"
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
            <InfoNote><p>{t('jobs.form.noVehicles')}</p></InfoNote>
          )}

          <FormField
            label={t('estimates.form.documentType')}
            htmlFor="est-document-type"
            hint={t(isEdit ? 'estimates.form.documentTypeLocked' : 'estimates.form.documentTypeHint')}
            error={fieldError(errors, 'documentType')}
          >
            <select
              id="est-document-type"
              value={values.documentType === 'quotation' ? 'quotation' : 'estimate'}
              onChange={set('documentType')}
              disabled={isEdit}
              className={`${inputClass(Boolean(errors.documentType))} disabled:bg-slate-100 disabled:text-slate-500`}
            >
              <option value="estimate">{t('estimates.form.documentTypeEstimate')}</option>
              <option value="quotation">{t('estimates.form.documentTypeQuotation')}</option>
            </select>
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('estimates.form.date')} htmlFor="est-date">
              <TextInput id="est-date" type="date" value={values.date} onChange={set('date')} />
            </FormField>
            <FormField label={t('estimates.form.validTill')} htmlFor="est-valid">
              <TextInput id="est-valid" type="date" value={values.validTill || totals.validTillPlaceholder || ''} onChange={set('validTill')} />
            </FormField>
          </div>

          <FormField label={t('estimates.form.kilometres')} htmlFor="est-odometer" error={fieldError(errors, 'odometer')}>
            <TextInput
              id="est-odometer"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={values.odometer ?? ''}
              onChange={set('odometer')}
              error={errors.odometer}
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label={t('estimates.form.jobCardNo')} htmlFor="est-job-card" error={fieldError(errors, 'jobCardNo')}>
              <TextInput id="est-job-card" value={values.jobCardNo ?? ''} onChange={set('jobCardNo')} maxLength={40} />
            </FormField>
            <FormField label={t('estimates.form.mechanic')} htmlFor="est-mechanic" error={fieldError(errors, 'mechanic')}>
              <TextInput id="est-mechanic" value={values.mechanic ?? ''} onChange={set('mechanic')} maxLength={80} />
            </FormField>
            <FormField label={t('estimates.form.nextService')} htmlFor="est-next-service" error={fieldError(errors, 'nextService')}>
              <TextInput id="est-next-service" value={values.nextService ?? ''} onChange={set('nextService')} maxLength={40} />
            </FormField>
          </div>
        </div>

        {/* Items */}
        <div className="mt-6 border-t border-slate-200 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{t('estimates.form.items')}</h2>
            <button type="button" onClick={addGroup} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-brand-800 hover:bg-brand-50">
              <Plus className="h-4 w-4" aria-hidden="true" /> {t('estimates.form.addGroup')}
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
                    placeholder={t('estimates.form.groupHeading')}
                    aria-label={t('estimates.form.groupHeading')}
                    className={inputClass(Boolean(errors[`items.${gi}.heading`]))}
                  />
                  <button
                    type="button"
                    onClick={() => removeGroup(gi)}
                    aria-label={t('estimates.form.removeGroup')}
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
                            aria-label={t('estimates.form.removeLine')}
                            className="-mr-1 -mt-1 inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                        <div className="mt-1 grid gap-3">
                            <FormField label={t('estimates.form.description')} htmlFor={`m-est-desc-${gi}-${li}`} error={fieldError(errors, `items.${gi}.${li}.description`)}>
                            <input
                              id={`m-est-desc-${gi}-${li}`}
                              type="text"
                              value={line.description ?? ''}
                              onChange={(e) => updateLine(gi, li, { description: e.target.value })}
                              className={inputClass(Boolean(lineError(gi, li, 'description')))}
                              maxLength={200}
                            />
                          </FormField>
                          <FormField label="HSN / SAC" htmlFor={`m-est-hsn-${gi}-${li}`}>
                            <input
                              id={`m-est-hsn-${gi}-${li}`}
                              type="text"
                              inputMode="numeric"
                              placeholder="Optional"
                              value={line.hsnSac ?? ''}
                              onChange={(e) => updateLine(gi, li, { hsnSac: e.target.value })}
                              className={inputClass(false)}
                              maxLength={8}
                            />
                          </FormField>
                          <FormField label={t('estimates.form.category')} htmlFor={`m-est-cat-${gi}-${li}`}>
                            {categorySelect(gi, li, line, `m-est-cat-${gi}-${li}`)}
                          </FormField>
                          <div className="grid grid-cols-2 gap-3">
                            <div className="min-w-0">
                              <FormField label={t('estimates.form.qty')} htmlFor={`m-est-qty-${gi}-${li}`} error={fieldError(errors, `items.${gi}.${li}.qty`)}>
                                <input
                                  id={`m-est-qty-${gi}-${li}`}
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
                              <FormField label={t('estimates.form.rate')} htmlFor={`m-est-rate-${gi}-${li}`} error={fieldError(errors, `items.${gi}.${li}.rate`)}>
                                <input id={`m-est-rate-${gi}-${li}`} {...rateProps(gi, li, line)} />
                              </FormField>
                            </div>
                          </div>
                          <FormField label={t('estimates.form.gst')} htmlFor={`m-est-gst-${gi}-${li}`}>
                            {gstSelect(gi, li, line, noCharge, `m-est-gst-${gi}-${li}`)}
                          </FormField>
                          <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-1">
                            <label htmlFor={`m-est-nc-${gi}-${li}`} className="flex min-h-12 cursor-pointer items-center gap-2 text-sm text-slate-700">
                              <input
                                id={`m-est-nc-${gi}-${li}`}
                                type="checkbox"
                                checked={noCharge}
                                onChange={(e) => toggleNoCharge(gi, li, e.target.checked)}
                                className="h-5 w-5 accent-brand-800"
                              />
                              {t('estimates.form.included')}
                            </label>
                            <div className="text-right">
                              <span className="block text-xs text-slate-500">{t('estimates.form.amount')}</span>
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
                    <Plus className="h-4 w-4" aria-hidden="true" /> {t('estimates.form.addLine')}
                  </button>
                </div>

                {/* Laptop and desktop (1280px and up): shared grid table */}
                <div className="mt-3 hidden overflow-x-auto xl:block">
                  <div className="min-w-[52rem]" role="table" aria-label={t('estimates.form.items')}>
                    <div
                      role="row"
                      style={{ gridTemplateColumns: ITEM_COLS }}
                      className={`${ITEM_ROW} border-b border-slate-200 pb-1.5 text-xs font-medium text-slate-500`}
                    >
                      <span role="columnheader">#</span>
                      <span role="columnheader">{t('estimates.form.description')}</span>
                      <span role="columnheader">{t('estimates.form.category')}</span>
                      <span role="columnheader" className="text-right">{t('estimates.form.qty')}</span>
                      <span role="columnheader" className="text-right">{t('estimates.form.rate')}</span>
                      <span role="columnheader" className="text-right">{t('estimates.form.amount')}</span>
                      <span role="columnheader" className="text-right">{t('estimates.form.gst')}</span>
                      <span role="columnheader" className="text-center">{t('estimates.form.included')}</span>
                      <span role="columnheader"><span className="sr-only">{t('estimates.form.removeLine')}</span></span>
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
                            <input
                              type="text"
                              aria-label={t('estimates.form.description')}
                              value={line.description ?? ''}
                              onChange={(e) => updateLine(gi, li, { description: e.target.value })}
                              className={inputClass(Boolean(lineError(gi, li, 'description')))}
                              maxLength={200}
                            />
                            <span className="block text-[11px] font-medium uppercase tracking-wide text-slate-500">
                              HSN / SAC
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label="HSN / SAC"
                              placeholder="Optional"
                              value={line.hsnSac ?? ''}
                              onChange={(e) => updateLine(gi, li, { hsnSac: e.target.value })}
                              className={inputClass(false)}
                              maxLength={8}
                            />
                          </div>
                          <div role="cell" className="min-w-0">
                            {categorySelect(gi, li, line, `d-est-cat-${gi}-${li}`)}
                          </div>
                          <div role="cell" className="min-w-0">
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              step="1"
                              aria-label={t('estimates.form.qty')}
                              value={line.qty ?? ''}
                              onChange={(e) => updateLine(gi, li, { qty: e.target.value })}
                              className={`${inputClass(Boolean(lineError(gi, li, 'qty')))} text-right tabular-nums`}
                            />
                          </div>
                          <div role="cell" className="min-w-0">
                            <input aria-label={t('estimates.form.rate')} {...rateProps(gi, li, line)} />
                          </div>
                          <div role="cell" className="whitespace-nowrap text-right text-sm font-medium tabular-nums text-slate-900">
                            {amountText(line, computed, noCharge)}
                          </div>
                          <div role="cell" className="min-w-0">
                            {gstSelect(gi, li, line, noCharge, `d-est-gst-${gi}-${li}`)}
                          </div>
                          <div role="cell" className="flex justify-center">
                            <label className="inline-flex min-h-10 cursor-pointer items-center justify-center">
                              <input
                                type="checkbox"
                                checked={noCharge}
                                onChange={(e) => toggleNoCharge(gi, li, e.target.checked)}
                                aria-label={t('estimates.form.included')}
                                className="h-5 w-5 accent-brand-800"
                              />
                            </label>
                          </div>
                          <div role="cell" className="flex justify-center">
                            <button
                              type="button"
                              onClick={() => removeLine(gi, li)}
                              aria-label={t('estimates.form.removeLine')}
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
                    <Plus className="h-4 w-4" aria-hidden="true" /> {t('estimates.form.addLine')}
                  </button>
                  <p className="text-sm font-semibold tabular-nums text-slate-700">
                    {t('estimates.form.groupSubtotal')}: {formatCurrency(totals.items[gi] ? totals.items[gi].subtotal : 0)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Summary */}
        <div className="mt-6 border-t border-slate-200 pt-4">
          <div className="ml-auto max-w-sm space-y-1 text-sm font-medium text-slate-900">
            <div className="flex justify-between gap-4"><span>{t('estimates.form.subtotal')}</span><span className="tabular-nums">{totals.subtotal.toFixed(2)}</span></div>
            {totals.gstByRate.map((g) => (
              <div key={g.percent} className="flex justify-between gap-4"><span>{t('estimates.form.gst')} {g.percent}%</span><span className="tabular-nums">{g.amount.toFixed(2)}</span></div>
            ))}
            <div className="flex justify-between gap-4"><span>{t('estimates.form.totalGst')}</span><span className="tabular-nums">{totals.totalGst.toFixed(2)}</span></div>
            <div className="flex justify-between items-center gap-4">
              <span>{t('estimates.form.discount')}</span>
              <input type="number" min="0" step="0.01" value={values.discount} onChange={set('discount')} className={inputClass(Boolean(errors.discount)) + ' w-28 text-right'} />
            </div>
            <div className="flex justify-between gap-4"><span>{t('estimates.form.roundOff')}</span><span className="tabular-nums">{totals.roundOff.toFixed(2)}</span></div>
            <div className="flex justify-between gap-4 text-base font-bold text-slate-900"><span>{t('estimates.form.grandTotal')}</span><span className="tabular-nums">{totals.grandTotal.toFixed(2)}</span></div>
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
          <FormField label={t('estimates.form.terms')} htmlFor="est-terms">
            <TextArea id="est-terms" value={values.terms} onChange={set('terms')} rows={3} maxLength={4000} />
          </FormField>
          <FormField label={t('estimates.form.status')} htmlFor="est-status">
            <select id="est-status" value={values.status} onChange={set('status')} className={inputClass(Boolean(errors.status))}>
              {ESTIMATE_STATUSES.map((s) => <option key={s} value={s}>{t(`estimates.status.${s}`)}</option>)}
            </select>
          </FormField>
        </div>

        <div className="mt-6 border-t border-slate-200 pt-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-h-5 text-sm">
              {saveError ? <p role="alert" className="font-medium text-red-700">{saveError}</p> : dirty ? <p className="text-amber-700">{t('settings.unsaved')}</p> : null}
            </div>
            <div className="flex gap-2">
              <Link to={cancelTo} className={SECONDARY}>{t('common.cancel')}</Link>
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
