import { Navigate } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import BrandMark from '../components/BrandMark.jsx'
import { t } from '../i18n/index.js'

export default function AccessDeniedPage() {
  const { status, user, signOut } = useAuth()

  if (status === 'setup') return <Navigate to="/setup" replace />
  if (status === 'signedOut') return <Navigate to="/login" replace />
  if (status === 'allowed') return <Navigate to="/" replace />
  if (status === 'loading') return <Navigate to="/" replace />

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl bg-white p-7 text-center shadow-card ring-1 ring-slate-200">
        <BrandMark size="lg" />
        <span className="mx-auto mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-3 text-xl font-semibold tracking-tight text-slate-900">{t('auth.accessDeniedTitle')}</h1>
        <p className="mt-2 text-sm text-slate-600">{t('auth.accessDeniedText')}</p>
        {user && user.email && (
          <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 ring-1 ring-slate-200">
            {t('auth.signedInAs')}: {user.email}
          </p>
        )}
        <p className="mt-3 text-sm text-slate-600">{t('auth.accessDeniedHelp')}</p>
        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-6 min-h-12 w-full rounded-xl bg-brand-800 px-4 text-sm font-semibold text-white hover:bg-brand-700"
        >
          {t('auth.signOut')}
        </button>
      </div>
    </div>
  )
}
