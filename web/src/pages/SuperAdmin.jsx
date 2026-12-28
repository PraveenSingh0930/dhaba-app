import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import Icon from '../components/Icon'
import Spinner from '../components/Spinner'
import { navigate, RESERVED_SLUGS } from '../lib/router'
import { manageUsers } from '../lib/users'
import { rupeesShort, dateTime, downloadCsv } from '../lib/format'
import Login from './Login'
import { PageSkeleton, ScreenLoader } from '../components/Skeleton'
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
const btnDanger = `${btn} text-error hover:bg-error-container`
const panel = 'bg-surface-container-lowest rounded-xl shadow-sm p-space-lg'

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
  const [shops, setShops] = useState([])
  const [audit, setAudit] = useState([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [logShop, setLogShop] = useState('all')
  const [message, setMessage] = useState('')
  const [, setError] = useToastError()
  const [togglingId, setTogglingId] = useState(null)
  const [modal, setModal] = useState(null) // 'create' | { type: 'edit' | 'clear', shop }
  const [ready, setReady] = useState(false)

  async function load() {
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

  if (!ready) return <main className="min-h-screen bg-surface"><div className="max-w-7xl mx-auto w-full p-gutter"><PageSkeleton variant="cards" /></div></main>
  return (
    <main className="min-h-screen bg-surface">
      <div className="max-w-7xl mx-auto w-full p-gutter flex flex-col gap-space-lg">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-space-md">
          <div className="flex items-center gap-space-md">
            <img src="/dhabapos-wordmark.svg" alt="DhabaPOS" className="h-12 w-auto" />
            <div>
              <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">{t("Platform console")}</h1>
              <p className="font-body-sm text-body-sm text-on-surface-variant">Signed in as {profile.full_name || t("Platform owner")}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-space-sm">
            <button onClick={exportShops} className={btnGhost}>
              <Icon name="download" className="text-[18px]" /> Export
            </button>
            <button onClick={() => navigate('/')} className={btnGhost}>
              <Icon name="storefront" className="text-[18px]" /> Shop entry
            </button>
            <button onClick={() => setModal('create')} className={btnPrimary}>
              <Icon name="add" className="text-[18px]" /> New shop
            </button>
            <button onClick={onSignOut} disabled={signingOut} className={btnGhost}>
              {signingOut ? <Spinner /> : <Icon name="logout" className="text-[18px]" />} Sign out
            </button>
          </div>
        </header>

        {message && (
          <div className="flex items-center justify-between gap-space-md rounded-lg bg-tertiary-fixed/40 text-on-tertiary-fixed px-space-md py-space-sm">
            <span className="font-label-md text-label-md">{message}</span>
            <button onClick={() => setMessage('')} className="p-1 rounded hover:bg-black/5" aria-label={t("Dismiss")}>
              <Icon name="close" className="text-[18px]" />
            </button>
          </div>
        )}

        {/* Key numbers */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-space-md">
          <Kpi icon="storefront" label={t("Active shops")} value={t("{active} of {total}", { active: totals.active, total: totals.total })} sub={t("shops live")} tone="primary" />
          <Kpi icon="groups" label={t("Staff accounts")} value={totals.staff} sub={t("across all shops")} tone="secondary" />
          <Kpi icon="receipt_long" label={t("Bills (7 days)")} value={totals.bills} sub={t("all shops")} tone="tertiary" />
          <Kpi icon="payments" label={t("Revenue (7 days)")} value={rupeesShort(totals.revenue)} sub={t("all shops")} tone="primary" />
        </section>

        {/* Needs attention */}
        {attention.length > 0 && (
          <section className="rounded-xl bg-primary-fixed/40 p-space-lg flex flex-col gap-space-sm">
            <h2 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-2">
              <Icon name="priority_high" className="text-primary text-[20px]" /> Needs attention
            </h2>
            <ul className="flex flex-col gap-1">
              {attention.slice(0, 6).map((a) => (
                <li key={a.shop.id + a.text} className="flex flex-wrap items-center justify-between gap-space-sm font-body-md text-body-md text-on-surface">
                  <span>
                    <strong>{a.shop.name}</strong> · {a.text}
                  </span>
                  <button onClick={() => setModal({ type: 'edit', shop: a.shop })} className="font-label-md text-label-md text-primary hover:underline">
                    {t("Review")}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Shops */}
        <section className="flex flex-col gap-space-md">
          <div className="flex flex-wrap items-center justify-between gap-space-md">
            <h2 className="font-headline-md text-headline-md text-on-surface">{t("Shops")}</h2>
            <div className="flex flex-wrap items-center gap-space-sm">
              <div className="relative">
                <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("Search shops")}
                  className="bg-surface-container-lowest rounded-lg pl-9 pr-3 py-2 font-body-md text-body-md w-56 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
              <div className="inline-flex p-1 bg-surface-container-low rounded-lg gap-1">
                {[
                  { id: 'all', label: t("All") },
                  { id: 'active', label: t("Active") },
                  { id: 'quiet', label: t("No sales") },
                  { id: 'suspended', label: t("Suspended") },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setFilter(f.id)}
                    className={`px-3 py-1.5 rounded-md font-label-md text-label-md transition-colors ${
                      filter === f.id ? 'bg-surface-container-lowest text-on-surface shadow-sm' : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {f.label}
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
                />
              ))}
            </div>
          )}
        </section>

        {/* Activity */}
        <section className={`${panel} flex flex-col gap-space-md`}>
          <div className="flex flex-wrap items-center justify-between gap-space-md">
            <div>
              <h2 className="font-headline-sm text-headline-sm text-on-surface">{t("Activity")}</h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant">{t("Recent changes across the platform")}</p>
            </div>
            <select
              value={logShop}
              onChange={(e) => setLogShop(e.target.value)}
              className="bg-surface-container-low rounded-lg px-space-md py-2 font-body-md text-body-md"
            >
              <option value="all">{t("All shops")}</option>
              {shops.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          {visibleAudit.length === 0 && <p className="text-on-surface-variant">{t("Nothing logged yet.")}</p>}
          <ul className="flex flex-col divide-y divide-surface-container">
            {visibleAudit.map((a, i) => (
              <li key={i} className="py-space-sm flex flex-wrap items-center justify-between gap-space-sm">
                <div className="flex items-center gap-space-sm min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center shrink-0">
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
      </div>

      {modal === 'create' && <CreateShopDialog onClose={() => setModal(null)} onCreated={afterChange} />}
      {modal?.type === 'edit' && <EditShopDialog shop={modal.shop} onClose={() => setModal(null)} onSaved={afterChange} />}
      {modal?.type === 'clear' && <ClearDataDialog shop={modal.shop} onClose={() => setModal(null)} onDone={() => load()} />}
    </main>
  )
}

const TONES = {
  primary: 'bg-primary-fixed text-primary',
  secondary: 'bg-secondary-container text-on-secondary-container',
  tertiary: 'bg-tertiary-fixed text-on-tertiary-fixed',
}

function Kpi({ icon, label, value, sub, tone }) {
  return (
    <div className={panel}>
      <div className="flex items-center justify-between">
        <span className="font-label-md text-label-md text-on-surface-variant">{label}</span>
        <span className={`w-9 h-9 rounded-lg flex items-center justify-center ${TONES[tone]}`}>
          <Icon name={icon} className="text-[20px]" />
        </span>
      </div>
      <p className="font-headline-md text-headline-md text-on-surface mt-space-sm">{value}</p>
      <p className="font-body-sm text-body-sm text-on-surface-variant">{sub}</p>
    </div>
  )
}

function StatusPill({ shop }) {
  if (!shop.is_active) return <span className="px-2 py-0.5 rounded-full bg-error-container text-on-error-container font-label-sm text-label-sm">{t("Suspended")}</span>
  if (shop.staff === 0) return <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary font-label-sm text-label-sm">{t("No staff")}</span>
  if (shop.bills === 0) return <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-secondary font-label-sm text-label-sm">No sales (7d)</span>
  return <span className="px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed font-label-sm text-label-sm">{t("Active")}</span>
}

function ShopCard({ shop, toggling, disabled, onOpen, onEdit, onToggle, onClear }) {
  return (
    <article className={`rounded-xl p-space-md flex flex-col gap-space-md shadow-sm ${shop.is_active ? 'bg-surface-container-lowest' : 'bg-surface-container-low'}`}>
      <div className="flex items-start justify-between gap-space-sm">
        <div className="flex items-center gap-space-sm min-w-0">
          <span className="w-11 h-11 shrink-0 rounded-xl bg-primary text-on-primary flex items-center justify-center font-headline-sm text-headline-sm">
            {shop.name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="font-headline-sm text-headline-sm text-on-surface truncate">{shop.name}</p>
            <p className="font-body-sm text-body-sm text-on-surface-variant truncate">/{shop.slug}</p>
          </div>
        </div>
        <StatusPill shop={shop} />
      </div>

      <div className="grid grid-cols-3 gap-space-xs bg-surface-container-low rounded-lg p-space-sm text-center">
        <div>
          <p className="font-label-sm text-label-sm text-on-surface-variant">{t("Staff")}</p>
          <p className="font-numeric-pos-md text-numeric-pos-md text-on-surface">{shop.staff}</p>
        </div>
        <div>
          <p className="font-label-sm text-label-sm text-on-surface-variant">{t("Bills 7d")}</p>
          <p className="font-numeric-pos-md text-numeric-pos-md text-on-surface">{shop.bills}</p>
        </div>
        <div>
          <p className="font-label-sm text-label-sm text-on-surface-variant">{t("Revenue 7d")}</p>
          <p className="font-numeric-pos-md text-numeric-pos-md text-on-surface">{rupeesShort(shop.revenue)}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onOpen} className={`${btnPrimary} !py-1.5`}>
          <Icon name="open_in_new" className="text-[16px]" /> Open
        </button>
        <button onClick={onEdit} className={`${btnGhost} !py-1.5`}>
          <Icon name="edit" className="text-[16px]" /> Edit
        </button>
        <button onClick={onToggle} disabled={disabled} className={`${btnGhost} !py-1.5`}>
          {toggling ? <Spinner className="text-[16px]" /> : <Icon name={shop.is_active ? 'pause_circle' : 'play_circle'} className="text-[16px]" />}
          {shop.is_active ? t("Suspend") : t("Activate")}
        </button>
        <button onClick={onClear} className={`${btnDanger} !py-1.5 ml-auto`}>
          <Icon name="delete_sweep" className="text-[16px]" /> Clear data
        </button>
      </div>
    </article>
  )
}

// Shared dialog frame
function Modal({ title, subtitle, onClose, children, wide }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-space-md bg-inverse-surface/50" onClick={onClose}>
      <div
        className={`w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} max-h-[90vh] overflow-y-auto rounded-xl bg-surface-container-lowest shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-space-md px-space-lg pt-space-lg">
          <div>
            <h2 className="font-headline-sm text-headline-sm text-on-surface">{title}</h2>
            {subtitle && <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-surface-container-high" aria-label={t("Close")}>
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>
        <div className="px-space-lg py-space-lg flex flex-col gap-space-md">{children}</div>
      </div>
    </div>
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
    <Modal title={t("New shop")} subtitle={t("Creates the shop and its first Admin. You can add more staff later.")} onClose={busy ? () => {} : onClose} wide>
      <form onSubmit={submit} className="grid gap-space-md md:grid-cols-2">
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
        <div className="md:col-span-2 flex justify-end gap-space-sm">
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
      .select('name, tagline, address, gstin, primary_color, logo_url')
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
    setBusy(false)
    if (saveError) return setError(saveError.message)
    onSaved(t("{name} details saved.", { name: form.name }))
  }

  return (
    <Modal title={t("Edit {name}", { name: shop.name })} subtitle={t("Shop code /{slug} stays the same.", { slug: shop.slug })} onClose={onClose} wide>
      {!form ? (
        <p className="text-on-surface-variant flex items-center gap-2"><Spinner /> {t("Loading details...")}</p>
      ) : (
        <form onSubmit={save} className="grid gap-space-md md:grid-cols-2">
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
          <label className={labelCls}>
            {t("Brand colour")}
            <div className="flex items-center gap-2">
              <input type="color" value={form.primary_color} onChange={(e) => setForm({ ...form, primary_color: e.target.value })} className="h-11 w-14 rounded-lg bg-surface-container-low p-1" />
              <span className="font-body-md text-body-md text-on-surface">{form.primary_color}</span>
            </div>
          </label>
          <div className="md:col-span-2 flex justify-end gap-space-sm">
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
    <Modal title={`Clear data for ${shop.name}`} subtitle={t("This cannot be undone. The shop, its branding and settings stay.")} onClose={busy ? () => {} : onClose}>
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

      <div className="flex justify-end gap-space-sm">
        <button onClick={onClose} disabled={busy} className={btnGhost}>{t("Close")}</button>
        <button onClick={clear} disabled={!ready} className="inline-flex items-center gap-2 px-space-md py-2 rounded-lg bg-error text-on-error font-label-lg text-label-lg disabled:opacity-40">
          {busy && <Spinner />}
          Clear selected data
        </button>
      </div>
    </Modal>
  )
}
