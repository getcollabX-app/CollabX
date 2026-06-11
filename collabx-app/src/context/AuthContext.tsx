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

    // Hard fallback: if auth hasn't resolved after 3s, unblock the UI.
    const loadingTimeout = setTimeout(() => {
      if (isMounted.current) setLoading(false)
    }, 3000)

    // 1. Get initial session once — this is the loading-state owner.
    supabase.auth.getSession()
      .then(({ data: { session } }) => {
        if (!isMounted.current) return
        setSession(session)
        setUser(session?.user ?? null)
        if (session?.user) {
          fetchProfile(session.user.id).finally(() => {
            if (isMounted.current) {
              clearTimeout(loadingTimeout)
              setLoading(false)
            }
          })
        } else {
          clearTimeout(loadingTimeout)
          setLoading(false)
        }
      })
      .catch(() => {
        if (isMounted.current) {
          clearTimeout(loadingTimeout)
          setLoading(false)
        }
      })

    // 2. Real-time: sign-in, sign-out, token refresh.
    //    Does NOT call setLoading — getSession() above owns that.
    //    Skips INITIAL_SESSION because getSession() already handles it.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (event === 'INITIAL_SESSION') return
        if (!isMounted.current) return
        setSession(session)
        setUser(session?.user ?? null)
        if (session?.user) {
          await fetchProfile(session.user.id)
        } else {
          setProfile(null)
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
