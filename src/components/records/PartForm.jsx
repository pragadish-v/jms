import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { useSync } from '../../contexts/SyncContext.jsx'
import { useToast } from '../../contexts/ToastContext.jsx'
import useFormDraft from '../../hooks/useFormDraft.js'
import { createPart, updatePart } from '../../services/firebase/parts.js'
import { normalizePartInput, partErrorMessage, validatePart } from '../../utils/parts.js'
import { FormField, TextArea, TextInput, fieldError } from '../settings/Fields.jsx'
import { t } from '../../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-xl bg-brand-800 px-6 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none'
const SECONDARY =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-xl px-5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 sm:flex-none'

// New or edit spare part form. Unsaved text is kept in sessionStorage only.
// Stock quantity is only set on a new part (opening stock). On edit, stock
// changes through stock movements on the part page.
export default function PartForm({ partId = '', initial }) {
  const isEdit = Boolean(partId)
  const formId = isEdit ? `part-edit-${partId}` : 'part-new'
  const { values, setValues, dirty, clear } = useFormDraft(formId, initial)
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const lock = useRef(false)
  const { user } = useAuth()
  const { runSave } = useSync()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const cancelTo = isEdit ? `/parts/${partId}` : '/parts'

  const set = (key) => (event) => {
    const value = event.target.value
    setValues((current) => ({ ...current, [key]: value }))
    setSaveError('')
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const save = async () => {
    if (lock.current || saving) return
    const normalized = normalizePartInput(values)
    const toCheck = isEdit ? { ...normalized, qty: Number(values.qty) || 0 } : normalized
    const found = validatePart(toCheck)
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
        ? await runSave(() => updatePart(partId, values, email))
        : await runSave(() => createPart(values, email))
      clear()
      showToast(t(isEdit ? 'parts.updated' : 'parts.created'))
      navigate(`/parts/${saved.id}`, { replace: true })
    } catch (error) {
      setSaveError(partErrorMessage(error))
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
        {t(isEdit ? 'parts.form.editTitle' : 'parts.form.newTitle')}
      </h1>

      <div className="mt-5 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-6">
        <div className="grid gap-4">
          <FormField
            label={t('parts.form.name')}
            htmlFor="part-name"
            error={fieldError(errors, 'name')}
            required
          >
            <TextInput
              id="part-name"
              value={values.name}
              onChange={set('name')}
              error={errors.name}
              autoComplete="off"
              maxLength={120}
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label={t('parts.form.brand')}
              htmlFor="part-brand"
              hint={t('parts.form.brandHint')}
              error={fieldError(errors, 'brand')}
            >
              <TextInput
                id="part-brand"
                value={values.brand}
                onChange={set('brand')}
                error={errors.brand}
                autoComplete="off"
                maxLength={80}
              />
            </FormField>
            <FormField
              label={t('parts.form.partNumber')}
              htmlFor="part-partNumber"
              hint={t('parts.form.partNumberHint')}
              error={fieldError(errors, 'partNumber')}
            >
              <TextInput
                id="part-partNumber"
                value={values.partNumber}
                onChange={set('partNumber')}
                error={errors.partNumber}
                autoComplete="off"
                maxLength={60}
                className="uppercase"
              />
            </FormField>
          </div>

          <FormField
            label={t('parts.form.compatibility')}
            htmlFor="part-compatibility"
            hint={t('parts.form.compatibilityHint')}
            error={fieldError(errors, 'compatibility')}
          >
            <TextArea
              id="part-compatibility"
              value={values.compatibility}
              onChange={set('compatibility')}
              error={errors.compatibility}
              rows={2}
              maxLength={200}
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label={t('parts.form.purchasePrice')}
              htmlFor="part-purchasePrice"
              error={fieldError(errors, 'purchasePrice')}
            >
              <TextInput
                id="part-purchasePrice"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={values.purchasePrice}
                onChange={set('purchasePrice')}
                error={errors.purchasePrice}
              />
            </FormField>
            <FormField
              label={t('parts.form.sellingPrice')}
              htmlFor="part-sellingPrice"
              error={fieldError(errors, 'sellingPrice')}
            >
              <TextInput
                id="part-sellingPrice"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={values.sellingPrice}
                onChange={set('sellingPrice')}
                error={errors.sellingPrice}
              />
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label={t(isEdit ? 'parts.form.qty' : 'parts.form.openingQty')}
              htmlFor="part-qty"
              hint={t(isEdit ? 'parts.form.qtyHint' : 'parts.form.openingQtyHint')}
              error={fieldError(errors, 'qty')}
            >
              <TextInput
                id="part-qty"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={values.qty}
                onChange={set('qty')}
                error={errors.qty}
                disabled={isEdit}
              />
            </FormField>
            <FormField
              label={t('parts.form.minQty')}
              htmlFor="part-minQty"
              hint={t('parts.form.minQtyHint')}
              error={fieldError(errors, 'minQty')}
            >
              <TextInput
                id="part-minQty"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={values.minQty}
                onChange={set('minQty')}
                error={errors.minQty}
              />
            </FormField>
          </div>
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
