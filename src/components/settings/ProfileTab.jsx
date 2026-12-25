import useSettingsForm from '../../hooks/useSettingsForm.js'
import { validateProfile } from '../../utils/settings.js'
import { normalizeMobile } from '../../utils/format.js'
import { gstinStateName } from '../../utils/settings.js'
import { FormField, SaveBar, TabIntro, TextArea, TextInput, Toggle, fieldError } from './Fields.jsx'
import { t } from '../../i18n/index.js'

const clean = (value) => String(value ?? '').trim()

function normalizeProfile(draft) {
  const p = draft.profile
  return {
    profile: {
      ...p,
      businessName: clean(p.businessName),
      legalName: clean(p.legalName),
      tradeName: clean(p.tradeName),
      contactPerson: clean(p.contactPerson),
      designation: clean(p.designation),
      signatoryName: clean(p.signatoryName),
      address: clean(p.address),
      phone: normalizeMobile(p.phone),
      email: clean(p.email),
      gstin: clean(p.gstin).toUpperCase(),
    },
  }
}

export default function ProfileTab() {
  const { draft, setDraft, errors, dirty, saving, saveError, conflict, cancel, reloadLatest, save } = useSettingsForm(
    ['profile'],
    (d) => validateProfile(d.profile),
    normalizeProfile,
    'profile',
  )
  const p = draft.profile
  const set = (key) => (event) => {
    const value = event.target.value
    setDraft((d) => ({ ...d, profile: { ...d.profile, [key]: value } }))
  }

  return (
    <div>
      <TabIntro title={t('settings.tabs.profile')} text={t('settings.profile.intro')} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <FormField
            label={t('settings.profile.businessName')}
            htmlFor="profile-businessName"
            hint={t('settings.profile.businessNameHint')}
            error={fieldError(errors, 'businessName')}
            required
          >
            <TextInput
              id="profile-businessName"
              value={p.businessName}
              onChange={set('businessName')}
              error={errors.businessName}
              autoComplete="organization"
              maxLength={120}
                      />
        </FormField>
        </div>

        <FormField
          label={t('settings.profile.legalName')}
          htmlFor="profile-legalName"
          hint={t('settings.profile.legalNameHint')}
        >
          <TextInput
            id="profile-legalName"
            value={p.legalName}
            onChange={set('legalName')}
            maxLength={120}
          />
        </FormField>

        <FormField
          label={t('settings.profile.tradeName')}
          htmlFor="profile-tradeName"
          hint={t('settings.profile.tradeNameHint')}
        >
          <TextInput
            id="profile-tradeName"
            value={p.tradeName}
            onChange={set('tradeName')}
            maxLength={120}
          />
        </FormField>

        <FormField label={t('settings.profile.contactPerson')} htmlFor="profile-contactPerson">
          <TextInput
            id="profile-contactPerson"
            value={p.contactPerson}
            onChange={set('contactPerson')}
            maxLength={80}
          />
        </FormField>

        <FormField label={t('settings.profile.designation')} htmlFor="profile-designation">
          <TextInput
            id="profile-designation"
            value={p.designation}
            onChange={set('designation')}
            maxLength={80}
          />
        </FormField>

        <FormField label={t('settings.profile.signatoryName')} htmlFor="profile-signatoryName">
          <TextInput
            id="profile-signatoryName"
            value={p.signatoryName || ''}
            onChange={set('signatoryName')}
            maxLength={80}
          />
        </FormField>

        <FormField
          label={t('settings.profile.phone')}
          htmlFor="profile-phone"
          hint={t('settings.profile.phoneHint')}
          error={fieldError(errors, 'phone')}
          required
        >
          <TextInput
            id="profile-phone"
            value={p.phone}
            onChange={set('phone')}
            error={errors.phone}
            inputMode="tel"
            autoComplete="tel"
            maxLength={20}
          />
        </FormField>

        <FormField
          label={t('settings.profile.email')}
          htmlFor="profile-email"
          error={fieldError(errors, 'email')}
        >
          <TextInput
            id="profile-email"
            type="email"
            value={p.email}
            onChange={set('email')}
            error={errors.email}
            autoComplete="email"
            maxLength={120}
          />
        </FormField>

        <FormField
          label={t('settings.profile.gstin')}
          htmlFor="profile-gstin"
          hint={p.gstin && gstinStateName(p.gstin) ? `${t('settings.profile.gstinHint')} State: ${gstinStateName(p.gstin)}` : t('settings.profile.gstinHint')}
          error={fieldError(errors, 'gstin')}
        >
          <TextInput
            id="profile-gstin"
            value={p.gstin}
            onChange={set('gstin')}
            error={errors.gstin}
            maxLength={15}
            className="uppercase"
          />
        </FormField>

        <div className="sm:col-span-2">
          <Toggle
            id="profile-showGstinOnEstimates"
            checked={Boolean(p.showGstinOnEstimates)}
            onChange={(value) => setDraft((d) => ({ ...d, profile: { ...d.profile, showGstinOnEstimates: value } }))}
            label="Show GSTIN on estimates"
            hint="Print the GSTIN box on estimate and quotation PDFs."
          />
        </div>

        <div className="sm:col-span-2">
          <Toggle
            id="profile-showExtraHeaderLine"
            checked={Boolean(p.showExtraHeaderLine)}
            onChange={(value) => setDraft((d) => ({ ...d, profile: { ...d.profile, showExtraHeaderLine: value } }))}
            label="Show extra header line"
            hint='Print an extra line under the contact details in PDF headers, for example "Govt Authorised Car Service Centre".'
          />
        </div>

        {p.showExtraHeaderLine && (
          <div className="sm:col-span-2">
            <FormField label="Extra header line" htmlFor="profile-extraHeaderLine">
              <TextInput
                id="profile-extraHeaderLine"
                value={p.extraHeaderLine || ''}
                onChange={set('extraHeaderLine')}
                maxLength={80}
              />
            </FormField>
          </div>
        )}

        <div className="sm:col-span-2">
          <FormField
            label={t('settings.profile.address')}
            htmlFor="profile-address"
            error={fieldError(errors, 'address')}
            required
          >
            <TextArea
              id="profile-address"
              value={p.address}
              onChange={set('address')}
              error={errors.address}
              rows={3}
              maxLength={400}
            />
          </FormField>
        </div>
      </div>

      <SaveBar dirty={dirty} saving={saving} onSave={save} onCancel={cancel} error={saveError} conflict={conflict} onReload={reloadLatest} />
    </div>
  )
}
