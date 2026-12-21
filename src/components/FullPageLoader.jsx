import BrandMark from './BrandMark.jsx'
import { t } from '../i18n/index.js'

export default function FullPageLoader({ label }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 px-6 text-center">
      <BrandMark size="lg" />
      <div className="flex items-center gap-2 text-sm text-slate-600" role="status" aria-live="polite">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-200 border-t-brand-700" aria-hidden="true" />
        <span>{label || t('common.loading')}</span>
      </div>
    </div>
  )
}
