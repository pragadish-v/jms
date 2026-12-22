import { t } from '../../i18n/index.js'

export function inputClass(hasError = false) {
  return `min-h-12 w-full rounded-xl border-0 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm ring-1 placeholder:text-slate-400 outline-none transition-shadow focus:ring-2 ${
    hasError ? 'ring-red-400 focus:ring-red-500' : 'ring-slate-300 focus:ring-brand-600'
  }`
}

export function FormField({ label, htmlFor, hint, error, required, children }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-800">
        {label}
        {required && (
          <span className="text-red-600" aria-hidden="true">
            {' '}
            *
          </span>
        )}
      </label>
      <div className="mt-1.5">{children}</div>
      {error ? (
        <p className="mt-1 text-xs font-medium text-red-600" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  )
}

export function TextInput({ error, className = '', ...props }) {
  return <input {...props} className={`${inputClass(Boolean(error))} ${className}`} />
}

export function TextArea({ error, className = '', rows = 3, ...props }) {
  return <textarea {...props} rows={rows} className={`${inputClass(Boolean(error))} ${className}`} />
}

export function Toggle({ id, checked, onChange, label, hint, disabled = false }) {
  const labelId = `${id}-label`
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <span id={labelId} className="block text-sm font-medium text-slate-800">
          {label}
        </span>
        {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
          checked ? 'bg-brand-800' : 'bg-slate-300'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  )
}

export function TabIntro({ title, text }) {
  return (
    <div className="mb-5">
      <h2 className="text-lg font-semibold tracking-tight text-slate-900">{title}</h2>
      {text && <p className="mt-1 text-sm text-slate-600">{text}</p>}
    </div>
  )
}

export function SectionTitle({ children }) {
  return <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{children}</h3>
}

export function InfoNote({ children, tone = 'slate' }) {
  const tones = {
    slate: 'bg-slate-50 text-slate-700 ring-slate-200',
    amber: 'bg-amber-50 text-amber-900 ring-amber-200',
    blue: 'bg-brand-50 text-brand-900 ring-brand-100',
  }
  return (
    <div className={`rounded-xl px-4 py-3 text-sm ring-1 ${tones[tone] || tones.slate}`}>
      {children}
    </div>
  )
}

export function SaveBar({ dirty, saving, onSave, onCancel, error, conflict, onReload }) {
  return (
    <div className="mt-6 border-t border-slate-200 pt-4 pb-2">
      {conflict && (
        <div
          role="alert"
          className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200"
        >
          <p className="font-medium">{t('settings.error.conflict')}</p>
          <button
            type="button"
            onClick={() => onReload && onReload()}
            disabled={saving}
            className="mt-2 inline-flex min-h-11 items-center justify-center rounded-xl bg-white px-4 text-sm font-semibold text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100 disabled:opacity-50"
          >
            {t('settings.reloadLatest')}
          </button>
        </div>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-h-5 text-sm">
          {error ? (
            <p role="alert" className="font-medium text-red-700">
              {error}
            </p>
          ) : dirty ? (
            <p className="text-amber-700">{t('settings.unsaved')}</p>
          ) : null}
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => onCancel && onCancel()}
            disabled={!dirty || saving}
            className="inline-flex min-h-12 items-center justify-center rounded-xl px-5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t('settings.cancel')}
          </button>
          <button
            type="button"
            onClick={() => void onSave()}
            disabled={!dirty || saving || conflict}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-6 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? t('settings.saving') : t('settings.save')}
          </button>
        </div>
      </div>
    </div>
  )
}

export function fieldError(errors, key) {
  return errors && errors[key] ? t(errors[key]) : ''
}
