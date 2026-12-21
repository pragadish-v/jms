import PhaseNotice from '../components/PhaseNotice.jsx'
import { t } from '../i18n/index.js'

export default function DashboardPage() {
  return (
    <PhaseNotice title={t('nav.dashboard')} description={t('page.dashboard.desc')} phase={t('page.dashboard.phase')} />
  )
}
