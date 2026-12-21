import { RefreshCw } from 'lucide-react'
import { t } from '../../i18n/index.js'

// Error block with a retry button for one-time page loads.
export default function LoadError({ message, onRetry }) {
  return (
    <div className="mt-4 rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
      <p className="text-sm font-medium text-red-700" role="alert">
        {message}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {t('records.retry')}
        </button>
      )}
    </div>
  )
}
