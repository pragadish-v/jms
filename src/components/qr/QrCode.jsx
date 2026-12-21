import { useEffect, useState } from 'react'
import { makeQrDataUrl } from '../../qr/generate.js'
import { t } from '../../i18n/index.js'

// Shows one QR code (plain black on white) with its label.
// Hidden automatically when there is no value.
export default function QrCode({ value, label, className = '' }) {
  const [src, setSrc] = useState('')

  useEffect(() => {
    let cancelled = false
    setSrc('')
    if (!value) return undefined
    makeQrDataUrl(value, 480)
      .then((url) => {
        if (!cancelled) setSrc(url)
      })
      .catch(() => {
        if (!cancelled) setSrc('')
      })
    return () => {
      cancelled = true
    }
  }, [value])

  if (!value) return null

  return (
    <figure className={`inline-flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 ${className}`}>
      <div className="flex h-40 w-40 items-center justify-center rounded-lg bg-white">
        {src ? (
          <img
            src={src}
            alt={label}
            className="h-40 w-40"
            style={{ imageRendering: 'pixelated' }}
          />
        ) : (
          <span className="text-xs text-slate-400">{t('qr.generating')}</span>
        )}
      </div>
      <figcaption className="text-center text-xs font-semibold text-slate-800">{label}</figcaption>
    </figure>
  )
}
