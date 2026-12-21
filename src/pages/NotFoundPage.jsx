import { Link } from 'react-router-dom'
import { t } from '../i18n/index.js'

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 px-4 text-center">
      <p className="text-5xl font-semibold tracking-tight text-brand-800">404</p>
      <h1 className="text-lg font-semibold text-slate-900">{t('common.pageNotFound')}</h1>
      <Link
        to="/"
        className="inline-flex min-h-12 items-center rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700"
      >
        {t('common.goHome')}
      </Link>
    </div>
  )
}
