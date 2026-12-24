import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext.jsx'
import { SyncProvider } from '../contexts/SyncContext.jsx'
import { SettingsProvider } from '../contexts/SettingsContext.jsx'
import { DriveBackupProvider } from '../contexts/DriveBackupContext.jsx'
import FullPageLoader from './FullPageLoader.jsx'
import { t } from '../i18n/index.js'

// Route guard for the signed-in area. Real security is enforced by Firestore rules;
// this only shows the correct screen for each auth state.
export default function ProtectedRoute() {
  const { status, error, retry, signOut } = useAuth()

  if (status === 'setup') return <Navigate to="/setup" replace />
  if (status === 'signedOut') return <Navigate to="/login" replace />
  if (status === 'denied') return <Navigate to="/access-denied" replace />
  if (status === 'loading') return <FullPageLoader label={t('auth.checking')} />

  if (status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 text-center shadow-card ring-1 ring-slate-200">
          <h1 className="text-lg font-semibold text-slate-900">{t('auth.checkFailedTitle')}</h1>
          <p className="mt-2 text-sm text-slate-600">{error || t('auth.checkFailedText')}</p>
          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={retry}
              className="min-h-12 rounded-xl bg-brand-800 px-4 text-sm font-semibold text-white hover:bg-brand-700"
            >
              {t('auth.retry')}
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="min-h-12 rounded-xl px-4 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              {t('auth.signOut')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <SyncProvider>
      <SettingsProvider>
        <DriveBackupProvider>
          <Outlet />
        </DriveBackupProvider>
      </SettingsProvider>
    </SyncProvider>
  )
}
