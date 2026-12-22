import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useAuth } from './AuthContext.jsx'
import { useSync } from './SyncContext.jsx'
import { normalizeSettings, settingsRevision } from '../utils/settings.js'
import {
  saveLogoVersion,
  saveSettingsSections,
  watchBusinessSettings,
} from '../services/firebase/settings.js'
import { t } from '../i18n/index.js'

const SettingsContext = createContext(null)

// Central settings context. Listens to settings/business live, so a change saved
// on the laptop shows on the phone without a refresh. Data stays in memory only.
export function SettingsProvider({ children }) {
  const { status, user } = useAuth()
  const { runSave } = useSync()
  const [stored, setStored] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [watchKey, setWatchKey] = useState(0)

  useEffect(() => {
    if (status !== 'allowed') {
      setStored(null)
      setLoading(true)
      setError('')
      return undefined
    }
    setLoading(true)
    setError('')
    const unsubscribe = watchBusinessSettings(
      (data) => {
        setStored(data)
        setLoading(false)
        setError('')
      },
      () => {
        setLoading(false)
        setError(t('settings.loadError'))
      },
    )
    return unsubscribe
  }, [status, watchKey])

  // Retry starts a fresh listener.
  const reload = useCallback(() => setWatchKey((count) => count + 1), [])

  const settings = useMemo(() => normalizeSettings(stored), [stored])
  const revision = useMemo(() => settingsRevision(stored), [stored])

  const saveSections = useCallback(
    async (patch, expectedRevision) => {
      const email = (user && user.email) || ''
      const saved = await runSave(() => saveSettingsSections(patch, email, expectedRevision))
      setStored(saved)
      return saved
    },
    [runSave, user],
  )

  const setLogo = useCallback(
    async (logoDataUrl) => {
      const email = (user && user.email) || ''
      const saved = await runSave(() => saveLogoVersion(logoDataUrl, email))
      setStored(saved)
      return saved
    },
    [runSave, user],
  )

  const value = useMemo(
    () => ({ settings, revision, exists: stored !== null, loading, error, reload, saveSections, setLogo }),
    [settings, revision, stored, loading, error, reload, saveSections, setLogo],
  )

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings() {
  const context = useContext(SettingsContext)
  if (!context) throw new Error('useSettings must be used inside SettingsProvider')
  return context
}
