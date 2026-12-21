import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { useSync } from '../../contexts/SyncContext.jsx'
import { useToast } from '../../contexts/ToastContext.jsx'
import useFormDraft from '../../hooks/useFormDraft.js'
import { createJobCard, updateJobCard } from '../../services/firebase/jobCards.js'
import { getCustomer } from '../../services/firebase/customers.js'
import { listVehiclesByCustomer } from '../../services/firebase/vehicles.js'
import { recordErrorMessage } from '../../utils/customerVehicle.js'
import {
  FUEL_LEVELS,
  JOB_CARD_STATUSES as JOB_STATUSES,
  normalizeJobCardInput as normalizeJobCard,
  validateJobCard as validateJob,
} from '../../utils/jobCards.js'
import CustomerPicker from './CustomerPicker.jsx'
import { FormField, InfoNote, TextArea, TextInput, fieldError, inputClass } from '../settings/Fields.jsx'
import { t } from '../../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-xl bg-brand-800 px-6 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none'
const SECONDARY =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-xl px-5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 sm:flex-none'

const EMPTY_JOB = {
  customerId: '',
  customerName: '',
  vehicleId: '',
  vehicleRegNo: '',
  complaint: '',
  odometer: '',
  fuelLevel: '',
  status: 'received',
  inspectionNotes: '',
  serviceNotes: '',
}

export default function JobCardForm({
  jobCardId = '',
  initial,
  presetCustomer = null,
  presetVehicle = null,
  lockCustomer = false,
  lockVehicle = false,
}) {
  const isEdit = Boolean(jobCardId)
  const formId = isEdit ? `job-edit-${jobCardId}` : 'job-new'
  const baseline = initial || EMPTY_JOB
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
  const navigate = useNavigate()

  const cancelTo = isEdit ? `/jobs/${jobCardId}` : '/jobs'

  // Load vehicles for the selected customer.
  useEffect(() => {
    const customerId = (values.customerId || '').trim()
    if (!customerId) {
      setVehicles([])
      return undefined
    }
    let active = true
    setVehiclesLoading(true)
    listVehiclesByCustomer(customerId)
      .then((list) => {
        if (!active) return
        setVehicles(list)
        setVehiclesLoading(false)
      })
      .catch(() => {
        if (!active) return
        setVehicles([])
        setVehiclesLoading(false)
      })
    return () => {
      active = false
    }
  }, [values.customerId])

  // If the selected vehicle is no longer in the list, clear it.
  useEffect(() => {
    if (!values.vehicleId) return
    if (vehicles.length === 0) return
    if (vehicles.some((vehicle) => vehicle.id === values.vehicleId)) return
    setValues((current) => ({ ...current, vehicleId: '', vehicleRegNo: '' }))
  }, [vehicles, values.vehicleId, setValues])

  const set = (key) => (event) => {
    const value = event.target.value
    setValues((current) => ({ ...current, [key]: value }))
    setSaveError('')
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const setCustomer = (customer) => {
    setValues((current) => ({
      ...current,
      customerId: customer ? customer.id : '',
      customerName: customer ? customer.name : '',
      vehicleId: '',
      vehicleRegNo: '',
    }))
    setErrors((current) => ({ ...current, customerId: undefined, vehicleId: undefined }))
    setSaveError('')
  }

  const setVehicle = (event) => {
    const vehicleId = event.target.value
    const vehicle = vehicles.find((item) => item.id === vehicleId)
    setValues((current) => ({
      ...current,
      vehicleId,
      vehicleRegNo: vehicle ? vehicle.regNo : current.vehicleRegNo,
    }))
    setErrors((current) => ({ ...current, vehicleId: undefined }))
    setSaveError('')
  }

  const save = async () => {
    if (lock.current || saving) return
    const normalized = normalizeJobCard(values)
    const found = validateJob(normalized)
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setSaveError(t('settings.fixErrors'))
      return
    }
    lock.current = true
    setSaving(true)
    setSaveError('')
    try {
      const email = (user && user.email) || ''
      const saved = isEdit
        ? await runSave(() => updateJobCard(jobCardId, values, email))
        : await runSave(() => createJobCard(values, email))
      clear()
      showToast(t(isEdit ? 'jobs.updated' : 'jobs.created'))
      navigate(`/jobs/${saved.id}`, { replace: true })
    } catch (error) {
      const code = error && error.code ? String(error.code) : ''
      if (code === 'not-found' && error.field === 'customer') {
        setErrors({ customerId: 'jobs.invalid.customer' })
        setSaveError(t('records.error.notFound'))
      } else if (code === 'not-found' && error.field === 'vehicle') {
        setErrors({ vehicleId: 'jobs.invalid.vehicle' })
        setSaveError(t('records.error.notFound'))
      } else if (code === 'invalid-argument' && error.fields) {
        setErrors(error.fields)
        setSaveError(t('settings.fixErrors'))
      } else {
        setSaveError(recordErrorMessage(error))
      }
    } finally {
      lock.current = false
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        to={cancelTo}
        className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('records.back')}
      </Link>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
        {t(isEdit ? 'jobs.form.editTitle' : 'jobs.form.newTitle')}
      </h1>

      <div className="mt-5 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-6">
        <div className="grid gap-4">
          <FormField
            label={t('customers.form.name')}
            htmlFor="job-customer"
            error={fieldError(errors, 'customerId') || fieldError(errors, 'customerName')}
            required
          >
            {lockCustomer && presetCustomer ? (
              <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200">
                <p className="text-sm font-medium text-slate-900">{presetCustomer.name}</p>
                <p className="text-xs text-slate-500">{presetCustomer.mobile}</p>
              </div>
            ) : (
              <CustomerPicker
                id="job-customer"
                selected={values.customerId ? { id: values.customerId, name: values.customerName } : null}
                onChange={setCustomer}
              />
            )}
          </FormField>

          <FormField
            label={t('vehicles.form.regNo')}
            htmlFor="job-vehicle"
            error={fieldError(errors, 'vehicleId') || fieldError(errors, 'vehicleRegNo')}
            required
          >
            {lockVehicle && presetVehicle ? (
              <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200">
                <p className="text-sm font-medium tracking-wide text-slate-900">{presetVehicle.regNo}</p>
                <p className="text-xs text-slate-500">
                  {[presetVehicle.make, presetVehicle.model, presetVehicle.year].filter(Boolean).join(' ')}
                </p>
              </div>
            ) : (
              <select
                id="job-vehicle"
                value={values.vehicleId}
                onChange={setVehicle}
                disabled={!values.customerId || vehiclesLoading}
                className={inputClass(Boolean(errors.vehicleId || errors.vehicleRegNo))}
              >
                <option value="">
                  {vehiclesLoading ? t('records.loading') : t('jobs.form.chooseVehicle')}
                </option>
                {vehicles.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.regNo} · {[vehicle.make, vehicle.model].filter(Boolean).join(' ')}
                  </option>
                ))}
              </select>
            )}
          </FormField>

          {values.customerId && !lockVehicle && vehicles.length === 0 && !vehiclesLoading && (
            <InfoNote>
              <p>{t('jobs.form.noVehicles')}</p>
              <Link
                to={`/vehicles/new?customer=${values.customerId}`}
                className="mt-1 inline-flex min-h-10 items-center font-semibold text-brand-900 underline"
              >
                {t('customers.newVehicle')}
              </Link>
            </InfoNote>
          )}

          <FormField label={t('jobs.form.complaint')} htmlFor="job-complaint" error={fieldError(errors, 'complaint')} required>
            <TextArea
              id="job-complaint"
              value={values.complaint}
              onChange={set('complaint')}
              error={errors.complaint}
              rows={3}
              maxLength={1000}
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('jobs.form.odometer')} htmlFor="job-odometer" error={fieldError(errors, 'odometer')}>
              <TextInput
                id="job-odometer"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={values.odometer}
                onChange={set('odometer')}
                error={errors.odometer}
                maxLength={6}
              />
            </FormField>

            <FormField label={t('jobs.form.fuelLevel')} htmlFor="job-fuel">
              <select
                id="job-fuel"
                value={values.fuelLevel}
                onChange={set('fuelLevel')}
                className={inputClass(false)}
              >
                <option value="">{t('jobs.form.fuelNone')}</option>
                {FUEL_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {t(`jobs.fuel.${level}`)}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <FormField label={t('jobs.form.status')} htmlFor="job-status" error={fieldError(errors, 'status')} required>
            <select
              id="job-status"
              value={values.status}
              onChange={set('status')}
              className={inputClass(Boolean(errors.status))}
            >
              {JOB_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {t(`jobs.status.${status}`)}
                </option>
              ))}
            </select>
          </FormField>

          <FormField
            label={t('jobs.form.inspectionNotes')}
            htmlFor="job-inspection"
            error={fieldError(errors, 'inspectionNotes')}
          >
            <TextArea
              id="job-inspection"
              value={values.inspectionNotes}
              onChange={set('inspectionNotes')}
              error={errors.inspectionNotes}
              rows={3}
              maxLength={4000}
            />
          </FormField>

          <FormField
            label={t('jobs.form.serviceNotes')}
            htmlFor="job-service"
            error={fieldError(errors, 'serviceNotes')}
          >
            <TextArea
              id="job-service"
              value={values.serviceNotes}
              onChange={set('serviceNotes')}
              error={errors.serviceNotes}
              rows={3}
              maxLength={4000}
            />
          </FormField>
        </div>

        <div className="mt-6 border-t border-slate-200 pt-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-h-5 text-sm">
              {saveError ? (
                <p role="alert" className="font-medium text-red-700">
                  {saveError}
                </p>
              ) : dirty ? (
                <p className="text-amber-700">{t('settings.unsaved')}</p>
              ) : null}
            </div>
            <div className="flex gap-2">
              <Link to={cancelTo} className={SECONDARY}>
                {t('common.cancel')}
              </Link>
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
