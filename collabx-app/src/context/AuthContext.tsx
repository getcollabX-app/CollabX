'use client'

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Session, User } from '@supabase/supabase-js'
import { useRouter } from 'next/navigation'
import { supabase, rebuildClient, refreshClientData } from '@/lib/supabase'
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

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<never>((_, rej) =>
      setTimeout(() => rej(new Error('timeout')), ms)),
  ])
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Read the auth cache once at init time — used to pre-fill all three states
  // so the app is fully interactive before INITIAL_SESSION fires.
  const _initCache = (() => {
    try {
      const raw = localStorage.getItem('cx_auth_profile')
      if (raw) { const p = JSON.parse(raw); if (p?.profile && p?.userId) return p }
    } catch {}
    return null
  })()

  const [session, setSession]       = useState<Session | null>(null)
  // Synthetic user: { id } from cache so user?.id checks pass immediately.
  // INITIAL_SESSION replaces this with the real full User object.
  const [user,    setUser]          = useState<User | null>(
    _initCache ? { id: _initCache.userId } as User : null
  )
  const [profile, setProfile]       = useState<Profile | null>(
    _initCache ? (_initCache.profile as Profile) : null
  )
  const [loading, setLoading]       = useState(_initCache ? false : true)
  const [sessionExpired, setSessionExpired] = useState(false)
  const [tier, setTier]             = useState<string>(
    _initCache ? getTier((_initCache.profile as any).lifetime_spend ?? 0) : 'Member'
  )
  const router               = useRouter()
  const isMounted            = useRef(true)
  const hadUserRef           = useRef(false)
  const intentionalSignOutRef = useRef(false)
  const authSubRef           = useRef<{ unsubscribe: () => void } | null>(null)
  const subscribeToAuthRef   = useRef<() => void>(() => {})
  const loadingTimerRef      = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Tracks whether we currently have a loaded profile. fetchProfile will not
  // overwrite a non-null profile with null on transient network errors — this
  // prevents the Me page from flashing a sign-out state during resume/error.
  const profileRef           = useRef<Profile | null>(_initCache ? (_initCache.profile as Profile) : null)

  async function fetchProfile(userId: string) {
    try {
      let { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()

      if (!data || error) {
        const { data: { user: authUser } } = await supabase.auth.getUser()
        await supabase.from('profiles').upsert({
          id: userId,
          display_name: authUser?.user_metadata?.display_name || authUser?.email?.split('@')[0] || 'User',
          user_type: authUser?.user_metadata?.user_type || 'user',
        } as any, { onConflict: 'id', ignoreDuplicates: false })

        const { data: retryData } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .single()
        data = retryData
      }

      if (isMounted.current) {
        if (data) {
          profileRef.current = data as Profile
          setProfile(data as Profile)
          setTier(getTier((data as any).lifetime_spend ?? 0))
          try {
            localStorage.setItem('cx_auth_profile', JSON.stringify({ userId, profile: data, savedAt: Date.now() }))
          } catch {}
        } else {
          // Only blank profile if nothing is currently loaded — don't clobber
          // a cached value when the DB returns empty after a transient error.
          if (!profileRef.current) setProfile(null)
        }
      }
    } catch (e) {
      console.error('fetchProfile error:', e)
      if (isMounted.current && !profileRef.current) setProfile(null)
    }
  }

  const refreshProfile = async () => {
    if (user) await fetchProfile(user.id)
  }

  useEffect(() => {
    isMounted.current = true
    console.log('[REMOUNT] AuthContext mount loading=' + loading + ' t=' + Date.now())

    // Hard fallback: unblock the UI after 8s if INITIAL_SESSION never fires.
    loadingTimerRef.current = setTimeout(() => {
      if (isMounted.current) setLoading(false)
      loadingTimerRef.current = null
    }, 8000)

    function clearLoadingTimer() {
      if (loadingTimerRef.current) { clearTimeout(loadingTimerRef.current); loadingTimerRef.current = null }
    }

    async function handleAuthChange(event: string, session: any) {
      if (!isMounted.current) return
      console.log('[REMOUNT] handleAuthChange event=' + event + ' hasUser=' + !!session?.user + ' t=' + Date.now())

      if (event === 'INITIAL_SESSION') {
        if (session?.user) {
          hadUserRef.current = true

          const nowSec = Math.floor(Date.now() / 1000)
          let activeSession = session

          if ((session.expires_at ?? 0) - nowSec < 60) {
            for (let attempt = 0; attempt < 2; attempt++) {
              try {
                const { data: refreshed } = await withTimeout(supabase.auth.refreshSession(), 6000)
                if (refreshed?.session && isMounted.current) {
                  activeSession = refreshed.session
                  break
                }
              } catch {
                if (attempt === 0) await new Promise(r => setTimeout(r, 1500))
                else console.warn('[AuthContext] Token refresh failed after retries — using stale session')
              }
            }
          }

          if (!isMounted.current) { clearLoadingTimer(); return }
          console.log('[REMOUNT] user-available userId=' + activeSession.user.id + ' t=' + Date.now())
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
            console.log('[REMOUNT] setLoading false cache-hit t=' + Date.now())
            setLoading(false)
            fetchProfile(activeSession.user.id)
          } else {
            await fetchProfile(activeSession.user.id)
            if (!isMounted.current) { clearLoadingTimer(); return }
            clearLoadingTimer()
            console.log('[REMOUNT] setLoading false no-cache t=' + Date.now())
            setLoading(false)
          }
        } else {
          profileRef.current = null
          setSession(null)
          setUser(null)
          setProfile(null)
          setTier('Member')
          clearLoadingTimer()
          console.log('[REMOUNT] setLoading false no-user t=' + Date.now())
          setLoading(false)
        }
      } else {
        setSession(session)
        setUser(session?.user ?? null)
        if (session?.user) {
          hadUserRef.current = true
          await fetchProfile(session.user.id)
        } else {
          profileRef.current = null
          setProfile(null)
          setTier('Member')
          if (hadUserRef.current && !intentionalSignOutRef.current) {
            setSessionExpired(true)
          }
          hadUserRef.current = false
        }
      }
    }

    function subscribeToAuth() {
      console.log('[REMOUNT] subscribeToAuth t=' + Date.now())
      authSubRef.current?.unsubscribe()
      const { data: { subscription } } = supabase.auth.onAuthStateChange(handleAuthChange as any)
      authSubRef.current = subscription
    }

    subscribeToAuthRef.current = subscribeToAuth
    subscribeToAuth()

    return () => {
      isMounted.current = false
      clearLoadingTimer()
      authSubRef.current?.unsubscribe()
    }
  }, [])

  // Preserve the rendered tree on return. Revalidate a healthy client in place;
  // rebuild only after a concrete session-health failure, and reload last.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const HIDDEN_KEY = 'cx_hidden_at'
    const GUARD = 'cx_pg_guard'
    let lastTick = Date.now()
    let recovering = false

    // Process-kill (app killed >60s ago): cold start already re-initialised
    // everything — just clear the stale key so the next visibility check isn't
    // confused by an old timestamp.
    try {
      const lastHidden = parseInt(localStorage.getItem(HIDDEN_KEY) || '0', 10)
      if (lastHidden && Date.now() - lastHidden > 60000) {
        localStorage.removeItem(HIDDEN_KEY)
      }
    } catch {}

    async function handleResume() {
      if (recovering || intentionalSignOutRef.current) return
      recovering = true
      console.log('[RESUME] recover-in-place t=' + Date.now())
      try {
        let current = await withTimeout(supabase.auth.getSession(), 3500)
        if (current.error) throw current.error

        const nowSec = Math.floor(Date.now() / 1000)
        if (current.data.session && (current.data.session.expires_at ?? 0) - nowSec < 90) {
          const refreshed = await withTimeout(supabase.auth.refreshSession(), 6000)
          if (refreshed.error) throw refreshed.error
          current = { data: { session: refreshed.data.session }, error: null }
        }

        if (current.data.session?.user) {
          setSession(current.data.session)
          setUser(current.data.session.user)
          await fetchProfile(current.data.session.user.id)
        } else {
          profileRef.current = null
          setSession(null)
          setUser(null)
          setProfile(null)
          setTier('Member')
          try { localStorage.removeItem('cx_auth_profile') } catch {}
          if (hadUserRef.current && !intentionalSignOutRef.current) setSessionExpired(true)
          hadUserRef.current = false
        }
        refreshClientData()
        window.dispatchEvent(new CustomEvent('cx-resume', { detail: { rebuilt: false } }))
      } catch (healthError) {
        console.warn('[RESUME] health check failed; rebuilding client', healthError)
        try {
          rebuildClient(false)
          subscribeToAuthRef.current()
          const replacement = await withTimeout(supabase.auth.getSession(), 6000)
          if (replacement.error) throw replacement.error
          if (replacement.data.session?.user) {
            setSession(replacement.data.session)
            setUser(replacement.data.session.user)
            await fetchProfile(replacement.data.session.user.id)
          } else {
            profileRef.current = null
            setSession(null)
            setUser(null)
            setProfile(null)
            setTier('Member')
            try { localStorage.removeItem('cx_auth_profile') } catch {}
            if (hadUserRef.current && !intentionalSignOutRef.current) setSessionExpired(true)
            hadUserRef.current = false
          }
          refreshClientData()
          window.dispatchEvent(new CustomEvent('cx-resume', { detail: { rebuilt: true } }))
        } catch {
          console.warn('[RESUME] client rebuild failed — reloading')
          try {
            if (!sessionStorage.getItem(GUARD)) {
              sessionStorage.setItem(GUARD, '1')
              window.location.reload()
            }
          } catch { window.location.reload() }
        }
      } finally {
        recovering = false
      }
    }

    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) handleResume()
    }

    function onOnline() {
      if (document.visibilityState === 'visible') handleResume()
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'visible') {
        try {
          const hiddenAt = parseInt(localStorage.getItem(HIDDEN_KEY) || '0', 10)
          if (hiddenAt) {
            const gap = Date.now() - hiddenAt
            localStorage.removeItem(HIDDEN_KEY)
            if (gap > 5000) handleResume()
          }
        } catch {}
      } else {
        try { localStorage.setItem(HIDDEN_KEY, String(Date.now())) } catch {}
      }
    }

    const hbInterval = setInterval(() => {
      const now = Date.now()
      const gap = now - lastTick
      lastTick = now
      if (gap > 20000 && document.visibilityState === 'visible') handleResume()
    }, 5000)

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('online', onOnline)
      clearInterval(hbInterval)
    }
  }, [])

  const signOut = async () => {
    intentionalSignOutRef.current = true
    hadUserRef.current = false
    profileRef.current = null
    try { localStorage.removeItem('cx_auth_profile') } catch {}
    setUser(null)
    setSession(null)
    setProfile(null)
    setTier('Member')
    setSessionExpired(false)
    router.push('/signin')
    withTimeout(supabase.auth.signOut(), 5000).catch(() => {}).finally(() => {
      intentionalSignOutRef.current = false
    })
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
          <span style={{ fontSize: '13px', color: '#fff', fontFamily: 'Nunito Sans, sans-serif' }}>
            Your session expired. Sign in to continue.
          </span>
          <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
            <button
              onClick={() => router.push('/signin')}
              style={{ padding: '5px 14px', borderRadius: '8px', border: 'none', background: '#fff', color: '#92400e', fontSize: '12px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif' }}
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
