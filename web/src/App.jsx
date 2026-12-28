import { useState } from 'react'
import { useAuth } from './lib/auth'
import { supabase } from './lib/supabase'
import { canManageUsers } from './lib/permissions'
import Shell from './components/Shell'
import Login from './pages/Login'
import Billing from './pages/Billing'
import Orders from './pages/Orders'
import Inventory from './pages/Inventory'
import Dashboard from './pages/Dashboard'
import Menu from './pages/Menu'
import Users from './pages/Users'

function App() {
  const { session, profile, loading, signOut } = useAuth()
  const [page, setPage] = useState('billing')

  if (!supabase) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6 text-on-surface-variant">
        Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see .env.example).
      </main>
    )
  }
  if (loading) return <main className="min-h-screen flex items-center justify-center">Loading...</main>
  if (!session) return <Login />
  if (!profile || !profile.is_active) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-6">
        <p className="text-on-surface-variant">This account is not active. Ask an admin to activate it.</p>
        <button onClick={signOut} className="border rounded px-4 py-2">Sign out</button>
      </main>
    )
  }

  const tabs = [
    { id: 'billing', label: 'New Bill' },
    { id: 'orders', label: 'Orders' },
    { id: 'inventory', label: 'Inventory' },
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'menu', label: 'Menu' },
    ...(canManageUsers(profile.role) ? [{ id: 'users', label: 'Users' }] : []),
  ]

  return (
    <Shell profile={profile} tabs={tabs} page={page} onNavigate={setPage} onSignOut={signOut}>
      {page === 'billing' && <Billing me={profile} />}
      {page === 'orders' && <Orders me={profile} />}
      {page === 'inventory' && <Inventory me={profile} />}
      {page === 'dashboard' && <Dashboard onNavigate={setPage} />}
      {page === 'menu' && <Menu me={profile} />}
      {page === 'users' && canManageUsers(profile.role) && <Users me={profile} />}
    </Shell>
  )
}

export default App
