import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import useSettingsForm from '../../hooks/useSettingsForm.js'
import {
  SERVICE_CATEGORIES,
} from '../../config/businessDefaults.js'
import { validateServices } from '../../utils/settings.js'
import { formatCurrency } from '../../utils/format.js'
import ConfirmDialog from '../ui/ConfirmDialog.jsx'
import {
  FormField,
  InfoNote,
  SaveBar,
  TabIntro,
  TextInput,
  Toggle,
  fieldError,
  inputClass,
} from './Fields.jsx'
import { t } from '../../i18n/index.js'

function newServiceId() {
  return `service_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function normalizeServices(draft) {
  return {
    services: draft.services.map((service) => ({
      id: service.id,
      name: String(service.name ?? '').trim(),
      category: service.category,
      defaultPrice:
        service.defaultPrice === '' || service.defaultPrice === null || service.defaultPrice === undefined
          ? ''
          : Number(service.defaultPrice),
      taxPercent: Number(service.taxPercent),
      active: Boolean(service.active),
    })),
  }
}

export default function ServicesTab() {
  const { settings, draft, setDraft, errors, dirty, saving, saveError, conflict, cancel, reloadLatest, save } = useSettingsForm(
    ['services'],
    (d) => validateServices(d.services),
    normalizeServices,
    'services',
  )
  const [removeIndex, setRemoveIndex] = useState(-1)
  const services = draft.services

  const defaultRate = settings.tax.rates.find((rate) => rate.id === settings.tax.defaultRateId)
  const defaultTaxPercent = defaultRate ? defaultRate.percent : 0

  const updateService = (index, patch) => {
    setDraft((d) => ({
      ...d,
      services: d.services.map((service, i) => (i === index ? { ...service, ...patch } : service)),
    }))
  }

  const addService = () => {
    setDraft((d) => ({
      ...d,
      services: [
        ...d.services,
        {
          id: newServiceId(),
          name: '',
          category: 'labour',
          defaultPrice: '',
          taxPercent: String(defaultTaxPercent),
          active: true,
        },
      ],
    }))
  }

  const removeService = () => {
    if (removeIndex < 0) return
    setDraft((d) => ({ ...d, services: d.services.filter((_, i) => i !== removeIndex) }))
    setRemoveIndex(-1)
  }

  return (
    <div>
      <TabIntro title={t('settings.tabs.services')} text={t('settings.services.intro')} />

      {services.length === 0 ? (
        <InfoNote>{t('settings.services.empty')}</InfoNote>
      ) : (
        <div className="space-y-3">
          {services.map((service, index) => {
            const currentPercent = Number(service.taxPercent)
            const rateOptions = settings.tax.rates.map((rate) => ({
              percent: Number(rate.percent),
              label: rate.label || `${rate.percent}%`,
            }))
            if (!rateOptions.some((rate) => rate.percent === currentPercent)) {
              rateOptions.push({ percent: currentPercent, label: `${service.taxPercent}%` })
            }
            return (
              <div
                key={service.id}
                className={`rounded-2xl border p-4 ${
                  service.active ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="sm:col-span-2 lg:col-span-1">
                    <FormField
                      label={t('settings.services.name')}
                      htmlFor={`service-name-${service.id}`}
                      error={fieldError(errors, `${index}.name`)}
                      required
                    >
                      <TextInput
                        id={`service-name-${service.id}`}
                        value={service.name}
                        onChange={(event) => updateService(index, { name: event.target.value })}
                        error={errors[`${index}.name`]}
                        maxLength={80}
                      />
                    </FormField>
                  </div>
                  <FormField
                    label={t('settings.services.category')}
                    htmlFor={`service-category-${service.id}`}
                  >
                    <select
                      id={`service-category-${service.id}`}
                      value={service.category}
                      onChange={(event) => updateService(index, { category: event.target.value })}
                      className={inputClass(false)}
                    >
                      {SERVICE_CATEGORIES.map((category) => (
                        <option key={category} value={category}>
                          {t(`settings.services.categoryValue.${category}`)}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField
                    label={t('settings.services.price')}
                    htmlFor={`service-price-${service.id}`}
                    error={fieldError(errors, `${index}.defaultPrice`)}
                    required
                  >
                    <TextInput
                      id={`service-price-${service.id}`}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={service.defaultPrice}
                      onChange={(event) => updateService(index, { defaultPrice: event.target.value })}
                      error={errors[`${index}.defaultPrice`]}
                    />
                  </FormField>
                  <FormField
                    label={t('settings.services.tax')}
                    htmlFor={`service-tax-${service.id}`}
                    error={fieldError(errors, `${index}.taxPercent`)}
                  >
                    <select
                      id={`service-tax-${service.id}`}
                      value={String(service.taxPercent)}
                      onChange={(event) => updateService(index, { taxPercent: event.target.value })}
                      className={inputClass(false)}
                    >
                      {rateOptions.map((rate) => (
                        <option key={`${rate.percent}-${rate.label}`} value={String(rate.percent)}>
                          {rate.label}
                        </option>
                      ))}
                    </select>
                  </FormField>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
                  <div className="min-w-[11rem]">
                    <Toggle
                      id={`service-active-${service.id}`}
                      checked={Boolean(service.active)}
                      onChange={(value) => updateService(index, { active: value })}
                      label={t('settings.services.active')}
                      hint={t('settings.services.activeHint')}
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    {service.defaultPrice !== '' && Number.isFinite(Number(service.defaultPrice)) && (
                      <span className="text-sm text-slate-500">
                        {formatCurrency(Number(service.defaultPrice))}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setRemoveIndex(index)}
                      className="flex h-12 w-12 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600"
                      aria-label={t('settings.services.remove')}
                      title={t('settings.services.remove')}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div className="mt-3">
        <button
          type="button"
          onClick={addService}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('settings.services.add')}
        </button>
      </div>

      <SaveBar dirty={dirty} saving={saving} onSave={save} onCancel={cancel} error={saveError} conflict={conflict} onReload={reloadLatest} />

      <ConfirmDialog
        open={removeIndex >= 0}
        title={t('settings.services.confirmRemoveTitle')}
        text={t('settings.services.confirmRemoveText')}
        confirmLabel={t('settings.services.removeConfirm')}
        onConfirm={removeService}
        onCancel={() => setRemoveIndex(-1)}
      />
    </div>
  )
}
