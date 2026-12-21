import { Navigate } from 'react-router-dom'
import { Database, FileKey, ListChecks } from 'lucide-react'
import { missingFirebaseKeys, isFirebaseConfigured } from '../services/firebase/config.js'
import BrandMark from '../components/BrandMark.jsx'
import { t } from '../i18n/index.js'

export default function SetupPage() {
  if (isFirebaseConfigured) return <Navigate to="/" replace />

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-xl rounded-2xl bg-white p-7 shadow-card ring-1 ring-slate-200">
        <div className="flex items-center gap-3">
          <BrandMark size="md" />
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-900">{t('setup.title')}</h1>
            <p className="text-sm text-slate-500">{t('app.name')}</p>
          </div>
        </div>
        <p className="mt-4 text-sm text-slate-600">{t('setup.text')}</p>

        <div className="mt-4 rounded-xl bg-amber-50 p-4 ring-1 ring-amber-100">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <FileKey className="h-4 w-4" aria-hidden="true" />
            {t('setup.missing')}
          </p>
          <ul className="mt-2 space-y-1 font-mono text-xs text-amber-900">
            {missingFirebaseKeys.map((key) => (
              <li key={key}>{key}</li>
            ))}
          </ul>
        </div>

        <div className="mt-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ListChecks className="h-4 w-4 text-brand-700" aria-hidden="true" />
            Setup steps
          </p>
          <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm text-slate-700">
            {['setup.step1', 'setup.step2', 'setup.step3', 'setup.step4', 'setup.step5', 'setup.step6'].map((key) => (
              <li key={key}>{t(key)}</li>
            ))}
          </ol>
        </div>

        <div className="mt-5 flex items-start gap-3 rounded-xl bg-slate-50 p-4 text-xs text-slate-600 ring-1 ring-slate-200">
          <Database className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <p>
            Settings/access example:{' '}
            <code className="rounded bg-white px-1 py-0.5 font-mono ring-1 ring-slate-200">
              {'{ "emails": ["owner@example.com"] }'}
            </code>
          </p>
        </div>
      </div>
    </div>
  )
}
