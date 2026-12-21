import { doc, getDoc } from 'firebase/firestore'
import { db } from './firebase.js'

// The allowed list is stored in settings/access as { emails: ["owner@example.com", ...] }.
// Firestore rules enforce the same list on every read and write.
// A non-allowed user gets "permission-denied" from rules and is treated as denied.
export async function checkAllowedEmail(user) {
  if (!user || !user.emailVerified || !user.email) return 'denied'
  try {
    const snap = await getDoc(doc(db, 'settings', 'access'))
    const emails = snap.exists() && Array.isArray(snap.data().emails) ? snap.data().emails : []
    const normalized = emails.map((email) => String(email).trim().toLowerCase())
    return normalized.includes(user.email.toLowerCase()) ? 'allowed' : 'denied'
  } catch (error) {
    if (error && error.code === 'permission-denied') return 'denied'
    throw error
  }
}
