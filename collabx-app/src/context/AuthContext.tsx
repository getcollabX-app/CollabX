'use client'

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Session, User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { Profile } from '@/types'

/** Shown while auth resolves — eliminates the blank flash on every page. */
export function AuthLoadingScreen() {
  return (
    <div style={{
      minHeight: '100vh',
      background: '#0A0908',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    }}>
      <span style={{
        fontFamily: 'Cormorant Garamond, serif',
        fontWeight: 700,
        fontSize: '24px',
        color: 'rgba(242,237,230,0.3)',
        letterSpacing: '-0.5px',
        animation: 'pageFadeIn 0.6s ease both',
      }}>
        Collab<span style={{ color: 'rgba(255,255,255,0.45)', fontStyle: 'italic' }}>X</span>
      </span>
    </div>
  )
}

interface AuthContextType {
  session: Session | null
  user: User | null
  profile: Profile | null
  loading: boolean
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  profile: null,
  loading: true,
  signOut: async () => {},
  refreshProfile: async () => {},
})

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  // Tracks whether we have ever established a session in this page lifecycle.
  // Prevents spurious SIGNED_OUT events (fired before auth resolves on page load)
  // from wiping user state incorrectly.
  const hasSession = useRef(false)

  const fetchProfile = async (userId: string) => {
    try {
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()
      if (data) setProfile(data as Profile)
    } catch {
      // Network / unexpected error — profile stays null, app continues
    }
  }

  const refreshProfile = async () => {
    if (user) await fetchProfile(user.id)
  }

  useEffect(() => {
    // Bootstrap: race getSession() against a 5-second timeout so the app
    // never hangs on the loading screen if Supabase is unreachable.
    const timeout = new Promise<{ data: { session: null } }>(resolve =>
      setTimeout(() => resolve({ data: { session: null } }), 5000)
    )

    Promise.race([supabase.auth.getSession(), timeout])
      .then(async ({ data: { session } }) => {
        try {
          setSession(session)
          setUser(session?.user ?? null)
          if (session?.user) {
            hasSession.current = true
            await fetchProfile(session.user.id)
          }
        } finally {
          setLoading(false)
        }
      })
      .catch(() => setLoading(false))

    // Real-time: sign-in, sign-out, token refresh after initial load.
    // Does NOT touch loading — bootstrap above owns that.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        // Guard against spurious SIGNED_OUT events that fire before auth
        // resolves on page load or tab focus — only clear state if we
        // actually had a session in this lifecycle.
        if (_event === 'SIGNED_OUT') {
          if (!hasSession.current) return
          hasSession.current = false
          setSession(null)
          setUser(null)
          setProfile(null)
          return
        }

        try {
          setSession(session)
          setUser(session?.user ?? null)
          if (session?.user) {
            hasSession.current = true
            await fetchProfile(session.user.id)
          } else {
            setProfile(null)
          }
        } catch {
          // profile fetch errors are non-fatal
        }
      }
    )

    return () => { subscription.unsubscribe() }
  }, [])

  const handleSignOut = async () => {
    // Clear state immediately so UI reacts before the network call resolves
    setUser(null)
    setSession(null)
    setProfile(null)
    await supabase.auth.signOut()
  }

  return (
    <AuthContext.Provider value={{
      session,
      user,
      profile,
      loading,
      signOut: handleSignOut,
      refreshProfile,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)