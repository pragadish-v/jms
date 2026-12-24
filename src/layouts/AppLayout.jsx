import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import {
  BarChart3,
  ClipboardList,
  FileText,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptIndianRupee,
  Settings,
  Users,
  Wrench,
  X,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import { useSettings } from '../contexts/SettingsContext.jsx'
import SyncBadge from '../components/SyncBadge.jsx'
import { t } from '../i18n/index.js'

const NAV_ITEMS = [
  { to: '/', labelKey: 'nav.dashboard', icon: LayoutDashboard, end: true },
  { to: '/invoices', labelKey: 'nav.invoices', icon: ReceiptIndianRupee },
  { to: '/estimates', labelKey: 'nav.estimates', icon: FileText },
  { to: '/customers', labelKey: 'nav.customers', icon: Users },
  { to: '/jobs', labelKey: 'nav.jobCards', icon: ClipboardList },
  { to: '/settings?tab=services', labelKey: 'nav.services', icon: Wrench },
  { to: '/reports', labelKey: 'nav.reports', icon: BarChart3 },
  { to: '/settings', labelKey: 'nav.settings', icon: Settings },
]

const MORE_ITEMS = [
  { to: '/settings?tab=services', labelKey: 'nav.services', icon: Wrench },
  { to: '/reports', labelKey: 'nav.reports', icon: BarChart3 },
  { to: '/settings', labelKey: 'nav.settings', icon: Settings },
]

function navClass({ isActive }, mobile = false) {
  const base = mobile
    ? 'flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 whitespace-nowrap text-[11px] font-medium'
    : 'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors'
  return `${base} ${
    isActive ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
  }`
}

export default function AppLayout() {
  const { user, signOut } = useAuth()
  const { settings } = useSettings()
  const [moreOpen, setMoreOpen] = useState(false)

  useEffect(() => {
    if (!moreOpen) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setMoreOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [moreOpen])

  const email = user && user.email ? user.email : ''
  const logo = settings.logo
  const businessName = (settings.profile.businessName || '').trim() || t('app.name')

  const signOutButton = (extraClass = '') => (
    <button
      type="button"
      onClick={() => void signOut()}
      className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 hover:text-slate-900 ${extraClass}`}
    >
      <LogOut className="h-4 w-4" aria-hidden="true" />
      {t('auth.signOut')}
    </button>
  )

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      {/* Desktop sidebar (large screens only, so tablets keep the phone-style bars) */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-screen">
        <div className="flex items-center gap-3 px-5 py-5">
          {logo ? (
            <img src={logo} alt="" className="h-11 w-auto max-w-[5rem] shrink-0 object-contain" />
          ) : (
            <span
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-800 text-[10px] font-bold tracking-wide text-white select-none"
              aria-hidden="true"
            >
              JMS
            </span>
          )}
          <div className="min-w-0">
            <p className="text-[13px] font-semibold leading-tight text-slate-900">{businessName}</p>
            <p className="truncate text-xs text-slate-500">{t('app.tagline')}</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label="Main">
          {NAV_ITEMS.map(({ to, labelKey, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={(state) => navClass(state)}>
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              {t(labelKey)}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-3">
          <div className="px-1 pb-2">
            <SyncBadge />
          </div>
          <p className="truncate px-1 pb-2 text-xs text-slate-500" title={email}>
            {email}
          </p>
          {signOutButton('w-full')}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          {logo ? (
            <img src={logo} alt="" className="h-9 w-auto max-w-[6.5rem] shrink-0 object-contain" />
          ) : (
            <span
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-800 text-[10px] font-bold tracking-wide text-white select-none"
              aria-hidden="true"
            >
              JMS
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{businessName}</p>
          </div>
          <SyncBadge className="ml-auto" />
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-36 lg:px-8 lg:py-8 lg:pb-8">
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
        aria-label="Main"
      >
        <div className="flex items-stretch">
          <NavLink to="/" end className={(state) => navClass(state, true)}>
            <Home className="h-5 w-5" aria-hidden="true" />
            {t('nav.home')}
          </NavLink>
          <NavLink to="/invoices" className={(state) => navClass(state, true)}>
            <ReceiptIndianRupee className="h-5 w-5" aria-hidden="true" />
            {t('nav.money')}
          </NavLink>
          <NavLink to="/estimates" className={(state) => navClass(state, true)}>
            <FileText className="h-5 w-5" aria-hidden="true" />
            {t('nav.estimatesShort')}
          </NavLink>
          <NavLink to="/customers" className={(state) => navClass(state, true)}>
            <Users className="h-5 w-5" aria-hidden="true" />
            {t('nav.customersShort')}
          </NavLink>
          <NavLink to="/jobs" className={(state) => navClass(state, true)}>
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
            {t('nav.jobCards')}
          </NavLink>
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className="flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-600 hover:text-slate-900"
            aria-haspopup="dialog"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
            {t('nav.more')}
          </button>
        </div>
      </nav>

      {/* Mobile "More" sheet */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-slate-900/40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t('nav.more')}
          onClick={(event) => {
            if (event.target === event.currentTarget) setMoreOpen(false)
          }}
        >
          <div className="w-full rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-900">{t('nav.more')}</p>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="flex h-12 w-12 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                aria-label={t('nav.closeMenu')}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-1">
              {MORE_ITEMS.map(({ to, labelKey, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setMoreOpen(false)}
                  className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Icon className="h-5 w-5 text-slate-500" aria-hidden="true" />
                  {t(labelKey)}
                </NavLink>
              ))}
            </div>
            <div className="mt-3 border-t border-slate-200 pt-3">
              {signOutButton('w-full')}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
