import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { navigate } from '../lib/router'
import { fetchBranding, applyTheme, resetTheme, setTabIcon } from '../lib/tenant'
import { canManageUsers, canSeeIncome, canSeeReports, featureOn } from '../lib/permissions'
import { setDarkAllowed } from '../lib/theme'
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
const SHOP_COLUMNS = 'id, slug, name, tagline, logo_url, primary_color, primary_color_dark, is_active, address, gstin, features'
// Fields that can change from the super admin console or the shop's Settings
const SHOP_KEYS = ['name', 'tagline', 'logo_url', 'primary_color', 'primary_color_dark', 'is_active', 'address', 'gstin', 'features']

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

  // Light/dark mode is a super admin switch per shop
  useEffect(() => {
    if (!shop) return
    setDarkAllowed(featureOn(shop, 'darkmode'))
    return () => setDarkAllowed(true)
  }, [shop])

  useEffect(() => {
    if (branding?.primary_color) applyTheme({ light: branding.primary_color, dark: shop?.primary_color_dark })
    return () => resetTheme()
  }, [branding, shop?.primary_color_dark])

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
      .select(SHOP_COLUMNS)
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

  // Feature switches, colours and name set by the platform owner reach the open tab straight away.
  // Realtime pushes the change; re-reading on focus covers a dropped connection.
  useEffect(() => {
    if (!shop?.id) return
    // Compares with the current state, not this effect's first copy, so later changes are caught
    const differs = (a, row) => SHOP_KEYS.some((k) => JSON.stringify(a?.[k]) !== JSON.stringify(row[k]))
    const applyRow = (row) => {
      setShop((s) => (s && s.id === row.id && differs(s, row) ? { ...s, ...row } : s))
      setBranding((b) => (b && differs(b, row) ? { ...b, ...row } : b))
    }
    const refresh = () => {
      supabase
        .from('tenants')
        .select(SHOP_COLUMNS)
        .eq('id', shop.id)
        .maybeSingle()
        .then(({ data }) => data && applyRow(data))
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const channel = supabase
      .channel(`tenant-${shop.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tenants', filter: `id=eq.${shop.id}` }, (payload) => applyRow(payload.new))
      .subscribe()
    // Fallback in case the live connection drops: re-read every 30 seconds, so a suspension
    // still appears within half a minute
    const poll = setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      supabase.removeChannel(channel)
      clearInterval(poll)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [shop?.id])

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
    ...(featureOn(shop, 'udhaar') ? [{ id: 'udhaar', label: t("Udhaar") }] : []),
    { id: 'inventory', label: t("Inventory") },
    ...(canSeeIncome(me.role) ? [{ id: 'dashboard', label: t("Dashboard") }] : []),
    { id: 'menu', label: t("Menu") },
    ...(canSeeReports(me.role) && featureOn(shop, 'reports') ? [{ id: 'reports', label: t("Reports") }] : []),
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
