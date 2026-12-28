import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'

function App() {
  const [dbStatus, setDbStatus] = useState('checking')

  useEffect(() => {
    if (!supabase) {
      setDbStatus('not configured (add .env.local, see .env.example)')
      return
    }
    supabase.auth.getSession().then(({ error }) => {
      setDbStatus(error ? `error: ${error.message}` : 'connected')
    })
  }, [])

  return (
    <main className="min-h-screen bg-amber-50 flex flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-3xl font-bold text-amber-900">Dhaba Billing &amp; Inventory</h1>
      <p className="text-gray-700">Phase 0 setup: hello world is running.This is an change to the description.</p>
      <p className="text-sm text-gray-600">Supabase: {dbStatus}</p>
    </main>
  )
}

export default App
