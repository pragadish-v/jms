import useSettingsForm from '../../hooks/useSettingsForm.js'
import { validateLinks } from '../../utils/settings.js'
import { cleanQrUrl } from '../../qr/links.js'
import QrCode from '../qr/QrCode.jsx'
import { FormField, InfoNote, SaveBar, TabIntro, TextInput, fieldError } from './Fields.jsx'
import { t } from '../../i18n/index.js'

export default function ReviewMapsTab() {
  const { draft, setDraft, errors, dirty, saving, saveError, conflict, cancel, reloadLatest, save } = useSettingsForm(
    ['links'],
    (d) => validateLinks(d.links),
    (d) => ({
      links: {
        reviewUrl: String(d.links.reviewUrl ?? '').trim(),
        mapsUrl: String(d.links.mapsUrl ?? '').trim(),
      },
    }),
    'links',
  )
  const l = draft.links
  const set = (key) => (event) => {
    const value = event.target.value
    setDraft((d) => ({ ...d, links: { ...d.links, [key]: value } }))
  }

  const reviewPreview = cleanQrUrl(l.reviewUrl)
  const mapsPreview = cleanQrUrl(l.mapsUrl)

  return (
    <div>
      <TabIntro title={t('settings.tabs.links')} text={t('settings.links.intro')} />

      <div className="space-y-4">
        <FormField
          label={t('settings.links.reviewUrl')}
          htmlFor="links-reviewUrl"
          hint={t('settings.links.reviewUrlHint')}
          error={fieldError(errors, 'reviewUrl')}
        >
          <TextInput
            id="links-reviewUrl"
            type="url"
            value={l.reviewUrl}
            onChange={set('reviewUrl')}
            error={errors.reviewUrl}
            placeholder="https://g.page/r/..."
            autoComplete="off"
            maxLength={500}
          />
        </FormField>

        <FormField
          label={t('settings.links.mapsUrl')}
          htmlFor="links-mapsUrl"
          hint={t('settings.links.mapsUrlHint')}
          error={fieldError(errors, 'mapsUrl')}
        >
          <TextInput
            id="links-mapsUrl"
            type="url"
            value={l.mapsUrl}
            onChange={set('mapsUrl')}
            error={errors.mapsUrl}
            placeholder="https://maps.app.goo.gl/..."
            autoComplete="off"
            maxLength={500}
          />
        </FormField>
      </div>

      <div className="mt-5">
        {reviewPreview || mapsPreview ? (
          <div>
            <p className="text-sm font-medium text-slate-800">{t('settings.links.preview')}</p>
            <div className="mt-2 flex flex-wrap items-start gap-4">
              {reviewPreview && <QrCode value={reviewPreview} label={t('qr.review')} />}
              {mapsPreview && <QrCode value={mapsPreview} label={t('qr.maps')} />}
            </div>
          </div>
        ) : (
          <InfoNote>{t('settings.links.empty')}</InfoNote>
        )}
      </div>

      <SaveBar dirty={dirty} saving={saving} onSave={save} onCancel={cancel} error={saveError} conflict={conflict} onReload={reloadLatest} />
    </div>
  )
}
