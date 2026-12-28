import { supabase } from './lib/supabase'
import { usePath, splitPath } from './lib/router'
import Entry from './pages/Entry'
import SuperAdmin from './pages/SuperAdmin'
import ShopApp from './components/ShopApp'

// /            shop entry: asks for the shop name
// /super       platform owner console
// /:shop       that shop's sign-in and app
// /:shop/tab   a page inside the shop
function App() {
  const path = usePath()

  if (!supabase) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6 text-on-surface-variant">
        Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see .env.example).
      </main>
    )
  }

  const { first, second } = splitPath(path)
  if (!first) return <Entry />
  if (first === 'super') return <SuperAdmin />
  return <ShopApp slug={first} page={second} />
}

export default App
