import PhaseNotice from '../components/PhaseNotice.jsx'
import { t } from '../i18n/index.js'

export default function ReportsPage() {
  return <PhaseNotice title={t('nav.reports')} description={t('page.reports.desc')} phase={t('page.reports.phase')} />
}
