'use client'

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Session, User } from '@supabase/supabase-js'
import { useRouter } from 'next/navigation'
import { supabase, rebuildClient } from '@/lib/supabase'
import { Profile } from '@/types'
import { getTier } from '@/lib/tiers'
import { returnTimer } from '@/lib/returnTimer' // TEMP TIMING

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

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<never>((_, rej) =>
      setTimeout(() => rej(new Error('timeout')), ms)),
  ])
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession]       = useState<Session | null>(null)
  const [user,    setUser]          = useState<User | null>(null)
  const [profile, setProfile]       = useState<Profile | null>(null)
  const [loading, setLoading]       = useState(() => {
    try {
      const cached = localStorage.getItem('cx_auth_profile')
      if (cached) {
        const p = JSON.parse(cached)
        if (p?.profile && p?.userId) return false
      }
    } catch {}
    return true
  })
  const [sessionExpired, setSessionExpired] = useState(false)
  const [tier, setTier]             = useState<string>('Member')
  const router               = useRouter()
  const isMounted            = useRef(true)
  const hadUserRef           = useRef(false)
  const intentionalSignOutRef = useRef(false)
  const isRecoveringRef      = useRef(false)
  const retryScheduledRef    = useRef(false)
  const loadingTimerRef      = useRef<ReturnType<typeof setTimeout> | null>(null)
  const authSubRef           = useRef<{ unsubscribe: () => void } | null>(null)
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
          try {
            localStorage.setItem('cx_auth_profile', JSON.stringify({ userId, profile: data, savedAt: Date.now() }))
          } catch {}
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
    loadingTimerRef.current = setTimeout(() => {
      if (isMounted.current) setLoading(false)
      loadingTimerRef.current = null
    }, 8000)

    function clearLoadingTimer() {
      if (loadingTimerRef.current) { clearTimeout(loadingTimerRef.current); loadingTimerRef.current = null }
    }

    // Extracted so subscribeToAuth() can re-register it on a rebuilt client.
    // All references inside are stable: refs, stable state setters, module-level utils.
    async function handleAuthChange(event: string, session: any) {
      if (!isMounted.current) return

      if (event === 'INITIAL_SESSION') {
        if (session?.user) {
          hadUserRef.current = true

          // Refresh stale token before surfacing user to the app.
          const nowSec = Math.floor(Date.now() / 1000)
          let activeSession = session
          let tokenWasRefreshed = false

          if ((session.expires_at ?? 0) - nowSec < 60) {
            try {
              const { data: refreshed } = await withTimeout(supabase.auth.refreshSession(), 3000)
              if (refreshed?.session && isMounted.current) {
                activeSession = refreshed.session
                tokenWasRefreshed = true
              }
            } catch {
              console.warn('[AuthContext] Cold-start token refresh timed out — proceeding with stale session')
            }
          }

          if (!isMounted.current) { clearLoadingTimer(); return }
          setSession(activeSession)
          setUser(activeSession.user)

          let hitCache = false
          try {
            const raw = localStorage.getItem('cx_auth_profile')
            if (raw) {
              const cached = JSON.parse(raw)
              if (cached.userId === activeSession.user.id && cached.profile) {
                setProfile(cached.profile as Profile)
                setTier(getTier((cached.profile as any).lifetime_spend ?? 0))
                hitCache = true
              }
            }
          } catch {}

          if (hitCache) {
            clearLoadingTimer()
            setLoading(false)
            if (tokenWasRefreshed) window.dispatchEvent(new CustomEvent('cx-session-recovered'))
            fetchProfile(activeSession.user.id)
          } else {
            await fetchProfile(activeSession.user.id)
            if (!isMounted.current) { clearLoadingTimer(); return }
            clearLoadingTimer()
            setLoading(false)
            if (tokenWasRefreshed) window.dispatchEvent(new CustomEvent('cx-session-recovered'))
          }
        } else {
          // Cold start with no session — clear state and unblock
          setSession(null)
          setUser(null)
          setProfile(null)
          setTier('Member')
          clearLoadingTimer()
          setLoading(false)
        }
      } else {
        // SIGNED_IN, TOKEN_REFRESHED, SIGNED_OUT, PASSWORD_RECOVERY, etc.
        setSession(session)
        setUser(session?.user ?? null)
        if (session?.user) {
          hadUserRef.current = true
          await fetchProfile(session.user.id)
        } else {
          setProfile(null)
          setTier('Member')
          if (hadUserRef.current && !intentionalSignOutRef.current) {
            setSessionExpired(true)
          }
          hadUserRef.current = false
        }
      }
    }

    // Re-registers the auth listener on whichever client is currently live.
    // Called once at mount and again whenever 'cx-client-rebuilt' fires.
    function subscribeToAuth() {
      authSubRef.current?.unsubscribe()
      const { data: { subscription } } = supabase.auth.onAuthStateChange(handleAuthChange as any)
      authSubRef.current = subscription
    }

    subscribeToAuth()
    window.addEventListener('cx-client-rebuilt', () => {
      subscribeToAuth()
      returnTimer.mark('auth-relistened') // TEMP TIMING
    })

    return () => {
      isMounted.current = false
      clearLoadingTimer()
      authSubRef.current?.unsubscribe()
      window.removeEventListener('cx-client-rebuilt', subscribeToAuth)
    }
  }, [])

  useEffect(() => {
    const hiddenAtRef_local = { current: null as number | null }

    // FIX 1: handleVisible is the async recovery path. It is called from BOTH
    // visibilitychange→visible AND window focus events. Critically, focus events
    // can fire while document.visibilityState is still 'hidden' on iOS/Android —
    // if we let those reach the hidden-branch they overwrite hiddenAt with the
    // current time, making hiddenDuration appear ~0ms and rebuild never fires.
    // Solution: only set hiddenAt from visibilitychange (via handleVisibilityChange
    // below). handleVisible guards against visibilityState !== 'visible' and against
    // having no prior hiddenAt (focus with no prior hidden = nothing to recover).
    const handleVisible = async (fromRetry = false) => {
      // Guard: called from focus but tab is still 'hidden' — ignore completely.
      if (document.visibilityState !== 'visible') return
      // Guard: no prior hidden event and not a retry — spurious focus, ignore.
      if (!hiddenAtRef_local.current && !fromRetry) return
      if (!isMounted.current) return

      // One run at a time — visibilitychange and focus can fire concurrently.
      if (isRecoveringRef.current) return
      isRecoveringRef.current = true

      const hiddenDuration = hiddenAtRef_local.current
        ? Date.now() - hiddenAtRef_local.current
        : 0
      hiddenAtRef_local.current = null  // clear after reading

      returnTimer.reset(); returnTimer.mark('visible') // TEMP TIMING
      returnTimer.mark('hidden-dur', { ms: Math.round(hiddenDuration) }) // TEMP TIMING

      if (hiddenDuration > 30000) {
        try { rebuildClient() } catch {}
      }

      let recovered = false
      try {
        const { data: { session } } = await withTimeout(supabase.auth.getSession(), 2000)
        if (!session?.user || !isMounted.current) return

        const expiresAt = session.expires_at ?? 0
        const nowSec = Math.floor(Date.now() / 1000)
        returnTimer.mark('session-checked', { ttl: expiresAt - nowSec }) // TEMP TIMING

        if (expiresAt - nowSec >= 60) {
          // Token is fresh — update state and dispatch immediately.
          // Pages can refetch right away; fetchProfile finishes in the background.
          // Realtime reconnect (if needed) chains after fetchProfile — never concurrent.
          setUser(session.user)
          setSession(session)
          recovered = true
          returnTimer.mark('recovered-dispatched') // TEMP TIMING
          window.dispatchEvent(new CustomEvent('cx-session-recovered'))
          void withTimeout(fetchProfile(session.user.id), 3000)
            .catch(e => console.warn('[AuthContext] fetchProfile (fast path, silent):', e))
            .finally(() => {
              if (recovered && hiddenDuration > 30000) {
                returnTimer.mark('realtime-reconnected-dispatched') // TEMP TIMING
                window.dispatchEvent(new CustomEvent('cx-realtime-reconnected'))
              }
            })
        } else {
          // Token expired/near-expiry — must refresh before pages refetch.
          const { data: refreshed, error: refreshErr } = await withTimeout(
            supabase.auth.refreshSession(),
            2000,
          )
          if (refreshErr || !refreshed.session) {
            console.warn('[AuthContext] Token refresh failed during visibility recovery:', refreshErr)
            if (isMounted.current) { setUser(session.user); setSession(session) }
            return
          }
          if (!isMounted.current) return
          setUser(refreshed.session.user)
          setSession(refreshed.session)
          recovered = true
          returnTimer.mark('recovered-dispatched', { path: 'slow' }) // TEMP TIMING
          window.dispatchEvent(new CustomEvent('cx-session-recovered'))
          void withTimeout(fetchProfile(refreshed.session.user.id), 3000)
            .catch(e => console.warn('[AuthContext] fetchProfile (slow path, silent):', e))
            .finally(() => {
              if (recovered && hiddenDuration > 30000) {
                returnTimer.mark('realtime-reconnected-dispatched') // TEMP TIMING
                window.dispatchEvent(new CustomEvent('cx-realtime-reconnected'))
              }
            })
        }
      } catch (err) {
        // Timeout or network failure — preserve cached state, no nulling, no redirect.
        // Schedule one retry; on success it will dispatch cx-session-recovered.
        console.warn('Visibility recovery timed out or failed:', err)
        if (!retryScheduledRef.current) {
          retryScheduledRef.current = true
          setTimeout(() => {
            retryScheduledRef.current = false
            if (isMounted.current) void handleVisible(true)
          }, 1500)
        }
      } finally {
        isRecoveringRef.current = false
      }
    }

    // Route visibilitychange: only set hiddenAt here (never from focus).
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef_local.current = Date.now()
      } else {
        void handleVisible()
      }
    }

    // Focus listener: recovery only — never sets hiddenAt.
    const onFocus = () => void handleVisible()

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('focus', onFocus)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  const signOut = async () => {
    intentionalSignOutRef.current = true
    hadUserRef.current = false
    try { localStorage.removeItem('cx_auth_profile') } catch {}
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
