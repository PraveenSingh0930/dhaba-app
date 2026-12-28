import { useState } from 'react'
import { useAuth } from './lib/auth'
import { supabase } from './lib/supabase'
import { ROLE_LABELS, canManageUsers } from './lib/permissions'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Billing from './pages/Billing'
import Orders from './pages/Orders'
import Menu from './pages/Menu'
import Inventory from './pages/Inventory'
import Users from './pages/Users'

function App() {
  const { session, profile, loading, signOut } = useAuth()
  const [page, setPage] = useState('dashboard')

  if (!supabase) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6 text-gray-700">
        Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see .env.example).
      </main>
    )
  }
  if (loading) return <main className="min-h-screen flex items-center justify-center">Loading...</main>
  if (!session) return <Login />
  if (!profile || !profile.is_active) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-6">
        <p className="text-gray-700">This account is not active. Ask an admin to activate it.</p>
        <button onClick={signOut} className="border rounded px-4 py-2">Sign out</button>
      </main>
    )
  }

  const tabs = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'billing', label: 'New bill' },
    { id: 'orders', label: 'Bills' },
    { id: 'menu', label: 'Menu' },
    { id: 'inventory', label: 'Inventory' },
    ...(canManageUsers(profile.role) ? [{ id: 'users', label: 'Users' }] : []),
  ]

  return (
    <div className="min-h-screen bg-surface">
      <header className="bg-brand text-white px-6 py-3 flex items-center justify-between no-print">
        <span className="font-display text-lg font-extrabold">Dhaba<span className="text-brand-soft">POS</span></span>
        <div className="flex items-center gap-4 text-sm">
          <span>{profile.full_name || session.user.email} · {ROLE_LABELS[profile.role]}</span>
          <button onClick={signOut} className="border border-white/60 rounded px-3 py-1">Sign out</button>
        </div>
      </header>
      <nav className="bg-white border-b px-6 flex gap-4 overflow-x-auto no-print">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setPage(t.id)}
            className={`py-3 whitespace-nowrap ${page === t.id ? 'font-semibold border-b-2 border-brand' : ''}`}>
            {t.label}
          </button>
        ))}
      </nav>
      <main className="p-6">
        {page === 'dashboard' && <Dashboard />}
        {page === 'billing' && <Billing />}
        {page === 'orders' && <Orders />}
        {page === 'menu' && <Menu me={profile} />}
        {page === 'inventory' && <Inventory me={profile} />}
        {page === 'users' && canManageUsers(profile.role) && <Users me={profile} />}
      </main>
    </div>
  )
}

export default App
