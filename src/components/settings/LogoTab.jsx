import { useRef, useState } from 'react'
import { Image as ImageIcon, Trash2, Upload } from 'lucide-react'
import { useSettings } from '../../contexts/SettingsContext.jsx'
import { useToast } from '../../contexts/ToastContext.jsx'
import { dataUrlByteSize, formatKilobytes, LOGO_MAX_BYTES, processLogoFile } from '../../utils/image.js'
import { validateLogoDataUrl } from '../../utils/settings.js'
import { settingsErrorMessage } from '../../hooks/useSettingsForm.js'
import ConfirmDialog from '../ui/ConfirmDialog.jsx'
import { InfoNote, SectionTitle, TabIntro } from './Fields.jsx'
import { t } from '../../i18n/index.js'

function logoErrorMessage(error) {
  const code = error && error.code ? error.code : ''
  if (code === 'logo-type') return t('settings.invalid.logoType')
  if (code === 'logo-too-large' || code === 'logo-compress') return t('settings.invalid.logoTooBig')
  return t('settings.invalid.logoFailed')
}

export default function LogoTab() {
  const { settings, setLogo } = useSettings()
  const { showToast } = useToast()
  const [pending, setPending] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)
  const fileRef = useRef(null)
  const lock = useRef(false)

  const chooseFile = () => {
    setError('')
    if (fileRef.current) {
      fileRef.current.value = ''
      fileRef.current.click()
    }
  }

  const onFileChange = async (event) => {
    const file = event.target.files && event.target.files[0]
    event.target.value = ''
    if (!file) return
    setError('')
    setBusy(true)
    try {
      const result = await processLogoFile(file)
      setPending(result)
    } catch (e) {
      setError(logoErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const savePending = async () => {
    if (lock.current || !pending) return
    if (!validateLogoDataUrl(pending.dataUrl)) {
      setError(t('settings.invalid.logoFailed'))
      return
    }
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await setLogo(pending.dataUrl)
      setPending(null)
      showToast(t('settings.logo.saved'))
    } catch (e) {
      setError(settingsErrorMessage(e))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  const removeLogo = async () => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await setLogo('')
      setPending(null)
      setConfirmRemove(false)
      showToast(t('settings.logo.removed'))
    } catch (e) {
      setError(settingsErrorMessage(e))
      setConfirmRemove(false)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  const currentBytes = dataUrlByteSize(settings.logo)

  return (
    <div>
      <TabIntro title={t('settings.tabs.logo')} text={t('settings.logo.intro')} />

      <div className="space-y-4">
        {pending ? (
          <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
            <p className="text-sm font-semibold text-amber-900">{t('settings.logo.pending')}</p>
            <div className="mt-3 flex flex-col items-center gap-3 sm:flex-row sm:items-end">
              <div className="flex w-full max-w-xs items-center justify-center rounded-xl bg-white p-3 ring-1 ring-amber-200">
                <img
                  src={pending.dataUrl}
                  alt={t('settings.logo.pending')}
                  className="max-h-36 w-auto max-w-full object-contain"
                />
              </div>
              <p className="text-xs text-amber-900">
                {t('settings.logo.size')}: {formatKilobytes(pending.bytes)} ({pending.width} x {pending.height})
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void savePending()}
                disabled={busy}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {busy ? t('settings.saving') : t('settings.logo.saveNew')}
              </button>
              <button
                type="button"
                onClick={() => setPending(null)}
                disabled={busy}
                className="min-h-12 rounded-xl px-5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-white disabled:opacity-50"
              >
                {t('settings.logo.cancel')}
              </button>
            </div>
          </div>
        ) : settings.logo ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-sm font-medium text-slate-800">{t('settings.logo.current')}</p>
            <div className="mt-3 flex justify-center rounded-xl bg-slate-50 p-4">
              <img
                src={settings.logo}
                alt={settings.profile.businessName || t('settings.logo.current')}
                className="max-h-40 w-auto max-w-full object-contain"
              />
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {t('settings.logo.size')}: {formatKilobytes(currentBytes)} ({t('settings.logo.limit', { limit: formatKilobytes(LOGO_MAX_BYTES) })})
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-slate-500 ring-1 ring-slate-200">
              <ImageIcon className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-3 max-w-sm text-sm text-slate-600">{t('settings.logo.none')}</p>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700 ring-1 ring-red-100">
            {error}
          </p>
        )}

        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => void onFileChange(e)}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={chooseFile}
            disabled={busy}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            {busy ? t('settings.logo.processing') : settings.logo ? t('settings.logo.replace') : t('settings.logo.upload')}
          </button>
          {settings.logo && !pending && (
            <button
              type="button"
              onClick={() => setConfirmRemove(true)}
              disabled={busy}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium text-red-700 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t('settings.logo.remove')}
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <SectionTitle>{t('settings.logo.aboutTitle')}</SectionTitle>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-600">
            <li>{t('settings.logo.about1')}</li>
            <li>{t('settings.logo.about2')}</li>
            <li>{t('settings.logo.about3')}</li>
          </ul>
        </div>

        <InfoNote>{t('settings.logo.formatHelp')}</InfoNote>
      </div>

      <ConfirmDialog
        open={confirmRemove}
        title={t('settings.logo.confirmTitle')}
        text={t('settings.logo.confirmText')}
        confirmLabel={t('settings.logo.removeConfirm')}
        busy={busy}
        onConfirm={removeLogo}
        onCancel={() => setConfirmRemove(false)}
      />
    </div>
  )
}
