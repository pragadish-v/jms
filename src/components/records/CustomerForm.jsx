import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { useSync } from '../../contexts/SyncContext.jsx'
import { useToast } from '../../contexts/ToastContext.jsx'
import useFormDraft from '../../hooks/useFormDraft.js'
import { createCustomer, updateCustomer } from '../../services/firebase/customers.js'
import {
  normalizeCustomerInput,
  recordErrorMessage,
  validateCustomer,
} from '../../utils/customerVehicle.js'
import { FormField, InfoNote, TextArea, TextInput, fieldError } from '../settings/Fields.jsx'
import { t } from '../../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-xl bg-brand-800 px-6 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none'
const SECONDARY =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-xl px-5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 sm:flex-none'

// New or edit customer form. Unsaved text is kept in sessionStorage only.
export default function CustomerForm({ customerId = '', initial }) {
  const isEdit = Boolean(customerId)
  const formId = isEdit ? `customer-edit-${customerId}` : 'customer-new'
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
  const cancelTo = isEdit ? `/customers/${customerId}` : '/customers'

  const set = (key) => (event) => {
    const value = event.target.value
    setValues((current) => ({ ...current, [key]: value }))
    setSaveError('')
    if (duplicateId) setDuplicateId('')
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const save = async () => {
    if (lock.current || saving) return
    const normalized = normalizeCustomerInput(values)
    const found = validateCustomer(normalized)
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
        ? await runSave(() => updateCustomer(customerId, values, email))
        : await runSave(() => createCustomer(values, email))
      clear()
      showToast(t(isEdit ? 'customers.updated' : 'customers.created'))
      navigate(`/customers/${saved.id}`, { replace: true })
    } catch (error) {
      const code = error && error.code ? String(error.code) : ''
      if (code === 'duplicate-mobile') setDuplicateId((error && error.existingId) || 'unknown')
      else setSaveError(recordErrorMessage(error))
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
        {t(isEdit ? 'customers.form.editTitle' : 'customers.form.newTitle')}
      </h1>

      <div className="mt-5 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-6">
        <div className="grid gap-4">
          <FormField
            label={t('customers.form.name')}
            htmlFor="customer-name"
            error={fieldError(errors, 'name')}
            required
          >
            <TextInput
              id="customer-name"
              value={values.name}
              onChange={set('name')}
              error={errors.name}
              autoComplete="name"
              maxLength={120}
            />
          </FormField>

          <FormField
            label={t('customers.form.mobile')}
            htmlFor="customer-mobile"
            hint={t('customers.form.mobileHint')}
            error={fieldError(errors, 'mobile')}
            required
          >
            <TextInput
              id="customer-mobile"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={values.mobile}
              onChange={set('mobile')}
              error={errors.mobile}
              maxLength={20}
            />
          </FormField>

          <FormField
            label={t('customers.form.address')}
            htmlFor="customer-address"
            hint={t('customers.form.addressHint')}
            error={fieldError(errors, 'address')}
          >
            <TextArea
              id="customer-address"
              value={values.address}
              onChange={set('address')}
              error={errors.address}
              rows={3}
              maxLength={400}
            />
          </FormField>

          <FormField
            label={t('customers.form.gstin')}
            htmlFor="customer-gstin"
            hint={t('customers.form.gstinHint')}
            error={fieldError(errors, 'gstin')}
          >
            <TextInput
              id="customer-gstin"
              value={values.gstin}
              onChange={set('gstin')}
              error={errors.gstin}
              maxLength={15}
              className="uppercase"
            />
          </FormField>
        </div>

        {duplicateId && (
          <div className="mt-4">
            <InfoNote tone="amber">
              <p>{t('customers.duplicateMobile')}</p>
              {duplicateId !== 'unknown' && (
                <Link
                  to={`/customers/${duplicateId}`}
                  className="mt-1 inline-flex min-h-10 items-center font-semibold text-amber-900 underline"
                >
                  {t('customers.openExisting')}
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
