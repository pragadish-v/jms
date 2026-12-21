import useSettingsForm from '../../hooks/useSettingsForm.js'
import {
  DOCUMENT_TYPES,
  QR_KEYS,
  SECTION_KEYS,
} from '../../config/businessDefaults.js'
import { FormField, InfoNote, SaveBar, SectionTitle, TabIntro, TextArea, TextInput, Toggle } from './Fields.jsx'
import { t } from '../../i18n/index.js'

const POLICY_FIELDS = [
  { field: 'footerSlogan', labelKey: 'settings.policies.footerSlogan', rows: 2 },
  { field: 'receiptFooter', labelKey: 'settings.policies.receiptFooter', rows: 2 },
  { field: 'warranty', labelKey: 'settings.policies.warranty', rows: 3 },
  { field: 'returnPolicy', labelKey: 'settings.policies.returnPolicy', rows: 3 },
  { field: 'salesInvoiceTerms', labelKey: 'settings.policies.salesInvoiceTerms', rows: 3 },
  { field: 'estimateFooter', labelKey: 'settings.policies.estimateFooter', rows: 2 },
  { field: 'quotationFooter', labelKey: 'settings.policies.quotationFooter', rows: 2 },
  { field: 'paymentReceiptFooter', labelKey: 'settings.policies.paymentReceiptFooter', rows: 2 },
]

function CheckItem({ checked, onChange, label }) {
  return (
    <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm text-slate-700 hover:bg-slate-50">
      <input
        type="checkbox"
        checked={Boolean(checked)}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 accent-brand-800"
      />
      {label}
    </label>
  )
}

export default function PoliciesTab() {
  const { draft, setDraft, dirty, saving, saveError, save } = useSettingsForm(
    ['policies', 'documents'],
    () => ({}),
    undefined,
    'policies',
  )
  const policies = draft.policies

  const setPolicy = (field, value) => {
    setDraft((d) => ({ ...d, policies: { ...d.policies, [field]: value } }))
  }

  const toggleDocument = (docType, group, key, value) => {
    setDraft((d) => ({
      ...d,
      documents: {
        ...d.documents,
        [docType]: {
          ...d.documents[docType],
          [group]: { ...d.documents[docType][group], [key]: value },
        },
      },
    }))
  }

  return (
    <div>
      <TabIntro title={t('settings.tabs.policies')} text={t('settings.policies.intro')} />

      <section className="space-y-4">
        {POLICY_FIELDS.map(({ field, labelKey, rows }) => (
          <FormField
            key={field}
            label={t(labelKey)}
            htmlFor={`policy-${field}`}
            hint={t('settings.policies.fieldHint')}
          >
            <TextArea
              id={`policy-${field}`}
              value={policies[field]}
              onChange={(event) => setPolicy(field, event.target.value)}
              rows={rows}
              maxLength={1000}
            />
          </FormField>
        ))}
      </section>

      <section className="mt-7 border-t border-slate-200 pt-6">
        <SectionTitle>{t('settings.policies.visibilityTitle')}</SectionTitle>
        <p className="mt-1 text-sm text-slate-600">{t('settings.policies.visibilityHint')}</p>

        <div className="mt-3 space-y-3">
          {DOCUMENT_TYPES.map((docType) => {
            const config = draft.documents[docType]
            return (
              <fieldset key={docType} className="rounded-2xl border border-slate-200 p-3 sm:p-4">
                <legend className="px-1 text-sm font-semibold text-slate-900">
                  {t(`settings.doc.${docType}`)}
                </legend>

                <div className="mt-1 grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {t('settings.policies.qrGroup')}
                    </p>
                    <div className="mt-1 flex flex-wrap">
                      {QR_KEYS.map((key) => (
                        <CheckItem
                          key={key}
                          checked={config.qr[key]}
                          onChange={(value) => toggleDocument(docType, 'qr', key, value)}
                          label={t(`qr.${key}`)}
                        />
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {t('settings.policies.sectionsGroup')}
                    </p>
                    <div className="mt-1 flex flex-wrap">
                      {SECTION_KEYS.map((key) => (
                        <CheckItem
                          key={key}
                          checked={config.sections[key]}
                          onChange={(value) => toggleDocument(docType, 'sections', key, value)}
                          label={t(`settings.section.${key}`)}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </fieldset>
            )
          })}
        </div>

        <div className="mt-4">
          <InfoNote>{t('settings.policies.visibilityNote')}</InfoNote>
        </div>
      </section>

      <section className="mt-7 border-t border-slate-200 pt-6">
        <SectionTitle>{t('settings.policies.estimateOptionsTitle')}</SectionTitle>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <FormField label={t('settings.policies.estimateValidityDays')} htmlFor="policy-estimateValidityDays" hint={t('settings.policies.estimateValidityDaysHint')}>
            <TextInput id="policy-estimateValidityDays" type="number" min="1" max="365" value={policies.estimateValidityDays ?? 7} onChange={(e) => setPolicy('estimateValidityDays', Number(e.target.value) || 7)} />
          </FormField>
          <div className="flex items-center">
            <Toggle id="policy-showCategorySubtotals" checked={Boolean(policies.showCategorySubtotals)} onChange={(v) => setPolicy('showCategorySubtotals', v)} label={t('settings.policies.showCategorySubtotals')} hint={t('settings.policies.showCategorySubtotalsHint')} />
          </div>
        </div>
      </section>

      <SaveBar dirty={dirty} saving={saving} onSave={save} error={saveError} />
    </div>
  )
}
