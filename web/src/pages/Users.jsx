import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { manageUsers } from '../lib/users'
import { ROLE_LABELS, ROLES } from '../lib/permissions'
import Spinner from '../components/Spinner'
import { UsersSkeleton } from '../components/Skeleton'
import { useToastError } from '../lib/toast'
import { t } from '../lib/i18n'

const blank = { name: '', email: '', password: '', role: 'employee' }
const field = 'bg-surface-container-low rounded-lg px-space-md py-space-sm font-body-md text-body-md text-on-surface focus:outline-none w-full'

// Shop Admins add staff, set roles, deactivate accounts and reset passwords for their own shop
export default function Users({ me, tenant }) {
  const [rows, setRows] = useState([])
  const [form, setForm] = useState(blank)
  const [resetId, setResetId] = useState(null)
  const [newPassword, setNewPassword] = useState('')
  const [message, setMessage] = useState('')
  const [, setError] = useToastError()
  const [busyKey, setBusyKey] = useState(null) // which action is running, e.g. 'add' or 'active-<id>'
  const busy = !!busyKey

  const [ready, setReady] = useState(false)

  async function load() {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, email, role, is_active, is_platform_admin')
      .eq('tenant_id', tenant.id)
      .order('created_at')
    if (error) setError(error.message)
    else setRows(data)
  }

  useEffect(() => {
    load().finally(() => setReady(true))
  }, [])

  async function run(action, okText, key = 'busy') {
    setBusyKey(key)
    setError('')
    setMessage('')
    try {
      await action()
      setMessage(okText)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyKey(null)
    }
  }

  function addUser(e) {
    e.preventDefault()
    run(async () => {
      await manageUsers({
        action: 'create_user',
        tenant_id: tenant.id,
        email: form.email.trim(),
        password: form.password,
        full_name: form.name.trim(),
        role: form.role,
      })
      setForm(blank)
    }, t("User added. Share the email and password with them."), 'add')
  }

  if (!ready) return <UsersSkeleton />

  return (
    <section className="flex flex-col gap-space-lg">
      <div>
        <h2 className="font-headline-lg text-headline-lg text-on-surface">{t("Users")}</h2>
        <p className="font-body-md text-body-md text-on-surface-variant">Staff who can sign in to {tenant.name}.</p>
      </div>
      {message && <p className="text-sm text-success">{message}</p>}

      <form onSubmit={addUser} className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg grid gap-space-md md:grid-cols-5 items-end">
        <label className="flex flex-col gap-1 font-label-md text-label-md text-on-surface-variant">
          {t("Name")}
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} />
        </label>
        <label className="flex flex-col gap-1 font-label-md text-label-md text-on-surface-variant">
          {t("Email")}
          <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={field} />
        </label>
        <label className="flex flex-col gap-1 font-label-md text-label-md text-on-surface-variant">
          {t("Temporary password")}
          <input required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={field} />
        </label>
        <label className="flex flex-col gap-1 font-label-md text-label-md text-on-surface-variant">
          {t("Role")}
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={field}>
            {ROLES.map((r) => <option key={r} value={r}>{t(ROLE_LABELS[r])}</option>)}
          </select>
        </label>
        <button disabled={busy} className="inline-flex items-center gap-2 px-space-lg py-2.5 rounded-lg bg-primary text-on-primary font-label-lg text-label-lg hover:bg-primary-container disabled:opacity-50">
          {busyKey === 'add' && <Spinner />}
          Add user
        </button>
      </form>

      <div className="overflow-x-auto bg-surface-container-lowest rounded-xl shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="bg-surface-container-low text-left text-on-surface-variant">
            <tr>
              <th className="px-space-lg py-space-sm">{t("Name")}</th>
              <th className="px-space-lg py-space-sm">{t("Email")}</th>
              <th className="px-space-lg py-space-sm">{t("Role")}</th>
              <th className="px-space-lg py-space-sm">{t("Status")}</th>
              <th className="px-space-lg py-space-sm">{t("Actions")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isMe = row.id === me.id
              // The platform owner can't be changed by a shop Admin
              const locked = !!row.is_platform_admin && !me.is_platform_admin
              return (
                <tr key={row.id} className="border-t border-surface-container">
                  <td className="px-space-lg py-space-sm">{row.full_name || '(no name)'}{isMe && ' (you)'}{row.is_platform_admin && ' • Platform owner'}</td>
                  <td className="px-space-lg py-space-sm">{row.email || '-'}</td>
                  <td className="px-space-lg py-space-sm">
                    <div className="inline-flex items-center gap-2">
                      <select
                        value={row.role}
                        disabled={busy || locked || (isMe && row.role === 'admin')}
                        onChange={(e) => run(() => manageUsers({ action: 'set_role', user_id: row.id, role: e.target.value }), t("Role updated."), `role-${row.id}`)}
                        className="bg-surface-container-low rounded-lg px-2 py-1 disabled:opacity-50"
                      >
                        {ROLES.map((r) => <option key={r} value={r}>{t(ROLE_LABELS[r])}</option>)}
                      </select>
                      {busyKey === `role-${row.id}` && (
                        <span className="inline-flex items-center gap-1 text-xs text-on-surface-variant" role="status" aria-live="polite">
                          <Spinner className="text-[16px]" />
                          {t("Saving...")}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-space-lg py-space-sm">{row.is_active ? t("Active") : t("Deactivated")}</td>
                  <td className="px-space-lg py-space-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        disabled={busy || isMe || locked}
                        onClick={() => run(() => manageUsers({ action: 'set_active', user_id: row.id, is_active: !row.is_active }), row.is_active ? t("User deactivated.") : t("User activated."), `active-${row.id}`)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high disabled:opacity-40"
                      >
                        {busyKey === `active-${row.id}` && <Spinner className="text-[16px]" />}
                        {row.is_active ? t("Deactivate") : t("Activate")}
                      </button>
                      {resetId === row.id ? (
                        <form
                          className="flex items-center gap-2"
                          onSubmit={(e) => {
                            e.preventDefault()
                            run(async () => {
                              await manageUsers({ action: 'reset_password', user_id: row.id, password: newPassword })
                              setResetId(null)
                              setNewPassword('')
                            }, t("Password reset."), `reset-${row.id}`)
                          }}
                        >
                          <input
                            required
                            minLength={8}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder={t("New password")}
                            className="bg-surface-container-low rounded-lg px-2 py-1 w-32 sm:w-40"
                          />
                          <button disabled={busy} className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-primary text-on-primary">
                            {busyKey === `reset-${row.id}` && <Spinner className="text-[16px]" />}
                            Save
                          </button>
                          <button type="button" onClick={() => setResetId(null)} className="px-3 py-1 rounded-lg">{t("Cancel")}</button>
                        </form>
                      ) : locked ? (
                        <span className="px-3 py-1 font-label-sm text-label-sm text-secondary">{t("Protected")}</span>
                      ) : (
                        <button onClick={() => setResetId(row.id)} className="px-3 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high">
                          {t("Reset password")}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
