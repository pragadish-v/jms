import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../contexts/AuthContext.jsx'
import { useToast } from '../contexts/ToastContext.jsx'
import { clearDraft, readDraft, saveDraft } from '../utils/draftStorage.js'
import { t } from '../i18n/index.js'

// Form state with temporary unsaved text kept in sessionStorage only.
// formId names the form (for example "customer-new"). baseline is the saved
// record or the empty form. The draft is removed after a successful save (clear)
// and when nothing is changed.
export default function useFormDraft(formId, baseline) {
  const { user } = useAuth()
  const { showToast } = useToast()
  const email = (user && user.email) || ''

  const [restored] = useState(() => {
    if (!formId || !email) return null
    const saved = readDraft(email, formId)
    if (!saved) return null
    // Restore only fields this form knows about.
    const known = {}
    for (const key of Object.keys(baseline)) {
      if (saved[key] !== undefined) known[key] = saved[key]
    }
    return Object.keys(known).length > 0 ? known : null
  })

  const baselineRef = useRef(baseline)
  const doneRef = useRef(false)
  const restoredFlag = useRef(Boolean(restored))
  const [values, setValues] = useState(() => (restored ? { ...baseline, ...restored } : baseline))

  useEffect(() => {
    if (!restoredFlag.current) return
    restoredFlag.current = false
    showToast(t('settings.draftRecovered'))
  }, [showToast])

  const dirty = JSON.stringify(values) !== JSON.stringify(baselineRef.current)

  useEffect(() => {
    if (!formId || !email || doneRef.current) return
    if (dirty) saveDraft(email, formId, values)
    else clearDraft(email, formId)
  }, [dirty, values, formId, email])

  const clear = useCallback(() => {
    doneRef.current = true
    if (formId && email) clearDraft(email, formId)
  }, [formId, email])

  return { values, setValues, dirty, clear }
}
