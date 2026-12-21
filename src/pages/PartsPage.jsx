import PhaseNotice from '../components/PhaseNotice.jsx'
import { t } from '../i18n/index.js'

export default function PartsPage() {
  return <PhaseNotice title={t('nav.parts')} description={t('page.parts.desc')} phase={t('page.parts.phase')} />
}
