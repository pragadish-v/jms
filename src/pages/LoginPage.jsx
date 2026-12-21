import { Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext.jsx'
import BrandMark from '../components/BrandMark.jsx'
import { t } from '../i18n/index.js'

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.09 3.57-5.16 3.57-8.8z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.93-2.93l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.29 14.27a7.2 7.2 0 0 1 0-4.54v-3.1H1.29a12 12 0 0 0 0 10.74l4-3.1z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44A11.97 11.97 0 0 0 12 0 12 12 0 0 0 1.29 6.63l4 3.1C6.23 6.88 8.88 4.77 12 4.77z" />
    </svg>
  )
}

export default function LoginPage() {
  const { status, error, signingIn, signIn } = useAuth()

  if (status === 'setup') return <Navigate to="/setup" replace />
  if (status === 'allowed') return <Navigate to="/" replace />
  if (status === 'denied') return <Navigate to="/access-denied" replace />

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-card ring-1 ring-slate-200">
        <div className="flex flex-col items-center text-center">
          <BrandMark size="lg" />
          <h1 className="mt-4 text-xl font-semibold tracking-tight text-slate-900">{t('app.name')}</h1>
          <p className="mt-1 text-sm text-slate-500">{t('app.tagline')}</p>
        </div>
        <div className="mt-7">
          <h2 className="text-base font-semibold text-slate-900">{t('auth.loginTitle')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('auth.loginHelp')}</p>
        </div>
        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-100">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={() => void signIn()}
          disabled={signingIn || status === 'loading'}
          className="mt-5 flex min-h-12 w-full items-center justify-center gap-3 rounded-xl bg-white px-4 text-sm font-semibold text-slate-800 ring-1 ring-slate-300 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <GoogleIcon />
          {signingIn || status === 'loading' ? t('auth.signingIn') : t('auth.google')}
        </button>
        <p className="mt-4 text-center text-xs text-slate-500">
          {t('app.tagline')} &middot; Pragadish Web Solutions
        </p>
      </div>
    </div>
  )
}
