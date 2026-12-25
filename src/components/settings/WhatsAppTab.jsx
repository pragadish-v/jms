import useSettingsForm from '../../hooks/useSettingsForm.js'
import {
  WHATSAPP_KEYS,
  PLACEHOLDER_KEYS,
  DEFAULT_WHATSAPP,
} from '../../config/businessDefaults.js'
import { fillTemplate, validateWhatsApp } from '../../utils/settings.js'
import {
  FormField,
  InfoNote,
  SaveBar,
  TabIntro,
  TextArea,
  fieldError,
} from './Fields.jsx'
import { t } from '../../i18n/index.js'

const TEMPLATE_FIELDS = [
  { key: 'quotationReady', labelKey: 'settings.whatsapp.quotationReady', hintKey: 'settings.whatsapp.quotationReadyHint' },
  { key: 'vehicleReady', labelKey: 'settings.whatsapp.vehicleReady', hintKey: 'settings.whatsapp.vehicleReadyHint' },
  { key: 'paymentReminder', labelKey: 'settings.whatsapp.paymentReminder', hintKey: 'settings.whatsapp.paymentReminderHint' },
  { key: 'paymentReceipt', labelKey: 'settings.whatsapp.paymentReceipt', hintKey: 'settings.whatsapp.paymentReceiptHint' },
]

export default function WhatsAppTab() {
  const { settings, draft, setDraft, errors, dirty, saving, saveError, conflict, cancel, reloadLatest, save } = useSettingsForm(
    ['whatsapp'],
    (d) => validateWhatsApp(d.whatsapp),
    undefined,
    'whatsapp',
  )
  const templates = draft.whatsapp
  const setTemplate = (key, value) => {
    setDraft((d) => ({ ...d, whatsapp: { ...d.whatsapp, [key]: value } }))
  }

  const resetTemplates = () => {
    setDraft((d) => ({ ...d, whatsapp: { ...DEFAULT_WHATSAPP } }))
  }

  const sampleValues = {
    customer: t('settings.whatsapp.sampleCustomer'),
    vehicle: t('settings.whatsapp.sampleVehicle'),
    amount: 'Rs 2,500.00',
    shop: settings.profile.businessName || t('app.name'),
  }

  return (
    <div>
      <TabIntro title={t('settings.tabs.whatsapp')} text={t('settings.whatsapp.intro')} />

      <div className="mb-5 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <p className="text-sm font-medium text-slate-800">{t('settings.whatsapp.placeholdersTitle')}</p>
        <p className="mt-1 text-xs text-slate-600">{t('settings.whatsapp.placeholdersHelp')}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {PLACEHOLDER_KEYS.map((key) => (
            <code
              key={key}
              className="rounded-lg bg-white px-2 py-1 font-mono text-xs text-slate-700 ring-1 ring-slate-200"
            >
              {`{${key}}`}
            </code>
          ))}
        </div>
      </div>

      <div className="space-y-6">
        {TEMPLATE_FIELDS.map(({ key, labelKey, hintKey }) => {
          const text = templates[key]
          return (
            <div key={key}>
              <FormField
                label={t(labelKey)}
                htmlFor={`whatsapp-${key}`}
                hint={t(hintKey)}
                error={fieldError(errors, key)}
              >
                <TextArea
                  id={`whatsapp-${key}`}
                  value={text}
                  onChange={(event) => setTemplate(key, event.target.value)}
                  error={errors[key]}
                  rows={3}
                  maxLength={500}
                />
              </FormField>
              <div className="mt-2 rounded-xl bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-950 ring-1 ring-emerald-100">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                  {t('settings.whatsapp.preview')}
                </span>
                <span className="mt-0.5 block whitespace-pre-wrap break-words">
                  {fillTemplate(text, sampleValues) || '—'}
                </span>
              </div>
            </div>
          )
        })}
      </div>

      <div className="mt-5">
        <InfoNote tone="amber">{t('settings.whatsapp.noAutoSend')}</InfoNote>
      </div>

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={resetTemplates}
          disabled={!dirty || saving}
          className="inline-flex min-h-10 items-center justify-center rounded-xl px-4 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {t('settings.whatsapp.reset')}
        </button>
      </div>
      <SaveBar dirty={dirty} saving={saving} onSave={save} onCancel={cancel} error={saveError} conflict={conflict} onReload={reloadLatest} />
    </div>
  )
}
