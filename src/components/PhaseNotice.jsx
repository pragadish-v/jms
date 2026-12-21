import { Wrench } from 'lucide-react'
import { t } from '../i18n/index.js'

// Honest placeholder for screens that are built in a later phase.
// It has no fake data and no non-working buttons.
export default function PhaseNotice({ title, description, phase }) {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
      <div className="mt-6 flex items-start gap-4 rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
          <Wrench className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm text-slate-600">{description}</p>
          <p className="mt-3 text-sm font-medium text-slate-900">
            {t('common.plannedFor')} {phase}. {t('common.notBuiltYet')}
          </p>
        </div>
      </div>
    </div>
  )
}
