import { Plus, Trash2 } from 'lucide-react'
import useSettingsForm from '../../hooks/useSettingsForm.js'
import {
  buildDocumentNumber,
  validateNumbering,
  validateTax,
} from '../../utils/settings.js'
import { financialYearShort } from '../../utils/format.js'
import { NUMBERING_PREFIX_FIELDS } from '../../config/businessDefaults.js'
import {
  FormField,
  InfoNote,
  SaveBar,
  SectionTitle,
  TabIntro,
  TextInput,
  Toggle,
  fieldError,
  inputClass,
} from './Fields.jsx'
import { t } from '../../i18n/index.js'

const PREFIX_LABEL_KEYS = {
  invoicePrefix: 'settings.tax.prefixInvoice',
  estimatePrefix: 'settings.tax.prefixEstimate',
  quotationPrefix: 'settings.tax.prefixQuotation',
  receiptPrefix: 'settings.tax.prefixReceipt',
  jobCardPrefix: 'settings.tax.prefixJobCard',
  creditNotePrefix: 'settings.tax.prefixCreditNote',
}

const PREFIX_FIELDS = NUMBERING_PREFIX_FIELDS.map((field) => ({
  field,
  labelKey: PREFIX_LABEL_KEYS[field],
}))

function newRateId() {
  return `rate_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function normalizeDraft(draft) {
  const tax = draft.tax
  const numbering = draft.numbering
  const cleanPrefix = (value) => String(value ?? '').trim().toUpperCase()
  return {
    tax: {
      ...tax,
      rates: tax.rates.map((rate) => ({
        id: rate.id,
        label: String(rate.label ?? '').trim(),
        percent: rate.percent === '' ? NaN : Number(rate.percent),
      })),
      hsnGoods: String(tax.hsnGoods ?? '').trim(),
      sacServices: String(tax.sacServices ?? '').trim(),
    },
    numbering: {
      ...numbering,
      ...Object.fromEntries(
        NUMBERING_PREFIX_FIELDS.map((field) => [field, cleanPrefix(numbering[field])]),
      ),
      digits: numbering.digits === '' ? NaN : Number(numbering.digits),
    },
  }
}

export default function InvoiceTaxTab() {
  const { draft, setDraft, errors, dirty, saving, saveError, save } = useSettingsForm(
    ['tax', 'numbering'],
    (d) => ({ ...validateTax(d.tax), ...validateNumbering(d.numbering) }),
    normalizeDraft,
    'tax',
  )
  const tax = draft.tax
  const numbering = draft.numbering

  const setTax = (patch) => setDraft((d) => ({ ...d, tax: { ...d.tax, ...patch } }))
  const setNumbering = (patch) => setDraft((d) => ({ ...d, numbering: { ...d.numbering, ...patch } }))

  const addRate = () => {
    setTax({ rates: [...tax.rates, { id: newRateId(), label: '', percent: '' }] })
  }

  const updateRate = (id, field, value) => {
    setTax({
      rates: tax.rates.map((rate) => (rate.id === id ? { ...rate, [field]: value } : rate)),
    })
  }

  const removeRate = (id) => {
    if (tax.rates.length <= 1) return
    const rates = tax.rates.filter((rate) => rate.id !== id)
    setTax({
      rates,
      defaultRateId: tax.defaultRateId === id ? rates[0].id : tax.defaultRateId,
    })
  }

  const digitsForPreview = Number.isInteger(Number(numbering.digits)) ? Number(numbering.digits) : 4
  const previewInvoice = buildDocumentNumber(
    String(numbering.invoicePrefix || '').trim().toUpperCase() || 'INV',
    financialYearShort(new Date()),
    1,
    digitsForPreview,
  )

  return (
    <div>
      <TabIntro title={t('settings.tabs.tax')} text={t('settings.tax.intro')} />

      <section>
        <SectionTitle>{t('settings.tax.ratesTitle')}</SectionTitle>
        <p className="mt-1 text-sm text-slate-600">{t('settings.tax.ratesHint')}</p>

        <div className="mt-3 space-y-2">
          {tax.rates.map((rate) => (
            <div
              key={rate.id}
              className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
            >
              <div className="min-w-[8rem] flex-1">
                <label
                  htmlFor={`rate-label-${rate.id}`}
                  className="block text-xs font-medium text-slate-600"
                >
                  {t('settings.tax.rateLabel')}
                </label>
                <input
                  id={`rate-label-${rate.id}`}
                  value={rate.label}
                  onChange={(event) => updateRate(rate.id, 'label', event.target.value)}
                  className={`${inputClass(false)} mt-1`}
                  maxLength={20}
                />
              </div>
              <div className="w-28">
                <label
                  htmlFor={`rate-percent-${rate.id}`}
                  className="block text-xs font-medium text-slate-600"
                >
                  {t('settings.tax.ratePercent')}
                </label>
                <input
                  id={`rate-percent-${rate.id}`}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100"
                  step="0.01"
                  value={rate.percent}
                  onChange={(event) => updateRate(rate.id, 'percent', event.target.value)}
                  className={`${inputClass(false)} mt-1`}
                />
              </div>
              <label className="flex min-h-12 cursor-pointer items-center gap-2 px-1 text-sm text-slate-700">
                <input
                  type="radio"
                  name="default-gst-rate"
                  checked={tax.defaultRateId === rate.id}
                  onChange={() => setTax({ defaultRateId: rate.id })}
                  className="h-4 w-4 accent-brand-800"
                />
                {t('settings.tax.rateDefault')}
              </label>
              <button
                type="button"
                onClick={() => removeRate(rate.id)}
                disabled={tax.rates.length <= 1}
                className="flex h-12 w-12 items-center justify-center rounded-xl text-slate-500 hover:bg-white hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label={t('settings.tax.removeRate')}
                title={t('settings.tax.removeRate')}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={addRate}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('settings.tax.addRate')}
          </button>
        </div>
        {fieldError(errors, 'tax.rates') && (
          <p className="mt-2 text-xs font-medium text-red-600" role="alert">
            {fieldError(errors, 'tax.rates')}
          </p>
        )}
        {fieldError(errors, 'tax.defaultRate') && (
          <p className="mt-2 text-xs font-medium text-red-600" role="alert">
            {fieldError(errors, 'tax.defaultRate')}
          </p>
        )}
      </section>

      <section className="mt-6">
        <SectionTitle>{t('settings.tax.codesTitle')}</SectionTitle>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <FormField
            label={t('settings.tax.hsnGoods')}
            htmlFor="tax-hsnGoods"
            hint={t('settings.tax.hsnGoodsHint')}
            error={fieldError(errors, 'tax.hsnGoods')}
          >
            <TextInput
              id="tax-hsnGoods"
              value={tax.hsnGoods}
              onChange={(event) => setTax({ hsnGoods: event.target.value })}
              error={errors['tax.hsnGoods']}
              inputMode="numeric"
              maxLength={8}
            />
          </FormField>
          <FormField
            label={t('settings.tax.sacServices')}
            htmlFor="tax-sacServices"
            hint={t('settings.tax.sacServicesHint')}
            error={fieldError(errors, 'tax.sacServices')}
          >
            <TextInput
              id="tax-sacServices"
              value={tax.sacServices}
              onChange={(event) => setTax({ sacServices: event.target.value })}
              error={errors['tax.sacServices']}
              inputMode="numeric"
              maxLength={6}
            />
          </FormField>
        </div>
        <p className="mt-2 text-xs text-slate-500">{t('settings.tax.caNote')}</p>
      </section>

      <section className="mt-6 space-y-4 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <SectionTitle>{t('settings.tax.optionsTitle')}</SectionTitle>
        <Toggle
          id="tax-roundOff"
          checked={Boolean(tax.roundOff)}
          onChange={(value) => setTax({ roundOff: value })}
          label={t('settings.tax.roundOff')}
          hint={t('settings.tax.roundOffHint')}
        />
        <Toggle
          id="tax-gstInvoice"
          checked={Boolean(tax.gstInvoiceEnabled)}
          onChange={(value) => setTax({ gstInvoiceEnabled: value })}
          label={t('settings.tax.gstInvoice')}
        />
        <Toggle
          id="tax-nonGst"
          checked={Boolean(tax.nonGstReceiptEnabled)}
          onChange={(value) => setTax({ nonGstReceiptEnabled: value })}
          label={t('settings.tax.nonGstReceipt')}
          hint={t('settings.tax.nonGstWarning')}
        />
      </section>

      <section className="mt-6">
        <SectionTitle>{t('settings.tax.numberingTitle')}</SectionTitle>
        <p className="mt-1 text-sm text-slate-600">{t('settings.tax.numberingHint')}</p>

        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PREFIX_FIELDS.map(({ field, labelKey }) => (
            <FormField
              key={field}
              label={t(labelKey)}
              htmlFor={`numbering-${field}`}
              error={fieldError(errors, `numbering.${field}`)}
            >
              <TextInput
                id={`numbering-${field}`}
                value={numbering[field]}
                onChange={(event) => setNumbering({ [field]: event.target.value })}
                error={errors[`numbering.${field}`]}
                maxLength={6}
                className="uppercase"
              />
            </FormField>
          ))}
          <FormField
            label={t('settings.tax.digits')}
            htmlFor="numbering-digits"
            hint={t('settings.tax.digitsHint')}
            error={fieldError(errors, 'numbering.digits')}
          >
            <TextInput
              id="numbering-digits"
              type="number"
              min="3"
              max="6"
              step="1"
              value={numbering.digits}
              onChange={(event) => setNumbering({ digits: event.target.value })}
              error={errors['numbering.digits']}
            />
          </FormField>
        </div>

        <div className="mt-4">
          <InfoNote tone="blue">
            {t('settings.tax.example')}: <span className="font-semibold">{previewInvoice}</span>
            {' · '}
            {t('settings.tax.fyNote')}
          </InfoNote>
        </div>
      </section>

      <SaveBar dirty={dirty} saving={saving} onSave={save} error={saveError} />
    </div>
  )
}
