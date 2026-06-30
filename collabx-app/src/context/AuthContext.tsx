'use client'

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Session, User } from '@supabase/supabase-js'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { Profile } from '@/types'
import { getTier } from '@/lib/tiers'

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
  sessionExpired: boolean
  tier: string
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  profile: null,
  loading: true,
  signOut: async () => {},
  refreshProfile: async () => {},
  sessionExpired: false,
  tier: 'Member',
})

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession]       = useState<Session | null>(null)
  const [user,    setUser]          = useState<User | null>(null)
  const [profile, setProfile]       = useState<Profile | null>(null)
  const [loading, setLoading]       = useState(true)
  const [sessionExpired, setSessionExpired] = useState(false)
  const [tier, setTier]             = useState<string>('Member')
  const router               = useRouter()
  const isMounted            = useRef(true)
  const hadUserRef           = useRef(false)
  const intentionalSignOutRef = useRef(false)
  const hiddenAtRef          = useRef<number | null>(null)

  async function fetchProfile(userId: string) {
    try {
      let { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()

      if (!data || error) {
        // Row doesn't exist yet — create it from auth metadata
        const { data: { user: authUser } } = await supabase.auth.getUser()
        await supabase.from('profiles').upsert({
          id: userId,
          display_name: authUser?.user_metadata?.display_name || authUser?.email?.split('@')[0] || 'User',
          user_type: authUser?.user_metadata?.user_type || 'user',
        } as any, { onConflict: 'id', ignoreDuplicates: false })

        // Retry fetch
        const { data: retryData } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .single()
        data = retryData
      }

      if (isMounted.current) {
        if (data) {
          setProfile(data as Profile)
          setTier(getTier((data as any).lifetime_spend ?? 0))
        } else {
          setProfile(null)
        }
      }
    } catch (e) {
      console.error('fetchProfile error:', e)
      if (isMounted.current) setProfile(null)
    }
  }

  const refreshProfile = async () => {
    if (user) await fetchProfile(user.id)
  }

  useEffect(() => {
    isMounted.current = true

    // Hard fallback: unblock the UI after 8s if INITIAL_SESSION never fires.
    const loadingTimeout = setTimeout(() => {
      if (isMounted.current) setLoading(false)
    }, 8000)

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (!isMounted.current) return
        setSession(session)
        setUser(session?.user ?? null)
        if (session?.user) {
          hadUserRef.current = true
          await fetchProfile(session.user.id)
        } else {
          setProfile(null)
          setTier('Member')
          // Show expired banner when session drops mid-session (not on page load or deliberate sign-out)
          if (hadUserRef.current && event !== 'INITIAL_SESSION' && !intentionalSignOutRef.current) {
            setSessionExpired(true)
          }
          hadUserRef.current = false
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

  // Tab backgrounding + window focus recovery: re-validate session and profile
  useEffect(() => {
    let fallback: ReturnType<typeof setTimeout> | null = null

    const onVisible = async () => {
      if (document.visibilityState !== 'visible' || !isMounted.current) return
      fallback = setTimeout(() => {
        if (isMounted.current) setLoading(false)
      }, 8000)
      try {
        await supabase.auth.refreshSession()
      } catch {}
      if (fallback) { clearTimeout(fallback); fallback = null }
      if (isMounted.current) setLoading(false)
    }

    const onFocus = async () => {
      if (!isMounted.current) return
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (session?.user && isMounted.current) {
          setUser(session.user)
          setSession(session)
          await fetchProfile(session.user.id)
        }
      } catch (err) {
        console.error('onFocus session check failed:', err)
      } finally {
        if (isMounted.current) setLoading(false)
      }
    }

    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onFocus)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onFocus)
      if (fallback) clearTimeout(fallback)
    }
  }, [])

  useEffect(() => {
    const handleVisibility = async () => {
      console.log('[VISIBILITY]', document.visibilityState, 'at', new Date().toISOString())
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now()
        console.log('[VISIBILITY] Tab hidden, timestamp recorded')
      } else if (document.visibilityState === 'visible' && hiddenAtRef.current) {
        const hiddenDuration = Date.now() - hiddenAtRef.current
        console.log('[VISIBILITY] Tab visible again, hidden for', hiddenDuration, 'ms')
        hiddenAtRef.current = null
        // Always verify session is still valid, regardless of duration
        try {
          const { data: { session }, error } = await supabase.auth.getSession()
          console.log('[VISIBILITY] Quick session check:', session ? 'valid' : 'MISSING', error ? error.message : 'no error')
        } catch (err) {
          console.error('[VISIBILITY] Session check threw:', err)
        }
        if (hiddenDuration > 20000) {
          console.log('[VISIBILITY] Triggering recovery — refreshing session and realtime')
          try {
            await supabase.auth.refreshSession()
            console.log('[VISIBILITY] Session refreshed successfully')
            supabase.realtime.disconnect()
            setTimeout(() => supabase.realtime.connect(), 500)
            console.log('[VISIBILITY] Realtime reconnect initiated')
          } catch (err) {
            console.error('[VISIBILITY] Failed to recover session:', err)
            window.location.reload()
          }
        } else {
          console.log('[VISIBILITY] Duration below threshold, no recovery triggered')
        }
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  const signOut = async () => {
    intentionalSignOutRef.current = true
    hadUserRef.current = false
    await supabase.auth.signOut()
    setUser(null)
    setSession(null)
    setProfile(null)
    setTier('Member')
    setSessionExpired(false)
    intentionalSignOutRef.current = false
    router.push('/signin')
  }

  return (
    <AuthContext.Provider value={{ session, user, profile, loading, signOut, refreshProfile, sessionExpired, tier }}>
      {/* Session-expired banner — non-blocking, user can still browse logged out */}
      {sessionExpired && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9000,
          background: 'rgba(245,158,11,0.95)', backdropFilter: 'blur(4px)',
          padding: '10px 16px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
        }}>
          <span style={{ fontSize: '13px', color: '#fff', fontFamily: 'Space Grotesk, sans-serif' }}>
            Your session expired. Sign in to continue.
          </span>
          <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
            <button
              onClick={() => router.push('/signin')}
              style={{ padding: '5px 14px', borderRadius: '8px', border: 'none', background: '#fff', color: '#92400e', fontSize: '12px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
            >
              Sign In
            </button>
            <button
              onClick={() => setSessionExpired(false)}
              style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.8)', cursor: 'pointer', fontSize: '18px', padding: 0, lineHeight: 1 }}
            >
              ×
            </button>
          </div>
        </div>
      )}
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
