import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import Spinner from '../components/Spinner'
import { navigate, RESERVED_SLUGS } from '../lib/router'
import { manageUsers } from '../lib/users'
import { rupees } from '../lib/format'
import Login from './Login'

const GENERIC = { name: 'DhabaPOS', tagline: 'Platform owner console', logo_url: null }
const blank = { name: '', slug: '', tagline: '', adminName: '', adminEmail: '', adminPassword: '' }
const field = 'bg-surface-container-low rounded-lg px-space-md py-space-sm font-body-md text-body-md text-on-surface focus:outline-none w-full'
const labelCls = 'flex flex-col gap-1 font-label-md text-label-md text-on-surface-variant'

// Platform owner only: create and manage every shop
export default function SuperAdmin() {
  const { session, profile, loading, signOut, signingOut } = useAuth()
  if (loading) return <main className="min-h-screen flex items-center justify-center">Loading...</main>
  if (!session) return <Login branding={GENERIC} />
  if (!profile?.is_platform_admin) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-on-surface-variant">Only the platform owner can open this page.</p>
        <button onClick={signOut} disabled={signingOut} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border disabled:opacity-60">{signingOut && <Spinner />}Sign out</button>
      </main>
    )
  }
  return <Console onSignOut={signOut} signingOut={signingOut} />
}

function Console({ onSignOut, signingOut }) {
  const [shops, setShops] = useState([])
  const [audit, setAudit] = useState([])
  const [form, setForm] = useState(blank)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [togglingId, setTogglingId] = useState(null)
  const [clearingShop, setClearingShop] = useState(null)

  async function load() {
    const [overview, log] = await Promise.all([
      supabase.rpc('tenant_overview'),
      supabase.from('platform_audit').select('action, detail, tenant_id, created_at').order('created_at', { ascending: false }).limit(30),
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
    load()
  }, [])

  async function createShop(e) {
    e.preventDefault()
    setError('')
    setMessage('')
    const slug = form.slug.trim().toLowerCase()
    if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug) || RESERVED_SLUGS.includes(slug)) {
      return setError('Shop code: 3 to 40 letters, numbers or dashes, and not a reserved word.')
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
      setMessage(`Shop "${form.name.trim()}" created. Open it at /${slug}`)
      setForm(blank)
    } catch (err) {
      setError(`The shop was created, but its Admin could not be added: ${err.message}`)
    }
    setBusy(false)
    load()
  }

  async function toggleShop(shop) {
    setError('')
    setTogglingId(shop.id)
    const { error: toggleError } = await supabase.from('tenants').update({ is_active: !shop.is_active }).eq('id', shop.id)
    setTogglingId(null)
    if (toggleError) setError(toggleError.message)
    else load()
  }

  const shopName = (id) => shops.find((s) => s.id === id)?.name ?? 'Unknown shop'

  return (
    <main className="min-h-screen bg-surface p-gutter flex flex-col gap-space-lg">
      <header className="flex flex-wrap items-center justify-between gap-space-md">
        <div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface">Platform console</h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            {shops.length} shops · {shops.filter((s) => s.is_active).length} active · {shops.reduce((n, s) => n + s.staff, 0)} staff
          </p>
        </div>
        <div className="flex gap-space-sm">
          <button onClick={() => navigate('/')} className="px-space-md py-2 rounded-lg bg-surface-container">Shop entry page</button>
          <button onClick={onSignOut} disabled={signingOut} className="inline-flex items-center gap-2 px-space-md py-2 rounded-lg border disabled:opacity-60">{signingOut && <Spinner />}Sign out</button>
        </div>
      </header>

      {message && <p className="text-sm text-success">{message}</p>}
      {error && <p className="text-sm text-error">{error}</p>}

      <section className="bg-surface-container-lowest rounded-xl shadow-sm overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-surface-container-low text-left text-on-surface-variant">
            <tr>
              <th className="px-space-lg py-space-sm">Shop</th>
              <th className="px-space-lg py-space-sm">Code</th>
              <th className="px-space-lg py-space-sm">Status</th>
              <th className="px-space-lg py-space-sm">Staff</th>
              <th className="px-space-lg py-space-sm">Bills (7 days)</th>
              <th className="px-space-lg py-space-sm">Revenue (7 days)</th>
              <th className="px-space-lg py-space-sm">Actions</th>
            </tr>
          </thead>
          <tbody>
            {shops.map((s) => (
              <tr key={s.id} className="border-t border-surface-container">
                <td className="px-space-lg py-space-sm font-semibold">{s.name}</td>
                <td className="px-space-lg py-space-sm">/{s.slug}</td>
                <td className="px-space-lg py-space-sm">{s.is_active ? 'Active' : 'Suspended'}</td>
                <td className="px-space-lg py-space-sm">{s.staff}</td>
                <td className="px-space-lg py-space-sm">{s.bills}</td>
                <td className="px-space-lg py-space-sm">{rupees(s.revenue)}</td>
                <td className="px-space-lg py-space-sm">
                  <div className="flex gap-2">
                    <button onClick={() => navigate(`/${s.slug}`)} className="px-3 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high">Open</button>
                    <button onClick={() => setClearingShop(s)} className="px-3 py-1 rounded-lg text-error hover:bg-error-container">Clear data</button>
                    <button onClick={() => toggleShop(s)} disabled={togglingId !== null} className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high disabled:opacity-50">
                      {togglingId === s.id && <Spinner className="text-[16px]" />}
                      {s.is_active ? 'Suspend' : 'Activate'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {shops.length === 0 && (
              <tr><td className="px-space-lg py-space-md text-on-surface-variant" colSpan={7}>No shops yet.</td></tr>
            )}
          </tbody>
        </table>
      </section>

      <form onSubmit={createShop} className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg grid gap-space-md md:grid-cols-3">
        <h2 className="md:col-span-3 font-headline-md text-headline-md text-on-surface">Create a shop</h2>
        <label className={labelCls}>
          Shop name
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} />
        </label>
        <label className={labelCls}>
          Shop code (used in the web address)
          <input required value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="e.g. newdhaba" className={field} />
        </label>
        <label className={labelCls}>
          Tagline
          <input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} className={field} />
        </label>
        <label className={labelCls}>
          First Admin name
          <input required value={form.adminName} onChange={(e) => setForm({ ...form, adminName: e.target.value })} className={field} />
        </label>
        <label className={labelCls}>
          First Admin email
          <input required type="email" value={form.adminEmail} onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} className={field} />
        </label>
        <label className={labelCls}>
          Temporary password
          <input required minLength={8} value={form.adminPassword} onChange={(e) => setForm({ ...form, adminPassword: e.target.value })} className={field} />
        </label>
        <div className="md:col-span-3 flex justify-end">
          <button disabled={busy} className="inline-flex items-center gap-2 px-space-lg py-2.5 rounded-lg bg-primary text-on-primary font-label-lg text-label-lg hover:bg-primary-container disabled:opacity-50">
            {busy && <Spinner />}
            {busy ? 'Creating...' : 'Create shop'}
          </button>
        </div>
      </form>

      <section className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg flex flex-col gap-space-sm">
        <h2 className="font-headline-md text-headline-md text-on-surface">Activity log</h2>
        {audit.length === 0 && <p className="text-on-surface-variant">Nothing logged yet.</p>}
        {audit.map((a, i) => (
          <p key={i} className="font-body-sm text-body-sm text-on-surface-variant">
            {new Date(a.created_at).toLocaleString('en-IN')} · {a.action.replaceAll('_', ' ')} · {a.tenant_id ? shopName(a.tenant_id) : 'platform'}
          </p>
        ))}
      </section>

      {clearingShop && (
        <ClearDataDialog
          shop={clearingShop}
          onClose={() => setClearingShop(null)}
          onDone={() => load()}
        />
      )}
    </main>
  )
}

const CLEAR_OPTIONS = [
  { id: 'inventory', label: 'Inventory items and stock history', note: 'Also clears recipes.' },
  { id: 'recipes', label: 'Recipes', note: 'Dish-to-ingredient links only.' },
  { id: 'menu', label: 'Menu items and categories', note: 'Also clears recipes. Old bills keep their dish names.' },
  { id: 'bills', label: 'Bills and orders', note: 'Removes all sales history for this shop.' },
  { id: 'users', label: 'Staff logins', note: 'Deletes every staff account of this shop. The platform owner is kept.' },
]

// Platform owner only: clear chosen data for one shop. The shop itself and its branding stay.
function ClearDataDialog({ shop, onClose, onDone }) {
  const [picked, setPicked] = useState({})
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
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
      setResult(counts ? `Cleared: ${Object.entries(counts).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k.replaceAll('_', ' ')}`).join(', ') || 'nothing to clear'}` : 'Staff logins deleted.')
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-space-md" onClick={onClose}>
      <div className="bg-surface-container-lowest rounded-xl shadow-xl w-full max-w-lg p-space-lg flex flex-col gap-space-md max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div>
          <h2 className="font-headline-sm text-headline-sm text-on-surface">Clear data for {shop.name}</h2>
          <p className="font-body-sm text-body-sm text-error">This cannot be undone. The shop, its branding and its settings stay.</p>
        </div>

        <div className="flex flex-col gap-2">
          {CLEAR_OPTIONS.map((o) => (
            <label key={o.id} className="flex items-start gap-3 p-space-sm rounded-lg bg-surface-container-low cursor-pointer">
              <input type="checkbox" className="mt-1" checked={!!picked[o.id]} onChange={(e) => setPicked({ ...picked, [o.id]: e.target.checked })} />
              <span className="flex flex-col">
                <span className="font-label-lg text-label-lg text-on-surface">{o.label}</span>
                <span className="font-body-sm text-body-sm text-on-surface-variant">{o.note}</span>
              </span>
            </label>
          ))}
        </div>

        <label className={labelCls}>
          Type <strong className="text-on-surface">{shop.slug}</strong> to confirm
          <input value={typed} onChange={(e) => setTyped(e.target.value)} className={field} placeholder={shop.slug} />
        </label>

        {error && <p className="text-sm text-error">{error}</p>}
        {result && <p className="text-sm text-success">{result}</p>}

        <div className="flex justify-end gap-space-sm">
          <button onClick={onClose} className="px-space-md py-2.5 rounded-lg bg-surface-container">Close</button>
          <button onClick={clear} disabled={!ready} className="inline-flex items-center gap-2 px-space-md py-2.5 rounded-lg bg-error text-on-error disabled:opacity-40">
            {busy && <Spinner />}
            Clear selected data
          </button>
        </div>
      </div>
    </div>
  )
}
