import { useState } from 'react'
import { Plus, Search, Trash2 } from 'lucide-react'
import useSettingsForm from '../../hooks/useSettingsForm.js'
import {
  SERVICE_CATEGORIES,
} from '../../config/businessDefaults.js'
import { CATALOG_GROUP_IDS } from '../../config/serviceCatalog.js'
import {
  validateServices,
  validateServiceCatalog,
  validateServicePackages,
} from '../../utils/settings.js'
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

function newCatalogId() {
  return `cat_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function newPackageId() {
  return `pkg_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function normalizeAll(draft) {
  return {
    services: draft.services.map((service) => ({
      id: service.id,
      name: String(service.name ?? '').trim(),
      category: service.category,
      serviceGroup: String(service.serviceGroup ?? '').trim(),
      defaultPrice:
        service.defaultPrice === '' || service.defaultPrice === null || service.defaultPrice === undefined
          ? ''
          : Number(service.defaultPrice),
      taxPercent: Number(service.taxPercent),
      active: Boolean(service.active),
    })),
    serviceCatalog: draft.serviceCatalog.map((entry) => ({
      id: entry.id,
      name: String(entry.name ?? '').trim(),
      group: entry.group,
      category: entry.category,
      aliases: Array.isArray(entry.aliases) ? entry.aliases.map((a) => String(a ?? '').trim()).filter(Boolean) : [],
      defaultPrice:
        entry.defaultPrice === '' || entry.defaultPrice === null || entry.defaultPrice === undefined
          ? ''
          : Number(entry.defaultPrice),
      taxPercent:
        entry.taxPercent === '' || entry.taxPercent === null || entry.taxPercent === undefined
          ? ''
          : Number(entry.taxPercent),
      active: Boolean(entry.active),
    })),
    servicePackages: draft.servicePackages.map((pkg) => ({
      id: pkg.id,
      name: String(pkg.name ?? '').trim(),
      group: pkg.group,
      active: Boolean(pkg.active),
      groups: (Array.isArray(pkg.groups) ? pkg.groups : []).map((group) => ({
        heading: String(group.heading ?? '').trim(),
        lines: (Array.isArray(group.lines) ? group.lines : []).map((line) => ({
          description: String(line.description ?? '').trim(),
          category: line.category,
          qty: Math.max(1, Number.isFinite(Number(line.qty)) ? Number(line.qty) : 1),
          defaultPrice:
            line.defaultPrice === '' || line.defaultPrice === null || line.defaultPrice === undefined
              ? ''
              : Number(line.defaultPrice),
          taxPercent:
            line.taxPercent === '' || line.taxPercent === null || line.taxPercent === undefined
              ? ''
              : Number(line.taxPercent),
        })),
      })),
    })),
  }
}

function validateAll(draft) {
  return {
    ...validateServices(draft.services),
    ...validateServiceCatalog(draft.serviceCatalog),
    ...validateServicePackages(draft.servicePackages),
  }
}

export default function ServicesTab() {
  const { settings, draft, setDraft, errors, dirty, saving, saveError, conflict, cancel, reloadLatest, save } = useSettingsForm(
    ['services', 'serviceCatalog', 'servicePackages'],
    (d) => validateAll(d),
    normalizeAll,
    'services',
  )

  const [removeServiceIndex, setRemoveServiceIndex] = useState(-1)
  const [removeCatalogIndex, setRemoveCatalogIndex] = useState(-1)
  const [removePackageIndex, setRemovePackageIndex] = useState(-1)
  const [catalogSearch, setCatalogSearch] = useState('')
  const [catalogGroup, setCatalogGroup] = useState('all')
  const [catalogVisible, setCatalogVisible] = useState(40)

  const services = draft.services
  const catalog = draft.serviceCatalog
  const packages = draft.servicePackages

  const defaultRate = settings.tax.rates.find((rate) => rate.id === settings.tax.defaultRateId)
  const defaultTaxPercent = defaultRate ? defaultRate.percent : 0

  const rateOptions = (currentPercent) => {
    const options = settings.tax.rates.map((rate) => ({
      percent: Number(rate.percent),
      label: rate.label || `${rate.percent}%`,
    }))
    if (!options.some((rate) => rate.percent === Number(currentPercent))) {
      options.push({ percent: Number(currentPercent), label: `${currentPercent}%` })
    }
    return options
  }

  const updateService = (index, patch) => {
    setDraft((d) => ({ ...d, services: d.services.map((s, i) => (i === index ? { ...s, ...patch } : s)) }))
  }
  const addService = () => {
    setDraft((d) => ({
      ...d,
      services: [
        ...d.services,
        { id: newServiceId(), name: '', category: 'labour', serviceGroup: '', defaultPrice: '', taxPercent: String(defaultTaxPercent), active: true },
      ],
    }))
  }
  const removeService = () => {
    if (removeServiceIndex < 0) return
    setDraft((d) => ({ ...d, services: d.services.filter((_, i) => i !== removeServiceIndex) }))
    setRemoveServiceIndex(-1)
  }

  // Catalogue helpers
  const updateCatalog = (index, patch) => {
    setDraft((d) => ({ ...d, serviceCatalog: d.serviceCatalog.map((e, i) => (i === index ? { ...e, ...patch } : e)) }))
  }
  const addCatalog = () => {
    setDraft((d) => ({
      ...d,
      serviceCatalog: [
        ...d.serviceCatalog,
        { id: newCatalogId(), name: '', group: 'engine', category: 'labour', aliases: [], defaultPrice: '', taxPercent: String(defaultTaxPercent), active: true },
      ],
    }))
  }
  const removeCatalog = () => {
    if (removeCatalogIndex < 0) return
    setDraft((d) => ({ ...d, serviceCatalog: d.serviceCatalog.filter((_, i) => i !== removeCatalogIndex) }))
    setRemoveCatalogIndex(-1)
  }

  const filteredCatalog = catalog.filter((entry) => {
    const search = catalogSearch.trim().toLowerCase()
    const groupOk = catalogGroup === 'all' || entry.group === catalogGroup
    const searchOk = !search || String(entry.name || '').toLowerCase().includes(search) || (Array.isArray(entry.aliases) && entry.aliases.some((a) => String(a).toLowerCase().includes(search)))
    return groupOk && searchOk
  })

  // Package helpers
  const updatePackage = (index, patch) => {
    setDraft((d) => ({ ...d, servicePackages: d.servicePackages.map((p, i) => (i === index ? { ...p, ...patch } : p)) }))
  }
  const updatePackageGroup = (packageIndex, groupIndex, patch) => {
    setDraft((d) => ({
      ...d,
      servicePackages: d.servicePackages.map((p, i) =>
        i === packageIndex
          ? { ...p, groups: p.groups.map((g, gi) => (gi === groupIndex ? { ...g, ...patch } : g)) }
          : p,
      ),
    }))
  }
  const updatePackageLine = (packageIndex, groupIndex, lineIndex, patch) => {
    setDraft((d) => ({
      ...d,
      servicePackages: d.servicePackages.map((p, i) =>
        i === packageIndex
          ? {
              ...p,
              groups: p.groups.map((g, gi) =>
                gi === groupIndex
                  ? { ...g, lines: g.lines.map((l, li) => (li === lineIndex ? { ...l, ...patch } : l)) }
                  : g,
              ),
            }
          : p,
      ),
    }))
  }
  const addPackage = () => {
    setDraft((d) => ({
      ...d,
      servicePackages: [
        ...d.servicePackages,
        {
          id: newPackageId(),
          name: '',
          group: 'engine',
          active: true,
          groups: [{ heading: '', lines: [{ description: '', category: 'labour', qty: 1, defaultPrice: '', taxPercent: String(defaultTaxPercent) }] }],
        },
      ],
    }))
  }
  const addPackageGroup = (packageIndex) => {
    setDraft((d) => ({
      ...d,
      servicePackages: d.servicePackages.map((p, i) =>
        i === packageIndex
          ? { ...p, groups: [...p.groups, { heading: p.name, lines: [{ description: '', category: 'labour', qty: 1, defaultPrice: '', taxPercent: String(defaultTaxPercent) }] }] }
          : p,
      ),
    }))
  }
  const addPackageLine = (packageIndex, groupIndex) => {
    setDraft((d) => ({
      ...d,
      servicePackages: d.servicePackages.map((p, i) =>
        i === packageIndex
          ? {
              ...p,
              groups: p.groups.map((g, gi) =>
                gi === groupIndex
                  ? { ...g, lines: [...g.lines, { description: '', category: 'labour', qty: 1, defaultPrice: '', taxPercent: String(defaultTaxPercent) }] }
                  : g,
              ),
            }
          : p,
      ),
    }))
  }
  const removePackageLine = (packageIndex, groupIndex, lineIndex) => {
    setDraft((d) => ({
      ...d,
      servicePackages: d.servicePackages.map((p, i) =>
        i === packageIndex
          ? {
              ...p,
              groups: p.groups.map((g, gi) =>
                gi === groupIndex ? { ...g, lines: g.lines.filter((_, li) => li !== lineIndex) } : g,
              ),
            }
          : p,
      ),
    }))
  }
  const removePackageGroup = (packageIndex, groupIndex) => {
    setDraft((d) => ({
      ...d,
      servicePackages: d.servicePackages.map((p, i) =>
        i === packageIndex ? { ...p, groups: p.groups.filter((_, gi) => gi !== groupIndex) } : p,
      ),
    }))
  }
  const removePackage = () => {
    if (removePackageIndex < 0) return
    setDraft((d) => ({ ...d, servicePackages: d.servicePackages.filter((_, i) => i !== removePackageIndex) }))
    setRemovePackageIndex(-1)
  }

  return (
    <div className="space-y-8">
      <TabIntro title={t('settings.tabs.services')} text={t('settings.services.intro')} />

      {/* Packages */}
      <section className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{t('settings.services.packagesIntro')}</h3>
        </div>
        {packages.length === 0 ? (
          <InfoNote>{t('settings.services.packagesEmpty')}</InfoNote>
        ) : (
          <div className="space-y-4">
            {packages.map((pkg, packageIndex) => (
              <div key={pkg.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="sm:col-span-2">
                    <FormField label={t('settings.services.packagesName')} htmlFor={`pkg-name-${pkg.id}`} error={fieldError(errors, `packages.${packageIndex}.name`)} required>
                      <TextInput id={`pkg-name-${pkg.id}`} value={pkg.name} onChange={(e) => updatePackage(packageIndex, { name: e.target.value })} error={errors[`packages.${packageIndex}.name`]} maxLength={80} />
                    </FormField>
                  </div>
                  <FormField label={t('settings.services.packagesGroup')} htmlFor={`pkg-group-${pkg.id}`}>
                    <select id={`pkg-group-${pkg.id}`} value={pkg.group} onChange={(e) => updatePackage(packageIndex, { group: e.target.value })} className={inputClass(false)}>
                      {CATALOG_GROUP_IDS.map((g) => (
                        <option key={g} value={g}>{t(`catalog.group.${g}`)}</option>
                      ))}
                    </select>
                  </FormField>
                  <div className="flex items-end justify-end">
                    <Toggle id={`pkg-active-${pkg.id}`} checked={Boolean(pkg.active)} onChange={(v) => updatePackage(packageIndex, { active: v })} label={t('settings.services.active')} />
                  </div>
                </div>

                <div className="mt-4 space-y-4">
                  {pkg.groups.map((group, groupIndex) => (
                    <div key={groupIndex} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-[12rem] flex-1">
                          <FormField label={t('settings.services.packagesHeading')} htmlFor={`pkg-heading-${pkg.id}-${groupIndex}`} error={fieldError(errors, `packages.${packageIndex}.groups.${groupIndex}.heading`)}>
                            <TextInput id={`pkg-heading-${pkg.id}-${groupIndex}`} value={group.heading} onChange={(e) => updatePackageGroup(packageIndex, groupIndex, { heading: e.target.value })} error={errors[`packages.${packageIndex}.groups.${groupIndex}.heading`]} maxLength={80} />
                          </FormField>
                        </div>
                        {pkg.groups.length > 1 && (
                          <button type="button" onClick={() => removePackageGroup(packageIndex, groupIndex)} className="mt-6 flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600" aria-label={t('settings.services.packagesRemove')}>
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      <div className="mt-3 space-y-3">
                        {group.lines.map((line, lineIndex) => (
                          <div key={lineIndex} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-2 2xl:grid-cols-6">
                            <div className="sm:col-span-2">
                              <FormField label={t('settings.services.name')} htmlFor={`pkg-line-desc-${pkg.id}-${groupIndex}-${lineIndex}`} error={fieldError(errors, `packages.${packageIndex}.groups.${groupIndex}.lines.${lineIndex}.description`)}>
                                <TextInput id={`pkg-line-desc-${pkg.id}-${groupIndex}-${lineIndex}`} value={line.description} onChange={(e) => updatePackageLine(packageIndex, groupIndex, lineIndex, { description: e.target.value })} error={errors[`packages.${packageIndex}.groups.${groupIndex}.lines.${lineIndex}.description`]} maxLength={200} />
                              </FormField>
                            </div>
                            <FormField label={t('settings.services.category')} htmlFor={`pkg-line-cat-${pkg.id}-${groupIndex}-${lineIndex}`}>
                              <select id={`pkg-line-cat-${pkg.id}-${groupIndex}-${lineIndex}`} value={line.category} onChange={(e) => updatePackageLine(packageIndex, groupIndex, lineIndex, { category: e.target.value })} className={inputClass(false)}>
                                {SERVICE_CATEGORIES.map((c) => <option key={c} value={c}>{t(`settings.services.categoryValue.${c}`)}</option>)}
                              </select>
                            </FormField>
                            <FormField label={t('settings.services.price')} htmlFor={`pkg-line-price-${pkg.id}-${groupIndex}-${lineIndex}`} error={fieldError(errors, `packages.${packageIndex}.groups.${groupIndex}.lines.${lineIndex}.defaultPrice`)}>
                              <TextInput id={`pkg-line-price-${pkg.id}-${groupIndex}-${lineIndex}`} type="number" inputMode="decimal" min="0" step="0.01" value={line.defaultPrice} onChange={(e) => updatePackageLine(packageIndex, groupIndex, lineIndex, { defaultPrice: e.target.value })} error={errors[`packages.${packageIndex}.groups.${groupIndex}.lines.${lineIndex}.defaultPrice`]} />
                            </FormField>
                            <FormField label={t('settings.services.tax')} htmlFor={`pkg-line-tax-${pkg.id}-${groupIndex}-${lineIndex}`}>
                              <select id={`pkg-line-tax-${pkg.id}-${groupIndex}-${lineIndex}`} value={String(line.taxPercent)} onChange={(e) => updatePackageLine(packageIndex, groupIndex, lineIndex, { taxPercent: e.target.value })} className={inputClass(false)}>
                                {rateOptions(line.taxPercent).map((rate) => <option key={`${rate.percent}-${rate.label}`} value={String(rate.percent)}>{rate.label}</option>)}
                              </select>
                            </FormField>
                            <div className="flex items-end justify-end sm:col-span-2 2xl:col-span-1">
                              <button type="button" onClick={() => removePackageLine(packageIndex, groupIndex, lineIndex)} className="flex h-12 w-12 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600" aria-label={t('settings.services.remove')}>
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      <button type="button" onClick={() => addPackageLine(packageIndex, groupIndex)} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50">
                        <Plus className="h-4 w-4" /> {t('settings.services.packagesAddLine')}
                      </button>
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => addPackageGroup(packageIndex)} className="inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
                    <Plus className="h-4 w-4" /> {t('invoices.form.addGroup')}
                  </button>
                  <button type="button" onClick={() => setRemovePackageIndex(packageIndex)} className="inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50">
                    <Trash2 className="h-4 w-4" /> {t('settings.services.packagesRemove')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

      <button type="button" onClick={addPackage} className="inline-flex min-h-12 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50">
        <Plus className="h-4 w-4" /> {t('settings.services.packagesAdd')}
      </button>
      </section>

      {/* Catalogue */}
      <section className="space-y-3">
        <h3 className="text-base font-semibold text-slate-900">{t('settings.services.catalogIntro')}</h3>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={catalogSearch}
              onChange={(e) => { setCatalogSearch(e.target.value); setCatalogVisible(40) }}
              placeholder={t('invoices.form.catalogSearch')}
              className="min-h-12 w-full rounded-xl border border-slate-300 pl-10 pr-3 text-base"
            />
          </div>
          <select value={catalogGroup} onChange={(e) => { setCatalogGroup(e.target.value); setCatalogVisible(40) }} className="min-h-12 rounded-xl border border-slate-300 px-3 text-base">
            <option value="all">{t('invoices.form.catalogAllGroups')}</option>
            {CATALOG_GROUP_IDS.map((g) => <option key={g} value={g}>{t(`catalog.group.${g}`)}</option>)}
          </select>
        </div>

        {filteredCatalog.length === 0 ? (
          <InfoNote>{t('settings.services.catalogEmpty')}</InfoNote>
        ) : (
          <div className="space-y-2">
            {filteredCatalog.slice(0, catalogVisible).map((entry) => {
              const index = catalog.indexOf(entry)
              return (
                <div key={entry.id} className="rounded-xl border border-slate-200 bg-white p-3">
                  <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-6">
                    <div className="sm:col-span-2">
                      <FormField label={t('settings.services.name')} htmlFor={`cat-name-${entry.id}`} error={fieldError(errors, `catalog.${index}.name`)}>
                        <TextInput id={`cat-name-${entry.id}`} value={entry.name} onChange={(e) => updateCatalog(index, { name: e.target.value })} error={errors[`catalog.${index}.name`]} maxLength={80} />
                      </FormField>
                    </div>
                    <FormField label={t('settings.services.catalogGroup')} htmlFor={`cat-group-${entry.id}`}>
                      <select id={`cat-group-${entry.id}`} value={entry.group} onChange={(e) => updateCatalog(index, { group: e.target.value })} className={inputClass(false)}>
                        {CATALOG_GROUP_IDS.map((g) => <option key={g} value={g}>{t(`catalog.group.${g}`)}</option>)}
                      </select>
                    </FormField>
                    <FormField label={t('settings.services.category')} htmlFor={`cat-cat-${entry.id}`}>
                      <select id={`cat-cat-${entry.id}`} value={entry.category} onChange={(e) => updateCatalog(index, { category: e.target.value })} className={inputClass(false)}>
                        {SERVICE_CATEGORIES.map((c) => <option key={c} value={c}>{t(`settings.services.categoryValue.${c}`)}</option>)}
                      </select>
                    </FormField>
                    <div className="sm:col-span-2 2xl:col-span-1">
                      <FormField label={t('settings.services.price')} htmlFor={`cat-price-${entry.id}`} error={fieldError(errors, `catalog.${index}.defaultPrice`)}>
                        <TextInput id={`cat-price-${entry.id}`} type="number" inputMode="decimal" min="0" step="0.01" value={entry.defaultPrice} onChange={(e) => updateCatalog(index, { defaultPrice: e.target.value })} error={errors[`catalog.${index}.defaultPrice`]} />
                      </FormField>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-end gap-3 border-t border-slate-200 pt-2">
                    <div className="w-24">
                      <FormField label={t('settings.services.tax')} htmlFor={`cat-tax-${entry.id}`}>
                        <select id={`cat-tax-${entry.id}`} value={String(entry.taxPercent)} onChange={(e) => updateCatalog(index, { taxPercent: e.target.value })} className={inputClass(false)}>
                          {rateOptions(entry.taxPercent).map((rate) => <option key={`${rate.percent}-${rate.label}`} value={String(rate.percent)}>{rate.label}</option>)}
                        </select>
                      </FormField>
                    </div>
                    <Toggle id={`cat-active-${entry.id}`} checked={Boolean(entry.active)} onChange={(v) => updateCatalog(index, { active: v })} label={t('settings.services.active')} />
                    <button type="button" onClick={() => setRemoveCatalogIndex(index)} className="flex h-12 w-12 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600" aria-label={t('settings.services.remove')}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )
            })}
            {filteredCatalog.length > catalogVisible && (
              <button type="button" onClick={() => setCatalogVisible((v) => v + 40)} className="inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50">
                {t('settings.services.catalogShowMore')} ({filteredCatalog.length - catalogVisible})
              </button>
            )}
          </div>
        )}

        <button type="button" onClick={addCatalog} className="inline-flex min-h-12 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50">
          <Plus className="h-4 w-4" /> {t('settings.services.catalogAdd')}
        </button>
      </section>

      {/* Saved services */}
      <section className="space-y-3">
        <h3 className="text-base font-semibold text-slate-900">{t('settings.services.savedIntro')}</h3>
        {services.length === 0 ? (
          <InfoNote>{t('settings.services.empty')}</InfoNote>
        ) : (
          <div className="space-y-3">
            {services.map((service, index) => {
              const currentPercent = Number(service.taxPercent)
              const options = rateOptions(service.taxPercent)
              return (
                <div key={service.id} className={`rounded-2xl border p-4 ${service.active ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50'}`}>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="sm:col-span-2 xl:col-span-1">
                      <FormField label={t('settings.services.name')} htmlFor={`service-name-${service.id}`} error={fieldError(errors, `${index}.name`)} required>
                        <TextInput id={`service-name-${service.id}`} value={service.name} onChange={(e) => updateService(index, { name: e.target.value })} error={errors[`${index}.name`]} maxLength={80} />
                      </FormField>
                    </div>
                    <FormField label={t('settings.services.category')} htmlFor={`service-category-${service.id}`}>
                      <select id={`service-category-${service.id}`} value={service.category} onChange={(e) => updateService(index, { category: e.target.value })} className={inputClass(false)}>
                        {SERVICE_CATEGORIES.map((category) => <option key={category} value={category}>{t(`settings.services.categoryValue.${category}`)}</option>)}
                      </select>
                    </FormField>
                    <FormField label={t('settings.services.price')} htmlFor={`service-price-${service.id}`} error={fieldError(errors, `${index}.defaultPrice`)} required>
                      <TextInput id={`service-price-${service.id}`} type="number" inputMode="decimal" min="0" step="0.01" value={service.defaultPrice} onChange={(e) => updateService(index, { defaultPrice: e.target.value })} error={errors[`${index}.defaultPrice`]} />
                    </FormField>
                    <FormField label={t('settings.services.tax')} htmlFor={`service-tax-${service.id}`} error={fieldError(errors, `${index}.taxPercent`)}>
                      <select id={`service-tax-${service.id}`} value={String(service.taxPercent)} onChange={(e) => updateService(index, { taxPercent: e.target.value })} className={inputClass(false)}>
                        {options.map((rate) => <option key={`${rate.percent}-${rate.label}`} value={String(rate.percent)}>{rate.label}</option>)}
                      </select>
                    </FormField>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
                    <Toggle id={`service-active-${service.id}`} checked={Boolean(service.active)} onChange={(value) => updateService(index, { active: value })} label={t('settings.services.active')} hint={t('settings.services.activeHint')} />
                    <div className="flex items-center gap-3">
                      {service.defaultPrice !== '' && Number.isFinite(Number(service.defaultPrice)) && <span className="text-sm text-slate-500">{formatCurrency(Number(service.defaultPrice))}</span>}
                      <button type="button" onClick={() => setRemoveServiceIndex(index)} className="flex h-12 w-12 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600" aria-label={t('settings.services.remove')} title={t('settings.services.remove')}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <button type="button" onClick={addService} className="inline-flex min-h-12 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50">
          <Plus className="h-4 w-4" /> {t('settings.services.add')}
        </button>
      </section>

      <SaveBar dirty={dirty} saving={saving} onSave={save} onCancel={cancel} error={saveError} conflict={conflict} onReload={reloadLatest} />

      <ConfirmDialog open={removeServiceIndex >= 0} title={t('settings.services.confirmRemoveTitle')} text={t('settings.services.confirmRemoveText')} confirmLabel={t('settings.services.removeConfirm')} onConfirm={removeService} onCancel={() => setRemoveServiceIndex(-1)} />
      <ConfirmDialog open={removeCatalogIndex >= 0} title={t('settings.services.confirmRemoveTitle')} text={t('settings.services.confirmRemoveText')} confirmLabel={t('settings.services.removeConfirm')} onConfirm={removeCatalog} onCancel={() => setRemoveCatalogIndex(-1)} />
      <ConfirmDialog open={removePackageIndex >= 0} title={t('settings.services.packagesConfirmRemoveTitle')} text={t('settings.services.packagesConfirmRemoveText')} confirmLabel={t('settings.services.packagesConfirmRemove')} onConfirm={removePackage} onCancel={() => setRemovePackageIndex(-1)} />
    </div>
  )
}
