'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { goExternal } from '@/lib/externalRedirect'
import { cardImageUrl } from '@/lib/cardImageUrl'
import { qt } from '@/lib/queryWithTimeout'
import { useAuth } from '@/context/AuthContext'
import { getTier } from '@/lib/tiers'
import PushNudge from '@/components/PushNudge'

type Liker = {
  swiper_id: string
  swipe_type: 'right' | 'up'
  created_at: string
  display_name: string | null
  avatar_url: string | null
  discovery_card_urls: string[] | null
  city: string | null
  cx_verified: boolean | null
}

const GiftIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="#fff">
    <path d="M20 12v10H4V12M22 7H2v5h20V7zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/>
  </svg>
)

const HeartIcon = ({ fill = '#fff' }: { fill?: string }) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill={fill}>
    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
  </svg>
)

const XIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    <path d="M18 6L6 18M6 6l12 12"/>
  </svg>
)

export default function LikesPage() {
  const { user, profile: myProfile } = useAuth()
  const router = useRouter()

  const [likers, setLikers] = useState<Liker[]>(() => {
    if (typeof window === 'undefined') return []
    try {
      const cached = localStorage.getItem('cx_likes_cache')
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Date.now() - parsed.savedAt < 10 * 60 * 1000 && Array.isArray(parsed.likers)) return parsed.likers
      }
    } catch {}
    return []
  })
  const [likesAccessUntil, setLikesAccessUntil] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null
    try {
      const cached = localStorage.getItem('cx_likes_cache')
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Date.now() - parsed.savedAt < 10 * 60 * 1000) return parsed.likesAccessUntil ?? null
      }
    } catch {}
    return null
  })
  const hasLikesAccess = !!likesAccessUntil && new Date(likesAccessUntil) > new Date()
  const [loading, setLoading] = useState(() => {
    if (typeof window === 'undefined') return true
    try {
      const cached = localStorage.getItem('cx_likes_cache')
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Date.now() - parsed.savedAt < 10 * 60 * 1000 && Array.isArray(parsed.likers)) return false
      }
    } catch {}
    return true
  })
  const hasHydratedFromCacheRef = useRef(false)
  const likesLastFetchRef = useRef(Date.now())
  const fetchDataCbRef = useRef<() => void>(() => {})

  useEffect(() => {
    // Mark that we've hydrated from cache so fetchData can skip the loading spinner
    hasHydratedFromCacheRef.current = !loading
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [toast, setToast] = useState('')
  const [checkoutLoading, setCheckoutLoading] = useState(false)
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())

  const [showMatchOverlay, setShowMatchOverlay] = useState(false)
  const [matchName, setMatchName] = useState('')
  const [matchAvatar, setMatchAvatar] = useState<string | null>(null)
  const [matchId, setMatchId] = useState('')

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 3000)
  }, [])

  const fetchData = useCallback(async () => {
    if (!user) return
    if (!hasHydratedFromCacheRef.current) setLoading(true)
    try {
      const [likesRes, accessRes] = await Promise.all([
        qt(supabase.from('swipe_likes' as any).select('swiper_id, swipe_type, created_at').eq('swiped_id', user.id)),
        qt(supabase.from('profiles').select('likes_access_until').eq('id', user.id).single()),
      ])

      const accessUntil: string | null = (accessRes.data as any)?.likes_access_until ?? null
      setLikesAccessUntil(accessUntil)

      const rows = ((likesRes.data ?? []) as Array<{ swiper_id: string; swipe_type: string; created_at: string }>)
      if (rows.length === 0) {
        // Guard: don't overwrite existing likers with an empty refetch result
        // (empty after hydration = likely stale token; don't poison the cache either)
        if (hasHydratedFromCacheRef.current) {
          console.warn('[Likes] fetchData returned empty on refetch — possible stale token, keeping existing')
        } else {
          setLikers([])
          try {
            localStorage.setItem('cx_likes_cache', JSON.stringify({ likers: [], likesAccessUntil: accessUntil, savedAt: Date.now() }))
          } catch {}
        }
        return
      }

      const swiperIds = rows.map(r => r.swiper_id)
      const { data: profiles } = await qt(supabase
        .from('profiles')
        .select('id, display_name, avatar_url, discovery_card_urls, city, cx_verified')
        .in('id', swiperIds))

      const profileMap = new Map(((profiles ?? []) as any[]).map((p: any) => [p.id, p]))

      const merged: Liker[] = rows
        .map(r => {
          const p = profileMap.get(r.swiper_id)
          if (!p) return null
          return {
            swiper_id: r.swiper_id,
            swipe_type: r.swipe_type as 'right' | 'up',
            created_at: r.created_at,
            display_name: (p as any).display_name ?? null,
            avatar_url: (p as any).avatar_url ?? null,
            discovery_card_urls: Array.isArray((p as any).discovery_card_urls) ? (p as any).discovery_card_urls : null,
            city: (p as any).city ?? null,
            cx_verified: (p as any).cx_verified ?? null,
          }
        })
        .filter(Boolean) as Liker[]

      merged.sort((a, b) => {
        if (a.swipe_type === 'up' && b.swipe_type !== 'up') return -1
        if (b.swipe_type === 'up' && a.swipe_type !== 'up') return 1
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      })

      setLikers(merged)
      try {
        localStorage.setItem('cx_likes_cache', JSON.stringify({ likers: merged, likesAccessUntil: accessUntil, savedAt: Date.now() }))
      } catch {}
    } catch (err) {
      console.warn('[Likes] fetchData timed out or failed — keeping existing content:', err)
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => { fetchData() }, [fetchData])

  // Keep cb ref up-to-date without adding it as effect dependency
  fetchDataCbRef.current = fetchData

  useEffect(() => {
    const fallbackTimer = { current: null as ReturnType<typeof setTimeout> | null }
    const fetchTriggered = { current: false }
    const runFetch = () => {
      likesLastFetchRef.current = Date.now()
      fetchDataCbRef.current()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
        return
      }
      fetchTriggered.current = false
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
      fallbackTimer.current = setTimeout(() => {
        if (!fetchTriggered.current && Date.now() - likesLastFetchRef.current > 60000) {
          fetchTriggered.current = true
          runFetch()
        }
      }, 4000)
    }
    const onSessionRecovered = () => {
      if (fetchTriggered.current) return
      if (Date.now() - likesLastFetchRef.current < 60000) return
      fetchTriggered.current = true
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
      runFetch()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('cx-session-recovered', onSessionRecovered)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('cx-session-recovered', onSessionRecovered)
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const payment = params.get('payment')
    if (!payment) return
    if (payment === 'success') {
      setLikesAccessUntil(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString())
      showToast('Likes unlocked!')
      fetchData()
    } else if (payment === 'cancelled') {
      showToast('Purchase cancelled')
    }
    window.history.replaceState({}, '', window.location.pathname)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleLikeBack = useCallback(async (liker: Liker) => {
    if (!user) return
    const swipedId = liker.swiper_id

    await supabase.from('swipe_likes' as any).upsert(
      { swiper_id: user.id, swiped_id: swipedId, swipe_type: 'right' },
      { onConflict: 'swiper_id,swiped_id' }
    )

    const [profileA, profileB] = [user.id, swipedId].sort()
    await supabase.from('matches' as any).upsert(
      { profile_a: profileA, profile_b: profileB },
      { onConflict: 'profile_a,profile_b' }
    )
    const trialDays: Record<string, number> = { Member: 3, Gold: 7, Platinum: 14, Black: 30 }
    const fanTier = getTier((myProfile as any)?.lifetime_spend ?? 0)
    const days = fanTier === 'Obsidian' ? 36500 : (trialDays[fanTier] ?? 3)
    const expiresAt = new Date(Date.now() + days * 86400000).toISOString()
    await Promise.allSettled([
      supabase.from('roster').upsert(
        { fan_id: user.id, creator_id: swipedId, status: 'trial', trial_started_at: new Date().toISOString(), expires_at: expiresAt },
        { onConflict: 'fan_id,creator_id' }
      ),
      supabase.from('roster').upsert(
        { fan_id: swipedId, creator_id: user.id, status: 'trial', trial_started_at: new Date().toISOString(), expires_at: expiresAt },
        { onConflict: 'fan_id,creator_id' }
      ),
    ])

    setDismissed(prev => new Set([...prev, swipedId]))
    setMatchName(liker.display_name ?? 'Creator')
    setMatchAvatar(liker.avatar_url ?? null)
    setMatchId(swipedId)
    setShowMatchOverlay(true)
  }, [user, myProfile])

  const handlePass = useCallback(async (liker: Liker) => {
    if (!user) return
    setDismissed(prev => new Set([...prev, liker.swiper_id]))
    await supabase.from('seen_creators' as any).upsert(
      { user_id: user.id, creator_id: liker.swiper_id, seen_at: new Date().toISOString() },
      { onConflict: 'user_id,creator_id' }
    )
  }, [user])

  const handleUnlock = async () => {
    if (!user || checkoutLoading) return
    setCheckoutLoading(true)
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'likes_access',
          amountCents: 499,
          description: 'See who likes you on CollabX',
          returnPath: '/likes',
          userId: user.id,
        }),
      })
      const json = await res.json()
      if (json.url) { goExternal(json.url) }
      else { showToast(json.error ?? 'Checkout failed'); setCheckoutLoading(false) }
    } catch { showToast('Something went wrong'); setCheckoutLoading(false) }
  }

  const visibleLikers = likers.filter(l => !dismissed.has(l.swiper_id))

  if (loading && likers.length === 0) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: '32px', height: '32px', borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: 'var(--teal)', animation: 'spin 0.75s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)', paddingBottom: 'calc(80px + env(safe-area-inset-bottom))' }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>

      {/* Header */}
      <div style={{ padding: '16px 16px 12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px' }}>Likes You</span>
        {visibleLikers.length > 0 && (
          <span style={{
            background: '#ef4444', color: '#fff', borderRadius: '99px',
            padding: '2px 8px', fontSize: '11px', fontWeight: 600,
            fontFamily: 'Space Grotesk, sans-serif',
          }}>
            {visibleLikers.length}
          </span>
        )}
      </div>

      {!hasLikesAccess && user && <PushNudge userId={user.id} copy="Know instantly when someone likes you" />}

      {hasLikesAccess && likesAccessUntil && (
        <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', padding: '0 16px 4px', margin: 0 }}>
          Access until {new Date(likesAccessUntil).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
        </p>
      )}

      {/* Locked state — blurred grid + paywall card */}
      {!hasLikesAccess && visibleLikers.length > 0 && (
        <div style={{ position: 'relative' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', padding: '0 12px' }}>
            {visibleLikers.map(liker => (
              <LikerCard key={liker.swiper_id} liker={liker} locked />
            ))}
          </div>

          <div style={{
            position: 'absolute', inset: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 10, padding: '16px',
          }}>
            <div style={{
              background: 'var(--card)', border: '1px solid var(--border)',
              borderRadius: '20px', padding: '28px 24px',
              maxWidth: '280px', width: '100%', textAlign: 'center',
              boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
            }}>
              <div style={{
                width: '52px', height: '52px', borderRadius: '50%',
                background: 'rgba(239,68,68,0.1)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 16px',
              }}>
                <HeartIcon fill="#ef4444" />
              </div>
              <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', margin: '0 0 6px' }}>
                See who likes you
              </p>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 20px', lineHeight: 1.5 }}>
                {visibleLikers.length} {visibleLikers.length === 1 ? 'person' : 'people'} liked your profile
              </p>
              <button
                onClick={handleUnlock}
                disabled={checkoutLoading}
                style={{
                  width: '100%', padding: '13px', borderRadius: '12px', border: 'none',
                  background: '#ef4444', color: '#fff', fontSize: '15px', fontWeight: 600,
                  cursor: checkoutLoading ? 'not-allowed' : 'pointer',
                  fontFamily: 'Space Grotesk, sans-serif',
                  opacity: checkoutLoading ? 0.7 : 1,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                }}
              >
                {checkoutLoading && (
                  <div style={{ width: '14px', height: '14px', borderRadius: '50%', border: '2px solid rgba(255,255,255,0.4)', borderTopColor: '#fff', animation: 'spin 0.75s linear infinite', flexShrink: 0 }} />
                )}
                {checkoutLoading ? 'Redirecting…' : 'Unlock for $4.99'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unlocked grid */}
      {hasLikesAccess && visibleLikers.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', padding: '0 12px' }}>
          {visibleLikers.map(liker => (
            <LikerCard
              key={liker.swiper_id}
              liker={liker}
              locked={false}
              onTap={() => router.push(`/profile/${liker.swiper_id}`)}
              onLike={() => handleLikeBack(liker)}
              onPass={() => handlePass(liker)}
            />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && visibleLikers.length === 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '80px 24px', textAlign: 'center' }}>
          <div style={{
            width: '60px', height: '60px', borderRadius: '50%',
            background: 'var(--card)', border: '1px solid var(--border)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: '16px',
          }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.5">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
            </svg>
          </div>
          <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', margin: '0 0 8px' }}>
            No likes yet
          </p>
          <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 20px' }}>
            Keep swiping — your first like is coming
          </p>
          <button
            onClick={() => router.push('/discover')}
            style={{ padding: '11px 24px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
          >
            Go to Discover
          </button>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div style={{
          position: 'fixed',
          bottom: 'calc(80px + env(safe-area-inset-bottom) + 12px)',
          left: '50%', transform: 'translateX(-50%)',
          background: 'rgba(34,197,94,0.9)', color: '#fff',
          padding: '10px 20px', borderRadius: '99px',
          fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif',
          zIndex: 999, whiteSpace: 'nowrap',
        }}>
          {toast}
        </div>
      )}

      {/* Match overlay */}
      {showMatchOverlay && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 900,
          background: 'linear-gradient(135deg, #1a0533 0%, #2d1465 50%, #1a0533 100%)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          padding: '24px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: '32px' }}>
            <div style={{ width: '90px', height: '90px', borderRadius: '50%', border: '3px solid #9B5CF6', overflow: 'hidden', flexShrink: 0, zIndex: 2 }}>
              {(myProfile as any)?.avatar_url ? (
                <img src={(myProfile as any).avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <div style={{ width: '100%', height: '100%', background: '#9B5CF6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ color: '#fff', fontSize: '28px', fontFamily: 'Georgia, serif', fontStyle: 'italic' }}>
                    {(myProfile as any)?.display_name?.[0]?.toUpperCase() ?? '?'}
                  </span>
                </div>
              )}
            </div>
            <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: '#C084FC', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 3, margin: '0 -10px', flexShrink: 0 }}>
              <HeartIcon fill="#fff" />
            </div>
            <div style={{ width: '90px', height: '90px', borderRadius: '50%', border: '3px solid #9B5CF6', overflow: 'hidden', flexShrink: 0, zIndex: 2 }}>
              {matchAvatar ? (
                <img src={matchAvatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <div style={{ width: '100%', height: '100%', background: '#7C3AED', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ color: '#fff', fontSize: '28px', fontFamily: 'Georgia, serif', fontStyle: 'italic' }}>
                    {matchName[0]?.toUpperCase() ?? '?'}
                  </span>
                </div>
              )}
            </div>
          </div>

          <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '34px', color: '#fff', margin: '0 0 8px', textAlign: 'center' }}>
            It&apos;s a Match!
          </p>
          <p style={{ fontSize: '15px', color: 'rgba(255,255,255,0.65)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 40px', textAlign: 'center' }}>
            You and {matchName} both liked each other
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', maxWidth: '300px' }}>
            <button
              onClick={() => { setShowMatchOverlay(false); router.push(`/chat?creator=${matchId}`) }}
              style={{ width: '100%', padding: '15px', borderRadius: '14px', border: 'none', background: '#9B5CF6', color: '#fff', fontSize: '15px', fontWeight: 600, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
            >
              Send a message
            </button>
            <button
              onClick={() => setShowMatchOverlay(false)}
              style={{ width: '100%', padding: '15px', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: 'rgba(255,255,255,0.8)', fontSize: '15px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
            >
              Keep browsing
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

type LikerCardProps = {
  liker: Liker
  locked: boolean
  onTap?: () => void
  onLike?: () => void
  onPass?: () => void
}

function LikerCard({ liker, locked, onTap, onLike, onPass }: LikerCardProps) {
  const img = cardImageUrl(liker.discovery_card_urls?.[0] ?? liker.avatar_url)
  const isGift = liker.swipe_type === 'up'

  return (
    <div
      onClick={!locked ? onTap : undefined}
      style={{
        position: 'relative', borderRadius: '14px', overflow: 'hidden',
        aspectRatio: '3/4', background: 'var(--card)',
        border: isGift ? '2px solid #f59e0b' : '2px solid transparent',
        boxShadow: isGift ? '0 0 14px rgba(245,158,11,0.28)' : 'none',
        cursor: locked ? 'default' : 'pointer',
      }}
    >
      {img ? (
        <img
          src={img}
          alt=""
          style={{
            width: '100%', height: '100%', objectFit: 'cover',
            filter: locked ? 'blur(16px)' : 'none',
            transform: locked ? 'scale(1.1)' : 'none',
          }}
        />
      ) : (
        <div style={{
          width: '100%', height: '100%',
          background: 'linear-gradient(135deg, #1a1a2e 0%, #2a1a4a 100%)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          filter: locked ? 'blur(16px)' : 'none',
        }}>
          <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '36px', color: 'rgba(255,255,255,0.3)' }}>
            {liker.display_name?.[0]?.toUpperCase() ?? '?'}
          </span>
        </div>
      )}

      {/* Gold gift badge */}
      {isGift && (
        <div style={{
          position: 'absolute', top: '8px', right: '8px',
          background: '#f59e0b', borderRadius: '50%',
          width: '24px', height: '24px',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 2,
        }}>
          <GiftIcon />
        </div>
      )}

      {/* Bottom overlay */}
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0,
        background: 'linear-gradient(to top, rgba(0,0,0,0.75) 0%, transparent 100%)',
        padding: locked ? '24px 10px 10px' : '28px 10px 10px',
        zIndex: 2,
      }}>
        <div style={{
          fontSize: '13px', fontWeight: 600, color: '#fff',
          fontFamily: 'Space Grotesk, sans-serif', marginBottom: '2px',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {locked ? '•••••' : (liker.display_name ?? 'Creator')}
        </div>
        {!locked && liker.city && (
          <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.7)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '8px' }}>
            {liker.city}
          </div>
        )}
        {!locked && (
          <div style={{ display: 'flex', gap: '6px' }} onClick={e => e.stopPropagation()}>
            <button
              onClick={onPass}
              style={{
                flex: 1, padding: '7px', borderRadius: '8px',
                border: '1px solid rgba(255,255,255,0.25)',
                background: 'rgba(0,0,0,0.35)', color: '#fff',
                fontSize: '13px', cursor: 'pointer',
                fontFamily: 'Space Grotesk, sans-serif',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <XIcon />
            </button>
            <button
              onClick={onLike}
              style={{
                flex: 1, padding: '7px', borderRadius: '8px',
                border: 'none', background: '#ef4444', color: '#fff',
                fontSize: '13px', cursor: 'pointer',
                fontFamily: 'Space Grotesk, sans-serif',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <HeartIcon fill="#fff" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
