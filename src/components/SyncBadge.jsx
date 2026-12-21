import { useSync } from '../contexts/SyncContext.jsx'
import { t } from '../i18n/index.js'

const VIEW = {
  online: {
    labelKey: 'sync.online',
    hintKey: 'sync.hint.online',
    box: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    dot: 'bg-emerald-500',
  },
  saving: {
    labelKey: 'sync.saving',
    hintKey: 'sync.hint.saving',
    box: 'bg-amber-50 text-amber-800 ring-amber-200',
    dot: 'bg-amber-500 animate-pulse',
  },
  offline: {
    labelKey: 'sync.offline',
    hintKey: 'sync.hint.offline',
    box: 'bg-red-50 text-red-800 ring-red-200',
    dot: 'bg-red-600',
  },
}

// Small Online / Saving / Offline badge shown in the app header.
export default function SyncBadge({ className = '' }) {
  const { status } = useSync()
  const view = VIEW[status] || VIEW.online
  return (
    <span
      role="status"
      aria-live="polite"
      title={t(view.hintKey)}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${view.box} ${className}`}
    >
      <span className={`h-2 w-2 rounded-full ${view.dot}`} aria-hidden="true" />
      {t(view.labelKey)}
    </span>
  )
}
