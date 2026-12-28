import { useState } from 'react'
import { useAuth } from './lib/auth'
import { supabase } from './lib/supabase'
import { ROLE_LABELS, canManageUsers } from './lib/permissions'
import Login from './pages/Login'
import Users from './pages/Users'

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

  return (
    <div className="min-h-screen bg-amber-50">
      <header className="bg-amber-800 text-white px-6 py-3 flex items-center justify-between">
        <span className="font-bold">Dhaba Billing &amp; Inventory</span>
        <div className="flex items-center gap-4 text-sm">
          <span>{profile.full_name || session.user.email} · {ROLE_LABELS[profile.role]}</span>
          <button onClick={signOut} className="border border-white/60 rounded px-3 py-1">Sign out</button>
        </div>
      </header>
      <nav className="bg-white border-b px-6 flex gap-4">
        <button onClick={() => setPage('home')} className={`py-3 ${page === 'home' ? 'font-semibold border-b-2 border-amber-700' : ''}`}>Home</button>
        {canManageUsers(profile.role) && (
          <button onClick={() => setPage('users')} className={`py-3 ${page === 'users' ? 'font-semibold border-b-2 border-amber-700' : ''}`}>Users</button>
        )}
      </nav>
      <main className="p-6">
        {page === 'users' && canManageUsers(profile.role) ? (
          <Users me={profile} />
        ) : (
          <p className="text-gray-700">Welcome, {profile.full_name || 'there'}. Billing and inventory screens arrive in later phases.</p>
        )}
      </main>
    </div>
  )
}

export default App
