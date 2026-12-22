import useSettingsForm from '../../hooks/useSettingsForm.js'
import { validatePayment } from '../../utils/settings.js'
import { buildUpiUri } from '../../qr/links.js'
import QrCode from '../qr/QrCode.jsx'
import { FormField, InfoNote, SaveBar, TabIntro, TextInput, fieldError } from './Fields.jsx'
import { t } from '../../i18n/index.js'

export default function PaymentUpiTab() {
  const { draft, setDraft, errors, dirty, saving, saveError, conflict, cancel, reloadLatest, save } = useSettingsForm(
    ['payment'],
    (d) => validatePayment(d.payment),
    (d) => ({
      payment: {
        upiId: String(d.payment.upiId ?? '').trim(),
        payeeName: String(d.payment.payeeName ?? '').trim(),
      },
    }),
    'payment',
  )
  const p = draft.payment
  const set = (key) => (event) => {
    const value = event.target.value
    setDraft((d) => ({ ...d, payment: { ...d.payment, [key]: value } }))
  }

  const previewValid = Object.keys(validatePayment(p)).length === 0
  const previewUri = previewValid ? buildUpiUri({ upiId: p.upiId.trim(), payeeName: p.payeeName.trim() }) : ''

  return (
    <div>
      <TabIntro title={t('settings.tabs.payment')} text={t('settings.payment.intro')} />

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label={t('settings.payment.upiId')}
          htmlFor="payment-upiId"
          hint={t('settings.payment.upiIdHint')}
          error={fieldError(errors, 'upiId')}
        >
          <TextInput
            id="payment-upiId"
            value={p.upiId}
            onChange={set('upiId')}
            error={errors.upiId}
            placeholder="yourname@okaxis"
            autoComplete="off"
            maxLength={80}
          />
        </FormField>

        <FormField
          label={t('settings.payment.payeeName')}
          htmlFor="payment-payeeName"
          hint={t('settings.payment.payeeNameHint')}
          error={fieldError(errors, 'payeeName')}
        >
          <TextInput
            id="payment-payeeName"
            value={p.payeeName}
            onChange={set('payeeName')}
            error={errors.payeeName}
            maxLength={80}
          />
        </FormField>
      </div>

      <div className="mt-5">
        {previewUri ? (
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <QrCode value={previewUri} label={t('qr.upi')} />
            <div className="max-w-md text-sm text-slate-600">
              <p className="font-medium text-slate-800">{t('settings.payment.preview')}</p>
              <p className="mt-1 break-all text-xs text-slate-500">{previewUri}</p>
            </div>
          </div>
        ) : (
          <InfoNote>{t('settings.payment.empty')}</InfoNote>
        )}
      </div>

      <div className="mt-4">
        <InfoNote tone="amber">{t('settings.payment.note')}</InfoNote>
      </div>

      <SaveBar dirty={dirty} saving={saving} onSave={save} onCancel={cancel} error={saveError} conflict={conflict} onReload={reloadLatest} />
    </div>
  )
}
