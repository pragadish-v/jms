import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { useSync } from '../../contexts/SyncContext.jsx'
import { useToast } from '../../contexts/ToastContext.jsx'
import useFormDraft from '../../hooks/useFormDraft.js'
import { createVehicle, updateVehicle } from '../../services/firebase/vehicles.js'
import {
  normalizeVehicleInput,
  recordErrorMessage,
  validateVehicle,
} from '../../utils/customerVehicle.js'
import CustomerPicker from './CustomerPicker.jsx'
import { FormField, InfoNote, TextInput, fieldError } from '../settings/Fields.jsx'
import { t } from '../../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-xl bg-brand-800 px-6 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none'
const SECONDARY =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-xl px-5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 sm:flex-none'

// New or edit vehicle form. Unsaved text is kept in sessionStorage only.
export default function VehicleForm({ vehicleId = '', initial, presetCustomer = null, lockCustomer = false }) {
  const isEdit = Boolean(vehicleId)
  const formId = isEdit ? `vehicle-edit-${vehicleId}` : 'vehicle-new'
  const { values, setValues, dirty, clear } = useFormDraft(formId, initial)
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
  const [duplicateId, setDuplicateId] = useState('')
  const [saving, setSaving] = useState(false)
  const lock = useRef(false)
  const { user } = useAuth()
  const { runSave } = useSync()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const cancelTo = isEdit
    ? `/vehicles/${vehicleId}`
    : presetCustomer
      ? `/customers/${presetCustomer.id}`
      : '/customers'

  const set = (key) => (event) => {
    const value = event.target.value
    setValues((current) => ({ ...current, [key]: value }))
    setSaveError('')
    if (duplicateId) setDuplicateId('')
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const setCustomer = (customer) => {
    setValues((current) => ({
      ...current,
      customerId: customer ? customer.id : '',
      customerName: customer ? customer.name : '',
    }))
    setErrors((current) => ({ ...current, customerId: undefined }))
    setSaveError('')
    if (duplicateId) setDuplicateId('')
  }

  const save = async () => {
    if (lock.current || saving) return
    const normalized = normalizeVehicleInput(values)
    const found = validateVehicle(normalized)
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setSaveError(t('settings.fixErrors'))
      return
    }
    lock.current = true
    setSaving(true)
    setSaveError('')
    setDuplicateId('')
    try {
      const email = (user && user.email) || ''
      const saved = isEdit
        ? await runSave(() => updateVehicle(vehicleId, values, email))
        : await runSave(() => createVehicle(values, email))
      clear()
      showToast(t(isEdit ? 'vehicles.updated' : 'vehicles.created'))
      navigate(`/vehicles/${saved.id}`, { replace: true })
    } catch (error) {
      const code = error && error.code ? String(error.code) : ''
      if (code === 'duplicate-reg') setDuplicateId((error && error.existingId) || 'unknown')
      else if (code === 'not-found' && error.field === 'customer') {
        setErrors({ customerId: 'vehicles.invalid.customer' })
        setSaveError(t('records.error.notFound'))
      } else setSaveError(recordErrorMessage(error))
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
        {t(isEdit ? 'vehicles.form.editTitle' : 'vehicles.form.newTitle')}
      </h1>

      <div className="mt-5 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FormField
              label={t('vehicles.form.customer')}
              htmlFor="vehicle-customer"
              error={fieldError(errors, 'customerId')}
              required
            >
              {lockCustomer && presetCustomer ? (
                <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200">
                  <p className="text-sm font-medium text-slate-900">{presetCustomer.name}</p>
                  <p className="text-xs text-slate-500">{presetCustomer.mobile}</p>
                </div>
              ) : (
                <CustomerPicker
                  id="vehicle-customer"
                  selected={
                    values.customerId
                      ? { id: values.customerId, name: values.customerName }
                      : null
                  }
                  onChange={setCustomer}
                />
              )}
            </FormField>
          </div>

          <div className="sm:col-span-2">
            <FormField
              label={t('vehicles.form.regNo')}
              htmlFor="vehicle-regNo"
              hint={t('vehicles.form.regNoHint')}
              error={fieldError(errors, 'regNo')}
              required
            >
              <TextInput
                id="vehicle-regNo"
                value={values.regNo}
                onChange={set('regNo')}
                error={errors.regNo}
                maxLength={30}
                autoComplete="off"
                autoCapitalize="characters"
                className="uppercase"
              />
            </FormField>
          </div>

          <FormField
            label={t('vehicles.form.make')}
            htmlFor="vehicle-make"
            hint={t('vehicles.form.makeHint')}
            error={fieldError(errors, 'make')}
            required
          >
            <TextInput
              id="vehicle-make"
              value={values.make}
              onChange={set('make')}
              error={errors.make}
              maxLength={80}
              autoComplete="off"
            />
          </FormField>

          <FormField
            label={t('vehicles.form.model')}
            htmlFor="vehicle-model"
            hint={t('vehicles.form.modelHint')}
            error={fieldError(errors, 'model')}
            required
          >
            <TextInput
              id="vehicle-model"
              value={values.model}
              onChange={set('model')}
              error={errors.model}
              maxLength={80}
              autoComplete="off"
            />
          </FormField>

          <FormField
            label={t('vehicles.form.year')}
            htmlFor="vehicle-year"
            hint={t('vehicles.form.yearHint')}
            error={fieldError(errors, 'year')}
            required
          >
            <TextInput
              id="vehicle-year"
              type="number"
              inputMode="numeric"
              min="1900"
              step="1"
              value={values.year}
              onChange={set('year')}
              error={errors.year}
              maxLength={4}
            />
          </FormField>
        </div>

        {duplicateId && (
          <div className="mt-4">
            <InfoNote tone="amber">
              <p>{t('vehicles.duplicateReg')}</p>
              {duplicateId !== 'unknown' && (
                <Link
                  to={`/vehicles/${duplicateId}`}
                  className="mt-1 inline-flex min-h-10 items-center font-semibold text-amber-900 underline"
                >
                  {t('vehicles.openExisting')}
                </Link>
              )}
            </InfoNote>
          </div>
        )}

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
