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
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      gap: '20px',
    }}>
      {/* Fox with glow-sweep → eye-wink → eye-spark animation */}
      <div style={{ position: 'relative', width: '120px', height: '120px' }}>
        <div style={{
          width: '120px', height: '120px',
          borderRadius: '28px', overflow: 'hidden',
          background: '#040404',
          boxShadow: '0 0 48px rgba(168,85,247,0.2), 0 0 100px rgba(168,85,247,0.08)',
          position: 'relative',
        }}>
          <img
            src="/fox-logo.png"
            alt=""
            style={{
              width: '100%', height: '100%',
              objectFit: 'cover', display: 'block',
              animation: 'foxGlow 3s ease-in-out infinite',
            }}
          />
          {/* Light-beam sweep from tail to eye */}
          <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
            <div style={{
              position: 'absolute', top: '-20%', bottom: '-20%', width: '55%',
              background: 'linear-gradient(90deg, transparent 0%, rgba(168,85,247,0.22) 50%, transparent 100%)',
              animation: 'foxSweep 3s ease-in-out infinite',
              pointerEvents: 'none',
            }} />
          </div>
        </div>
        {/* Eye spark — sits above the container at ~eye position */}
        <div style={{
          position: 'absolute',
          left: '63%', top: '30%',
          width: '12px', height: '12px',
          marginLeft: '-6px', marginTop: '-6px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(200,130,255,0.85) 40%, transparent 100%)',
          animation: 'foxEyeSpark 3s ease-in-out infinite',
          pointerEvents: 'none', zIndex: 10,
        }} />
      </div>
      <span style={{
        fontFamily: 'Georgia, serif', fontStyle: 'italic',
        fontWeight: 300, fontSize: '18px',
        color: 'var(--text-muted)', letterSpacing: '-0.2px',
      }}>
        Collab<span style={{ color: 'var(--teal)' }}>X</span>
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
