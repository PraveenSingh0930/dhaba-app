import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { STAFF_IDLE_HOURS } from './config'

const LAST_ACTIVE_KEY = 'dhaba-last-active'
const IDLE_MS = STAFF_IDLE_HOURS * 60 * 60 * 1000

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [signingOut, setSigningOut] = useState(false)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState(false)
  // The signed-in user's id. Token refreshes and tab focus keep the same id, so they reload nothing.
  const userIdRef = useRef(null)

  async function loadProfile(userId) {
    if (!userId) {
      setProfile(null)
      setProfileError(false)
      return
    }
    setProfileLoading(true)
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, role, is_active, tenant_id, is_platform_admin')
      .eq('id', userId)
      .single()
    setProfile(error ? null : data)
    // PGRST116 = no profile row (really not set up). Anything else is a failed request.
    setProfileError(!!error && error.code !== 'PGRST116')
    setProfileLoading(false)
  }

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }
    supabase.auth.getSession().then(async ({ data }) => {
      userIdRef.current = data.session?.user?.id ?? null
      setSession(data.session)
      await loadProfile(data.session?.user?.id)
      setLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      const nextId = newSession?.user?.id ?? null
      setSession(newSession)
      // Same user (token refresh, tab focus): nothing else to reload
      if (nextId === userIdRef.current) return
      userIdRef.current = nextId
      // Mark the profile as loading before the session is set, so no screen flashes "not set up"
      if (nextId) setProfileLoading(true)
      await loadProfile(nextId)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  // Staff sessions end after STAFF_IDLE_HOURS of no activity. Admins stay signed in.
  const isStaff = !!session && !!profile && !profile.is_platform_admin && profile.role !== 'admin'
  useEffect(() => {
    if (!isStaff) return
    const write = () => localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()))
    const checkIdle = () => {
      const last = Number(localStorage.getItem(LAST_ACTIVE_KEY)) || Date.now()
      if (Date.now() - last > IDLE_MS) {
        localStorage.removeItem(LAST_ACTIVE_KEY)
        supabase.auth.signOut()
      }
    }
    let lastWrite = 0
    const onActivity = () => {
      const now = Date.now()
      if (now - lastWrite > 30000) {
        lastWrite = now
        write()
      }
    }
    checkIdle()
    write()
    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll']
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }))
    document.addEventListener('visibilitychange', checkIdle)
    const timer = setInterval(checkIdle, 60000)
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity))
      document.removeEventListener('visibilitychange', checkIdle)
      clearInterval(timer)
    }
  }, [isStaff])

  const value = {
    session,
    profile,
    loading,
    signIn: (email, password) => supabase.auth.signInWithPassword({ email, password }),
    signingOut,
    profileLoading,
    profileError,
    signOut: async () => {
      setSigningOut(true)
      try {
        localStorage.removeItem(LAST_ACTIVE_KEY)
        await supabase.auth.signOut()
      } finally {
        setSigningOut(false)
      }
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
