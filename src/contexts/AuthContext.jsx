import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { isFirebaseConfigured } from '../services/firebase/config.js'
import { auth } from '../services/firebase/firebase.js'
import { signInWithGoogle, signOutUser, watchAuth } from '../services/firebase/auth.js'
import { checkAllowedEmail } from '../services/firebase/access.js'
import { clearDraftsForEmail } from '../utils/draftStorage.js'
import { t } from '../i18n/index.js'

const AuthContext = createContext(null)

// status values:
// setup      - Firebase values are missing from .env
// loading    - checking the saved session and the allowed list
// signedOut  - no Google account signed in
// allowed    - signed in with an allowed, verified Google account
// denied     - signed in, but not allowed (Access denied screen)
// error      - could not check access (for example no internet)
export function AuthProvider({ children }) {
  const [status, setStatus] = useState(isFirebaseConfigured ? 'loading' : 'setup')
  const [user, setUser] = useState(null)
  const [error, setError] = useState('')
  const [signingIn, setSigningIn] = useState(false)
  const signInLock = useRef(false)
  const runRef = useRef(0)

  const evaluate = useCallback(async (firebaseUser) => {
    const runId = ++runRef.current
    if (!firebaseUser) {
      setUser(null)
      setStatus('signedOut')
      return
    }
    setUser(firebaseUser)
    setStatus('loading')
    setError('')
    try {
      const result = await checkAllowedEmail(firebaseUser)
      if (runId !== runRef.current) return
      setStatus(result)
    } catch {
      if (runId !== runRef.current) return
      setError(t('auth.failed'))
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    if (!isFirebaseConfigured) return undefined
    const unsubscribe = watchAuth((firebaseUser) => {
      void evaluate(firebaseUser)
    })
    return unsubscribe
  }, [evaluate])

  const signIn = useCallback(async () => {
    if (signInLock.current) return
    signInLock.current = true
    setSigningIn(true)
    setError('')
    try {
      await signInWithGoogle()
      // onAuthStateChanged updates the status after sign-in.
    } catch (e) {
      const code = e && e.code ? e.code : ''
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        // User closed the pop-up. No error message needed.
      } else if (code === 'auth/popup-blocked') {
        setError(t('auth.popupBlocked'))
      } else if (code === 'auth/unauthorized-domain') {
        setError(t('auth.unauthorizedDomain'))
      } else if (code === 'auth/network-request-failed') {
        setError(t('auth.failed'))
      } else {
        setError(t('auth.failed'))
      }
    } finally {
      signInLock.current = false
      setSigningIn(false)
    }
  }, [])

  const signOut = useCallback(async () => {
    setError('')
    const email = user && user.email
    try {
      await signOutUser()
    } catch {
      setError(t('auth.failed'))
    } finally {
      // Remove any temporary unsaved form text for this account.
      if (email) clearDraftsForEmail(email)
    }
  }, [user])

  const retry = useCallback(() => {
    if (auth && auth.currentUser) void evaluate(auth.currentUser)
  }, [evaluate])

  const value = useMemo(
    () => ({ status, user, error, signingIn, signIn, signOut, retry, configured: isFirebaseConfigured }),
    [status, user, error, signingIn, signIn, signOut, retry],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
