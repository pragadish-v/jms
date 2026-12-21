// Firebase Web App values come from .env (VITE_FIREBASE_*).
// These values are public identifiers. Security rules and Google sign-in protect the data.
const env = (import.meta && import.meta.env) || {}

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: env.VITE_FIREBASE_APP_ID || '',
}

// storageBucket and messagingSenderId are optional: this app does not use Cloud Storage.
export const requiredFirebaseKeys = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
]

export function getMissingFirebaseKeys(source = env) {
  return requiredFirebaseKeys.filter((key) => !source[key])
}

export const missingFirebaseKeys = getMissingFirebaseKeys()
export const isFirebaseConfigured = missingFirebaseKeys.length === 0
