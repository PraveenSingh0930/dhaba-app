import { useEffect, useState } from 'react'

// Words that can't be used as shop names because the app uses them
export const RESERVED_SLUGS = ['login', 'admin', 'api', 'new', 'assets', 'super', 'static', 'app', 'signup', 'logout']

export function usePath() {
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const onChange = () => setPath(window.location.pathname)
    window.addEventListener('popstate', onChange)
    return () => window.removeEventListener('popstate', onChange)
  }, [])
  return path
}

export function navigate(to) {
  if (window.location.pathname === to) return
  window.history.pushState({}, '', to)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export function splitPath(path) {
  const parts = path.split('/').filter(Boolean).map((p) => decodeURIComponent(p))
  return { first: parts[0] ?? '', second: parts[1] ?? '' }
}
