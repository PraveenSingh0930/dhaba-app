import { useEffect, useState } from 'react'
import Icon from './Icon'
import Spinner from './Spinner'
import SmartImage from './SmartImage'
import { BRAND } from '../brand'
import { ROLE_LABELS } from '../lib/permissions'
import { t, LanguageSwitch } from '../lib/i18n'

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])
  return online
}

const shiftLabel = () => (new Date().getHours() < 16 ? t('Shift 1 • Lunch') : t('Shift 2 • Dinner'))

// Stitch header and status bar around every screen.
// Wide screens: tabs in the header. Phones: a side menu opened from the ☰ button.
export default function Shell({ profile, tenant, tabs, page, onNavigate, onSignOut, signingOut, children }) {
  const online = useOnline()
  const [menuOpen, setMenuOpen] = useState(false)
  const name = profile.full_name || t("Staff")
  const roleText = profile.is_platform_admin ? t("Platform Owner") : t(ROLE_LABELS[profile.role])

  function go(id) {
    setMenuOpen(false)
    onNavigate(id)
  }

  const fallbackLogo = (
    <div className="h-9 w-9 shrink-0 rounded-xl bg-primary flex items-center justify-center">
      <Icon name="restaurant" filled className="text-on-primary text-[20px]" />
    </div>
  )
  const logo = tenant.logo_url ? (
    <SmartImage src={tenant.logo_url} alt="" rounded="rounded-xl" className="h-9 w-9 shrink-0" fallback={fallbackLogo} />
  ) : (
    fallbackLogo
  )

  return (
    <div className="min-h-screen bg-surface font-body-md text-on-surface">
      <header className="fixed top-0 left-0 right-0 w-full z-50 bg-brand-tint shadow-[0_1px_8px_rgba(0,0,0,0.04)] no-print">
        <div className="h-16 w-full px-gutter flex items-center justify-between gap-space-md">
          <div className="flex items-center gap-space-sm min-w-0">
            <button
              onClick={() => setMenuOpen(true)}
              aria-label={t("Open menu")}
              className="md:hidden shrink-0 p-1.5 -ml-1.5 rounded-lg text-on-surface hover:bg-surface-container-high"
            >
              <Icon name="menu" className="text-[26px]" />
            </button>
            {logo}
            <div className="flex flex-col min-w-0">
              <span className="font-headline-sm text-headline-sm text-on-surface tracking-tight leading-tight truncate">{tenant.name}</span>
              <span className="hidden sm:block font-label-sm text-label-sm text-on-surface-variant truncate">{tenant.tagline}</span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-space-xs bg-brand/25 p-space-xs rounded-xl overflow-x-auto">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => go(tab.id)}
                aria-current={page === tab.id ? 'page' : undefined}
                className={`px-space-md py-space-xs rounded-lg transition-colors whitespace-nowrap ${
                  page === tab.id
                    ? 'bg-primary-container text-on-primary-container font-label-lg text-label-lg'
                    : 'font-label-lg text-label-lg text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-space-md shrink-0">
            <LanguageSwitch className="hidden sm:inline-flex" />
            <div className="hidden sm:flex items-center gap-space-xs bg-surface-container px-space-sm py-space-xs rounded-full">
              <span className={`h-2 w-2 rounded-full ${online ? 'bg-tertiary-container animate-pulse' : 'bg-error'}`} />
              <span className="font-label-md text-label-md text-on-surface">{online ? t("Online") : t("Offline")}</span>
            </div>
            <div className="hidden xl:flex flex-col text-right">
              <span className="font-label-md text-label-md text-on-surface font-semibold">{shiftLabel()}</span>
              <span className="font-body-sm text-body-sm text-on-surface-variant">{t("Terminal #01")}</span>
            </div>
            <div className="flex items-center gap-space-sm bg-surface-container-low px-space-sm py-space-xs rounded-full">
              <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
                <Icon name="person" className="text-on-primary text-[18px]" />
              </div>
              <div className="hidden md:flex flex-col text-left pr-space-xs">
                <span className="font-label-md text-label-md text-on-surface leading-tight">{name}</span>
                <span className="font-label-sm text-label-sm text-primary uppercase font-bold tracking-wider">{roleText}</span>
              </div>
            </div>
            <button
              onClick={onSignOut}
              disabled={signingOut}
              className="hidden md:flex items-center gap-1.5 px-space-sm py-1.5 rounded-lg border border-neutral-300 bg-surface-container-low hover:bg-error-container/20 text-secondary hover:text-error transition-colors font-label-md text-label-md disabled:opacity-60"
            >
              {signingOut && <Spinner className="text-[16px]" />}
              <Icon name="logout" className="text-[16px]" />
              <span>{t("Logout")}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Side menu for phones */}
      {menuOpen && (
        <div className="md:hidden fixed inset-0 z-[60]">
          <div className="absolute inset-0 bg-inverse-surface/50" onClick={() => setMenuOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-72 max-w-[85%] bg-surface shadow-xl flex flex-col">
            <div className="h-16 px-gutter flex items-center justify-between gap-space-sm border-b border-neutral-200">
              <div className="flex items-center gap-space-sm min-w-0">
                {logo}
                <span className="font-headline-sm text-headline-sm text-on-surface truncate">{tenant.name}</span>
              </div>
              <button onClick={() => setMenuOpen(false)} aria-label={t("Close menu")} className="shrink-0 p-1.5 rounded-lg hover:bg-surface-container-high">
                <Icon name="close" className="text-[24px]" />
              </button>
            </div>

            <div className="px-gutter py-space-md flex items-center gap-space-sm border-b border-neutral-200">
              <div className="w-10 h-10 shrink-0 rounded-full bg-primary flex items-center justify-center">
                <Icon name="person" className="text-on-primary text-[20px]" />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-label-md text-label-md text-on-surface truncate">{name}</span>
                <span className="font-label-sm text-label-sm text-primary uppercase font-bold tracking-wider">{roleText}</span>
              </div>
            </div>

            <nav className="flex-1 overflow-y-auto p-space-sm flex flex-col gap-1">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => go(tab.id)}
                  aria-current={page === tab.id ? 'page' : undefined}
                  className={`text-left px-space-md py-space-sm rounded-lg transition-colors ${
                    page === tab.id
                      ? 'bg-primary-container text-on-primary-container font-label-lg text-label-lg'
                      : 'font-label-lg text-label-lg text-on-surface hover:bg-surface-container-high'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>

            <div className="px-space-md py-space-sm border-t border-neutral-200 flex justify-center">
              <LanguageSwitch />
            </div>
            <div className="p-space-md border-t border-neutral-200">
              <button
                onClick={onSignOut}
                disabled={signingOut}
                className="w-full flex items-center justify-center gap-2 px-space-md py-space-sm rounded-lg border border-neutral-300 text-secondary font-label-lg text-label-lg hover:text-error hover:bg-error-container/20 disabled:opacity-60"
              >
                {signingOut ? <Spinner /> : <Icon name="logout" className="text-[18px]" />}
                <span>{t("Logout")}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      <main className="w-full pt-16 pb-12 bg-surface min-h-screen px-gutter">
        <div key={page} className="pt-2 pb-8 page-enter">{children}</div>
      </main>

      <footer className="fixed bottom-0 left-0 right-0 w-full z-40 bg-surface-container-lowest shadow-[0_-1px_8px_rgba(0,0,0,0.04)] h-10 px-gutter flex items-center justify-between no-print">
        <div className="flex items-center gap-space-xs min-w-0">
          <Icon name="person" className="text-on-surface-variant text-[18px]" />
          <span className="font-label-sm text-label-sm text-on-surface truncate">Signed in as {name}</span>
        </div>
        <div className="flex items-center gap-space-md shrink-0">
          <span className="hidden sm:inline font-body-sm text-body-sm text-on-surface-variant">DhabaPOS {BRAND.version} • Highway Edition</span>
          <div className="flex items-center gap-space-xs">
            <Icon name={online ? 'cloud_done' : 'cloud_off'} className={`text-[16px] ${online ? 'text-tertiary-container' : 'text-error'}`} />
            <span className="font-label-sm text-label-sm text-on-surface-variant">{online ? t("Synced") : t("Offline")}</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
