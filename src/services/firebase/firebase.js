import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { firebaseConfig, isFirebaseConfigured } from './config.js'

// Online-only setup:
// - Firestore uses the default in-memory cache. Persistent (IndexedDB) cache is NOT enabled.
// - No business data is stored in localStorage or sessionStorage.
let app = null
let auth = null
let db = null

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig)
  auth = getAuth(app)
  db = getFirestore(app)
}

export { app, auth, db }
