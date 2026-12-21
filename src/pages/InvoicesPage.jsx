import PhaseNotice from '../components/PhaseNotice.jsx'
import { t } from '../i18n/index.js'

export default function InvoicesPage() {
  return <PhaseNotice title={t('nav.invoices')} description={t('page.invoices.desc')} phase={t('page.invoices.phase')} />
}
