import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import useSettingsForm from '../../hooks/useSettingsForm.js'
import {
  buildSettingsInvoicePreview,
  numberingLocks,
  quotationModeLocked,
  validateNumbering,
  validateTax,
} from '../../utils/settings.js'
import { financialYearLong, financialYearShort, formatCurrency } from '../../utils/format.js'
import { NUMBERING_PREFIX_FIELDS } from '../../config/businessDefaults.js'
import { watchCounters } from '../../services/firebase/settings.js'
import {
  FormField,
  InfoNote,
  SaveBar,
  SectionTitle,
  TabIntro,
  TextArea,
  TextInput,
  Toggle,
  fieldError,
  inputClass,
} from './Fields.jsx'
import { t } from '../../i18n/index.js'

const CA_SENSITIVE_FIELDS = ['rates', 'defaultRateId', 'defaultTreatment', 'cancellationInstructions']

function newRateId() {
  return `rate_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function toNumberOrNaN(value) {
  if (value === '' || value === null || value === undefined) return NaN
  return Number(value)
}

function normalizeDraft(draft) {
  const tax = draft.tax || {}
  const numbering = draft.numbering || {}
  const cleanPrefix = (value) => String(value ?? '').trim().toUpperCase()
  return {
    tax: {
      ...tax,
      rates: (tax.rates || []).map((rate) => ({
        id: rate.id,
        label: String(rate.label ?? '').trim(),
        percent: toNumberOrNaN(rate.percent),
      })),
      hsnGoods: String(tax.hsnGoods ?? '').trim(),
      sacServices: String(tax.sacServices ?? '').trim(),
      caConfirmedOn: String(tax.caConfirmedOn ?? '').trim(),
      caNotes: String(tax.caNotes ?? '').trim(),
      cancellationInstructions: String(tax.cancellationInstructions ?? '').trim(),
    },
    numbering: {
      ...numbering,
      ...Object.fromEntries(
        NUMBERING_PREFIX_FIELDS.map((field) => [field, cleanPrefix(numbering[field])]),
      ),
      nonGstPrefix: cleanPrefix(numbering.nonGstPrefix),
      digits: toNumberOrNaN(numbering.digits),
      invoiceStart: toNumberOrNaN(numbering.invoiceStart),
      estimateStart: toNumberOrNaN(numbering.estimateStart),
      quotationStart: toNumberOrNaN(numbering.quotationStart),
      creditNoteStart: toNumberOrNaN(numbering.creditNoteStart),
      nonGstStart: toNumberOrNaN(numbering.nonGstStart),
      receiptStart: toNumberOrNaN(numbering.receiptStart),
      jobCardStart: toNumberOrNaN(numbering.jobCardStart),
    },
  }
}

function StatusBadge({ pending }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
        pending
          ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-200'
          : 'bg-brand-50 text-brand-900 ring-1 ring-brand-100'
      }`}
    >
      {pending ? t('settings.tax.caPendingBadge') : t('settings.tax.caConfirmedBadge')}
    </span>
  )
}

function PreviewRow({ label, value, strong = false }) {
  return (
    <div className={`flex flex-wrap justify-between gap-x-4 gap-y-0.5 ${strong ? 'pt-1 text-base font-semibold text-slate-900' : 'text-sm text-slate-700'}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}

export default function InvoiceTaxTab() {
  const {
    settings,
    draft,
    setDraft,
    errors,
    dirty,
    saving,
    saveError,
    conflict,
    cancel,
    reloadLatest,
    save,
  } = useSettingsForm(
    ['tax', 'numbering'],
    (d) => ({ ...validateTax(d.tax), ...validateNumbering(d.numbering, d.tax) }),
    normalizeDraft,
    'tax',
  )
  const tax = draft.tax
  const numbering = draft.numbering
  const fy = financialYearShort()
  const fyLong = financialYearLong()
  const fyStart = Number(fyLong.slice(0, 4))

  // Live read of this year's counters. Used only for the lock state and the
  // read-only next-number preview. Preview never writes or consumes a number.
  const [counters, setCounters] = useState({})
  useEffect(() => {
    const unsubscribe = watchCounters(
      {
        invoice: `invoice_${fy}`,
        creditNote: `creditNote_${fy}`,
        nonGst: `nonGstReceipt_${fy}`,
        estimate: `estimate_${fy}`,
        quotation: `quotation_${fy}`,
        receipt: `receipt_${fy}`,
        jobCard: `jobCard_${fy}`,
      },
      (key, data) => setCounters((current) => ({ ...current, [key]: data })),
      () => setCounters({}),
    )
    return unsubscribe
  }, [fy])

  const quotationMode = numbering.quotationMode === 'separate' ? 'separate' : 'shared'
  const locks = numberingLocks(counters, quotationMode)
  const digitsLocked = Object.values(locks).some(Boolean)
  const modeLocked = quotationModeLocked(counters, quotationMode)
  const preview = buildSettingsInvoicePreview({ tax, numbering, fyShort: fy, counters })
  const caPending = tax.caStatus !== 'confirmed'

  const setTax = (patch) => {
    setDraft((d) => {
      const next = { ...d.tax, ...patch }
      const touchesCa = Object.keys(patch).some((key) => CA_SENSITIVE_FIELDS.includes(key))
      // A confirmed value stops being confirmed when its tax or cancellation
      // content changes, so it is marked pending CA review again.
      if (touchesCa && !('caStatus' in patch) && d.tax.caStatus === 'confirmed') {
        next.caStatus = 'pending'
        next.caConfirmedOn = ''
      }
      return { ...d, tax: next }
    })
  }
  const setNumbering = (patch) => setDraft((d) => ({ ...d, numbering: { ...d.numbering, ...patch } }))

  const addRate = () => {
    setTax({ rates: [...(tax.rates || []), { id: newRateId(), label: '', percent: '' }] })
  }

  const updateRate = (id, field, value) => {
    setTax({
      rates: (tax.rates || []).map((rate) => (rate.id === id ? { ...rate, [field]: value } : rate)),
    })
  }

  const removeRate = (id) => {
    if ((tax.rates || []).length <= 1) return
    const rates = tax.rates.filter((rate) => rate.id !== id)
    setTax({
      rates,
      defaultRateId: tax.defaultRateId === id ? rates[0].id : tax.defaultRateId,
    })
  }

  const setCaStatus = (value) => {
    const today = new Date().toISOString().slice(0, 10)
    setTax({
      caStatus: value,
      caConfirmedOn: value === 'confirmed' ? tax.caConfirmedOn || today : tax.caConfirmedOn,
    })
  }

  const roundValue = preview.roundOn
    ? `${preview.roundOff > 0 ? '+' : preview.roundOff < 0 ? '-' : ''}${formatCurrency(Math.abs(preview.roundOff))}`
    : t('settings.tax.roundNotApplied')
  const roundDirection = !preview.roundOn || preview.roundOff === 0
    ? t('settings.tax.roundNoChange')
    : preview.roundOff > 0
      ? t('settings.tax.roundIncreases', { amount: formatCurrency(Math.abs(preview.roundOff)) })
      : t('settings.tax.roundDecreases', { amount: formatCurrency(Math.abs(preview.roundOff)) })

  const defaultRateLabel =
    (tax.rates || []).find((rate) => rate.id === tax.defaultRateId)?.label || ''

  return (
    <div>
      <TabIntro title={t('settings.tabs.tax')} text={t('settings.tax.intro')} />

      <section>
        <div className="flex flex-wrap items-center gap-2">
          <SectionTitle>{t('settings.tax.ratesTitle')}</SectionTitle>
          <StatusBadge pending={caPending} />
        </div>
        <p className="mt-1 text-sm text-slate-600">{t('settings.tax.ratesHint')}</p>

        <div className="mt-3 space-y-2">
          {(tax.rates || []).map((rate) => (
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
              <span
                className="flex h-12 items-center px-1 text-xs font-medium text-slate-500"
                aria-hidden="true"
              >
                {tax.defaultRateId === rate.id ? t('settings.tax.rateDefault') : ''}
              </span>
              <button
                type="button"
                onClick={() => removeRate(rate.id)}
                disabled={(tax.rates || []).length <= 1}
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

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <FormField
            label={t('settings.tax.defaultRate')}
            htmlFor="tax-default-rate"
            hint={t('settings.tax.defaultRateHint')}
            error={fieldError(errors, 'tax.defaultRate')}
          >
            <select
              id="tax-default-rate"
              value={tax.defaultRateId || ''}
              onChange={(event) => setTax({ defaultRateId: event.target.value })}
              className={inputClass(Boolean(errors['tax.defaultRate']))}
            >
              {(tax.rates || []).map((rate) => (
                <option key={rate.id} value={rate.id}>
                  {rate.label || `${rate.percent}%`}
                </option>
              ))}
            </select>
          </FormField>
          <FormField
            label={t('settings.tax.defaultTreatment')}
            htmlFor="tax-default-treatment"
            hint={t('settings.tax.defaultTreatmentHint')}
            error={fieldError(errors, 'tax.defaultTreatment')}
          >
            <select
              id="tax-default-treatment"
              value={tax.defaultTreatment === 'igst' ? 'igst' : 'cgst_sgst'}
              onChange={(event) => setTax({ defaultTreatment: event.target.value })}
              className={inputClass(Boolean(errors['tax.defaultTreatment']))}
            >
              <option value="cgst_sgst">{t('settings.tax.treatment.cgst_sgst')}</option>
              <option value="igst">{t('settings.tax.treatment.igst')}</option>
            </select>
          </FormField>
        </div>
      </section>

      <section className="mt-4 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          <SectionTitle>{t('settings.tax.caTitle')}</SectionTitle>
          <StatusBadge pending={caPending} />
        </div>
        <p className="mt-1 text-sm text-slate-600">{t('settings.tax.caHint')}</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <FormField
            label={t('settings.tax.caStatus')}
            htmlFor="tax-caStatus"
            error={fieldError(errors, 'tax.caStatus')}
          >
            <select
              id="tax-caStatus"
              value={tax.caStatus === 'confirmed' ? 'confirmed' : 'pending'}
              onChange={(event) => setCaStatus(event.target.value)}
              className={inputClass(Boolean(errors['tax.caStatus']))}
            >
              <option value="pending">{t('settings.tax.caStatus.pending')}</option>
              <option value="confirmed">{t('settings.tax.caStatus.confirmed')}</option>
            </select>
          </FormField>
          <FormField
            label={t('settings.tax.caDate')}
            htmlFor="tax-caDate"
            error={fieldError(errors, 'tax.caConfirmedOn')}
          >
            <TextInput
              id="tax-caDate"
              type="date"
              value={tax.caConfirmedOn || ''}
              disabled={tax.caStatus !== 'confirmed'}
              onChange={(event) => setTax({ caConfirmedOn: event.target.value })}
              error={errors['tax.caConfirmedOn']}
              className="disabled:bg-slate-100 disabled:text-slate-500"
            />
          </FormField>
        </div>
        <div className="mt-3">
          <FormField
            label={t('settings.tax.caNotes')}
            htmlFor="tax-caNotes"
            hint={t('settings.tax.caNotesHint')}
            error={fieldError(errors, 'tax.caNotes')}
          >
            <TextArea
              id="tax-caNotes"
              value={tax.caNotes || ''}
              onChange={(event) => setTax({ caNotes: event.target.value })}
              rows={2}
              maxLength={1000}
            />
          </FormField>
        </div>
        <div className="mt-3">
          <InfoNote tone={caPending ? 'amber' : 'blue'}>
            {caPending ? t('settings.tax.caPendingNote') : t('settings.tax.caConfirmedNote')}
          </InfoNote>
        </div>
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
        {fieldError(errors, 'tax.nonGstReceiptEnabled') && (
          <p className="text-xs font-medium text-red-600" role="alert">
            {fieldError(errors, 'tax.nonGstReceiptEnabled')}
          </p>
        )}
        {tax.nonGstReceiptEnabled && tax.caStatus !== 'confirmed' && (
          <InfoNote tone="amber">{t('settings.tax.nonGstNeedsCaNote')}</InfoNote>
        )}
        {tax.nonGstReceiptEnabled && (
          <div className="space-y-3 border-t border-slate-200 pt-3">
            <p className="text-sm text-slate-600">{t('settings.tax.nonGstHelp')}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={t('settings.tax.nonGstPrefix')}
                htmlFor="numbering-nonGstPrefix"
                error={fieldError(errors, 'numbering.nonGstPrefix')}
              >
                <TextInput
                  id="numbering-nonGstPrefix"
                  value={numbering.nonGstPrefix ?? ''}
                  onChange={(event) => setNumbering({ nonGstPrefix: event.target.value })}
                  error={errors['numbering.nonGstPrefix']}
                  maxLength={6}
                  disabled={locks.nonGst}
                  className="uppercase disabled:bg-slate-100 disabled:text-slate-500"
                />
              </FormField>
              <FormField
                label={t('settings.tax.nonGstStart')}
                htmlFor="numbering-nonGstStart"
                error={fieldError(errors, 'numbering.nonGstStart')}
              >
                <TextInput
                  id="numbering-nonGstStart"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  value={numbering.nonGstStart ?? ''}
                  onChange={(event) => setNumbering({ nonGstStart: event.target.value })}
                  error={errors['numbering.nonGstStart']}
                  disabled={locks.nonGst}
                  className="disabled:bg-slate-100 disabled:text-slate-500"
                />
              </FormField>
            </div>
            <InfoNote tone="blue">
              {t('settings.tax.nonGstPreview')}:{' '}
              <span className="font-semibold">{preview.numbers.nonGst}</span>
            </InfoNote>
          </div>
        )}
      </section>

      <section className="mt-6">
        <SectionTitle>{t('settings.tax.numberingTitle')}</SectionTitle>
        <p className="mt-1 text-sm text-slate-600">{t('settings.tax.numberingHint')}</p>

        <div className="mt-3 max-w-md">
          <FormField label={t('settings.tax.financialYear')} htmlFor="numbering-financialYear">
            <input
              id="numbering-financialYear"
              readOnly
              value={t('settings.tax.financialYearValue', {
                fy: fyLong,
                start: fyStart,
                end: fyStart + 1,
              })}
              className={`${inputClass(false)} bg-slate-50 text-slate-700`}
            />
          </FormField>
        </div>

        <div className="mt-4 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <SectionTitle>{t('settings.tax.invoiceSeriesTitle')}</SectionTitle>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FormField
              label={t('settings.tax.prefixInvoice')}
              htmlFor="numbering-invoicePrefix"
              error={fieldError(errors, 'numbering.invoicePrefix')}
            >
              <TextInput
                id="numbering-invoicePrefix"
                value={numbering.invoicePrefix}
                onChange={(event) => setNumbering({ invoicePrefix: event.target.value })}
                error={errors['numbering.invoicePrefix']}
                maxLength={6}
                disabled={locks.invoice}
                className="uppercase disabled:bg-slate-100 disabled:text-slate-500"
              />
            </FormField>
            <FormField
              label={t('settings.tax.digits')}
              htmlFor="numbering-digits"
              hint={t('settings.tax.digitsHint')}
              error={fieldError(errors, 'numbering.digits')}
            >
              <TextInput
                id="numbering-digits"
                type="number"
                inputMode="numeric"
                min="3"
                max="6"
                step="1"
                value={numbering.digits}
                onChange={(event) => setNumbering({ digits: event.target.value })}
                error={errors['numbering.digits']}
                disabled={digitsLocked}
                className="disabled:bg-slate-100 disabled:text-slate-500"
              />
            </FormField>
            <FormField
              label={t('settings.tax.startingInvoice')}
              htmlFor="numbering-invoiceStart"
              hint={t('settings.tax.startingInvoiceHint')}
              error={fieldError(errors, 'numbering.invoiceStart')}
            >
              <TextInput
                id="numbering-invoiceStart"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={numbering.invoiceStart ?? ''}
                onChange={(event) => setNumbering({ invoiceStart: event.target.value })}
                error={errors['numbering.invoiceStart']}
                disabled={locks.invoice}
                className="disabled:bg-slate-100 disabled:text-slate-500"
              />
            </FormField>
            <div className="sm:col-span-2 lg:col-span-3">
              <FormField label={t('settings.tax.nextInvoice')} htmlFor="numbering-nextInvoice">
                <input
                  id="numbering-nextInvoice"
                  readOnly
                  value={preview.numbers.invoice}
                  className={`${inputClass(false)} bg-white font-semibold text-brand-900`}
                />
              </FormField>
            </div>
          </div>
          {tax.gstInvoiceEnabled === false && (
            <p className="mt-2 text-xs text-slate-500">{t('settings.tax.gstInvoiceOffNote')}</p>
          )}
        </div>

        {locks.invoice && (
          <div className="mt-3">
            <InfoNote tone="amber">
              {t('settings.tax.lockedSeries', { count: Number(counters.invoice?.value) || 0 })}
            </InfoNote>
          </div>
        )}
        {locks.creditNote && !locks.invoice && (
          <div className="mt-3">
            <InfoNote tone="amber">
              {t('settings.tax.lockedSeries', { count: Number(counters.creditNote?.value) || 0 })}
            </InfoNote>
          </div>
        )}

        <div className="mt-4 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <SectionTitle>{t('settings.tax.creditNoteSeriesTitle')}</SectionTitle>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <FormField
              label={t('settings.tax.prefixCreditNote')}
              htmlFor="numbering-creditNotePrefix"
              error={fieldError(errors, 'numbering.creditNotePrefix')}
            >
              <TextInput
                id="numbering-creditNotePrefix"
                value={numbering.creditNotePrefix}
                onChange={(event) => setNumbering({ creditNotePrefix: event.target.value })}
                error={errors['numbering.creditNotePrefix']}
                maxLength={6}
                disabled={locks.creditNote}
                className="uppercase disabled:bg-slate-100 disabled:text-slate-500"
              />
            </FormField>
            <FormField
              label={t('settings.tax.startingCreditNote')}
              htmlFor="numbering-creditNoteStart"
              hint={t('settings.tax.startingCreditNoteHint')}
              error={fieldError(errors, 'numbering.creditNoteStart')}
            >
              <TextInput
                id="numbering-creditNoteStart"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={numbering.creditNoteStart ?? ''}
                onChange={(event) => setNumbering({ creditNoteStart: event.target.value })}
                error={errors['numbering.creditNoteStart']}
                disabled={locks.creditNote}
                className="disabled:bg-slate-100 disabled:text-slate-500"
              />
            </FormField>
            <div className="sm:col-span-2">
              <FormField label={t('settings.tax.creditNotePreview')} htmlFor="numbering-creditNotePreview">
                <input
                  id="numbering-creditNotePreview"
                  readOnly
                  value={preview.numbers.creditNote}
                  className={`${inputClass(false)} bg-white font-semibold text-brand-900`}
                />
              </FormField>
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <SectionTitle>{t('settings.tax.estimateSeriesTitle')}</SectionTitle>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2 lg:col-span-3">
              <FormField
                label={t('settings.tax.quotationNumbering')}
                htmlFor="numbering-quotationMode"
                hint={t('settings.tax.quotationModeHint')}
                error={fieldError(errors, 'numbering.quotationMode')}
              >
                <select
                  id="numbering-quotationMode"
                  value={quotationMode}
                  onChange={(event) => setNumbering({ quotationMode: event.target.value })}
                  disabled={modeLocked}
                  className={`${inputClass(Boolean(errors['numbering.quotationMode']))} disabled:bg-slate-100 disabled:text-slate-500`}
                >
                  <option value="shared">{t('settings.tax.quotationMode.shared')}</option>
                  <option value="separate">{t('settings.tax.quotationMode.separate')}</option>
                </select>
              </FormField>
            </div>
            <FormField
              label={t('settings.tax.prefixEstimate')}
              htmlFor="numbering-estimatePrefix"
              error={fieldError(errors, 'numbering.estimatePrefix')}
            >
              <TextInput
                id="numbering-estimatePrefix"
                value={numbering.estimatePrefix}
                onChange={(event) => setNumbering({ estimatePrefix: event.target.value })}
                error={errors['numbering.estimatePrefix']}
                maxLength={6}
                disabled={locks.estimate}
                className="uppercase disabled:bg-slate-100 disabled:text-slate-500"
              />
            </FormField>
            <FormField
              label={t('settings.tax.startingEstimate')}
              htmlFor="numbering-estimateStart"
              hint={t('settings.tax.startingEstimateHint')}
              error={fieldError(errors, 'numbering.estimateStart')}
            >
              <TextInput
                id="numbering-estimateStart"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={numbering.estimateStart ?? ''}
                onChange={(event) => setNumbering({ estimateStart: event.target.value })}
                error={errors['numbering.estimateStart']}
                disabled={locks.estimate}
                className="disabled:bg-slate-100 disabled:text-slate-500"
              />
            </FormField>
            {quotationMode === 'separate' && (
              <>
                <FormField
                  label={t('settings.tax.prefixQuotation')}
                  htmlFor="numbering-quotationPrefix"
                  error={fieldError(errors, 'numbering.quotationPrefix')}
                >
                  <TextInput
                    id="numbering-quotationPrefix"
                    value={numbering.quotationPrefix}
                    onChange={(event) => setNumbering({ quotationPrefix: event.target.value })}
                    error={errors['numbering.quotationPrefix']}
                    maxLength={6}
                    disabled={locks.quotation}
                    className="uppercase disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </FormField>
                <FormField
                  label={t('settings.tax.startingQuotation')}
                  htmlFor="numbering-quotationStart"
                  hint={t('settings.tax.startingQuotationHint')}
                  error={fieldError(errors, 'numbering.quotationStart')}
                >
                  <TextInput
                    id="numbering-quotationStart"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1"
                    value={numbering.quotationStart ?? ''}
                    onChange={(event) => setNumbering({ quotationStart: event.target.value })}
                    error={errors['numbering.quotationStart']}
                    disabled={locks.quotation}
                    className="disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </FormField>
              </>
            )}
            <div className="sm:col-span-2 lg:col-span-3 grid gap-4 sm:grid-cols-2">
              <FormField label={t('settings.tax.estimatePreview')} htmlFor="numbering-estimatePreview">
                <input
                  id="numbering-estimatePreview"
                  readOnly
                  value={preview.numbers.estimate}
                  className={`${inputClass(false)} bg-white font-semibold text-brand-900`}
                />
              </FormField>
              <FormField label={t('settings.tax.quotationPreview')} htmlFor="numbering-quotationPreview">
                <input
                  id="numbering-quotationPreview"
                  readOnly
                  value={preview.numbers.quotation}
                  className={`${inputClass(false)} bg-white font-semibold text-brand-900`}
                />
              </FormField>
            </div>
          </div>
          <div className="mt-3">
            <InfoNote tone="blue">
              {quotationMode === 'separate'
                ? t('settings.tax.quotationModeSeparateNote')
                : t('settings.tax.quotationModeSharedNote')}
            </InfoNote>
          </div>
          {modeLocked && (
            <div className="mt-3">
              <InfoNote tone="amber">{t('settings.tax.quotationModeLocked')}</InfoNote>
            </div>
          )}
          {locks.estimate && (
            <div className="mt-3">
              <InfoNote tone="amber">
                {t('settings.tax.lockedSeries', { count: Number(counters.estimate?.value) || 0 })}
              </InfoNote>
            </div>
          )}
          {quotationMode === 'separate' && locks.quotation && (
            <div className="mt-3">
              <InfoNote tone="amber">
                {t('settings.tax.lockedSeries', { count: Number(counters.quotation?.value) || 0 })}
              </InfoNote>
            </div>
          )}
        </div>

        <div className="mt-4 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <SectionTitle>{t('settings.tax.receiptSeriesTitle')}</SectionTitle>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <FormField
              label={t('settings.tax.prefixReceipt')}
              htmlFor="numbering-receiptPrefix"
              error={fieldError(errors, 'numbering.receiptPrefix')}
            >
              <TextInput
                id="numbering-receiptPrefix"
                value={numbering.receiptPrefix}
                onChange={(event) => setNumbering({ receiptPrefix: event.target.value })}
                error={errors['numbering.receiptPrefix']}
                maxLength={6}
                disabled={locks.receipt}
                className="uppercase disabled:bg-slate-100 disabled:text-slate-500"
              />
            </FormField>
            <FormField
              label={t('settings.tax.startingReceipt')}
              htmlFor="numbering-receiptStart"
              hint={t('settings.tax.startingReceiptHint')}
              error={fieldError(errors, 'numbering.receiptStart')}
            >
              <TextInput
                id="numbering-receiptStart"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={numbering.receiptStart ?? ''}
                onChange={(event) => setNumbering({ receiptStart: event.target.value })}
                error={errors['numbering.receiptStart']}
                disabled={locks.receipt}
                className="disabled:bg-slate-100 disabled:text-slate-500"
              />
            </FormField>
            <div className="sm:col-span-2">
              <FormField label={t('settings.tax.receiptPreview')} htmlFor="numbering-receiptPreview">
                <input
                  id="numbering-receiptPreview"
                  readOnly
                  value={preview.numbers.receipt}
                  className={`${inputClass(false)} bg-white font-semibold text-brand-900`}
                />
              </FormField>
            </div>
          </div>
          {locks.receipt && (
            <div className="mt-3">
              <InfoNote tone="amber">
                {t('settings.tax.lockedSeries', { count: Number(counters.receipt?.value) || 0 })}
              </InfoNote>
            </div>
          )}
        </div>

        <div className="mt-4 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <SectionTitle>{t('settings.tax.jobCardSeriesTitle')}</SectionTitle>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <FormField
              label={t('settings.tax.prefixJobCard')}
              htmlFor="numbering-jobCardPrefix"
              error={fieldError(errors, 'numbering.jobCardPrefix')}
            >
              <TextInput
                id="numbering-jobCardPrefix"
                value={numbering.jobCardPrefix}
                onChange={(event) => setNumbering({ jobCardPrefix: event.target.value })}
                error={errors['numbering.jobCardPrefix']}
                maxLength={6}
                disabled={locks.jobCard}
                className="uppercase disabled:bg-slate-100 disabled:text-slate-500"
              />
            </FormField>
            <FormField
              label={t('settings.tax.startingJobCard')}
              htmlFor="numbering-jobCardStart"
              hint={t('settings.tax.startingJobCardHint')}
              error={fieldError(errors, 'numbering.jobCardStart')}
            >
              <TextInput
                id="numbering-jobCardStart"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={numbering.jobCardStart ?? ''}
                onChange={(event) => setNumbering({ jobCardStart: event.target.value })}
                error={errors['numbering.jobCardStart']}
                disabled={locks.jobCard}
                className="disabled:bg-slate-100 disabled:text-slate-500"
              />
            </FormField>
            <div className="sm:col-span-2">
              <FormField label={t('settings.tax.jobCardPreview')} htmlFor="numbering-jobCardPreview">
                <input
                  id="numbering-jobCardPreview"
                  readOnly
                  value={preview.numbers.jobCard}
                  className={`${inputClass(false)} bg-white font-semibold text-brand-900`}
                />
              </FormField>
            </div>
          </div>
          {locks.jobCard && (
            <div className="mt-3">
              <InfoNote tone="amber">
                {t('settings.tax.lockedSeries', { count: Number(counters.jobCard?.value) || 0 })}
              </InfoNote>
            </div>
          )}
        </div>

        <div className="mt-4">
          <InfoNote tone="blue">
            {t('settings.tax.example')}: <span className="font-semibold">{preview.numbers.invoice}</span>
            {' · '}
            {t('settings.tax.fyNote')}
          </InfoNote>
        </div>
      </section>

      <section className="mt-6 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          <SectionTitle>{t('settings.tax.previewTitle')}</SectionTitle>
          <span className="inline-flex items-center rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">
            {t('settings.previewBadge')}
          </span>
        </div>
        <p className="mt-1 text-sm text-slate-600">{t('settings.tax.previewHint')}</p>
        <dl className="mt-3 space-y-1.5 rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <PreviewRow label={t('settings.tax.previewNumber')} value={preview.numbers.invoice} />
          <PreviewRow label={t('settings.tax.previewEstimate')} value={preview.numbers.estimate} />
          <PreviewRow label={t('settings.tax.previewQuotation')} value={preview.numbers.quotation} />
          <PreviewRow label={t('settings.tax.previewReceipt')} value={preview.numbers.receipt} />
          <PreviewRow label={t('settings.tax.previewJobCard')} value={preview.numbers.jobCard} />
          <PreviewRow label={t('settings.tax.previewCreditNote')} value={preview.numbers.creditNote} />
          {tax.nonGstReceiptEnabled && (
            <PreviewRow label={t('settings.tax.previewNonGst')} value={preview.numbers.nonGst} />
          )}
          <div className="my-2 border-t border-slate-200" />
          <PreviewRow
            label={`${t('settings.tax.previewTaxable')} (${defaultRateLabel || `${preview.ratePercent}%`})`}
            value={formatCurrency(preview.taxable)}
          />
          {preview.gstRows.map((row) => (
            <PreviewRow key={row.kind} label={row.label} value={formatCurrency(row.amount)} />
          ))}
          <PreviewRow label={t('settings.tax.previewBeforeRound')} value={formatCurrency(preview.beforeRound)} />
          <PreviewRow label={t('settings.tax.previewRoundOff')} value={roundValue} />
          <p className="text-xs text-slate-500">{roundDirection}</p>
          <PreviewRow label={t('settings.tax.previewGrandTotal')} value={formatCurrency(preview.grandTotal)} strong />
        </dl>
        <p className="mt-2 text-xs text-slate-500">{t('settings.tax.previewSavedNote')}</p>
      </section>

      <section className="mt-6 border-t border-slate-200 pt-6">
        <div className="flex flex-wrap items-center gap-2">
          <SectionTitle>{t('settings.tax.creditNotesTitle')}</SectionTitle>
          <StatusBadge pending={caPending} />
        </div>
        <div className="mt-3 space-y-4 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <Toggle
            id="tax-showCreditNotes"
            checked={Boolean(tax.showCreditNotesSeparately)}
            onChange={(value) => setTax({ showCreditNotesSeparately: value })}
            label={t('settings.tax.showCreditNotes')}
            hint={t('settings.tax.showCreditNotesHint')}
          />
          <FormField
            label={t('settings.tax.cancellationInstructions')}
            htmlFor="tax-cancellationInstructions"
            hint={t('settings.tax.cancellationInstructionsHint')}
            error={fieldError(errors, 'tax.cancellationInstructions')}
          >
            <TextArea
              id="tax-cancellationInstructions"
              value={tax.cancellationInstructions || ''}
              onChange={(event) => setTax({ cancellationInstructions: event.target.value })}
              error={errors['tax.cancellationInstructions']}
              rows={4}
              maxLength={4000}
            />
          </FormField>
          <InfoNote tone={caPending ? 'amber' : 'blue'}>
            {caPending ? t('settings.tax.caPendingNote') : t('settings.tax.caConfirmedNote')}
          </InfoNote>
        </div>
      </section>

      <SaveBar
        dirty={dirty}
        saving={saving}
        onSave={save}
        onCancel={cancel}
        error={saveError}
        conflict={conflict}
        onReload={reloadLatest}
      />
    </div>
  )
}
