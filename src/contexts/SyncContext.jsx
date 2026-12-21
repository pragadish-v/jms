import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { deriveSyncStatus } from '../utils/sync.js'

const SyncContext = createContext(null)

function browserIsOnline() {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false
}

// Online synchronization status for the signed-in area.
// Online only: there is no offline queue and no offline write. When the device
// is offline, saves are refused with an error so the user knows to reconnect.
export function SyncProvider({ children }) {
  const [online, setOnline] = useState(browserIsOnline)
  const [pending, setPending] = useState(0)

  useEffect(() => {
    const goOnline = () => setOnline(true)
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    // The connection may have changed before the listeners were added.
    setOnline(browserIsOnline())
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  const isOnline = useCallback(() => browserIsOnline(), [])

  // Count one save in progress. The returned function ends it (safe to call twice).
  const beginSave = useCallback(() => {
    let ended = false
    setPending((count) => count + 1)
    return () => {
      if (ended) return
      ended = true
      setPending((count) => Math.max(0, count - 1))
    }
  }, [])

  // Run one online save task and track it in the global Saving badge.
  // Refuses to start when the device is offline. No write is queued.
  const runSave = useCallback(
    async (task) => {
      if (!isOnline()) {
        const error = new Error('Offline')
        error.code = 'offline'
        throw error
      }
      const end = beginSave()
      try {
        return await task()
      } finally {
        end()
      }
    },
    [beginSave, isOnline],
  )

  const status = useMemo(() => deriveSyncStatus(online, pending), [online, pending])

  const value = useMemo(
    () => ({ online, pending, saving: pending > 0, status, isOnline, beginSave, runSave }),
    [online, pending, status, isOnline, beginSave, runSave],
  )

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>
}

export function useSync() {
  const context = useContext(SyncContext)
  if (!context) throw new Error('useSync must be used inside SyncProvider')
  return context
}
