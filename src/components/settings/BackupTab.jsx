import { Database } from 'lucide-react'
import { InfoNote, TabIntro } from './Fields.jsx'
import { t } from '../../i18n/index.js'

// Honest placeholder. Backup and restore is built in Phase 11.
export default function BackupTab() {
  return (
    <div>
      <TabIntro title={t('settings.tabs.backup')} text={t('settings.backup.intro')} />
      <div className="flex items-start gap-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-slate-500 ring-1 ring-slate-200">
          <Database className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm font-medium text-slate-900">{t('settings.backup.phase')}</p>
          <p className="mt-1 text-sm text-slate-600">{t('settings.backup.text')}</p>
        </div>
      </div>
      <div className="mt-4">
        <InfoNote tone="amber">{t('settings.backup.warning')}</InfoNote>
      </div>
    </div>
  )
}
