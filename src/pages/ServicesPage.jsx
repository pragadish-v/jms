import { Wrench } from 'lucide-react'
import ServicesTab from '../components/settings/ServicesTab.jsx'
import { t } from '../i18n/index.js'

// Services: saved services, the service catalogue and service packages.
// This is a top-level menu page so items and packages are easy to add and edit.
export default function ServicesPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-800 ring-1 ring-brand-100"
          aria-hidden="true"
        >
          <Wrench className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t('nav.services')}</h1>
          <p className="mt-1 text-sm text-slate-600">
            Add services, catalogue items and packages here. Use them in bills and estimates.
          </p>
        </div>
      </div>
      <div className="mt-5 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-6">
        <ServicesTab />
      </div>
    </div>
  )
}
