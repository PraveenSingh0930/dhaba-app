import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { navigate } from '../lib/router'
import { fetchBranding, applyTheme, resetTheme, setTabIcon } from '../lib/tenant'
import { canManageUsers, canSeeIncome, canSeeReports } from '../lib/permissions'
import Shell from './Shell'
import Icon from './Icon'
import Spinner from './Spinner'
import { ScreenLoader } from './Skeleton'
import Login from '../pages/Login'
import Billing from '../pages/Billing'
import Orders from '../pages/Orders'
import Inventory from '../pages/Inventory'
import Dashboard from '../pages/Dashboard'
import Menu from '../pages/Menu'
import Users from '../pages/Users'
import Settings from '../pages/Settings'
import Reports from '../pages/Reports'
import Udhaar from '../pages/Udhaar'
import { t } from '../lib/i18n'

const PAGES = ['billing', 'orders', 'udhaar', 'inventory', 'dashboard', 'menu', 'reports', 'users', 'settings']

function Message({ title, children, action }) {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
      <Icon name="storefront" className="text-primary text-5xl" />
      <h1 className="font-headline-md text-headline-md text-on-surface">{title}</h1>
      {children && <div className="font-body-md text-body-md text-on-surface-variant max-w-md">{children}</div>}
      {action}
    </main>
  )
}

// One shop at /:slug. Loads the shop's branding, checks the signed-in user belongs to it, then shows the app.
export default function ShopApp({ slug, page }) {
  const { session, profile, profileLoading, profileError, loading, signOut, signingOut } = useAuth()
  const [branding, setBranding] = useState(undefined) // undefined = loading, null = no such shop
  const [shop, setShop] = useState(null)
  const [shopState, setShopState] = useState('idle') // idle | loading | ok | denied

  useEffect(() => {
    let cancelled = false
    setBranding(undefined)
    fetchBranding(slug)
      .then((row) => !cancelled && setBranding(row))
      .catch(() => !cancelled && setBranding(null))
    return () => {
      cancelled = true
    }
  }, [slug])

  // Tab title shows the shop's name, e.g. "Prince Dhaba"
  useEffect(() => {
    document.title = branding?.name || 'Super Dhaba App'
    setTabIcon(branding?.logo_url || '/favicon.svg')
  }, [branding])

  useEffect(() => {
    if (branding?.primary_color) applyTheme(branding.primary_color)
    return () => resetTheme()
  }, [branding])

  // Changing shop starts again from the loader
  useEffect(() => {
    setShop(null)
    setShopState('idle')
  }, [slug])

  // Once signed in: the shop row is visible only to its own users and the platform owner.
  // Keyed by user id, not the objects, so a token refresh or tab focus does not reload the shop.
  useEffect(() => {
    if (!session || !profile) {
      setShop(null)
      setShopState('idle')
      return
    }
    let cancelled = false
    setShopState((s) => (s === 'ok' ? s : 'loading'))
    supabase
      .from('tenants')
      .select('id, slug, name, tagline, logo_url, primary_color, is_active, address, gstin')
      .eq('slug', slug)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return
        if (!data) {
          setShop(null)
          setShopState('denied')
          return
        }
        setShop(data)
        setShopState('ok')
        if (profile.is_platform_admin) supabase.rpc('log_tenant_open', { p_tenant: data.id })
      })
    return () => {
      cancelled = true
    }
  }, [session?.user?.id, profile?.id, slug])

  if (loading || branding === undefined) return <ScreenLoader label={t("Opening shop...")} />

  if (branding === null) {
    return (
      <Message
        title={t("No shop found")}
        action={<button onClick={() => navigate('/')} className="px-4 py-2 rounded-lg bg-primary text-on-primary">{t("Try another name")}</button>}
      >
        There is no shop called "{slug}". Check the name you were given.
      </Message>
    )
  }

  const isPlatformOwner = !!profile?.is_platform_admin
  if (!branding.is_active && !isPlatformOwner) {
    return <Message title={branding.name}>{t("This shop is currently suspended. Please contact DhabaPOS support.")}</Message>
  }

  if (!session) return <Login branding={branding} />

  if (profileLoading) return <ScreenLoader label={t("Loading your account...")} />

  if (!profile && profileError) {
    return (
      <Message
        title={t("Couldn't load your account")}
        action={<button onClick={() => window.location.reload()} className="px-4 py-2 rounded-lg bg-primary text-on-primary">{t("Try again")}</button>}
      >
        {t("Check your internet connection and try again.")}
      </Message>
    )
  }

  if (!profile) {
    return (
      <Message title={t("Account not set up")} action={<button onClick={signOut} disabled={signingOut} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border disabled:opacity-60">{signingOut && <Spinner />}Sign out</button>}>
        Your login works, but no staff profile is attached to it yet. Ask the shop Admin to add you.
      </Message>
    )
  }
  if (!profile.is_active) {
    return (
      <Message title={t("Account not active")} action={<button onClick={signOut} disabled={signingOut} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border disabled:opacity-60">{signingOut && <Spinner />}Sign out</button>}>
        {t("This account has been deactivated. Ask the shop Admin to activate it.")}
      </Message>
    )
  }
  if (shopState === 'loading' || shopState === 'idle') return <ScreenLoader label={t("Loading your shop...")} />
  if (shopState === 'denied') {
    return (
      <Message
        title={t("You don't belong to this shop")}
        action={
          <div className="flex gap-3">
            <button onClick={signOut} disabled={signingOut} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border disabled:opacity-60">{signingOut && <Spinner />}Sign out</button>
            <button onClick={() => navigate('/')} className="px-4 py-2 rounded-lg bg-primary text-on-primary">{t("Go to another shop")}</button>
          </div>
        }
      >
        {t("Your account is registered to a different shop. Sign in to the shop you were given.")}
      </Message>
    )
  }

  // The platform owner acts as Admin inside every shop
  const me = { ...profile, role: isPlatformOwner ? 'admin' : profile.role }
  const tabs = [
    { id: 'billing', label: t("New Bill") },
    { id: 'orders', label: t("Orders") },
    { id: 'udhaar', label: t("Udhaar") },
    { id: 'inventory', label: t("Inventory") },
    ...(canSeeIncome(me.role) ? [{ id: 'dashboard', label: t("Dashboard") }] : []),
    { id: 'menu', label: t("Menu") },
    ...(canSeeReports(me.role) ? [{ id: 'reports', label: t("Reports") }] : []),
    ...(canManageUsers(me.role) ? [{ id: 'users', label: t("Users") }, { id: 'settings', label: t("Settings") }] : []),
  ]
  const tabIds = tabs.map((tab) => tab.id)
  const active = PAGES.includes(page) && tabIds.includes(page) ? page : 'billing'
  const go = (id) => navigate(`/${slug}/${id}`)

  return (
    <Shell profile={me} tenant={shop} tabs={tabs} page={active} onNavigate={go} onSignOut={signOut} signingOut={signingOut}>
      {active === 'billing' && <Billing me={me} tenant={shop} />}
      {active === 'orders' && <Orders me={me} tenant={shop} />}
      {active === 'udhaar' && <Udhaar me={me} tenant={shop} />}
      {active === 'inventory' && <Inventory me={me} tenant={shop} />}
      {active === 'dashboard' && <Dashboard onNavigate={go} tenant={shop} />}
      {active === 'menu' && <Menu me={me} tenant={shop} />}
      {active === 'reports' && <Reports tenant={shop} me={me} />}
      {active === 'users' && <Users me={me} tenant={shop} />}
      {active === 'settings' && (
        <Settings
          me={me}
          tenant={shop}
          onSaved={(row) => {
            setShop(row)
            setBranding((b) => ({ ...b, name: row.name, tagline: row.tagline, logo_url: row.logo_url, primary_color: row.primary_color }))
          }}
        />
      )}
    </Shell>
  )
}
