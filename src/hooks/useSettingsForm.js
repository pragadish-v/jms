import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../contexts/AuthContext.jsx'
import { useSettings } from '../contexts/SettingsContext.jsx'
import { useToast } from '../contexts/ToastContext.jsx'
import { clearDraft, readDraft, saveDraft } from '../utils/draftStorage.js'
import { settingsRevision } from '../utils/settings.js'
import { t } from '../i18n/index.js'

export function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

export function settingsErrorMessage(error) {
  const code = error && error.code ? String(error.code) : ''
  if (code === 'settings-conflict') return t('settings.error.conflict')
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
//
// Preview values are computed by the tab from the draft only. Nothing is saved
// until save() succeeds in Firestore. If another device saves first, conflict is
// set and the form stops the stale save until the user reloads the latest copy.
export default function useSettingsForm(sections, validate, normalize, formId) {
  const { settings, revision, saveSections } = useSettings()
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
  const [conflict, setConflict] = useState(false)
  const lock = useRef(false)
  const savingRef = useRef(false)
  savingRef.current = saving

  const draftRef = useRef(draft)
  draftRef.current = draft
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const revisionRef = useRef(revision)
  revisionRef.current = revision
  // The revision this form was loaded from. A save with an older revision is
  // refused by the transaction so it cannot silently overwrite newer settings.
  const baseRevisionRef = useRef(revision)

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
  // follow the cloud copy. Local edits are never overwritten: the form shows a
  // warning and offers to reload the latest settings.
  const prevSettingsRef = useRef(settings)
  useEffect(() => {
    const previous = prevSettingsRef.current
    if (previous === settings) return
    prevSettingsRef.current = settings
    // A change that arrives during this form's own save is the saved copy.
    // Adopt its revision without showing a false conflict warning.
    if (savingRef.current) {
      baseRevisionRef.current = revisionRef.current
      setConflict(false)
      return
    }
    const current = draftRef.current
    const hasEdits = keys.some((key) => JSON.stringify(current[key]) !== JSON.stringify(previous[key]))
    if (hasEdits) {
      setConflict(true)
      return
    }
    setDraft(Object.fromEntries(keys.map((key) => [key, clone(settings[key])])))
    baseRevisionRef.current = revisionRef.current
    setConflict(false)
  }, [keys, settings])

  // Keep only unsaved text in sessionStorage. Remove it when nothing is dirty.
  useEffect(() => {
    if (!formId || !email) return
    if (dirty) saveDraft(email, formId, draft)
    else clearDraft(email, formId)
  }, [dirty, draft, email, formId])

  const discardDraft = useCallback(() => {
    setDraft(Object.fromEntries(keys.map((key) => [key, clone(settingsRef.current[key])])))
    setErrors({})
    setSaveError('')
    setConflict(false)
    baseRevisionRef.current = revisionRef.current
    if (formId && email) clearDraft(email, formId)
  }, [email, formId, keys])

  const save = async () => {
    if (lock.current || !dirty || conflict) return false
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
      const saved = await saveSections(patch, baseRevisionRef.current)
      // Use the saved, normalized values so the form matches the cloud copy.
      setDraft(Object.fromEntries(keys.map((key) => [key, clone(saved[key])])))
      setErrors({})
      setConflict(false)
      baseRevisionRef.current = settingsRevision(saved)
      if (formId && email) clearDraft(email, formId)
      showToast(t('settings.saved'))
      return true
    } catch (error) {
      if (error && error.code === 'settings-conflict') setConflict(true)
      setSaveError(settingsErrorMessage(error))
      return false
    } finally {
      lock.current = false
      setSaving(false)
    }
  }

  return {
    settings,
    draft,
    setDraft: updateDraft,
    errors,
    dirty,
    saving,
    saveError,
    conflict,
    cancel: discardDraft,
    reloadLatest: discardDraft,
    save,
  }
}
