import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../contexts/AuthContext.jsx'
import { useSettings } from '../contexts/SettingsContext.jsx'
import { useToast } from '../contexts/ToastContext.jsx'
import { clearDraft, readDraft, saveDraft } from '../utils/draftStorage.js'
import { t } from '../i18n/index.js'

export function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

export function settingsErrorMessage(error) {
  const code = error && error.code ? String(error.code) : ''
  if (code === 'permission-denied') return t('settings.error.permission')
  if (
    code === 'offline' ||
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'failed-precondition'
  ) {
    return t('settings.error.offline')
  }
  return t('settings.error.generic')
}

// Shared form state for one Settings tab.
// sections: array of settings keys shown in this tab (for example ['tax', 'numbering']).
// validate(draft) -> { field: i18nKey } (empty object means valid).
// normalize(draft) -> patch sent to Firestore (optional).
// formId: short name for the sessionStorage draft (optional). Unsaved text is
// restored after a reload and cleared after a successful save.
export default function useSettingsForm(sections, validate, normalize, formId) {
  const { settings, saveSections } = useSettings()
  const { user } = useAuth()
  const { showToast } = useToast()
  const email = (user && user.email) || ''
  const sectionKey = sections.join(',')

  const setupRef = useRef(null)
  if (setupRef.current === null) {
    const keys = sectionKey.split(',')
    const local = formId && email ? readDraft(email, formId) : null
    const restored = Boolean(
      local && keys.every((key) => local[key] !== null && typeof local[key] === 'object'),
    )
    setupRef.current = {
      keys,
      restored,
      draft: restored ? local : Object.fromEntries(keys.map((key) => [key, clone(settings[key])])),
    }
  }
  const keys = setupRef.current.keys

  const [draft, setDraft] = useState(setupRef.current.draft)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const lock = useRef(false)

  // Tell the user once when unsaved text was restored from the browser tab.
  useEffect(() => {
    if (!setupRef.current.restored) return
    setupRef.current.restored = false
    showToast(t('settings.draftRecovered'))
  }, [showToast])

  // A draft change clears the old save error message.
  const updateDraft = useCallback((updater) => {
    setDraft(updater)
    setSaveError('')
  }, [])

  const dirty = keys.some((key) => JSON.stringify(draft[key]) !== JSON.stringify(settings[key]))

  // When another device changes settings and this form has no local edits,
  // follow the cloud copy. Local edits are never overwritten here.
  const prevSettingsRef = useRef(settings)
  useEffect(() => {
    const previous = prevSettingsRef.current
    if (previous === settings) return
    prevSettingsRef.current = settings
    setDraft((current) => {
      const hasEdits = keys.some((key) => JSON.stringify(current[key]) !== JSON.stringify(previous[key]))
      if (hasEdits) return current
      return Object.fromEntries(keys.map((key) => [key, clone(settings[key])]))
    })
  }, [keys, settings])

  // Keep only unsaved text in sessionStorage. Remove it when nothing is dirty.
  useEffect(() => {
    if (!formId || !email) return
    if (dirty) saveDraft(email, formId, draft)
    else clearDraft(email, formId)
  }, [dirty, draft, email, formId])

  const save = async () => {
    if (lock.current || !dirty) return false
    const patch = normalize ? normalize(draft) : draft
    const found = validate ? validate(patch) : {}
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setSaveError(t('settings.fixErrors'))
      return false
    }
    lock.current = true
    setSaving(true)
    setSaveError('')
    try {
      const saved = await saveSections(patch)
      // Use the saved, normalized values so the form matches the cloud copy.
      setDraft(Object.fromEntries(keys.map((key) => [key, clone(saved[key])])))
      setErrors({})
      if (formId && email) clearDraft(email, formId)
      showToast(t('settings.saved'))
      return true
    } catch (error) {
      setSaveError(settingsErrorMessage(error))
      return false
    } finally {
      lock.current = false
      setSaving(false)
    }
  }

  return { settings, draft, setDraft: updateDraft, errors, dirty, saving, saveError, save }
}
