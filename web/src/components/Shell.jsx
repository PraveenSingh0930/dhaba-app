import { useEffect, useState } from 'react'
import Icon from './Icon'
import { BRAND } from '../brand'
import { ROLE_LABELS } from '../lib/permissions'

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

const shiftLabel = () => (new Date().getHours() < 16 ? 'Shift 1 • Lunch' : 'Shift 2 • Dinner')

// Stitch header and status bar around every screen
export default function Shell({ profile, tenant, tabs, page, onNavigate, onSignOut, children }) {
  const online = useOnline()
  const name = profile.full_name || 'Staff'

  return (
    <div className="min-h-screen bg-surface font-body-md text-on-surface">
      <header className="fixed top-0 left-0 right-0 w-full z-50 bg-surface-container-lowest/95 backdrop-blur-md shadow-[0_1px_8px_rgba(0,0,0,0.04)] no-print">
        <div className="h-16 w-full px-gutter flex items-center justify-between gap-space-md">
          <div className="flex items-center gap-space-md shrink-0">
            {tenant.logo_url ? (
              <img src={tenant.logo_url} alt="" className="h-9 w-9 rounded-xl object-cover" />
            ) : (
              <div className="h-9 w-9 rounded-xl bg-primary flex items-center justify-center">
                <Icon name="restaurant" filled className="text-on-primary text-[20px]" />
              </div>
            )}
            <div className="flex flex-col">
              <span className="font-headline-sm text-headline-sm text-on-surface tracking-tight leading-tight">{tenant.name}</span>
              <span className="font-label-sm text-label-sm text-on-surface-variant">{tenant.tagline}</span>
            </div>
          </div>

          <nav className="flex items-center gap-space-xs bg-surface-container-low p-space-xs rounded-xl overflow-x-auto">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => onNavigate(t.id)}
                aria-current={page === t.id ? 'page' : undefined}
                className={`px-space-md py-space-xs rounded-lg transition-colors whitespace-nowrap ${
                  page === t.id
                    ? 'bg-primary-container text-on-primary-container font-label-lg text-label-lg'
                    : 'font-label-lg text-label-lg text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-space-md shrink-0">
            <div className="hidden sm:flex items-center gap-space-xs bg-surface-container px-space-sm py-space-xs rounded-full">
              <span className={`h-2 w-2 rounded-full ${online ? 'bg-tertiary-container animate-pulse' : 'bg-error'}`} />
              <span className="font-label-md text-label-md text-on-surface">{online ? 'Online' : 'Offline'}</span>
            </div>
            <div className="hidden xl:flex flex-col text-right">
              <span className="font-label-md text-label-md text-on-surface font-semibold">{shiftLabel()}</span>
              <span className="font-body-sm text-body-sm text-on-surface-variant">Terminal #01</span>
            </div>
            <div className="flex items-center gap-space-sm bg-surface-container-low px-space-sm py-space-xs rounded-full">
              <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
                <Icon name="person" className="text-on-primary text-[18px]" />
              </div>
              <div className="hidden md:flex flex-col text-left pr-space-xs">
                <span className="font-label-md text-label-md text-on-surface leading-tight">{name}</span>
                <span className="font-label-sm text-label-sm text-primary uppercase font-bold tracking-wider">{profile.is_platform_admin ? 'Platform Owner' : ROLE_LABELS[profile.role]}</span>
              </div>
            </div>
            <button
              onClick={onSignOut}
              className="flex items-center gap-1.5 px-space-sm py-1.5 rounded-lg border border-neutral-300 bg-surface-container-low hover:bg-error-container/20 text-secondary hover:text-error transition-colors font-label-md text-label-md"
            >
              <Icon name="logout" className="text-[16px]" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="w-full pt-16 pb-12 bg-surface min-h-screen px-gutter">
        <div className="pt-2 pb-8">{children}</div>
      </main>

      <footer className="fixed bottom-0 left-0 right-0 w-full z-40 bg-surface-container-lowest shadow-[0_-1px_8px_rgba(0,0,0,0.04)] h-10 px-gutter flex items-center justify-between no-print">
        <div className="flex items-center gap-space-xs">
          <Icon name="person" className="text-on-surface-variant text-[18px]" />
          <span className="font-label-sm text-label-sm text-on-surface">Signed in as {name}</span>
        </div>
        <div className="flex items-center gap-space-md">
          <span className="hidden sm:inline font-body-sm text-body-sm text-on-surface-variant">DhabaPOS {BRAND.version} • Highway Edition</span>
          <div className="flex items-center gap-space-xs">
            <Icon name={online ? 'cloud_done' : 'cloud_off'} className={`text-[16px] ${online ? 'text-tertiary-container' : 'text-error'}`} />
            <span className="font-label-sm text-label-sm text-on-surface-variant">{online ? 'Synced' : 'Offline'}</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
