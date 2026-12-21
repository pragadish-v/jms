// Temporary unsaved form text lives in sessionStorage only.
// It is keyed by the signed-in email and the form name.
// It is cleared on save and on sign out. No business record is stored here.
const PREFIX = 'jms:draft:'
const MAX_CHARS = 150 * 1024

function storage() {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage
  } catch {
    // Storage can be blocked by the browser.
  }
  return null
}

function makeKey(email, formId) {
  const who = String(email || '').trim().toLowerCase()
  return `${PREFIX}${who}:${formId}`
}

export function saveDraft(email, formId, value) {
  const store = storage()
  if (!store || !email || !formId) return false
  const key = makeKey(email, formId)
  try {
    const text = JSON.stringify(value)
    if (!text || text.length > MAX_CHARS) {
      store.removeItem(key)
      return false
    }
    store.setItem(key, text)
    return true
  } catch {
    return false
  }
}

export function readDraft(email, formId) {
  const store = storage()
  if (!store || !email || !formId) return null
  try {
    const text = store.getItem(makeKey(email, formId))
    if (!text) return null
    const value = JSON.parse(text)
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

export function clearDraft(email, formId) {
  const store = storage()
  if (!store || !email || !formId) return
  try {
    store.removeItem(makeKey(email, formId))
  } catch {
    // Nothing to do.
  }
}

export function clearDraftsForEmail(email) {
  const store = storage()
  if (!store || !email) return
  const start = `${PREFIX}${String(email).trim().toLowerCase()}:`
  try {
    const keys = []
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index)
      if (key && key.startsWith(start)) keys.push(key)
    }
    for (const key of keys) store.removeItem(key)
  } catch {
    // Nothing to do.
  }
}
