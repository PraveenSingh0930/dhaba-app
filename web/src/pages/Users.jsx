import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { ROLE_LABELS, assignableRoles, canEditProfile } from '../lib/permissions'

export default function Users({ me }) {
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')

  async function load() {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, email, role, is_active')
      .order('created_at')
    if (error) setError(error.message)
    else setRows(data)
  }

  useEffect(() => {
    load()
  }, [])

  async function update(target, changes) {
    setError('')
    const { error } = await supabase.from('profiles').update(changes).eq('id', target.id)
    if (error) setError(error.message)
    else load()
  }

  const roleOptions = assignableRoles(me.role)

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold text-brand-strong">Users</h2>
      <p className="text-sm text-gray-600">
        New login accounts are created in the Supabase dashboard (Authentication → Users → Add user).
        Their profile is created automatically with the Employee role. Change roles here.
      </p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="overflow-x-auto bg-white rounded-xl shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="bg-brand-tint text-left">
            <tr>
              <th className="px-4 py-2">Name</th>
              <th className="px-4 py-2">Email</th>
              <th className="px-4 py-2">Role</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const editable = canEditProfile(me, row)
              return (
                <tr key={row.id} className="border-t">
                  <td className="px-4 py-2">{row.full_name || '(no name)'}</td>
                  <td className="px-4 py-2">{row.email || '-'}</td>
                  <td className="px-4 py-2">
                    <select
                      value={row.role}
                      disabled={!editable}
                      onChange={(e) => update(row, { role: e.target.value })}
                      className="border rounded px-2 py-1 disabled:bg-gray-100"
                    >
                      {/* keep the current role visible even if the actor can't assign it */}
                      {[...new Set([row.role, ...roleOptions])].map((r) => (
                        <option key={r} value={r} disabled={!roleOptions.includes(r)}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2">{row.is_active ? 'Active' : 'Deactivated'}</td>
                  <td className="px-4 py-2">
                    <button
                      disabled={!editable}
                      onClick={() => update(row, { is_active: !row.is_active })}
                      className="border rounded px-3 py-1 disabled:opacity-40"
                    >
                      {row.is_active ? 'Deactivate' : 'Activate'}
                    </button>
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
