import { useRef, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { useSync } from '../../contexts/SyncContext.jsx'
import { useToast } from '../../contexts/ToastContext.jsx'
import { addStockMovement } from '../../services/firebase/parts.js'
import {
  MOVEMENT_TYPES,
  normalizeMovementInput,
  partErrorMessage,
  validateMovement,
} from '../../utils/parts.js'
import { FormField, TextInput, fieldError } from '../settings/Fields.jsx'
import { t } from '../../i18n/index.js'

const EMPTY = { type: 'purchase', qty: '', direction: 'in', reason: '', reference: '' }

const PRIMARY =
  'inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-800 px-6 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center rounded-xl px-5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50'

// Stock in / stock out form shown on the part page. Saves one movement and
// updates the part stock in the same online transaction.
export default function StockMovementForm({ partId, onSaved, onCancel }) {
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const lock = useRef(false)
  const { user } = useAuth()
  const { runSave } = useSync()
  const { showToast } = useToast()

  const set = (key) => (event) => {
    const value = event.target.value
    setValues((current) => ({ ...current, [key]: value }))
    setSaveError('')
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const save = async () => {
    if (lock.current || saving) return
    const normalized = normalizeMovementInput(values)
    const found = validateMovement(normalized)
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
      const saved = await runSave(() => addStockMovement(partId, values, email))
      showToast(t('parts.movement.saved'))
      setValues(EMPTY)
      if (onSaved) onSaved(saved)
    } catch (error) {
      setSaveError(partErrorMessage(error))
    } finally {
      lock.current = false
      setSaving(false)
    }
  }

  const isAdjustment = values.type === 'adjustment'

  return (
    <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
        {t('parts.movement.title')}
      </h2>
      <div className="mt-4 grid gap-4">
        <FormField
          label={t('parts.movement.type')}
          htmlFor="movement-type"
          error={fieldError(errors, 'type')}
        >
          <select
            id="movement-type"
            value={values.type}
            onChange={set('type')}
            className="min-h-12 w-full rounded-xl border-0 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-brand-600"
          >
            {MOVEMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`parts.movement.type.${type}`)}
              </option>
            ))}
          </select>
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label={t('parts.movement.qty')}
            htmlFor="movement-qty"
            error={fieldError(errors, 'qty')}
            required
          >
            <TextInput
              id="movement-qty"
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              value={values.qty}
              onChange={set('qty')}
              error={errors.qty}
            />
          </FormField>
          {isAdjustment && (
            <FormField
              label={t('parts.movement.direction')}
              htmlFor="movement-direction"
              hint={t('parts.movement.directionHint')}
            >
              <select
                id="movement-direction"
                value={values.direction}
                onChange={set('direction')}
                className="min-h-12 w-full rounded-xl border-0 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-brand-600"
              >
                <option value="in">{t('parts.movement.direction.in')}</option>
                <option value="out">{t('parts.movement.direction.out')}</option>
              </select>
            </FormField>
          )}
        </div>

        <FormField
          label={t('parts.movement.reason')}
          htmlFor="movement-reason"
          hint={t('parts.movement.reasonHint')}
          error={fieldError(errors, 'reason')}
        >
          <TextInput
            id="movement-reason"
            value={values.reason}
            onChange={set('reason')}
            error={errors.reason}
            autoComplete="off"
            maxLength={200}
          />
        </FormField>

        <FormField
          label={t('parts.movement.reference')}
          htmlFor="movement-reference"
          hint={t('parts.movement.referenceHint')}
          error={fieldError(errors, 'reference')}
        >
          <TextInput
            id="movement-reference"
            value={values.reference}
            onChange={set('reference')}
            error={errors.reference}
            autoComplete="off"
            maxLength={80}
            className="uppercase"
          />
        </FormField>
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-h-5 text-sm">
          {saveError ? (
            <p role="alert" className="font-medium text-red-700">
              {saveError}
            </p>
          ) : null}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className={`${SECONDARY} flex-1 sm:flex-none`}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className={`${PRIMARY} flex-1 sm:flex-none`}
          >
            {saving ? t('settings.saving') : t('parts.movement.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
