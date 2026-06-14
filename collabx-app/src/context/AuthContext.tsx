'use client'

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Session, User } from '@supabase/supabase-js'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { Profile } from '@/types'

/** Shown while auth resolves on protected pages. */
export function AuthLoadingScreen() {
  return (
    <div style={{
      minHeight: '100vh',
      background: 'var(--bg)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    }}>
      <svg width="40" height="40" viewBox="0 0 40 40" fill="none" style={{ animation: 'spin 2s linear infinite' }}>
        <circle cx="20" cy="20" r="14" stroke="var(--border)" strokeWidth="2.5"/>
        <circle cx="20" cy="20" r="2.5" fill="var(--teal)"/>
        <polygon points="20,7 21.5,16 20,18.5 18.5,16" fill="var(--teal)"/>
        <polygon points="20,33 18.5,24 20,21.5 21.5,24" fill="var(--teal)" opacity="0.4"/>
        <polygon points="7,20 16,18.5 18.5,20 16,21.5" fill="var(--teal)"/>
        <polygon points="33,20 24,21.5 21.5,20 24,18.5" fill="var(--teal)" opacity="0.4"/>
      </svg>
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
  const [session, setSession]   = useState<Session | null>(null)
  const [user,    setUser]       = useState<User | null>(null)
  const [profile, setProfile]   = useState<Profile | null>(null)
  const [loading, setLoading]   = useState(true)
  const router     = useRouter()
  const isMounted  = useRef(true)

  async function fetchProfile(userId: string) {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()
      if (error) {
        console.error('fetchProfile error:', error)
        return
      }
      if (data && isMounted.current) {
        setProfile(data as Profile)
      }
    } catch (e) {
      console.error('fetchProfile network error:', e)
    }
  }

  const refreshProfile = async () => {
    if (user) await fetchProfile(user.id)
  }

  useEffect(() => {
    isMounted.current = true

    // Hard fallback: if INITIAL_SESSION never fires, unblock the UI after 3s.
    const loadingTimeout = setTimeout(() => {
      if (isMounted.current) setLoading(false)
    }, 3000)

    // Single source of truth for all auth events.
    // INITIAL_SESSION fires after the Supabase client has fully initialised its
    // internal session state, so fetchProfile here reliably sends the JWT.
    // Using getSession() + INITIAL_SESSION skip was unreliable because the
    // client's internal auth state wasn't ready for API calls at that point.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (!isMounted.current) return
        setSession(session)
        setUser(session?.user ?? null)
        if (session?.user) {
          await fetchProfile(session.user.id)
        } else {
          setProfile(null)
        }
        if (event === 'INITIAL_SESSION') {
          clearTimeout(loadingTimeout)
          setLoading(false)
        }
      }
    )

    return () => {
      isMounted.current = false
      clearTimeout(loadingTimeout)
      subscription.unsubscribe()
    }
  }, [])

  const signOut = async () => {
    await supabase.auth.signOut()
    setUser(null)
    setSession(null)
    setProfile(null)
    router.push('/')
  }

  return (
    <AuthContext.Provider value={{ session, user, profile, loading, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
