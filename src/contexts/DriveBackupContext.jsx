import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from './AuthContext.jsx'
import { useSync } from './SyncContext.jsx'
import { useToast } from './ToastContext.jsx'
import { exportBackup } from '../services/firebase/backup.js'
import {
  clearDriveToken,
  downloadDriveBackup,
  hasValidDriveToken,
  listDriveBackups,
  requestDriveAccessToken,
  uploadDriveBackup,
} from '../services/googleDrive.js'
import {
  DRIVE_AUTO_INTERVAL_MS,
  addBackupChecksum,
  driveBackupDue,
  driveBackupFilename,
  driveErrorKey,
} from '../utils/driveBackup.js'
import { backupCounts } from '../utils/backup.js'
import { t } from '../i18n/index.js'

const DriveBackupContext = createContext(null)

const LAST_BACKUP_KEY = 'jms.drive.lastBackup'
const AUTO_CHECK_MS = 5 * 60 * 1000

function readLastBackup() {
  try {
    const raw = window.localStorage.getItem(LAST_BACKUP_KEY)
    if (!raw) return null
    const value = JSON.parse(raw)
    return value && typeof value.at === 'string' ? value : null
  } catch {
    return null
  }
}

function saveLastBackup(value) {
  try {
    if (!value) window.localStorage.removeItem(LAST_BACKUP_KEY)
    else window.localStorage.setItem(LAST_BACKUP_KEY, JSON.stringify(value))
  } catch {
    // Storage can be off. The status then lasts for this session only.
  }
}

function isBrowserOnline() {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false
}

// Google Drive backup state. Access tokens stay in memory in googleDrive.js.
// Only the last backup time, file name and record count are kept on this device
// so the status can be shown after a reload.
export function DriveBackupProvider({ children }) {
  const { user } = useAuth()
  const { online } = useSync()
  const { showToast } = useToast()
  const email = (user && user.email) || ''

  const [connected, setConnected] = useState(false)
  const [needsReconnect, setNeedsReconnect] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [backingUp, setBackingUp] = useState(false)
  const [lastBackup, setLastBackup] = useState(() => readLastBackup())
  const [error, setError] = useState('')
  const busy = useRef(false)
  const connectBusy = useRef(false)

  const failText = useCallback((failure) => t(driveErrorKey(failure)), [])

  const runBackup = useCallback(
    async ({ manual = false } = {}) => {
      if (busy.current) return null
      if (!email) {
        const message = t('settings.drive.error.notSignedIn')
        setError(message)
        return null
      }
      if (!online || !isBrowserOnline()) {
        const message = t('settings.drive.error.offline')
        setError(message)
        return null
      }
      if (!hasValidDriveToken()) {
        setConnected(false)
        setNeedsReconnect(true)
        const message = t('settings.drive.error.reconnect')
        setError(message)
        return null
      }
      busy.current = true
      setBackingUp(true)
      setError('')
      try {
        const backup = await exportBackup(email)
        const withChecksum = await addBackupChecksum(backup)
        const text = JSON.stringify(withChecksum, null, 2)
        const name = driveBackupFilename(new Date())
        const uploaded = await uploadDriveBackup(name, text)
        const records = backupCounts(backup).reduce((sum, row) => sum + row.count, 0)
        const info = {
          at: new Date().toISOString(),
          name: (uploaded && uploaded.name) || name,
          size: Number(uploaded && uploaded.size) || text.length,
          records,
          exportedAt: backup.exportedAt,
        }
        saveLastBackup(info)
        setLastBackup(info)
        if (manual) showToast(t('settings.drive.backupDone'))
        return info
      } catch (failure) {
        const code = failure && failure.code ? String(failure.code) : ''
        if (code === 'token-expired' || code === 'not-connected') {
          setConnected(false)
          setNeedsReconnect(true)
        }
        const message = failText(failure)
        setError(message)
        if (manual) showToast(message)
        return null
      } finally {
        busy.current = false
        setBackingUp(false)
      }
    },
    [email, failText, online, showToast],
  )

  const connect = useCallback(async () => {
    if (connectBusy.current) return false
    connectBusy.current = true
    setConnecting(true)
    setError('')
    let isConnected = false
    try {
      const result = await requestDriveAccessToken()
      if (email && result && result.email && result.email.toLowerCase() !== email.toLowerCase()) {
        clearDriveToken()
        setError(t('settings.drive.error.accountMismatch'))
        return false
      }
      setConnected(true)
      setNeedsReconnect(false)
      isConnected = true
    } catch (failure) {
      clearDriveToken()
      setConnected(false)
      setError(failText(failure))
      return false
    } finally {
      setConnecting(false)
      connectBusy.current = false
    }
    if (isConnected) await runBackup({ manual: false })
    return isConnected
  }, [email, failText, runBackup])

  const disconnect = useCallback(() => {
    clearDriveToken()
    setConnected(false)
    setNeedsReconnect(false)
    setError('')
  }, [])

  const backupNow = useCallback(async () => {
    if (!hasValidDriveToken()) {
      setConnected(false)
      setNeedsReconnect(true)
      const message = t('settings.drive.error.reconnect')
      setError(message)
      showToast(message)
      return null
    }
    return runBackup({ manual: true })
  }, [runBackup, showToast])

  const listBackups = useCallback(async () => {
    if (!hasValidDriveToken()) {
      setConnected(false)
      setNeedsReconnect(true)
      setError(t('settings.drive.error.reconnect'))
      return null
    }
    try {
      setError('')
      return await listDriveBackups()
    } catch (failure) {
      const code = failure && failure.code ? String(failure.code) : ''
      if (code === 'token-expired' || code === 'not-connected') {
        setConnected(false)
        setNeedsReconnect(true)
      }
      setError(failText(failure))
      return null
    }
  }, [failText])

  const downloadBackup = useCallback(
    async (fileId) => {
      if (!hasValidDriveToken()) {
        setConnected(false)
        setNeedsReconnect(true)
        setError(t('settings.drive.error.reconnect'))
        return null
      }
      try {
        setError('')
        return await downloadDriveBackup(fileId)
      } catch (failure) {
        const code = failure && failure.code ? String(failure.code) : ''
        if (code === 'token-expired' || code === 'not-connected') {
          setConnected(false)
          setNeedsReconnect(true)
        }
        setError(failText(failure))
        return null
      }
    },
    [failText],
  )

  // While the app is open and connected, run an automatic backup when due
  // (once every 24 hours). This stops when the tab is closed or signed out.
  useEffect(() => {
    if (!connected) return undefined
    const check = () => {
      if (!hasValidDriveToken()) {
        setConnected(false)
        setNeedsReconnect(true)
        return
      }
      if (!online || !isBrowserOnline()) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      if (driveBackupDue(lastBackup && lastBackup.at, new Date(), DRIVE_AUTO_INTERVAL_MS)) {
        void runBackup({ manual: false })
      }
    }
    const timer = window.setInterval(check, AUTO_CHECK_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [connected, lastBackup, online, runBackup])

  // Clear the in-memory token on sign out or when the signed-in area closes.
  useEffect(
    () => () => {
      clearDriveToken()
    },
    [],
  )

  const value = useMemo(
    () => ({
      connected,
      needsReconnect,
      connecting,
      backingUp,
      lastBackup,
      error,
      setError,
      connect,
      disconnect,
      backupNow,
      listBackups,
      downloadBackup,
      errorText: failText,
    }),
    [
      connected,
      needsReconnect,
      connecting,
      backingUp,
      lastBackup,
      error,
      connect,
      disconnect,
      backupNow,
      listBackups,
      downloadBackup,
      failText,
    ],
  )

  return <DriveBackupContext.Provider value={value}>{children}</DriveBackupContext.Provider>
}

export function useDriveBackup() {
  const context = useContext(DriveBackupContext)
  if (!context) throw new Error('useDriveBackup must be used inside DriveBackupProvider')
  return context
}
