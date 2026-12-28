import { useEffect } from 'react'
import { supabase } from './lib/supabase'
import { setTabIcon } from './lib/tenant'
import { usePath, splitPath } from './lib/router'
import Entry from './pages/Entry'
import SuperAdmin from './pages/SuperAdmin'
import ShopApp from './components/ShopApp'

// /            shop entry: asks for the shop name
// /super       platform owner console
// /:shop       that shop's sign-in and app
// /:shop/tab   a page inside the shop
// Hostnames that open a shop directly, e.g. princedhaba.pages.dev -> /princedhaba.
// Add a line here for each shop that gets its own address.
const SHOP_BY_HOST = {
  princedhaba: 'princedhaba',
}

function App() {
  const path = usePath()
  const { first, second } = splitPath(path)
  const hostShop = SHOP_BY_HOST[window.location.hostname.split('.')[0]]

  // Browser tab title: the console and the entry page say Super Dhaba App (shops set their own name in ShopApp)
  useEffect(() => {
    if (!first || first === 'super') {
      document.title = 'Super Dhaba App'
      setTabIcon('/favicon.svg')
    }
  }, [first])

  // On a shop's own address, the bare root goes straight to that shop
  useEffect(() => {
    if (!first && hostShop) {
      window.history.replaceState({}, '', `/${hostShop}`)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }
  }, [first, hostShop])

  if (!supabase) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6 text-on-surface-variant">
        Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see .env.example).
      </main>
    )
  }

  if (!first) return hostShop ? null : <Entry />
  if (first === 'super') return <SuperAdmin />
  return <ShopApp slug={first} page={second} />
}

export default App
