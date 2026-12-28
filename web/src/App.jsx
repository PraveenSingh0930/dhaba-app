import { useState } from 'react'
import { useAuth } from './lib/auth'
import { supabase } from './lib/supabase'
import { ROLE_LABELS, canManageUsers } from './lib/permissions'
import Login from './pages/Login'
import Users from './pages/Users'
import Menu from './pages/Menu'
import Inventory from './pages/Inventory'

function App() {
  const { session, profile, loading, signOut } = useAuth()
  const [page, setPage] = useState('home')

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
    { id: 'home', label: 'Home' },
    { id: 'menu', label: 'Menu' },
    { id: 'inventory', label: 'Inventory' },
    ...(canManageUsers(profile.role) ? [{ id: 'users', label: 'Users' }] : []),
  ]

  return (
    <div className="min-h-screen bg-surface">
      <header className="bg-brand text-white px-6 py-3 flex items-center justify-between">
        <span className="font-display text-lg font-extrabold">Dhaba<span className="text-brand-soft">POS</span></span>
        <div className="flex items-center gap-4 text-sm">
          <span>{profile.full_name || session.user.email} · {ROLE_LABELS[profile.role]}</span>
          <button onClick={signOut} className="border border-white/60 rounded px-3 py-1">Sign out</button>
        </div>
      </header>
      <nav className="bg-white border-b px-6 flex gap-4">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setPage(t.id)}
            className={`py-3 ${page === t.id ? 'font-semibold border-b-2 border-brand' : ''}`}>
            {t.label}
          </button>
        ))}
      </nav>
      <main className="p-6">
        {page === 'users' && canManageUsers(profile.role) && <Users me={profile} />}
        {page === 'menu' && <Menu me={profile} />}
        {page === 'inventory' && <Inventory me={profile} />}
        {page === 'home' && (
          <p className="text-gray-700">Welcome, {profile.full_name || 'there'}. Billing and inventory screens arrive in later phases.</p>
        )}
      </main>
    </div>
  )
}

export default App
