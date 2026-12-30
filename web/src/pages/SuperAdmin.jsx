import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import Icon from '../components/Icon'
import Spinner from '../components/Spinner'
import { navigate, RESERVED_SLUGS } from '../lib/router'
import { manageUsers } from '../lib/users'
import { rupeesShort, dateTime, downloadCsv } from '../lib/format'
import { exportShopBackup } from '../lib/backup'
import ThemeToggle from '../components/ThemeToggle'
import ColourPicker, { DARK_PRESETS, LIGHT_PRESETS, lighten } from '../components/ColourPicker'
import Sheet, { sheetCancelBtn, sheetSaveBtn } from '../components/Sheet'
import Login from './Login'
import { ScreenLoader, Skeleton, SkeletonRows } from '../components/Skeleton'
import { useToastError } from '../lib/toast'
import { t } from '../lib/i18n'

const GENERIC = { name: 'DhabaPOS', tagline: 'Platform owner console', logo_url: null }

const field =
  'w-full bg-surface-container-low rounded-lg px-space-md py-2.5 font-body-md text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30'
const labelCls = 'flex flex-col gap-1 font-label-md text-label-md text-on-surface-variant'
const btn =
  'inline-flex items-center justify-center gap-2 px-space-md py-2 rounded-lg font-label-lg text-label-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
const btnPrimary = `${btn} bg-primary text-on-primary hover:bg-primary-container`
const btnGhost = `${btn} bg-surface-container text-on-surface hover:bg-surface-container-high`
const btnHero = `${btn} bg-white/15 text-on-primary hover:bg-white/25`
const panel = 'bg-surface-container-lowest rounded-2xl shadow-sm p-space-lg'

const FEATURES = [
  ['udhaar', 'Udhaar'],
  ['telegram', 'Telegram alerts'],
  ['reports', 'Reports'],
  ['theme', 'Theme colour (shop can change)'],
  ['darkmode', 'Light and dark mode toggle'],
]

const ACTION_LABELS = {
  user_created: 'Staff added',
  user_role_changed: 'Role changed',
  user_active_changed: 'Staff activated or deactivated',
  user_password_reset: 'Password reset',
  users_cleared: 'Staff logins cleared',
  tenant_data_cleared: 'Shop data cleared',
}

const CLEAR_OPTIONS = [
  { id: 'inventory', label: 'Inventory items and stock history', note: 'Also clears recipes.' },
  { id: 'recipes', label: 'Recipes', note: 'Dish-to-ingredient links only.' },
  { id: 'menu', label: 'Menu items and categories', note: 'Also clears recipes. Old bills keep their dish names.' },
  { id: 'bills', label: 'Bills and orders', note: 'Removes all sales history for this shop.' },
  { id: 'users', label: 'Staff logins', note: 'Deletes every staff account of this shop. The platform owner is kept.' },
]

const TABS = [
  { id: 'overview', label: 'Overview', icon: 'dashboard' },
  { id: 'shops', label: 'Shops', icon: 'storefront' },
  { id: 'notices', label: 'Notices', icon: 'campaign' },
  { id: 'telegram', label: 'Telegram', icon: 'send' },
  { id: 'usage', label: 'Usage', icon: 'monitoring' },
  { id: 'activity', label: 'Activity', icon: 'history' },
]

const SHOP_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'suspended', label: 'Suspended' },
  { id: 'quiet', label: 'No sales (7d)' },
]

// Platform owner only
export default function SuperAdmin() {
  const { session, profile, loading, signOut, signingOut } = useAuth()
  if (loading) return <ScreenLoader label={t("Checking your access...")} />
  if (!session) return <Login branding={GENERIC} />
  if (!profile?.is_platform_admin) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-on-surface-variant">{t("Only the platform owner can open this page.")}</p>
        <button onClick={signOut} disabled={signingOut} className={btnGhost}>
          {signingOut && <Spinner />}
          Sign out
        </button>
      </main>
    )
  }
  return <Console profile={profile} onSignOut={signOut} signingOut={signingOut} />
}

function Console({ profile, onSignOut, signingOut }) {
  const [telegram, setTelegram] = useState({ health: null, shops: [] })
  const [notices, setNotices] = useState([])
  const [dbBytes, setDbBytes] = useState(null)
  const [shops, setShops] = useState([])
  const [audit, setAudit] = useState([])
  const [tab, setTab] = useState('overview')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [logShop, setLogShop] = useState('all')
  const [message, setMessage] = useState('')
  const [, setError] = useToastError()
  const [togglingId, setTogglingId] = useState(null)
  const [modal, setModal] = useState(null) // 'create' | { type: 'edit' | 'clear', shop }
  const [ready, setReady] = useState(false)
  const [platformReady, setPlatformReady] = useState(false) // telegram status and notices

  // Notices, Telegram status and per-shop Telegram details
  async function loadPlatform() {
    const [tg, health, notes] = await Promise.all([
      supabase.rpc('platform_telegram_overview'),
      supabase.functions.invoke('telegram-health'),
      supabase.from('platform_notices').select('id, kind, title, message, tenant_id, starts_at, ends_at').order('created_at', { ascending: false }).limit(20),
    ])
    setTelegram({
      shops: tg.error ? [] : tg.data,
      health: health.error ? { error: t('Could not load the bot status. Check the telegram-health function.') } : health.data,
    })
    setNotices(notes.error ? [] : notes.data)
    const usage = await supabase.rpc('platform_db_usage')
    if (!usage.error) setDbBytes(Number(usage.data?.[0]?.db_bytes ?? 0))
  }

  async function backupShop(shop) {
    setError('')
    try {
      await exportShopBackup(shop)
      setMessage(t("Backup downloaded for {name}.", { name: shop.name }))
    } catch (backupError) {
      setError(backupError.message)
    }
  }

  async function load() {
    loadPlatform().catch(() => {}).finally(() => setPlatformReady(true))
    const [overview, log] = await Promise.all([
      supabase.rpc('tenant_overview'),
      supabase.from('platform_audit').select('action, detail, tenant_id, created_at').order('created_at', { ascending: false }).limit(60),
    ])
    if (overview.error) setError(overview.error.message)
    else
      setShops(
        overview.data.map((r) => ({
          id: r.out_tenant_id,
          slug: r.out_slug,
          name: r.out_name,
          is_active: r.out_is_active,
          staff: Number(r.out_staff),
          bills: Number(r.out_bills_7d),
          revenue: Number(r.out_revenue_7d),
        })),
      )
    if (!log.error) setAudit(log.data)
  }

  useEffect(() => {
    load().finally(() => setReady(true))
  }, [])

  const totals = useMemo(
    () => ({
      total: shops.length,
      active: shops.filter((s) => s.is_active).length,
      staff: shops.reduce((n, s) => n + s.staff, 0),
      bills: shops.reduce((n, s) => n + s.bills, 0),
      revenue: shops.reduce((n, s) => n + s.revenue, 0),
    }),
    [shops],
  )

  const attention = useMemo(() => {
    const items = []
    shops.filter((s) => !s.is_active).forEach((s) => items.push({ shop: s, text: t("Suspended. Staff cannot sign in.") }))
    shops.filter((s) => s.is_active && s.staff === 0).forEach((s) => items.push({ shop: s, text: t("No staff accounts. Nobody can sign in.") }))
    shops.filter((s) => s.is_active && s.staff > 0 && s.bills === 0).forEach((s) => items.push({ shop: s, text: t("No bills in the last 7 days.") }))
    return items
  }, [shops])

  const topShops = useMemo(() => [...shops].sort((a, b) => b.revenue - a.revenue).slice(0, 5), [shops])
  const liveNotices = notices.filter((n) => noticeState(n) === 'Live').length

  const visibleShops = useMemo(() => {
    const q = search.trim().toLowerCase()
    return shops.filter((s) => {
      if (q && !s.name.toLowerCase().includes(q) && !s.slug.includes(q)) return false
      if (filter === 'active') return s.is_active
      if (filter === 'suspended') return !s.is_active
      if (filter === 'quiet') return s.is_active && s.bills === 0
      return true
    })
  }, [shops, search, filter])

  const shopName = (id) => shops.find((s) => s.id === id)?.name ?? t("Unknown shop")
  const visibleAudit = audit.filter((a) => logShop === 'all' || a.tenant_id === logShop).slice(0, 30)

  async function toggleShop(shop) {
    setError('')
    setTogglingId(shop.id)
    const { error: toggleError } = await supabase.from('tenants').update({ is_active: !shop.is_active }).eq('id', shop.id)
    setTogglingId(null)
    if (toggleError) setError(toggleError.message)
    else {
      setMessage((shop.is_active ? t("{name} suspended.", { name: shop.name }) : t("{name} activated.", { name: shop.name })))
      load()
    }
  }

  function exportShops() {
    downloadCsv(`shops-${new Date().toISOString().slice(0, 10)}.csv`, [
      [t("Shop"), t("Code"), t("Status"), t("Staff"), t("Bills (7 days)"), t("Revenue (7 days)")],
      ...shops.map((s) => [s.name, s.slug, s.is_active ? t("Active") : t("Suspended"), s.staff, s.bills, s.revenue]),
    ])
  }

  function afterChange(text) {
    setMessage(text)
    setError('')
    setModal(null)
    load()
  }

  if (!ready) return <ConsoleSkeleton />


  const badge = { overview: attention.length, notices: liveNotices }

  return (
    <main className="min-h-screen bg-surface pb-space-xl">
      <div className="max-w-7xl mx-auto w-full p-gutter flex flex-col gap-space-lg">
        {/* Hero */}
        <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary to-primary-container text-on-primary p-space-lg shadow-md">
          <span className="pointer-events-none absolute -right-16 -top-16 w-64 h-64 rounded-full bg-white/10" />
          <span className="pointer-events-none absolute -right-4 bottom-[-4rem] w-40 h-40 rounded-full bg-white/10" />
          <div className="relative flex flex-wrap items-center justify-between gap-space-md">
            <div className="flex items-center gap-space-md min-w-0">
              <span className="shrink-0 rounded-2xl bg-white p-2.5 shadow-sm">
                <img src="/dhabapos-wordmark.svg" alt="DhabaPOS" className="h-7 w-auto" />
              </span>
              <div className="min-w-0">
                <p className="font-label-sm text-label-sm uppercase tracking-widest opacity-80">{t("Platform console")}</p>
                <h1 className="font-headline-lg text-headline-lg tracking-tight">{t("Hello, {name}", { name: profile.full_name || t("Platform owner") })}</h1>
              </div>
            </div>
            <div className="flex flex-wrap gap-space-sm">
              <ThemeToggle className="bg-white/15 text-on-primary hover:bg-white/25" />
              <button onClick={exportShops} className={btnHero}>
                <Icon name="download" className="text-[18px]" /> Export
              </button>
              <button onClick={() => navigate('/')} className={btnHero}>
                <Icon name="storefront" className="text-[18px]" /> Shop entry
              </button>
              <button onClick={() => setModal('create')} className={`${btn} bg-white text-primary hover:bg-white/90`}>
                <Icon name="add" className="text-[18px]" /> New shop
              </button>
              <button onClick={onSignOut} disabled={signingOut} className={btnHero}>
                {signingOut ? <Spinner /> : <Icon name="logout" className="text-[18px]" />} Sign out
              </button>
            </div>
          </div>
        </header>

        {message && (
          <div className="flex items-center justify-between gap-space-md rounded-xl bg-tertiary-fixed/50 text-on-tertiary-fixed px-space-md py-space-sm">
            <span className="font-label-md text-label-md flex items-center gap-2">
              <Icon name="check_circle" className="text-[18px]" /> {message}
            </span>
            <button onClick={() => setMessage('')} className="p-1 rounded hover:bg-black/5" aria-label={t("Dismiss")}>
              <Icon name="close" className="text-[18px]" />
            </button>
          </div>
        )}

        {/* Tabs */}
        <nav className="sticky top-0 z-20 bg-surface/90 backdrop-blur py-space-sm">
          <div className="flex gap-space-xs overflow-x-auto">
            {TABS.map((tb) => {
              const active = tab === tb.id
              return (
                <button
                  key={tb.id}
                  onClick={() => setTab(tb.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-2 px-space-md py-2 rounded-full font-label-lg text-label-lg whitespace-nowrap transition-colors ${active ? 'bg-primary text-on-primary shadow-sm' : 'text-on-surface-variant hover:bg-surface-container'}`}
                >
                  <Icon name={tb.icon} className="text-[18px]" />
                  {t(tb.label)}
                  {badge[tb.id] > 0 && (
                    <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] flex items-center justify-center ${active ? 'bg-white/25' : 'bg-error-container text-on-error-container'}`}>
                      {badge[tb.id]}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </nav>

        <div key={tab} className="page-enter flex flex-col gap-space-lg">
        {tab === 'overview' && (
          <>
            {/* Key numbers */}
            <section className="grid grid-cols-2 xl:grid-cols-4 gap-space-md">
              <Kpi icon="storefront" label={t("Active shops")} value={t("{active} of {total}", { active: totals.active, total: totals.total })} sub={t("shops live")} tone="primary" />
              <Kpi icon="groups" label={t("Staff accounts")} value={totals.staff} sub={t("across all shops")} tone="secondary" />
              <Kpi icon="receipt_long" label={t("Bills (7 days)")} value={totals.bills} sub={t("all shops")} tone="tertiary" />
              <Kpi icon="payments" label={t("Revenue (7 days)")} value={rupeesShort(totals.revenue)} sub={t("all shops")} tone="primary" />
            </section>

            {/* Platform status */}
            <section className="grid gap-space-md sm:grid-cols-2">
              <StatusTile
                icon="send"
                label={t("Telegram bot")}
                value={!platformReady ? null : telegram.health?.error ? t("Unavailable") : !telegram.health ? t("Checking...") : telegram.health.webhook_set ? t("Working") : t("Not set")}
                tone={telegram.health?.webhook_set ? 'ok' : telegram.health?.error ? 'bad' : 'wait'}
                onOpen={() => setTab('telegram')}
              />
              <StatusTile
                icon="campaign"
                label={t("Live notices")}
                value={!platformReady ? null : liveNotices === 0 ? t("None") : t("{n} live", { n: liveNotices })}
                tone={liveNotices > 0 ? 'ok' : 'wait'}
                onOpen={() => setTab('notices')}
              />
            </section>

            <section className="grid gap-space-lg lg:grid-cols-5">
              {/* Needs attention */}
              <div className={`${panel} lg:col-span-3 flex flex-col gap-space-md`}>
                <SectionHeader icon="priority_high" title={t("Needs attention")} subtitle={attention.length ? t("{n} items to check", { n: attention.length }) : t("Nothing needs attention")} />
                {attention.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl bg-tertiary-fixed/40 text-on-tertiary-fixed px-space-md py-space-md font-body-md">
                    <Icon name="check_circle" className="text-[20px]" /> {t("All shops look healthy.")}
                  </div>
                ) : (
                  <ul className="flex flex-col gap-space-xs">
                    {attention.slice(0, 8).map((a) => (
                      <li key={a.shop.id + a.text} className="flex flex-wrap items-center justify-between gap-space-sm rounded-xl bg-surface-container-low px-space-md py-space-sm">
                        <div className="flex items-center gap-space-sm min-w-0">
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${a.shop.is_active ? 'bg-primary' : 'bg-error'}`} />
                          <p className="font-body-md text-body-md text-on-surface min-w-0">
                            <strong>{a.shop.name}</strong> <span className="text-on-surface-variant">· {a.text}</span>
                          </p>
                        </div>
                        <button onClick={() => setModal({ type: 'edit', shop: a.shop })} className={`${btnGhost} !py-1 !px-3`}>
                          {t("Review")}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Top shops */}
              <div className={`${panel} lg:col-span-2 flex flex-col gap-space-md`}>
                <SectionHeader icon="leaderboard" title={t("Top shops by revenue")} subtitle={t("Last 7 days")} />
                {topShops.length === 0 ? (
                  <p className="text-on-surface-variant">{t("No shops yet.")}</p>
                ) : (
                  <ol className="flex flex-col gap-space-md">
                    {topShops.map((s, i) => {
                      const max = Math.max(1, topShops[0].revenue)
                      return (
                        <li key={s.id} className="flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-space-sm font-body-md text-body-md text-on-surface">
                            <span className="min-w-0 truncate"><span className="text-on-surface-variant mr-2">{i + 1}</span>{s.name}</span>
                            <span className="font-label-lg text-label-lg shrink-0">{rupeesShort(s.revenue)}</span>
                          </div>
                          <div className="h-2 rounded-full bg-surface-container-high overflow-hidden">
                            <div className="h-full rounded-full bg-gradient-to-r from-primary to-primary-container" style={{ width: `${(s.revenue / max) * 100}%` }} />
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                )}
              </div>
            </section>
          </>
        )}

        {tab === 'shops' && (
          <section className="flex flex-col gap-space-md">
            <div className="flex flex-wrap items-center justify-between gap-space-md">
              <div className="flex items-center gap-space-sm">
                <h2 className="font-headline-md text-headline-md text-on-surface">{t("Shops")}</h2>
                <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high font-label-md text-label-md text-on-surface-variant">{visibleShops.length}</span>
              </div>
              <div className="flex flex-wrap items-center gap-space-sm">
                <div className="relative">
                  <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t("Search shops")}
                    className="bg-surface-container-lowest rounded-full pl-9 pr-4 py-2 font-body-md text-body-md w-60 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
                <div className="inline-flex p-1 bg-surface-container-low rounded-full gap-1">
                  {SHOP_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setFilter(f.id)}
                      aria-pressed={filter === f.id}
                      className={`px-3 py-1.5 rounded-full font-label-md text-label-md transition-colors ${filter === f.id ? 'bg-surface-container-lowest text-on-surface shadow-sm' : 'text-on-surface-variant hover:text-on-surface'}`}
                    >
                      {t(f.label)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {visibleShops.length === 0 ? (
              <div className={`${panel} text-center text-on-surface-variant`}>
                {shops.length === 0 ? t("No shops yet. Create the first one with New shop.") : t("No shops match these filters.")}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-space-md">
                {visibleShops.map((s) => (
                  <ShopCard
                    key={s.id}
                    shop={s}
                    toggling={togglingId === s.id}
                    disabled={togglingId !== null}
                    onOpen={() => navigate(`/${s.slug}`)}
                    onEdit={() => setModal({ type: 'edit', shop: s })}
                    onToggle={() => toggleShop(s)}
                    onClear={() => setModal({ type: 'clear', shop: s })}
                    onBackup={() => backupShop(s)}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'notices' && <NoticesPanel shops={shops} notices={notices} loading={!platformReady} onDone={afterChange} />}

        {tab === 'telegram' && <TelegramPanel health={telegram.health} rows={telegram.shops} loading={!platformReady} />}

        {tab === 'usage' && <UsagePanel dbBytes={dbBytes} />}

        {tab === 'activity' && (
          <section className={`${panel} flex flex-col gap-space-md`}>
            <SectionHeader icon="history" title={t("Activity")} subtitle={t("Recent changes across the platform")}>
              <select value={logShop} onChange={(e) => setLogShop(e.target.value)} className="bg-surface-container-low rounded-lg px-space-md py-2 font-body-md text-body-md">
                <option value="all">{t("All shops")}</option>
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </SectionHeader>
            {visibleAudit.length === 0 && <p className="text-on-surface-variant">{t("Nothing logged yet.")}</p>}
            <ul className="flex flex-col divide-y divide-surface-container">
              {visibleAudit.map((a, i) => (
                <li key={i} className="py-space-sm flex flex-wrap items-center justify-between gap-space-sm">
                  <div className="flex items-center gap-space-sm min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-primary-fixed/60 flex items-center justify-center shrink-0">
                      <Icon name={a.action.includes('clear') ? 'delete_sweep' : a.action.includes('password') ? 'key' : 'history'} className="text-[18px] text-primary" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-label-md text-label-md text-on-surface">{t(ACTION_LABELS[a.action]) || a.action.replaceAll('_', ' ')}</p>
                      <p className="font-body-sm text-body-sm text-on-surface-variant truncate">{a.tenant_id ? shopName(a.tenant_id) : t("Platform")}</p>
                    </div>
                  </div>
                  <span className="font-label-sm text-label-sm text-on-surface-variant">{dateTime(a.created_at)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        </div>
      </div>

      {modal === 'create' && <CreateShopDialog onClose={() => setModal(null)} onCreated={afterChange} />}
      {modal?.type === 'edit' && <EditShopDialog shop={modal.shop} onClose={() => setModal(null)} onSaved={afterChange} />}
      {modal?.type === 'clear' && <ClearDataDialog shop={modal.shop} onClose={() => setModal(null)} onDone={() => load()} />}
    </main>
  )
}

// Shape of the console while its first data loads: header, tabs, key numbers and a panel
function ConsoleSkeleton() {
  return (
    <main className="min-h-screen bg-surface pb-space-xl" role="status" aria-label={t("Loading the console...")}>
      <div className="max-w-7xl mx-auto w-full p-gutter flex flex-col gap-space-lg">
        <div className="rounded-3xl bg-surface-container-low p-space-lg flex flex-wrap items-center justify-between gap-space-md">
          <div className="flex items-center gap-space-md">
            <Skeleton className="h-14 w-14 rounded-2xl" />
            <div className="flex flex-col gap-2">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-3 w-56" />
            </div>
          </div>
          <div className="flex gap-space-sm">
            <Skeleton className="h-10 w-24 rounded-full" />
            <Skeleton className="h-10 w-24 rounded-full" />
          </div>
        </div>
        <div className="flex gap-space-xs overflow-hidden">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-9 w-28 shrink-0 rounded-full" />
          ))}
        </div>
        <section className="grid grid-cols-2 xl:grid-cols-4 gap-space-md">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="rounded-2xl bg-surface-container-lowest shadow-sm p-space-md flex flex-col gap-space-sm">
              <Skeleton className="h-9 w-9 rounded-xl" />
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-6 w-2/3" />
            </div>
          ))}
        </section>
        <section className="rounded-2xl bg-surface-container-lowest shadow-sm p-space-lg">
          <SkeletonRows rows={5} />
        </section>
      </div>
    </main>
  )
}

function noticeState(n) {
  const now = Date.now()
  if (n.ends_at && new Date(n.ends_at) < now) return 'Ended'
  if (new Date(n.starts_at) > now) return 'Upcoming'
  return 'Live'
}

function SectionHeader({ icon, title, subtitle, children }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-space-md">
      <div className="flex items-start gap-space-sm min-w-0">
        <span className="w-10 h-10 shrink-0 rounded-xl bg-primary-fixed text-primary flex items-center justify-center">
          <Icon name={icon} className="text-[20px]" />
        </span>
        <div className="min-w-0">
          <h2 className="font-headline-sm text-headline-sm text-on-surface">{title}</h2>
          {subtitle && <p className="font-body-sm text-body-sm text-on-surface-variant">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  )
}

function NoticesPanel({ shops, notices, loading, onDone }) {
  const [form, setForm] = useState({ kind: 'announcement', title: '', message: '', audience: 'all', starts: '', ends: '' })
  const [busy, setBusy] = useState(false)
  const [, setError] = useToastError()
  const shopName = (id) => shops.find((s) => s.id === id)?.name ?? t("Unknown shop")

  async function publish(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const { error: insertError } = await supabase.from('platform_notices').insert({
      kind: form.kind,
      title: form.title.trim(),
      message: form.message.trim(),
      tenant_id: form.audience === 'all' ? null : form.audience,
      starts_at: form.starts ? new Date(form.starts).toISOString() : new Date().toISOString(),
      ends_at: form.ends ? new Date(form.ends).toISOString() : null,
    })
    setBusy(false)
    if (insertError) return setError(insertError.message)
    setForm({ ...form, title: '', message: '', starts: '', ends: '' })
    onDone(t("Notice published."))
  }

  async function endNow(n) {
    setError('')
    const { error: endError } = await supabase.from('platform_notices').update({ ends_at: new Date().toISOString() }).eq('id', n.id)
    if (endError) return setError(endError.message)
    onDone(t("Notice ended."))
  }

  return (
    <div className="grid gap-space-lg lg:grid-cols-5">
      <section className={`${panel} lg:col-span-2 flex flex-col gap-space-md`}>
        <SectionHeader icon="campaign" title={t("New notice")} subtitle={t("Shown as a banner at the top of each shop.")} />
        <form onSubmit={publish} className="grid gap-space-md">
          <div className="grid grid-cols-2 gap-space-md">
            <label className={labelCls}>
              {t("Type")}
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className={field}>
                <option value="announcement">{t("Announcement")}</option>
                <option value="maintenance">{t("Maintenance")}</option>
              </select>
            </label>
            <label className={labelCls}>
              {t("Send to")}
              <select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} className={field}>
                <option value="all">{t("All shops")}</option>
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
          </div>
          <label className={labelCls}>
            {t("Title")}
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={field} />
          </label>
          <label className={labelCls}>
            {t("Message")}
            <textarea rows={3} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className={field} />
          </label>
          <div className="grid grid-cols-2 gap-space-md">
            <label className={labelCls}>
              {t("Starts (blank = now)")}
              <input type="datetime-local" value={form.starts} onChange={(e) => setForm({ ...form, starts: e.target.value })} className={field} />
            </label>
            <label className={labelCls}>
              {t("Ends (blank = until ended)")}
              <input type="datetime-local" value={form.ends} onChange={(e) => setForm({ ...form, ends: e.target.value })} className={field} />
            </label>
          </div>
          <div className="flex justify-end">
            <button disabled={busy} className={btnPrimary}>
              {busy && <Spinner />}
              {t("Publish notice")}
            </button>
          </div>
        </form>
      </section>

      <section className={`${panel} lg:col-span-3 flex flex-col gap-space-md`}>
        <SectionHeader icon="list_alt" title={t("Recent notices")} subtitle={t("Last 20")} />
        {loading && notices.length === 0 ? (
          <SkeletonRows rows={3} />
        ) : (
          notices.length === 0 && <p className="text-on-surface-variant">{t("No notices yet.")}</p>
        )}
        <ul className="flex flex-col gap-space-sm">
          {notices.map((n) => {
            const state = noticeState(n)
            const tone = state === 'Live' ? 'bg-tertiary-fixed/50 text-on-tertiary-fixed' : state === 'Upcoming' ? 'bg-primary-fixed/50 text-primary' : 'bg-surface-container-low text-on-surface-variant'
            return (
              <li key={n.id} className="rounded-xl bg-surface-container-low px-space-md py-space-sm flex flex-wrap items-center justify-between gap-space-sm">
                <div className="min-w-0">
                  <p className="font-label-lg text-label-lg text-on-surface flex items-center gap-2">
                    <Icon name={n.kind === 'maintenance' ? 'build' : 'campaign'} className="text-[16px] text-primary" />
                    {n.title}
                  </p>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    {n.kind === 'maintenance' ? t("Maintenance") : t("Announcement")} · {n.tenant_id ? shopName(n.tenant_id) : t("All shops")}
                    {n.ends_at ? ` · ${t("Until {time}", { time: dateTime(n.ends_at) })}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`px-2.5 py-0.5 rounded-full font-label-sm text-label-sm ${tone}`}>{t(state)}</span>
                  {state !== 'Ended' && (
                    <button onClick={() => endNow(n)} className={`${btnGhost} !py-1 !px-3`}>
                      {t("End now")}
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

// Supabase plan limits. Source: Supabase pricing and realtime limit pages.
const USAGE_FREE = { messages: 2000000, connections: 200, db: 500 * 1024 * 1024 }
const USAGE_KEY = 'dhabapos-supabase-usage'

function readUsage() {
  try {
    return JSON.parse(localStorage.getItem(USAGE_KEY) || '{}')
  } catch {
    return {}
  }
}

function formatBytes(bytes) {
  if (!bytes) return '0 MB'
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(2)} GB` : `${(bytes / 1024 ** 2).toFixed(0)} MB`
}

function UsageBar({ label, used, limit, pct, detail }) {
  const width = Math.min(100, Math.max(0, pct))
  const tone = pct >= 80 ? 'bg-error' : pct >= 60 ? 'bg-primary' : 'bg-tertiary'
  return (
    <div className="rounded-xl bg-surface-container-low p-space-md flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-space-sm">
        <span className="font-label-md text-label-md text-on-surface">{label}</span>
        <span className="font-label-sm text-label-sm text-on-surface-variant">{detail}</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-container-highest">
        <div className={`h-full rounded-full transition-[width] duration-500 ${tone}`} style={{ width: `${width}%` }} />
      </div>
      <p className="font-label-sm text-label-sm text-on-surface-variant">{t("{pct}% of the Free plan's {limit}", { pct: Math.round(pct), limit: used == null ? '' : limit })}</p>
    </div>
  )
}

function UsagePanel({ dbBytes }) {
  const [entered, setEntered] = useState(readUsage)
  const [probe, setProbe] = useState(null)
  const [probing, setProbing] = useState(false)

  // Asks Supabase's metrics (through a platform-owner-only function) which realtime series exist
  async function checkLive() {
    setProbing(true)
    setProbe(null)
    const { data, error } = await supabase.functions.invoke('realtime-metrics-probe')
    setProbing(false)
    setProbe(error ? { error: error.message } : data)
  }
  const messages = Number(entered.messages) || 0
  const connections = Number(entered.connections) || 0
  const msgPct = (messages / USAGE_FREE.messages) * 100
  const connPct = (connections / USAGE_FREE.connections) * 100
  const dbPct = ((dbBytes || 0) / USAGE_FREE.db) * 100
  const worst = Math.max(msgPct, connPct, dbPct)
  const verdict =
    worst >= 80
      ? { tone: 'bg-error-container text-on-error-container', icon: 'trending_up', text: t('Consider upgrading to Pro. A limit is above 80% of the Free plan.') }
      : worst >= 60
        ? { tone: 'bg-primary-fixed text-on-primary-fixed', icon: 'visibility', text: t('Getting close. Check again before the month ends.') }
        : { tone: 'bg-tertiary-fixed/50 text-on-tertiary-fixed', icon: 'check_circle', text: t('Stay on Free. Everything is well within the limits.') }

  function update(key, value) {
    const next = { ...entered, [key]: value }
    setEntered(next)
    try {
      localStorage.setItem(USAGE_KEY, JSON.stringify(next))
    } catch {
      // Not remembered on this device; still shown for this visit
    }
  }

  return (
    <div className="flex flex-col gap-space-lg">
      <section className={`${panel} flex flex-col gap-space-md`}>
        <SectionHeader icon="monitoring" title={t("Supabase usage")} subtitle={t("Enter the figures from the Usage page in Supabase. The database size is read live.")}>
          <a
            href="https://supabase.com/dashboard/project/hfduptdjrcqbiuoqdxku"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-surface-container-high px-3 py-2 font-label-md text-label-md text-on-surface hover:bg-surface-container-highest"
          >
            <Icon name="open_in_new" className="text-[16px]" />
            {t("Open Supabase")}
          </a>
        </SectionHeader>

        <div className={`rounded-xl p-space-md flex items-start gap-space-sm ${verdict.tone}`}>
          <Icon name={verdict.icon} className="text-[22px] mt-0.5" />
          <p className="font-body-md text-body-md">{verdict.text}</p>
        </div>

        <div className="flex flex-col gap-space-sm rounded-xl bg-surface-container-low p-space-md">
          <div className="flex flex-wrap items-center justify-between gap-space-sm">
            <span className="font-label-md text-label-md text-on-surface">{t("Live realtime connections")}</span>
            <button
              type="button"
              onClick={checkLive}
              disabled={probing}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 font-label-md text-label-md text-on-primary disabled:opacity-50"
            >
              {probing && <Spinner />}
              {probing ? t("Checking...") : t("Check live metrics")}
            </button>
          </div>
          {probe && probe.error && <p className="font-body-sm text-body-sm text-error">{probe.error}</p>}
          {probe && !probe.error && (
            probe.realtime_related?.length ? (
              <div className="flex flex-col gap-1">
                <p className="font-body-sm text-body-sm text-on-surface-variant">{t("Supabase reports these realtime series:")}</p>
                <ul className="font-mono text-xs text-on-surface break-all">
                  {probe.realtime_related.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                {t("Supabase's metrics did not return a realtime connection count ({n} series checked). Use the Usage page figure above for now.", { n: probe.total_series ?? 0 })}
              </p>
            )
          )}
        </div>

        <div className="grid gap-space-md md:grid-cols-2">
          <div className="flex flex-col gap-space-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label-md text-label-md text-on-surface-variant">{t("Realtime messages this month")}</span>
              <input type="number" min="0" inputMode="numeric" value={entered.messages ?? ''} onChange={(e) => update('messages', e.target.value)} placeholder="0" className="rounded-lg bg-surface-container-low px-space-md py-2.5 font-body-md text-body-md text-on-surface" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label-md text-label-md text-on-surface-variant">{t("Highest concurrent connections")}</span>
              <input type="number" min="0" inputMode="numeric" value={entered.connections ?? ''} onChange={(e) => update('connections', e.target.value)} placeholder="0" className="rounded-lg bg-surface-container-low px-space-md py-2.5 font-body-md text-body-md text-on-surface" />
            </label>
          </div>
          <div className="flex flex-col gap-space-sm">
            <UsageBar label={t("Realtime messages")} used={messages} limit="2M" pct={msgPct} detail={`${messages.toLocaleString('en-IN')} / 2M`} />
            <UsageBar label={t("Peak connections")} used={connections} limit="200" pct={connPct} detail={`${connections} / 200`} />
          </div>
        </div>

        <UsageBar label={t("Database size")} used={dbBytes} limit="500 MB" pct={dbPct} detail={dbBytes == null ? t("Loading...") : `${formatBytes(dbBytes)} / 500 MB`} />
        <p className="font-label-sm text-label-sm text-on-surface-variant">{t("Each open shop tab uses one realtime connection, so a busy day with many staff can push connections up quickly.")}</p>
      </section>

      <section className={`${panel} flex flex-col gap-space-md`}>
        <SectionHeader icon="compare_arrows" title={t("Free or Pro")} subtitle={t("Limits that matter for this app. Pro is billed per organization, plus usage beyond the included amounts.")} />
        <div className="overflow-x-auto">
          <table className="w-full text-left font-body-md text-body-md">
            <thead>
              <tr className="text-on-surface-variant">
                <th className="py-2 font-label-md">{t("Limit")}</th>
                <th className="py-2 font-label-md">{t("Free")}</th>
                <th className="py-2 font-label-md">{t("Pro")}</th>
              </tr>
            </thead>
            <tbody className="text-on-surface">
              <tr className="border-t border-outline-variant/40"><td className="py-2">{t("Realtime messages a month")}</td><td>2 million</td><td>5 million, then $2.50 per million</td></tr>
              <tr className="border-t border-outline-variant/40"><td className="py-2">{t("Realtime peak connections")}</td><td>200</td><td>500, then $10 per 1,000</td></tr>
              <tr className="border-t border-outline-variant/40"><td className="py-2">{t("Database size")}</td><td>500 MB</td><td>8 GB per project</td></tr>
              <tr className="border-t border-outline-variant/40"><td className="py-2">{t("Bandwidth")}</td><td>5 GB a month</td><td>250 GB a month</td></tr>
              <tr className="border-t border-outline-variant/40"><td className="py-2">{t("Price")}</td><td>$0</td><td>$25 a month per organization</td></tr>
            </tbody>
          </table>
        </div>
        <p className="font-label-sm text-label-sm text-on-surface-variant">{t("Upgrade when a limit stays above 80%, or when the Free plan's pause after a week of inactivity would hurt a live shop.")}</p>
      </section>
    </div>
  )
}

function TelegramPanel({ health, rows, loading }) {
  return (
    <div className="flex flex-col gap-space-lg">
      <section className={`${panel} flex flex-col gap-space-md`}>
        <SectionHeader icon="send" title={t("Telegram bot")} subtitle={t("One bot serves every shop, so the webhook status is shared by all of them.")} />
        {!health ? (
          <div className="grid gap-space-sm sm:grid-cols-3" role="status" aria-label={t("Checking the bot...")}>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-20 w-full rounded-xl" />
            ))}
          </div>
        ) : health.error ? (
          <p className="text-error">{health.error}</p>
        ) : (
          <div className="grid gap-space-sm sm:grid-cols-3">
            <div className="rounded-xl bg-surface-container-low p-space-md">
              <p className="font-label-sm text-label-sm text-on-surface-variant uppercase">{t("Webhook")}</p>
              <p className={`font-headline-sm text-headline-sm ${health.webhook_set ? 'text-success' : 'text-error'}`}>{health.webhook_set ? t("Working") : t("Not set")}</p>
            </div>
            <div className="rounded-xl bg-surface-container-low p-space-md">
              <p className="font-label-sm text-label-sm text-on-surface-variant uppercase">{t("Updates waiting")}</p>
              <p className="font-headline-sm text-headline-sm text-on-surface">{health.pending_updates}</p>
            </div>
            <div className="rounded-xl bg-surface-container-low p-space-md min-w-0">
              <p className="font-label-sm text-label-sm text-on-surface-variant uppercase">{t("Last error")}</p>
              <p className="font-body-sm text-body-sm text-on-surface break-words">
                {health.last_error ? `${health.last_error}${health.last_error_at ? ` · ${dateTime(health.last_error_at)}` : ''}` : t("None")}
              </p>
            </div>
          </div>
        )}
      </section>

      <section className={`${panel} flex flex-col gap-space-md`}>
        <SectionHeader icon="groups" title={t("Shops and alerts")} subtitle={t("Connected chats and the last alert each shop received")} />
        {loading && rows.length === 0 ? (
          <div className="grid gap-space-sm md:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full rounded-xl" />
            ))}
          </div>
        ) : (
        <ul className="grid gap-space-sm md:grid-cols-2">
          {rows.map((r) => (
            <li key={r.out_tenant_id} className="rounded-xl bg-surface-container-low px-space-md py-space-sm flex items-center justify-between gap-space-sm">
              <div className="min-w-0">
                <p className="font-label-lg text-label-lg text-on-surface truncate">{r.out_name}</p>
                <p className="font-body-sm text-body-sm text-on-surface-variant">
                  {r.out_last_alert_at ? t("Last alert {time}", { time: dateTime(r.out_last_alert_at) }) : t("No alerts yet")}
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary font-label-sm text-label-sm shrink-0">
                {t("{n} chats connected", { n: Number(r.out_chats) })}
              </span>
            </li>
          ))}
        </ul>
        )}
      </section>
    </div>
  )
}

const TONES = {
  primary: 'bg-primary-fixed text-primary',
  secondary: 'bg-secondary-container text-on-secondary-container',
  tertiary: 'bg-tertiary-fixed text-on-tertiary-fixed',
}

const GLOWS = {
  primary: 'bg-primary/10',
  secondary: 'bg-secondary/10',
  tertiary: 'bg-tertiary/10',
}

function Kpi({ icon, label, value, sub, tone }) {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-surface-container-lowest p-space-lg shadow-sm">
      <span className={`pointer-events-none absolute -right-6 -top-6 w-24 h-24 rounded-full ${GLOWS[tone]}`} />
      <span className={`relative w-10 h-10 rounded-xl flex items-center justify-center ${TONES[tone]}`}>
        <Icon name={icon} className="text-[20px]" />
      </span>
      <p className="relative font-label-md text-label-md text-on-surface-variant mt-space-md">{label}</p>
      <p className="relative font-headline-md text-headline-md text-on-surface">{value}</p>
      <p className="relative font-body-sm text-body-sm text-on-surface-variant">{sub}</p>
    </div>
  )
}

function StatusTile({ icon, label, value, tone, onOpen }) {
  const dot = { ok: 'bg-success', bad: 'bg-error', wait: 'bg-outline' }[tone] ?? 'bg-outline'
  return (
    <button onClick={onOpen} className="flex items-center justify-between gap-space-md rounded-2xl bg-surface-container-lowest shadow-sm p-space-md text-left hover:bg-surface-container-low transition-colors">
      <span className="flex items-center gap-space-sm min-w-0">
        <span className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center shrink-0">
          <Icon name={icon} className="text-[20px] text-primary" />
        </span>
        <span className="min-w-0">
          <span className="block font-label-md text-label-md text-on-surface-variant">{label}</span>
          {value == null ? (
            <Skeleton className="block h-5 w-24 mt-0.5" />
          ) : (
            <span className="block font-label-lg text-label-lg text-on-surface page-enter">{value}</span>
          )}
        </span>
      </span>
      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dot}`} />
    </button>
  )
}

function StatusPill({ shop }) {
  if (!shop.is_active) return <span className="px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container font-label-sm text-label-sm shrink-0">{t("Suspended")}</span>
  if (shop.staff === 0) return <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary font-label-sm text-label-sm shrink-0">{t("No staff")}</span>
  if (shop.bills === 0) return <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high text-secondary font-label-sm text-label-sm shrink-0">{t("No sales (7d)")}</span>
  return <span className="px-2.5 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed font-label-sm text-label-sm shrink-0">{t("Active")}</span>
}

function Metric({ icon, label, value }) {
  return (
    <div className="rounded-xl bg-surface-container-low p-space-sm min-w-0">
      <div className="flex items-center gap-1 text-on-surface-variant">
        <Icon name={icon} className="text-[14px]" />
        <span className="font-label-sm text-label-sm truncate">{label}</span>
      </div>
      <p className="font-numeric-pos-md text-numeric-pos-md text-on-surface mt-1 truncate">{value}</p>
    </div>
  )
}

function IconAction({ icon, label, onClick, disabled, spinning, danger, className = '' }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={`${btn} !py-1.5 !px-2.5 font-label-md ${danger ? 'text-error hover:bg-error-container' : 'bg-surface-container text-on-surface hover:bg-surface-container-high'} ${className}`}
    >
      {spinning ? <Spinner /> : <Icon name={icon} className="text-[16px]" />}
      {label}
    </button>
  )
}

function ShopCard({ shop, toggling, disabled, onOpen, onEdit, onToggle, onClear, onBackup }) {
  const band = shop.is_active ? 'from-primary to-primary-container' : 'from-on-surface-variant to-surface-variant'
  return (
    <article className={`overflow-hidden rounded-2xl bg-surface-container-lowest shadow-sm flex flex-col ${shop.is_active ? '' : 'opacity-80'}`}>
      <div className={`h-1.5 bg-gradient-to-r ${band}`} />
      <div className="p-space-md flex flex-col gap-space-md">
        <div className="flex items-start justify-between gap-space-sm">
          <div className="flex items-center gap-space-sm min-w-0">
            <span className={`w-12 h-12 shrink-0 rounded-2xl bg-gradient-to-br ${band} text-on-primary flex items-center justify-center font-headline-sm text-headline-sm`}>
              {shop.name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="font-headline-sm text-headline-sm text-on-surface truncate">{shop.name}</p>
              <p className="font-body-sm text-body-sm text-on-surface-variant truncate">/{shop.slug}</p>
            </div>
          </div>
          <StatusPill shop={shop} />
        </div>

        <div className="grid grid-cols-3 gap-space-xs">
          <Metric icon="groups" label={t("Staff")} value={shop.staff} />
          <Metric icon="receipt_long" label={t("Bills 7d")} value={shop.bills} />
          <Metric icon="payments" label={t("Revenue 7d")} value={rupeesShort(shop.revenue)} />
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-space-sm border-t border-surface-container">
          <button onClick={onOpen} className={`${btnPrimary} !py-1.5`}>
            <Icon name="open_in_new" className="text-[16px]" /> Open
          </button>
          <IconAction icon="edit" label={t("Edit")} onClick={onEdit} />
          <IconAction icon="backup" label={t("Backup")} onClick={onBackup} />
          <IconAction
            icon={shop.is_active ? 'pause_circle' : 'play_circle'}
            label={shop.is_active ? t("Suspend") : t("Activate")}
            onClick={onToggle}
            disabled={disabled}
            spinning={toggling}
          />
          <IconAction icon="delete_sweep" label={t("Clear data")} onClick={onClear} danger className="ml-auto" />
        </div>
      </div>
    </article>
  )
}

// Shared dialog frame
function Modal({ title, subtitle, onClose, children, wide, actions }) {
  return (
    <Sheet title={title} subtitle={subtitle} onClose={onClose} wide={wide} actions={actions}>
      {children}
    </Sheet>
  )
}

function CreateShopDialog({ onClose, onCreated }) {
  const blank = { name: '', slug: '', tagline: '', adminName: '', adminEmail: '', adminPassword: '' }
  const [form, setForm] = useState(blank)
  const [busy, setBusy] = useState(false)
  const [, setError] = useToastError()

  async function submit(e) {
    e.preventDefault()
    setError('')
    const slug = form.slug.trim().toLowerCase()
    if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug) || RESERVED_SLUGS.includes(slug)) {
      return setError(t("Shop code: 3 to 40 letters, numbers or dashes, and not a reserved word."))
    }
    setBusy(true)
    const { data: tenant, error: tenantError } = await supabase
      .from('tenants')
      .insert({ slug, name: form.name.trim(), tagline: form.tagline.trim() })
      .select('id')
      .single()
    if (tenantError) {
      setBusy(false)
      return setError(tenantError.message)
    }
    try {
      await manageUsers({
        action: 'create_user',
        tenant_id: tenant.id,
        email: form.adminEmail.trim(),
        password: form.adminPassword,
        full_name: form.adminName.trim(),
        role: 'admin',
      })
      onCreated(t("Shop {name} created. Open it at /{slug}", { name: form.name.trim(), slug }))
    } catch (err) {
      setBusy(false)
      setError(`The shop was created, but its Admin could not be added: ${err.message}`)
    }
  }

  return (
    <Modal
      title={t("New shop")}
      subtitle={t("Creates the shop and its first Admin. You can add more staff later.")}
      onClose={busy ? () => {} : onClose}
      wide
      actions={
        <>
          <button type="button" onClick={onClose} disabled={busy} className={sheetCancelBtn}>{t("Cancel")}</button>
          <button type="submit" form="create-shop-form" disabled={busy} className={sheetSaveBtn}>{busy ? t("Creating...") : t("Create shop")}</button>
        </>
      }
    >
      <form id="create-shop-form" onSubmit={submit} className="grid gap-space-md md:grid-cols-2">
        <label className={labelCls}>
          {t("Shop name")}
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} />
        </label>
        <label className={labelCls}>
          Shop code (web address)
          <input required value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder={t("e.g. newdhaba")} className={field} />
        </label>
        <label className={`${labelCls} md:col-span-2`}>
          {t("Tagline")}
          <input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} className={field} />
        </label>
        <label className={labelCls}>
          {t("First Admin name")}
          <input required value={form.adminName} onChange={(e) => setForm({ ...form, adminName: e.target.value })} className={field} />
        </label>
        <label className={labelCls}>
          {t("First Admin email")}
          <input required type="email" value={form.adminEmail} onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} className={field} />
        </label>
        <label className={`${labelCls} md:col-span-2`}>
          Temporary password (at least 8 characters)
          <input required minLength={8} value={form.adminPassword} onChange={(e) => setForm({ ...form, adminPassword: e.target.value })} className={field} />
        </label>
        <div className="md:col-span-2 flex justify-end gap-space-sm max-sm:hidden sticky bottom-0 z-10 -mx-space-md sm:-mx-space-lg px-space-md sm:px-space-lg pt-space-sm pb-[max(env(safe-area-inset-bottom),0.75rem)] bg-surface-container-lowest border-t border-outline-variant/60 shadow-[0_-10px_16px_-8px_rgba(0,0,0,0.18)]">
          <button type="button" onClick={onClose} disabled={busy} className={btnGhost}>{t("Cancel")}</button>
          <button disabled={busy} className={btnPrimary}>
            {busy && <Spinner />}
            {busy ? t("Creating...") : t("Create shop")}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function EditShopDialog({ shop, onClose, onSaved }) {
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [, setError] = useToastError()

  useEffect(() => {
    supabase
      .from('tenants')
      .select('name, tagline, address, gstin, primary_color, primary_color_dark, logo_url, features')
      .eq('id', shop.id)
      .single()
      .then(({ data, error: loadError }) => {
        if (loadError) setError(loadError.message)
        else setForm({ ...data, address: data.address ?? '', gstin: data.gstin ?? '', tagline: data.tagline ?? '' })
      })
  }, [shop.id])

  async function save(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const { error: saveError } = await supabase.rpc('update_tenant_branding', {
      p_tenant: shop.id,
      p_name: form.name,
      p_tagline: form.tagline,
      p_logo_url: form.logo_url,
      p_primary_color: form.primary_color,
      p_address: form.address,
      p_gstin: form.gstin,
    })
    if (saveError) {
      setBusy(false)
      return setError(saveError.message)
    }
    const { error: darkError } = await supabase.rpc('update_tenant_dark_colour', { p_tenant: shop.id, p_color: form.primary_color_dark || null })
    if (darkError) {
      setBusy(false)
      return setError(darkError.message)
    }
    const { error: featureError } = await supabase.from('tenants').update({ features: form.features ?? {} }).eq('id', shop.id)
    setBusy(false)
    if (featureError) return setError(featureError.message)
    onSaved(t("{name} details saved.", { name: form.name }))
  }

  return (
    <Modal
      title={t("Edit {name}", { name: shop.name })}
      subtitle={t("Shop code /{slug} stays the same.", { slug: shop.slug })}
      onClose={onClose}
      wide
      actions={
        <>
          <button type="button" onClick={onClose} className={sheetCancelBtn}>{t("Cancel")}</button>
          <button type="submit" form="edit-shop-form" disabled={busy || !form} className={sheetSaveBtn}>{busy ? t("Saving...") : t("Save details")}</button>
        </>
      }
    >
      {!form ? (
        <div className="grid gap-space-md md:grid-cols-2" role="status" aria-label={t("Loading details...")}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-3 w-1/3" />
              <Skeleton className="h-11 w-full rounded-lg" />
            </div>
          ))}
        </div>
      ) : (
        <form id="edit-shop-form" onSubmit={save} className="grid gap-space-md md:grid-cols-2">
          <label className={labelCls}>
            {t("Shop name")}
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} />
          </label>
          <label className={labelCls}>
            {t("Tagline")}
            <input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} className={field} />
          </label>
          <label className={`${labelCls} md:col-span-2`}>
            {t("Address")}
            <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={field} />
          </label>
          <label className={labelCls}>
            {t("GSTIN")}
            <input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} className={field} />
          </label>
          <div className="md:col-span-2 grid gap-space-md md:grid-cols-2">
            <ColourPicker label={t("Brand colour (light mode)")} value={form.primary_color} presets={LIGHT_PRESETS} onChange={(c) => setForm({ ...form, primary_color: c })} />
            <ColourPicker label={t("Brand colour (dark mode)")} value={form.primary_color_dark} fallback={lighten(form.primary_color)} presets={DARK_PRESETS} allowAuto onChange={(c) => setForm({ ...form, primary_color_dark: c })} />
          </div>
          <fieldset className="md:col-span-2 flex flex-col gap-space-sm">
            <legend className="font-label-md text-label-md text-on-surface-variant">{t("Features for this shop")}</legend>
            <p className="font-body-sm text-body-sm text-on-surface-variant">{t("A feature that is off is hidden in the shop, and the server refuses it too.")}</p>
            {FEATURES.map(([key, label]) => (
              <label key={key} className="flex items-center justify-between gap-space-md bg-surface-container-low rounded-lg px-space-md py-2.5">
                <span className="font-body-md text-body-md text-on-surface">{t(label)}</span>
                <input
                  type="checkbox"
                  checked={form.features?.[key] !== false}
                  onChange={(e) => setForm({ ...form, features: { ...form.features, [key]: e.target.checked } })}
                  className="h-5 w-5 accent-primary"
                />
              </label>
            ))}
          </fieldset>
          <div className="md:col-span-2 flex justify-end gap-space-sm max-sm:hidden sticky bottom-0 z-10 -mx-space-md sm:-mx-space-lg px-space-md sm:px-space-lg pt-space-sm pb-[max(env(safe-area-inset-bottom),0.75rem)] bg-surface-container-lowest border-t border-outline-variant/60 shadow-[0_-10px_16px_-8px_rgba(0,0,0,0.18)]">
            <button type="button" onClick={onClose} className={btnGhost}>{t("Cancel")}</button>
            <button disabled={busy} className={btnPrimary}>
              {busy && <Spinner />}
              {busy ? t("Saving...") : t("Save details")}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}

function ClearDataDialog({ shop, onClose, onDone }) {
  const [picked, setPicked] = useState({})
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [, setError] = useToastError()
  const [result, setResult] = useState(null)

  const chosen = CLEAR_OPTIONS.filter((o) => picked[o.id]).map((o) => o.id)
  const ready = chosen.length > 0 && typed.trim() === shop.slug && !busy

  async function clear() {
    setError('')
    setResult(null)
    setBusy(true)
    try {
      const dataScopes = chosen.filter((id) => id !== 'users')
      let counts = null
      if (dataScopes.length) {
        const { data, error: rpcError } = await supabase.rpc('admin_clear_tenant', { p_tenant: shop.id, p_scope: dataScopes })
        if (rpcError) throw rpcError
        counts = data
      }
      if (chosen.includes('users')) {
        await manageUsers({ action: 'clear_users', tenant_id: shop.id })
      }
      setResult(counts ? `Cleared: ${Object.entries(counts).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k.replaceAll('_', ' ')}`).join(', ') || t("nothing to clear")}` : t("Staff logins deleted."))
      setPicked({})
      setTyped('')
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={`Clear data for ${shop.name}`}
      subtitle={t("This cannot be undone. The shop, its branding and settings stay.")}
      onClose={busy ? () => {} : onClose}
      actions={
        <>
          <button type="button" onClick={onClose} disabled={busy} className={sheetCancelBtn}>{t("Close")}</button>
          <button type="button" onClick={clear} disabled={!ready} className={sheetSaveBtn}>{busy ? t("Clearing...") : t("Clear selected data")}</button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        {CLEAR_OPTIONS.map((o) => (
          <label key={o.id} className={`flex items-start gap-3 p-space-sm rounded-lg cursor-pointer ${picked[o.id] ? 'bg-error-container/40' : 'bg-surface-container-low'}`}>
            <input type="checkbox" className="mt-1 accent-[var(--color-error)]" checked={!!picked[o.id]} onChange={(e) => setPicked({ ...picked, [o.id]: e.target.checked })} />
            <span className="flex flex-col">
              <span className="font-label-lg text-label-lg text-on-surface">{t(o.label)}</span>
              <span className="font-body-sm text-body-sm text-on-surface-variant">{t(o.note)}</span>
            </span>
          </label>
        ))}
      </div>

      <label className={labelCls}>
        Type <strong className="text-on-surface">{shop.slug}</strong> to confirm
        <input value={typed} onChange={(e) => setTyped(e.target.value)} className={field} placeholder={shop.slug} />
      </label>

      {result && <p className="text-sm text-success">{result}</p>}

      <div className="flex justify-end gap-space-sm max-sm:hidden sticky bottom-0 z-10 -mx-space-md sm:-mx-space-lg px-space-md sm:px-space-lg pt-space-sm pb-[max(env(safe-area-inset-bottom),0.75rem)] bg-surface-container-lowest border-t border-outline-variant/60 shadow-[0_-10px_16px_-8px_rgba(0,0,0,0.18)]">
        <button onClick={onClose} disabled={busy} className={btnGhost}>{t("Close")}</button>
        <button onClick={clear} disabled={!ready} className="inline-flex items-center gap-2 px-space-md py-2 rounded-lg bg-error text-on-error font-label-lg text-label-lg disabled:opacity-40">
          {busy && <Spinner />}
          Clear selected data
        </button>
      </div>
    </Modal>
  )
}
