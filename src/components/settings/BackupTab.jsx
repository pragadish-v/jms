import { useRef, useState } from 'react'
import { Database, Download, Upload } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { useSync } from '../../contexts/SyncContext.jsx'
import { useToast } from '../../contexts/ToastContext.jsx'
import { exportBackup, restoreBackup } from '../../services/firebase/backup.js'
import {
  EXPORT_COLLECTIONS,
  SKIPPED_RESTORE,
  backupCounts,
  backupFilename,
  backupReminder,
  parseBackupText,
} from '../../utils/backup.js'
import { formatDateTime } from '../../utils/format.js'
import ConfirmDialog from '../ui/ConfirmDialog.jsx'
import { InfoNote, SectionTitle, TabIntro } from './Fields.jsx'
import { t } from '../../i18n/index.js'

const MAX_FILE_BYTES = 50 * 1024 * 1024
const LAST_BACKUP_KEY = 'jms.lastBackupAt'

function readLastBackup() {
  try {
    return window.localStorage.getItem(LAST_BACKUP_KEY) || ''
  } catch {
    return ''
  }
}

function saveLastBackup(value) {
  try {
    window.localStorage.setItem(LAST_BACKUP_KEY, value)
  } catch {
    // Storage can be off. The reminder then shows again next time.
  }
}

function collectionLabel(name) {
  const key = `settings.backup.collection.${name}`
  const text = t(key)
  return text === key ? name : text
}

function backupErrorMessage(error) {
  const code = error && error.code ? String(error.code) : ''
  if (code === 'offline' || code === 'unavailable' || code === 'failed-precondition') {
    return t('settings.backup.error.offline')
  }
  if (code === 'permission-denied') return t('settings.backup.error.permission')
  return t('settings.backup.error.failed')
}

function CountRow({ label, value, tone = 'slate' }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="text-slate-600">{label}</span>
      <span
        className={`font-semibold tabular-nums ${
          tone === 'bad' ? 'text-red-700' : tone === 'good' ? 'text-emerald-700' : 'text-slate-900'
        }`}
      >
        {value}
      </span>
    </div>
  )
}

function DownloadIcon() {
  return <Download className="h-4 w-4" aria-hidden="true" />
}

export default function BackupTab() {
  const { user } = useAuth()
  const { online, runSave } = useSync()
  const { showToast } = useToast()
  const email = (user && user.email) || ''

  const [exporting, setExporting] = useState(false)
  const [exportStep, setExportStep] = useState('')
  const [exportRows, setExportRows] = useState(null)
  const [lastBackupAt, setLastBackupAt] = useState(() => readLastBackup())
  const [error, setError] = useState('')

  const [reading, setReading] = useState(false)
  const [file, setFile] = useState(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [restoreStep, setRestoreStep] = useState('')
  const [result, setResult] = useState(null)

  const lock = useRef(false)
  const fileRef = useRef(null)

  const download = async () => {
    if (lock.current || exporting) return
    if (!online) {
      setError(t('settings.backup.error.offline'))
      return
    }
    lock.current = true
    setExporting(true)
    setError('')
    setExportStep('')
    setResult(null)
    try {
      const backup = await exportBackup(email, {
        onProgress: (done, total) => setExportStep(`${done}/${total}`),
      })
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = backupFilename()
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExportRows(backupCounts(backup))
      const now = new Date().toISOString()
      saveLastBackup(now)
      setLastBackupAt(now)
      showToast(t('settings.backup.downloaded'))
    } catch (e) {
      setError(backupErrorMessage(e))
    } finally {
      lock.current = false
      setExporting(false)
      setExportStep('')
    }
  }

  const chooseFile = () => {
    if (reading || restoring) return
    setError('')
    setResult(null)
    if (fileRef.current) {
      fileRef.current.value = ''
      fileRef.current.click()
    }
  }

  const onFileChange = async (event) => {
    const picked = event.target.files && event.target.files[0]
    event.target.value = ''
    if (!picked) return
    setError('')
    setResult(null)
    setFile(null)
    setReading(true)
    try {
      if (picked.size > MAX_FILE_BYTES) {
        setError(t('settings.backup.error.tooBig'))
        return
      }
      const text = await picked.text()
      const parsed = parseBackupText(text)
      if (!parsed.ok) {
        setError(t(parsed.error))
        return
      }
      const rows = backupCounts(parsed.backup)
      if (rows.length === 0) {
        setError(t('settings.backup.emptyFile'))
        return
      }
      setFile({ name: picked.name, backup: parsed.backup, rows })
    } catch {
      setError(t('settings.backup.error.read'))
    } finally {
      setReading(false)
    }
  }

  const runRestore = async () => {
    if (lock.current || !file) return
    lock.current = true
    setRestoring(true)
    setError('')
    setRestoreStep('')
    try {
      const output = await runSave(() =>
        restoreBackup(file.backup, email, {
          onProgress: (done, total) => setRestoreStep(`${done}/${total}`),
        }),
      )
      setResult(output)
      setFile(null)
      setConfirmOpen(false)
      if (output.failed > 0) {
        setError(t('settings.backup.failedNote'))
      }
      showToast(t('settings.backup.restoreDone'))
    } catch (e) {
      setConfirmOpen(false)
      setError(backupErrorMessage(e))
    } finally {
      lock.current = false
      setRestoring(false)
      setRestoreStep('')
    }
  }

  const resultRows = result ? result.rows.filter((row) => row.total > 0) : []
  const reminder = backupReminder(lastBackupAt)

  return (
    <div>
      <TabIntro title={t('settings.tabs.backup')} text={t('settings.backup.intro')} />

      <div className="space-y-5">
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700 ring-1 ring-red-100">
            {error}
          </p>
        )}

        {reminder === 'never' && (
          <InfoNote tone="amber">{t('settings.backup.reminderNever')}</InfoNote>
        )}
        {reminder === 'due' && (
          <InfoNote tone="amber">
            {t('settings.backup.reminderDue', { date: formatDateTime(lastBackupAt) })}
          </InfoNote>
        )}

        {/* Download */}
        <section className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-slate-600 ring-1 ring-slate-200">
              <Database className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <SectionTitle>{t('settings.backup.downloadTitle')}</SectionTitle>
              <p className="mt-1 text-sm text-slate-600">{t('settings.backup.downloadText')}</p>
            </div>
          </div>

          <div className="mt-4">
            <button
              type="button"
              onClick={() => void download()}
              disabled={exporting}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <DownloadIcon />
              {exporting
                ? `${t('settings.backup.downloading')} ${exportStep}`.trim()
                : t('settings.backup.download')}
            </button>
          </div>

          {exportRows && (
            <div className="mt-4 rounded-xl bg-white p-3 ring-1 ring-slate-200">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t('settings.backup.inThisBackup')}
              </p>
              <div className="mt-1 divide-y divide-slate-100">
                {exportRows.map((row) => (
                  <CountRow
                    key={row.collection}
                    label={collectionLabel(row.collection)}
                    value={row.count}
                  />
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Restore */}
        <section className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <SectionTitle>{t('settings.backup.restoreTitle')}</SectionTitle>
          <p className="mt-1 text-sm text-slate-600">{t('settings.backup.restoreText')}</p>

          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void onFileChange(e)}
            className="hidden"
            aria-hidden="true"
            tabIndex={-1}
          />

          <div className="mt-4">
            <button
              type="button"
              onClick={chooseFile}
              disabled={reading || restoring}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-slate-800 ring-1 ring-slate-300 hover:bg-white disabled:opacity-50"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              {reading ? t('settings.backup.reading') : t('settings.backup.chooseFile')}
            </button>
          </div>

          {file && (
            <div className="mt-4 rounded-xl bg-white p-4 ring-1 ring-slate-200">
              <p className="text-sm font-semibold text-slate-900">{t('settings.backup.previewTitle')}</p>
              <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="text-xs text-slate-500">{t('settings.backup.file')}</dt>
                  <dd className="truncate font-medium text-slate-800">{file.name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">{t('settings.backup.exportedAt')}</dt>
                  <dd className="font-medium text-slate-800">
                    {formatDateTime(file.backup.exportedAt) || '-'}
                  </dd>
                </div>
              </dl>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        {t('settings.backup.collection')}
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        {t('settings.backup.records')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {file.rows.map((row) => (
                      <tr key={row.collection} className="border-b border-slate-100 last:border-0">
                        <td className="py-1.5 pr-3 text-slate-700">{collectionLabel(row.collection)}</td>
                        <td className="py-1.5 text-right font-semibold tabular-nums text-slate-900">
                          {row.count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {file.rows.some((row) => row.collection === 'stockMovements') && (
                <p className="mt-3 text-xs text-slate-600">{t('settings.backup.stockNote')}</p>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  disabled={restoring}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  {restoring
                    ? `${t('settings.backup.restoring')} ${restoreStep}`.trim()
                    : t('settings.backup.restore')}
                </button>
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  disabled={restoring}
                  className="min-h-12 rounded-xl px-5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50"
                >
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Result */}
        {result && (
          <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
            <p className="text-sm font-semibold text-slate-900">{t('settings.backup.resultTitle')}</p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th scope="col" className="py-2 pr-3 font-semibold">
                      {t('settings.backup.collection')}
                    </th>
                    <th scope="col" className="py-2 pl-2 text-right font-semibold">
                      {t('settings.backup.resultAdded')}
                    </th>
                    <th scope="col" className="py-2 pl-2 text-right font-semibold">
                      {t('settings.backup.resultExisted')}
                    </th>
                    <th scope="col" className="py-2 pl-2 text-right font-semibold">
                      {t('settings.backup.resultSkipped')}
                    </th>
                    <th scope="col" className="py-2 pl-2 text-right font-semibold">
                      {t('settings.backup.resultFailed')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {resultRows.map((row) => (
                    <tr key={row.collection} className="border-b border-slate-100 last:border-0">
                      <td className="py-1.5 pr-3 text-slate-700">{collectionLabel(row.collection)}</td>
                      <td className="py-1.5 pl-2 text-right font-semibold tabular-nums text-emerald-700">
                        {row.added}
                      </td>
                      <td className="py-1.5 pl-2 text-right tabular-nums text-slate-700">{row.existed}</td>
                      <td className="py-1.5 pl-2 text-right tabular-nums text-slate-500">{row.skipped}</td>
                      <td
                        className={`py-1.5 pl-2 text-right tabular-nums ${
                          row.failed > 0 ? 'font-semibold text-red-700' : 'text-slate-500'
                        }`}
                      >
                        {row.failed}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 grid gap-1 border-t border-slate-200 pt-2 sm:max-w-xs sm:ml-auto">
              <CountRow label={t('settings.backup.resultAdded')} value={result.added} tone="good" />
              <CountRow label={t('settings.backup.resultExisted')} value={result.existed} />
              <CountRow label={t('settings.backup.resultSkipped')} value={result.skipped} />
              <CountRow
                label={t('settings.backup.resultFailed')}
                value={result.failed}
                tone={result.failed > 0 ? 'bad' : 'slate'}
              />
            </div>
          </section>
        )}

        {/* What is in a backup file and what restore writes back */}
        <section className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <SectionTitle>{t('settings.backup.includedTitle')}</SectionTitle>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {EXPORT_COLLECTIONS.map((name) => (
              <li
                key={name}
                className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200"
              >
                {collectionLabel(name)}
              </li>
            ))}
          </ul>
          <div className="mt-4">
            <SectionTitle>{t('settings.backup.notRestoredTitle')}</SectionTitle>
          </div>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {SKIPPED_RESTORE.map((name) => (
              <li
                key={name}
                className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200"
              >
                {collectionLabel(name)}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-600">{t('settings.backup.notRestoredNote')}</p>
        </section>

        {/* Manual monthly backup and restore test steps */}
        <section className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <SectionTitle>{t('settings.backup.reminderStepsTitle')}</SectionTitle>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-slate-600">
            <li>{t('settings.backup.reminderStep1')}</li>
            <li>{t('settings.backup.reminderStep2')}</li>
            <li>{t('settings.backup.reminderStep3')}</li>
            <li>{t('settings.backup.reminderStep4')}</li>
          </ol>
        </section>

        {/* Safety notes */}
        <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <SectionTitle>{t('settings.backup.rulesTitle')}</SectionTitle>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-600">
            <li>{t('settings.backup.rule1')}</li>
            <li>{t('settings.backup.rule2')}</li>
            <li>{t('settings.backup.rule3')}</li>
            <li>{t('settings.backup.rule4')}</li>
            <li>{t('settings.backup.rule5')}</li>
          </ul>
        </div>

        <InfoNote tone="amber">{t('settings.backup.rule5')}</InfoNote>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={t('settings.backup.confirmTitle')}
        text={t('settings.backup.confirmText')}
        confirmLabel={t('settings.backup.restoreConfirm')}
        busy={restoring}
        onConfirm={runRestore}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  )
}
