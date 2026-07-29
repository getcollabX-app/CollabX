'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useClientGeneration } from '@/hooks/useClientGeneration'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { goExternal } from '@/lib/externalRedirect'
import { cardImageUrl } from '@/lib/cardImageUrl'
import { qt } from '@/lib/queryWithTimeout'
import { useAuth } from '@/context/AuthContext'
import PushNudge from '@/components/PushNudge'
import VerifiedBadge from '@/components/VerifiedBadge'
import { usePageData } from '@/lib/pageData'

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

const HeartIcon = ({ fill = '#fff', size = 14 }: { fill?: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill}>
    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
  </svg>
)

const XIcon = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    <path d="M18 6L6 18M6 6l12 12"/>
  </svg>
)

const ChevronLeft = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M15 18l-6-6 6-6"/>
  </svg>
)

export default function LikesPage() {
  const { user, profile: myProfile } = useAuth()
  const router = useRouter()

  const { data: likesCache, status: likesStatus, reload: reloadLikes } = usePageData<{ likers: Liker[]; likesAccessUntil: string | null }>('cx_likes_cache', async () => {
    if (!user) throw new Error('auth-not-ready')
    const [likesRes, accessRes, mySwipesRes] = await Promise.all([
      qt(supabase.from('swipe_likes' as any).select('swiper_id, swipe_type, created_at').eq('swiped_id', user.id), 'likes.swipes'),
      qt(supabase.from('profiles').select('likes_access_until').eq('id', user.id).single(), 'likes.access'),
      qt(supabase.from('swipe_likes' as any).select('swiped_id').eq('swiper_id', user.id).eq('swipe_type', 'right'), 'likes.myswipes'),
    ])
    const accessUntil: string | null = (accessRes.data as any)?.likes_access_until ?? null
    const matchedIds = new Set(((mySwipesRes.data ?? []) as any[]).map((s: any) => s.swiped_id))
    const rows = ((likesRes.data ?? []) as Array<{ swiper_id: string; swipe_type: string; created_at: string }>)
      .filter(r => !matchedIds.has(r.swiper_id))
    if (rows.length === 0) return { likers: [], likesAccessUntil: accessUntil }

    const swiperIds = rows.map(r => r.swiper_id)
    const { data: profiles } = await qt(supabase
      .from('profiles').select('id, display_name, avatar_url, discovery_card_urls, city, cx_verified')
      .in('id', swiperIds), 'likes.profiles')
    const profileMap = new Map(((profiles ?? []) as any[]).map((p: any) => [p.id, p]))
    const merged: Liker[] = rows.map(r => {
      const p = profileMap.get(r.swiper_id)
      if (!p) return null
      return {
        swiper_id: r.swiper_id, swipe_type: r.swipe_type as 'right' | 'up',
        created_at: r.created_at,
        display_name: (p as any).display_name ?? null, avatar_url: (p as any).avatar_url ?? null,
        discovery_card_urls: Array.isArray((p as any).discovery_card_urls) ? (p as any).discovery_card_urls : null,
        city: (p as any).city ?? null, cx_verified: (p as any).cx_verified ?? null,
      }
    }).filter(Boolean) as Liker[]
    merged.sort((a, b) => {
      if (a.swipe_type === 'up' && b.swipe_type !== 'up') return -1
      if (b.swipe_type === 'up' && a.swipe_type !== 'up') return 1
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })
    return { likers: merged, likesAccessUntil: accessUntil }
  })

  const likers = likesCache?.likers ?? []
  const [likesAccessUntil, setLikesAccessUntil] = useState<string | null>(likesCache?.likesAccessUntil ?? null)
  useEffect(() => { if (likesCache) setLikesAccessUntil(likesCache.likesAccessUntil) }, [likesCache])
  const hasLikesAccess = !!likesAccessUntil && new Date(likesAccessUntil) > new Date()
  const loading = likesStatus === 'loading'

  const gen = useClientGeneration()
  const mountGenRef = useRef(gen)
  useEffect(() => {
    if (gen === mountGenRef.current) return
    mountGenRef.current = gen
    reloadLikes()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gen])

  const [toast, setToast] = useState('')
  const [checkoutLoading, setCheckoutLoading] = useState(false)
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())

  const [showMatchOverlay, setShowMatchOverlay] = useState(false)
  const [matchName, setMatchName] = useState('')
  const [matchAvatar, setMatchAvatar] = useState<string | null>(null)
  const [matchId, setMatchId] = useState('')

  // Card viewer state
  const [viewingId, setViewingId] = useState<string | null>(null)
  const [viewerPhotoIdx, setViewerPhotoIdx] = useState(0)
  const viewerSwipeStartX = useRef(0)
  const viewerSwipeStartY = useRef(0)

  useEffect(() => { setViewerPhotoIdx(0) }, [viewingId])

  // Close viewer when app is backgrounded so it never blocks nav on return
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'hidden') setViewingId(null) }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 3000)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const payment = params.get('payment')
    if (!payment) return
    if (payment === 'success') {
      setLikesAccessUntil(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString())
      showToast('Likes unlocked!')
      reloadLikes()
    } else if (payment === 'cancelled') {
      showToast('Purchase cancelled')
    }
    window.history.replaceState({}, '', window.location.pathname)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleLikeBack = useCallback(async (liker: Liker) => {
    if (!user) return
    const swipedId = liker.swiper_id

    const { error: swipeErr } = await supabase.from('swipe_likes' as any).upsert(
      { swiper_id: user.id, swiped_id: swipedId, swipe_type: 'right' },
      { onConflict: 'swiper_id,swiped_id' }
    )
    if (swipeErr) {
      console.error('[Likes] swipe_likes failed:', (swipeErr as any)?.code, swipeErr.message)
      showToast("Like didn't save — try again")
      return
    }

    const { error: matchErr } = await supabase.rpc('create_match', { other_id: swipedId })
    if (matchErr) {
      console.error('[Likes] create_match failed:', (matchErr as any)?.code, matchErr.message)
      showToast("Match didn't save — try again")
      return
    }

    setDismissed(prev => new Set([...prev, swipedId]))
    setMatchName(liker.display_name ?? 'Creator')
    setMatchAvatar(liker.avatar_url ?? null)
    setMatchId(swipedId)
    setShowMatchOverlay(true)
  }, [user, showToast])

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

  const visibleLikers = likers.filter(l => !dismissed.has(l.swiper_id) && l.swiper_id !== user?.id)

  // The list that can be opened in the viewer
  const viewerList = hasLikesAccess
    ? visibleLikers
    : visibleLikers.filter(l => l.swipe_type === 'up')

  const openViewer = useCallback((id: string) => {
    setViewingId(id)
    setViewerPhotoIdx(0)
  }, [])

  const handleViewerAction = useCallback(async (action: 'like' | 'pass') => {
    if (!viewingId) return
    const liker = visibleLikers.find(l => l.swiper_id === viewingId)
    if (!liker) { setViewingId(null); return }

    // Compute next before state changes
    const currentList = hasLikesAccess
      ? visibleLikers
      : visibleLikers.filter(l => l.swipe_type === 'up')
    const currentIdx = currentList.findIndex(l => l.swiper_id === viewingId)
    const remaining = currentList.filter(l => l.swiper_id !== viewingId)
    const nextId = remaining[currentIdx]?.swiper_id ?? remaining[currentIdx - 1]?.swiper_id ?? null

    if (action === 'like') {
      await handleLikeBack(liker)
    } else {
      await handlePass(liker)
    }

    setViewingId(nextId)
    setViewerPhotoIdx(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewingId, visibleLikers, hasLikesAccess, handleLikeBack, handlePass])

  if (loading && likers.length === 0) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: '32px', height: '32px', borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: 'var(--teal)', animation: 'spin 0.75s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
      </div>
    )
  }

  if (likesStatus === 'error' && likers.length === 0) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 24px', textAlign: 'center' }}>
        <img src="/fox-logo.png" width="52" height="52" style={{ objectFit: 'contain', marginBottom: '20px', opacity: 0.5 }} alt="" />
        <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Something went wrong</p>
        <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', marginBottom: '24px' }}>Check your connection and try again</p>
        <button onClick={reloadLikes} style={{ padding: '12px 28px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer' }}>Retry</button>
      </div>
    )
  }

  // ── Viewer overlay ──────────────────────────────────────────────────
  const viewingLiker = viewingId ? visibleLikers.find(l => l.swiper_id === viewingId) ?? null : null
  const viewerCurrentList = hasLikesAccess
    ? visibleLikers
    : visibleLikers.filter(l => l.swipe_type === 'up')
  const viewerIdxDisplay = viewingId ? viewerCurrentList.findIndex(l => l.swiper_id === viewingId) + 1 : 0

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)', paddingBottom: 'calc(var(--bottom-nav-h) + 20px)' }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>

      {/* Header */}
      <div style={{ padding: '16px 16px 12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px' }}>Likes You</span>
        {visibleLikers.length > 0 && (
          <span style={{
            background: '#9B5CF6', color: '#fff', borderRadius: '99px',
            padding: '2px 8px', fontSize: '11px', fontWeight: 600,
            fontFamily: 'Nunito Sans, sans-serif',
          }}>
            {visibleLikers.length}
          </span>
        )}
      </div>

      {!hasLikesAccess && user && <PushNudge userId={user.id} copy="Know instantly when someone likes you" />}

      {hasLikesAccess && likesAccessUntil && (
        <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', padding: '0 16px 4px', margin: 0 }}>
          Access until {new Date(likesAccessUntil).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
        </p>
      )}

      {/* Locked state — upswipers visible + gold, regular likers blurred + paywall card */}
      {!hasLikesAccess && visibleLikers.length > 0 && (() => {
        const upLikers = visibleLikers.filter(l => l.swipe_type === 'up')
        const regularLikers = visibleLikers.filter(l => l.swipe_type !== 'up')
        return (
          <div>
            {/* Upswipers — unblurred, gold ring, always visible, fully interactive */}
            {upLikers.length > 0 && (
              <div style={{ padding: '0 12px 8px' }}>
                <p style={{ fontSize: '11px', color: '#f59e0b', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.6px', margin: '0 0 8px' }}>
                  ★ Gifted you
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  {upLikers.map(liker => (
                    <LikerCard
                      key={liker.swiper_id}
                      liker={liker}
                      locked={false}
                      forceGoldRing
                      onTap={() => openViewer(liker.swiper_id)}
                      onLike={async () => { await handleLikeBack(liker) }}
                      onPass={() => handlePass(liker)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Regular likers — blurred */}
            <div style={{ position: 'relative' }}>
              {regularLikers.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', padding: '0 12px' }}>
                  {regularLikers.map(liker => (
                    <LikerCard key={liker.swiper_id} liker={liker} locked />
                  ))}
                </div>
              )}

              <div style={{
                position: regularLikers.length > 0 ? 'absolute' : 'relative',
                inset: regularLikers.length > 0 ? 0 : undefined,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                zIndex: 10, padding: '16px',
                marginTop: regularLikers.length === 0 ? '8px' : undefined,
              }}>
                <div style={{
                  background: 'var(--card)', border: '1px solid var(--border)',
                  borderRadius: '20px', padding: '28px 24px',
                  maxWidth: '280px', width: '100%', textAlign: 'center',
                  boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
                }}>
                  <div style={{
                    width: '52px', height: '52px', borderRadius: '50%',
                    background: 'rgba(155,92,246,0.1)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    margin: '0 auto 16px',
                  }}>
                    <HeartIcon fill="#9B5CF6" />
                  </div>
                  <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', margin: '0 0 6px' }}>
                    See who likes you
                  </p>
                  <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', margin: '0 0 20px', lineHeight: 1.5 }}>
                    {visibleLikers.length} {visibleLikers.length === 1 ? 'person' : 'people'} liked your profile
                  </p>
                  <button
                    onClick={handleUnlock}
                    disabled={checkoutLoading}
                    style={{
                      width: '100%', padding: '13px', borderRadius: '12px', border: 'none',
                      background: '#9B5CF6', color: '#fff', fontSize: '15px', fontWeight: 600,
                      cursor: checkoutLoading ? 'not-allowed' : 'pointer',
                      fontFamily: 'Nunito Sans, sans-serif',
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
          </div>
        )
      })()}

      {/* Unlocked grid */}
      {hasLikesAccess && visibleLikers.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', padding: '0 12px' }}>
          {visibleLikers.map(liker => (
            <LikerCard
              key={liker.swiper_id}
              liker={liker}
              locked={false}
              onTap={() => openViewer(liker.swiper_id)}
              onLike={async () => { await handleLikeBack(liker) }}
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
          <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', margin: '0 0 20px' }}>
            Keep swiping — your first like is coming
          </p>
          <button
            onClick={() => router.push('/discover')}
            style={{ padding: '11px 24px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif' }}
          >
            Go to Discover
          </button>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div style={{
          position: 'fixed',
          bottom: 'calc(var(--bottom-nav-h) + 20px)',
          left: '50%', transform: 'translateX(-50%)',
          background: 'rgba(34,197,94,0.9)', color: '#fff',
          padding: '10px 20px', borderRadius: '99px',
          fontSize: '13px', fontFamily: 'Nunito Sans, sans-serif',
          zIndex: 999, whiteSpace: 'nowrap',
        }}>
          {toast}
        </div>
      )}

      {/* ── Card viewer ─────────────────────────────────────────────── */}
      {viewingLiker && (() => {
        const liker = viewingLiker
        const photos = [
          ...(liker.discovery_card_urls ?? []),
          ...(liker.avatar_url && !liker.discovery_card_urls?.length ? [liker.avatar_url] : []),
        ].filter(Boolean) as string[]
        if (!photos.length && liker.avatar_url) photos.push(liker.avatar_url)
        const photoSrc = photos[viewerPhotoIdx] ?? null
        const img = photoSrc ? cardImageUrl(photoSrc, 800, 'cover') : null

        return (
          <div
            style={{
              position: 'fixed', inset: 0, zIndex: 500,
              background: '#000', display: 'flex', flexDirection: 'column',
            }}
            onTouchStart={e => {
              viewerSwipeStartX.current = e.touches[0].clientX
              viewerSwipeStartY.current = e.touches[0].clientY
            }}
            onTouchEnd={e => {
              const dx = e.changedTouches[0].clientX - viewerSwipeStartX.current
              const dy = e.changedTouches[0].clientY - viewerSwipeStartY.current
              // Only trigger on clearly horizontal swipes
              if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                handleViewerAction(dx < 0 ? 'pass' : 'like')
              }
            }}
          >
            {/* Top bar */}
            <div style={{
              position: 'absolute', top: 0, left: 0, right: 0,
              paddingTop: 'env(safe-area-inset-top)',
              zIndex: 10,
              background: 'linear-gradient(to bottom, rgba(0,0,0,0.65) 0%, transparent 100%)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', padding: '12px 16px' }}>
                <button
                  onClick={() => setViewingId(null)}
                  style={{
                    background: 'rgba(0,0,0,0.35)', border: 'none', borderRadius: '50%',
                    width: '38px', height: '38px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer', color: '#fff', flexShrink: 0,
                  }}
                >
                  <ChevronLeft />
                </button>
                {viewerCurrentList.length > 1 && (
                  <span style={{
                    flex: 1, textAlign: 'center',
                    fontSize: '12px', color: 'rgba(255,255,255,0.65)',
                    fontFamily: 'Nunito Sans, sans-serif',
                  }}>
                    {viewerIdxDisplay} / {viewerCurrentList.length}
                  </span>
                )}
                <div style={{ width: '38px', flexShrink: 0 }} />
              </div>

              {/* Photo progress bars */}
              {photos.length > 1 && (
                <div style={{ display: 'flex', gap: '4px', padding: '0 16px 8px' }}>
                  {photos.map((_, i) => (
                    <div key={i} style={{
                      flex: 1, height: '2px', borderRadius: '2px',
                      background: i === viewerPhotoIdx ? '#fff' : 'rgba(255,255,255,0.3)',
                      transition: 'background 0.2s',
                    }} />
                  ))}
                </div>
              )}
            </div>

            {/* Photo area */}
            <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
              {img ? (
                <img
                  src={img}
                  alt=""
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                <div style={{
                  width: '100%', height: '100%',
                  background: 'linear-gradient(135deg, #1a1a2e 0%, #2a1a4a 100%)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '72px', color: 'rgba(255,255,255,0.25)' }}>
                    {liker.display_name?.[0]?.toUpperCase() ?? '?'}
                  </span>
                </div>
              )}

              {/* Tap zones to cycle photos */}
              {photos.length > 1 && (
                <>
                  <div
                    style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '38%', zIndex: 5 }}
                    onClick={() => setViewerPhotoIdx(i => Math.max(0, i - 1))}
                  />
                  <div
                    style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '38%', zIndex: 5 }}
                    onClick={() => setViewerPhotoIdx(i => Math.min(photos.length - 1, i + 1))}
                  />
                </>
              )}

              {/* Bottom gradient + name */}
              <div style={{
                position: 'absolute', bottom: 0, left: 0, right: 0,
                background: 'linear-gradient(to top, rgba(0,0,0,0.88) 0%, transparent 55%)',
                padding: '64px 20px 20px', zIndex: 6, pointerEvents: 'none',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  {liker.swipe_type === 'up' && (
                    <div style={{
                      background: '#f59e0b', borderRadius: '50%',
                      width: '22px', height: '22px',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                    }}>
                      <GiftIcon />
                    </div>
                  )}
                  <span style={{ fontSize: '26px', fontWeight: 700, color: '#fff', fontFamily: 'Nunito Sans, sans-serif' }}>
                    {liker.display_name ?? 'Creator'}
                  </span>
                  {liker.cx_verified && <VerifiedBadge size={20} />}
                </div>
                {liker.city && (
                  <span style={{ fontSize: '14px', color: 'rgba(255,255,255,0.72)', fontFamily: 'Nunito Sans, sans-serif' }}>
                    {liker.city}
                  </span>
                )}
              </div>
            </div>

            {/* Action buttons */}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              gap: '32px', padding: '20px 40px',
              paddingBottom: 'calc(20px + env(safe-area-inset-bottom))',
              background: '#000',
            }}>
              <button
                onClick={() => handleViewerAction('pass')}
                style={{
                  width: '64px', height: '64px', borderRadius: '50%',
                  border: '2px solid rgba(255,255,255,0.25)',
                  background: 'rgba(255,255,255,0.08)', color: '#fff',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  cursor: 'pointer', flexShrink: 0,
                }}
              >
                <XIcon size={24} />
              </button>
              <button
                onClick={() => handleViewerAction('like')}
                style={{
                  width: '64px', height: '64px', borderRadius: '50%',
                  border: 'none', background: '#9B5CF6', color: '#fff',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  cursor: 'pointer', flexShrink: 0,
                }}
              >
                <HeartIcon size={26} />
              </button>
            </div>
          </div>
        )
      })()}

      {/* Match overlay */}
      {showMatchOverlay && (
        <div
          onClick={() => setShowMatchOverlay(false)}
          style={{
          position: 'fixed', inset: 0, zIndex: 900,
          background: 'linear-gradient(135deg, #1a0533 0%, #2d1465 50%, #1a0533 100%)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          padding: '24px',
        }}>
          <div onClick={e => e.stopPropagation()} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%', maxWidth: '340px' }}>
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
          <p style={{ fontSize: '15px', color: 'rgba(255,255,255,0.65)', fontFamily: 'Nunito Sans, sans-serif', margin: '0 0 40px', textAlign: 'center' }}>
            You and {matchName} both liked each other
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', maxWidth: '300px' }}>
            <button
              onClick={() => { setShowMatchOverlay(false); router.push(`/chat?creator=${matchId}`) }}
              style={{ width: '100%', padding: '15px', borderRadius: '14px', border: 'none', background: '#9B5CF6', color: '#fff', fontSize: '15px', fontWeight: 600, cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif' }}
            >
              Send a message
            </button>
            <button
              onClick={() => setShowMatchOverlay(false)}
              style={{ width: '100%', padding: '15px', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: 'rgba(255,255,255,0.8)', fontSize: '15px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif' }}
            >
              Keep browsing
            </button>
          </div>
          </div>
        </div>
      )}
    </div>
  )
}

type LikerCardProps = {
  liker: Liker
  locked: boolean
  forceGoldRing?: boolean
  onTap?: () => void
  onLike?: () => void
  onPass?: () => void
}

function LikerCard({ liker, locked, forceGoldRing, onTap, onLike, onPass }: LikerCardProps) {
  const img = cardImageUrl(liker.discovery_card_urls?.[0] ?? liker.avatar_url, 800, 'cover')
  const isGift = liker.swipe_type === 'up'
  const showGold = isGift || forceGoldRing

  return (
    <div
      onClick={!locked ? onTap : undefined}
      style={{
        position: 'relative', borderRadius: '14px', overflow: 'hidden',
        aspectRatio: '3/4', background: 'var(--card)',
        border: showGold ? '2px solid #f59e0b' : '2px solid transparent',
        boxShadow: showGold ? '0 0 14px rgba(245,158,11,0.28)' : 'none',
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
      {showGold && (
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '2px', overflow: 'hidden' }}>
          <div style={{
            fontSize: '13px', fontWeight: 600, color: '#fff',
            fontFamily: 'Nunito Sans, sans-serif',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            flex: 1, minWidth: 0,
          }}>
            {locked ? '•••••' : (liker.display_name ?? 'Creator')}
          </div>
          {!locked && liker.cx_verified && <VerifiedBadge size={16} />}
        </div>
        {!locked && liker.city && (
          <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.7)', fontFamily: 'Nunito Sans, sans-serif', marginBottom: '8px' }}>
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
                fontFamily: 'Nunito Sans, sans-serif',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <XIcon />
            </button>
            <button
              onClick={onLike}
              style={{
                flex: 1, padding: '7px', borderRadius: '8px',
                border: 'none', background: '#9B5CF6', color: '#fff',
                fontSize: '13px', cursor: 'pointer',
                fontFamily: 'Nunito Sans, sans-serif',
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

