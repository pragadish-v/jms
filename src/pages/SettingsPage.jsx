import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Building2,
  Database,
  FileText,
  Image as ImageIcon,
  MapPin,
  MessageCircle,
  QrCode,
  ReceiptIndianRupee,
  RefreshCw,
  Wrench,
} from 'lucide-react'
import { useSettings } from '../contexts/SettingsContext.jsx'
import { t } from '../i18n/index.js'
import ProfileTab from '../components/settings/ProfileTab.jsx'
import LogoTab from '../components/settings/LogoTab.jsx'
import PaymentUpiTab from '../components/settings/PaymentUpiTab.jsx'
import ReviewMapsTab from '../components/settings/ReviewMapsTab.jsx'
import InvoiceTaxTab from '../components/settings/InvoiceTaxTab.jsx'
import PoliciesTab from '../components/settings/PoliciesTab.jsx'
import ServicesTab from '../components/settings/ServicesTab.jsx'
import WhatsAppTab from '../components/settings/WhatsAppTab.jsx'
import BackupTab from '../components/settings/BackupTab.jsx'

const TABS = [
  { id: 'profile', icon: Building2, labelKey: 'settings.tabs.profile', Component: ProfileTab },
  { id: 'logo', icon: ImageIcon, labelKey: 'settings.tabs.logo', Component: LogoTab },
  { id: 'payment', icon: QrCode, labelKey: 'settings.tabs.payment', Component: PaymentUpiTab },
  { id: 'links', icon: MapPin, labelKey: 'settings.tabs.links', Component: ReviewMapsTab },
  { id: 'tax', icon: ReceiptIndianRupee, labelKey: 'settings.tabs.tax', Component: InvoiceTaxTab },
  { id: 'policies', icon: FileText, labelKey: 'settings.tabs.policies', Component: PoliciesTab },
  { id: 'services', icon: Wrench, labelKey: 'settings.tabs.services', Component: ServicesTab },
  { id: 'whatsapp', icon: MessageCircle, labelKey: 'settings.tabs.whatsapp', Component: WhatsAppTab },
  { id: 'backup', icon: Database, labelKey: 'settings.tabs.backup', Component: BackupTab },
]

export default function SettingsPage() {
  const { exists, loading, error, reload } = useSettings()
  const [searchParams] = useSearchParams()
  const requestedTab = searchParams.get('tab')
  const initialTab = TABS.some((tab) => tab.id === requestedTab) ? requestedTab : 'profile'
  const [activeTab, setActiveTab] = useState(initialTab)

  // Open the tab named in the link (for example /settings?tab=services from the menu).
  useEffect(() => {
    if (requestedTab && TABS.some((tab) => tab.id === requestedTab)) setActiveTab(requestedTab)
  }, [requestedTab])

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t('settings.title')}</h1>
      <p className="mt-1 text-sm text-slate-600">{t('settings.subtitle')}</p>

      {loading ? (
        <div className="mt-6 grid gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]" aria-busy="true">
          <div className="hidden space-y-2 lg:block">
            {Array.from({ length: 7 }).map((_, index) => (
              <div key={index} className="h-11 animate-pulse rounded-xl bg-slate-200/70" />
            ))}
          </div>
          <div className="rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
            <div className="h-5 w-40 animate-pulse rounded bg-slate-200/70" />
            <div className="mt-5 space-y-4">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="h-12 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
            <p className="mt-4 text-sm text-slate-500">{t('settings.loading')}</p>
          </div>
        </div>
      ) : error ? (
        <div className="mt-6 rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
          <p className="text-sm font-medium text-red-700" role="alert">
            {error}
          </p>
          <button
            type="button"
            onClick={() => void reload()}
            className="mt-4 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t('settings.retry')}
          </button>
        </div>
      ) : (
        <>
          {!exists && (
            <div className="mt-4 rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-900 ring-1 ring-brand-100">
              {t('settings.notSavedBanner')}
            </div>
          )}

          <div className="mt-5 grid gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
            <div className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:overflow-visible lg:px-0">
              <div
                role="tablist"
                aria-label={t('settings.title')}
                className="flex w-max gap-1.5 lg:w-full lg:flex-col"
              >
                {TABS.map(({ id, icon: Icon, labelKey }) => {
                  const selected = activeTab === id
                  return (
                    <button
                      key={id}
                      id={`settings-tab-${id}`}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-controls={`settings-panel-${id}`}
                      onClick={() => setActiveTab(id)}
                      className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                        selected
                          ? 'bg-brand-800 text-white shadow-sm'
                          : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {t(labelKey)}
                    </button>
                  )
                })}
              </div>
            </div>

            <section className="min-w-0">
              {TABS.map(({ id, Component }) => (
                <div
                  key={id}
                  id={`settings-panel-${id}`}
                  role="tabpanel"
                  aria-labelledby={`settings-tab-${id}`}
                  hidden={activeTab !== id}
                  className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-6"
                >
                  <Component />
                </div>
              ))}
            </section>
          </div>
        </>
      )}
    </div>
  )
}
