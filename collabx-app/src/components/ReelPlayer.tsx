'use client'

import { useState, useEffect, useRef } from 'react'
import Hls from 'hls.js'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { getFilterCSS } from '@/components/VideoEditor'
import type { TextOverlay } from '@/components/VideoEditor'
import CommentSheet from '@/components/CommentSheet'
import { useSheetDrag } from '@/hooks/useSheetDrag'

// ── Types ──────────────────────────────────────────────────────────────────────

export type ReelPlayerItem = {
  id: string
  video_url: string
  thumbnail_url: string | null
  caption: string | null
  creator_id: string
  token_count: number
  filter_name?: string | null
  text_overlays?: TextOverlay[] | null
  speed?: number | null
  original_volume?: number | null
  music_title?: string | null
  creator_name?: string | null
  creator_avatar?: string | null
}

interface ReelPlayerProps {
  reels: ReelPlayerItem[]
  initialIndex: number
  creatorName: string
  creatorAvatar: string | null
  creatorId: string
  onClose: () => void
  onReplace?: (reel: ReelPlayerItem) => void
  onDelete?: (reel: ReelPlayerItem) => void
}

// ── Tap play/pause animation (same pattern as Feed page) ──────────────────────

function TapAnim({ playing }: { playing: boolean }) {
  return (
    <div style={{
      position: 'absolute', inset: 0,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      animation: 'rpTapFade 0.45s ease forwards',
      pointerEvents: 'none', zIndex: 5,
    }}>
      {playing ? (
        <svg width="72" height="72" viewBox="0 0 24 24" fill="rgba(255,255,255,0.85)">
          <polygon points="5 3 19 12 5 21 5 3" />
        </svg>
      ) : (
        <svg width="72" height="72" viewBox="0 0 24 24" fill="rgba(255,255,255,0.85)">
          <rect x="6" y="4" width="4" height="16" />
          <rect x="14" y="4" width="4" height="16" />
        </svg>
      )}
    </div>
  )
}

// ── Main component ─────────────────────────────────────────────────────────────

export default function ReelPlayer({
  reels,
  initialIndex,
  creatorName,
  creatorAvatar,
  creatorId,
  onClose,
  onReplace,
  onDelete,
}: ReelPlayerProps) {
  const { user } = useAuth()
  const containerRef = useRef<HTMLDivElement>(null)
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([])
  const hlsInstancesRef = useRef<(Hls | null)[]>([])
  const touchStartY = useRef<number | null>(null)
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const holdStartRef = useRef<{ x: number; y: number } | null>(null)

  const [likedIds, setLikedIds] = useState<Set<string>>(new Set())
  const [tapAnim, setTapAnim] = useState<Record<string, { playing: boolean; key: number }>>({})
  const [expandedCaptions, setExpandedCaptions] = useState<Set<string>>(new Set())
  const [currentIdx, setCurrentIdx] = useState(initialIndex)
  // Reel ids whose video has painted a real decoded frame — until then the thumbnail
  // stays on top so a decoder artifact (e.g. a transient blue frame) can never show.
  const [loadedVideoIds, setLoadedVideoIds] = useState<Set<string>>(new Set())
  const attachedIdxRef = useRef<Set<number>>(new Set())
  const [showComments, setShowComments] = useState(false)
  const [showManage, setShowManage] = useState(false)
  const manageSheetDrag = useSheetDrag(() => setShowManage(false))
  const canManage = Boolean(onReplace || onDelete)
  const cancelHold = () => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current)
    holdTimerRef.current = null
    holdStartRef.current = null
  }

  // Position against the actual scroll viewport. window.innerHeight can differ
  // from a 100dvh container on iOS and leave the viewer between snap points.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const boundedIndex = Math.max(0, Math.min(initialIndex, reels.length - 1))
    const frame = requestAnimationFrame(() => {
      container.scrollTo({ top: boundedIndex * container.clientHeight, behavior: 'instant' })
      setCurrentIdx(boundedIndex)
    })
    return () => cancelAnimationFrame(frame)
  }, [initialIndex, reels.length])

  // Fetch liked status on mount — same pattern as Feed page init
  useEffect(() => {
    if (!user || reels.length === 0) return
    const ids = reels.map(r => r.id)
    supabase
      .from('likes')
      .select('reference_id')
      .eq('user_id', user.id)
      .eq('reference_type', 'reel')
      .in('reference_id', ids)
      .then(({ data }) => {
        if (data) setLikedIds(new Set((data as any[]).map((l: any) => l.reference_id)))
      }, () => {})
  }, [user, reels])

  // Prefetch posters for every reel (cheap — just an Image() request), independent
  // of video attachment below.
  useEffect(() => {
    reels.forEach((reel, idx) => {
      if (!reel.thumbnail_url) return
      const img = new Image()
      img.onerror = () => { const v = videoRefs.current[idx]; if (v) v.poster = '' }
      img.src = reel.thumbnail_url
    })
  }, [reels])

  // HLS.js setup — lazy: only the currently-viewed reel and its immediate neighbors
  // get a real media source attached. Attaching every reel in the list at once (the
  // previous behavior) made every open show a black flash from decode contention and
  // made closing janky (many Hls instances torn down synchronously at once).
  const detachAt = (idx: number) => {
    if (!attachedIdxRef.current.has(idx)) return
    hlsInstancesRef.current[idx]?.destroy()
    hlsInstancesRef.current[idx] = null
    const video = videoRefs.current[idx]
    if (video) { video.removeAttribute('src'); video.load() }
    attachedIdxRef.current.delete(idx)
    // Re-arm the thumbnail guard: this reel will need a fresh decoded frame
    // if it gets attached again, so the poster must cover it again too.
    const reelId = reels[idx]?.id
    if (reelId) setLoadedVideoIds(prev => { if (!prev.has(reelId)) return prev; const next = new Set(prev); next.delete(reelId); return next })
  }

  const attachAt = (idx: number) => {
    if (attachedIdxRef.current.has(idx)) return
    const reel = reels[idx]
    const video = videoRefs.current[idx]
    if (!reel || !video) return
    if (Hls.isSupported() && reel.video_url.includes('.m3u8')) {
      const hls = new Hls({ enableWorker: false })
      hlsInstancesRef.current[idx] = hls
      hls.loadSource(reel.video_url)
      hls.attachMedia(video)
    } else {
      video.src = reel.video_url
    }
    video.playbackRate = reel.speed ?? 1
    video.volume = reel.original_volume ?? 1
    attachedIdxRef.current.add(idx)
  }

  useEffect(() => {
    const keep = new Set([currentIdx - 1, currentIdx, currentIdx + 1].filter(i => i >= 0 && i < reels.length))
    Array.from(attachedIdxRef.current).forEach(idx => { if (!keep.has(idx)) detachAt(idx) })
    keep.forEach(idx => attachAt(idx))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIdx, reels])

  useEffect(() => {
    return () => {
      hlsInstancesRef.current.forEach(h => h?.destroy())
      hlsInstancesRef.current = []
      attachedIdxRef.current.clear()
    }
  }, [reels])

  // IntersectionObserver autoplay — tracks currentIdx for CommentSheet
  useEffect(() => {
    const observer = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          const video = entry.target as HTMLVideoElement
          if (entry.isIntersecting) {
            video.play().catch(() => {})
            const idx = videoRefs.current.indexOf(video)
            if (idx >= 0) setCurrentIdx(idx)
          } else {
            video.pause()
          }
        })
      },
      { threshold: 0.7 },
    )
    videoRefs.current.forEach(v => { if (v) observer.observe(v) })
    return () => observer.disconnect()
  }, [reels])

  // Video tap → play/pause toggle with brief icon flash
  const handleVideoTap = (reel: ReelPlayerItem, idx: number) => {
    const video = videoRefs.current[idx]
    if (!video) return
    const wasPlaying = !video.paused
    if (wasPlaying) video.pause()
    else video.play().catch(() => {})
    const newKey = (tapAnim[reel.id]?.key ?? 0) + 1
    setTapAnim(prev => ({ ...prev, [reel.id]: { playing: !wasPlaying, key: newKey } }))
    setTimeout(() => {
      setTapAnim(prev => {
        if (prev[reel.id]?.key !== newKey) return prev
        const next = { ...prev }
        delete next[reel.id]
        return next
      })
    }, 500)
  }

  // Like toggle — optimistic, upsert with ignoreDuplicates for add, delete for remove
  const handleLike = (reel: ReelPlayerItem) => {
    if (!user) return
    const isLiked = likedIds.has(reel.id)
    setLikedIds(prev => {
      const next = new Set(prev)
      if (isLiked) next.delete(reel.id)
      else next.add(reel.id)
      return next
    })
    if (isLiked) {
      void supabase
        .from('likes')
        .delete()
        .eq('user_id', user.id)
        .eq('reference_id', reel.id)
        .eq('reference_type', 'reel')
        .then(() => {}, () => {
          setLikedIds(prev => { const next = new Set(prev); next.add(reel.id); return next })
        })
    } else {
      void (supabase as any)
        .from('likes')
        .upsert(
          { user_id: user.id, reference_id: reel.id, reference_type: 'reel' },
          { onConflict: 'user_id,reference_id,reference_type', ignoreDuplicates: true },
        )
        .then(() => {}, () => {
          setLikedIds(prev => { const next = new Set(prev); next.delete(reel.id); return next })
        })
    }
  }

  const MAX_CAP = 80
  const currentReel = reels[currentIdx]
  const visibleCreatorName = currentReel?.creator_name ?? creatorName
  const visibleCreatorAvatar = currentReel?.creator_avatar ?? creatorAvatar

  return (
    <>
      <style>{`
        @keyframes rpTapFade {
          0%   { opacity: 1; transform: scale(1); }
          50%  { opacity: 1; transform: scale(1.18); }
          100% { opacity: 0; transform: scale(0.85); }
        }
      `}</style>

      <div style={{ position: 'fixed', inset: 0, zIndex: 900, background: '#000' }}>

        {/* Fixed top bar — dark gradient so text is readable over any video */}
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, zIndex: 910,
          background: 'linear-gradient(to bottom, rgba(0,0,0,0.65) 0%, transparent 100%)',
          display: 'flex', alignItems: 'center', gap: '10px',
          padding: 'calc(env(safe-area-inset-top) + 12px) 16px 24px',
          pointerEvents: 'none',
        }}>
          {/* X close button */}
          <button
            onClick={onClose}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              color: '#fff', padding: '4px', display: 'flex', alignItems: 'center',
              pointerEvents: 'auto', flexShrink: 0,
            }}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>

          {/* Center: avatar + name */}
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', pointerEvents: 'none' }}>
            {visibleCreatorAvatar ? (
              <img src={visibleCreatorAvatar} alt="" style={{ width: 28, height: 28, borderRadius: '50%', objectFit: 'cover', border: '1.5px solid rgba(255,255,255,0.5)', flexShrink: 0 }} />
            ) : (
              <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <span style={{ color: '#fff', fontSize: '12px', fontFamily: 'Georgia, serif', fontStyle: 'italic' }}>
                  {visibleCreatorName?.[0]?.toUpperCase() ?? '?'}
                </span>
              </div>
            )}
            <span style={{ color: '#fff', fontFamily: 'Inter, sans-serif', fontSize: '14px', fontWeight: 500, textShadow: '0 1px 3px rgba(0,0,0,0.5)' }}>
              {visibleCreatorName}
            </span>
          </div>

          {canManage ? (
            <button onClick={() => setShowManage(true)} aria-label="Edit reel" style={{ width: 32, height: 32, flexShrink: 0, borderRadius: '50%', border: '1px solid rgba(255,255,255,.35)', background: 'rgba(0,0,0,.35)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'auto', cursor: 'pointer' }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
          ) : <div style={{ width: 32, flexShrink: 0 }} />}
        </div>

        {/* Vertical scroll-snap container — same structure as Feed page */}
        <div
          ref={containerRef}
          onTouchStart={e => { touchStartY.current = e.touches[0].clientY }}
          onTouchEnd={e => {
            if (touchStartY.current === null || !containerRef.current) return
            const dy = e.changedTouches[0].clientY - touchStartY.current
            // Swipe down on first reel → close
            if (dy > 80 && containerRef.current.scrollTop < 10) onClose()
            touchStartY.current = null
          }}
          style={{
            position: 'absolute', inset: 0,
            overflowY: 'scroll', overflowX: 'hidden',
            scrollSnapType: 'y mandatory',
          }}
        >
          {reels.map((reel, idx) => {
            const isLiked = likedIds.has(reel.id)
            const tap = tapAnim[reel.id]
            const captionExpanded = expandedCaptions.has(reel.id)

            return (
              <div
                key={reel.id}
                style={{
                  height: '100dvh', scrollSnapAlign: 'start',
                  position: 'relative', overflow: 'hidden', background: '#000',
                }}
              >
                {/* Thumbnail — stays ABOVE the video until a real frame has decoded, so a
                    transient decoder artifact (e.g. a blue frame) can never paint over it */}
                {reel.thumbnail_url && (
                  <img
                    src={reel.thumbnail_url}
                    alt=""
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', zIndex: loadedVideoIds.has(reel.id) ? 0 : 2 }}
                  />
                )}

                <video
                  ref={el => { videoRefs.current[idx] = el }}
                  poster={reel.thumbnail_url ?? undefined}
                  loop
                  playsInline
                  preload="metadata"
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', zIndex: 1, filter: getFilterCSS(reel.filter_name ?? 'normal') }}
                  onLoadedData={() => setLoadedVideoIds(prev => (prev.has(reel.id) ? prev : new Set(prev).add(reel.id)))}
                  onPointerDown={event => {
                    if (!canManage || reel.creator_id !== user?.id) return
                    holdStartRef.current = { x: event.clientX, y: event.clientY }
                    holdTimerRef.current = setTimeout(() => { setCurrentIdx(idx); setShowManage(true); cancelHold() }, 550)
                  }}
                  onPointerMove={event => {
                    const start = holdStartRef.current
                    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) cancelHold()
                  }}
                  onPointerUp={cancelHold}
                  onPointerCancel={cancelHold}
                  onClick={() => { if (!showManage) handleVideoTap(reel, idx) }}
                />

                {/* Text overlays */}
                {reel.text_overlays?.map(o => (
                  <div
                    key={o.id}
                    style={{ position: 'absolute', left: `${o.x}%`, top: `${o.y}%`, transform: 'translate(-50%, -50%)', color: o.color, fontSize: `${o.fontSize}px`, fontFamily: 'Inter, sans-serif', fontWeight: 700, textShadow: '0 1px 4px rgba(0,0,0,0.8)', zIndex: 4, pointerEvents: 'none', userSelect: 'none', whiteSpace: 'nowrap' }}
                  >
                    {o.text}
                  </div>
                ))}

                {/* Music ticker */}
                {reel.music_title && (
                  <div style={{ position: 'absolute', bottom: 'calc(80px + env(safe-area-inset-bottom))', left: 0, right: 0, zIndex: 4, overflow: 'hidden', height: '22px' }}>
                    <div style={{ display: 'inline-flex', whiteSpace: 'nowrap', animation: 'tickerScroll 14s linear infinite' }}>
                      <span style={{ color: 'rgba(255,255,255,0.75)', fontSize: '12px', fontFamily: 'Inter, sans-serif', padding: '0 40px' }}>♪ {reel.music_title} &nbsp;·&nbsp; ♪ {reel.music_title} &nbsp;·&nbsp;</span>
                      <span style={{ color: 'rgba(255,255,255,0.75)', fontSize: '12px', fontFamily: 'Inter, sans-serif', padding: '0 40px' }}>♪ {reel.music_title} &nbsp;·&nbsp; ♪ {reel.music_title} &nbsp;·&nbsp;</span>
                    </div>
                  </div>
                )}

                {/* Bottom gradient overlay — same as Feed page */}
                <div style={{
                  position: 'absolute', bottom: 0, left: 0, right: 0, height: '60%', zIndex: 2,
                  background: 'linear-gradient(to top, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.28) 55%, transparent 100%)',
                  pointerEvents: 'none',
                }} />

                {/* Tap animation */}
                {tap && (
                  <div style={{ position: 'absolute', inset: 0, zIndex: 5, pointerEvents: 'none' }}>
                    <TapAnim playing={tap.playing} key={tap.key} />
                  </div>
                )}

                {/* Bottom-left: caption */}
                <div style={{
                  position: 'absolute',
                  bottom: 'calc(20px + env(safe-area-inset-bottom))',
                  left: '14px', right: '72px', zIndex: 3,
                }}>
                  {reel.caption && (
                    <p style={{
                      color: '#fff', fontSize: '13px',
                      fontFamily: 'Inter, sans-serif',
                      lineHeight: 1.45,
                      textShadow: '0 1px 3px rgba(0,0,0,0.65)',
                      margin: 0, wordBreak: 'break-word',
                    }}>
                      {captionExpanded || reel.caption.length <= MAX_CAP
                        ? reel.caption
                        : reel.caption.slice(0, MAX_CAP)}
                      {!captionExpanded && reel.caption.length > MAX_CAP && (
                        <>
                          {'… '}
                          <span
                            onClick={e => { e.stopPropagation(); setExpandedCaptions(prev => new Set([...prev, reel.id])) }}
                            style={{ color: 'rgba(255,255,255,0.65)', cursor: 'pointer' }}
                          >
                            more
                          </span>
                        </>
                      )}
                    </p>
                  )}
                </div>

                {/* Bottom-right: actions — same layout as Feed page */}
                <div style={{
                  position: 'absolute',
                  bottom: 'calc(20px + env(safe-area-inset-bottom))',
                  right: '12px', zIndex: 3,
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '22px',
                }}>
                  {/* Like button */}
                  <button
                    onClick={() => handleLike(reel)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}
                    aria-label={isLiked ? 'Unlike' : 'Like'}
                  >
                    <svg
                      width="30" height="30" viewBox="0 0 24 24"
                      fill={isLiked ? '#9B5CF6' : 'none'}
                      stroke={isLiked ? '#9B5CF6' : 'rgba(255,255,255,0.65)'}
                      strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round"
                      style={{ filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.5))' }}
                    >
                      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                    </svg>
                  </button>

                  {/* Comments */}
                  {idx === currentIdx && (
                    <button
                      onClick={() => setShowComments(true)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}
                      aria-label="Comments"
                    >
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" style={{ filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.5))' }}>
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                      </svg>
                    </button>
                  )}

                  {/* Token count — informational only, not tappable */}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}>
                    <svg width="28" height="28" viewBox="0 0 28 28" style={{ filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.5))' }}>
                      <circle cx="14" cy="14" r="13" fill="#F59E0B" />
                      <text x="14" y="19" textAnchor="middle" fontSize="12" fill="#fff" fontFamily="Inter, sans-serif" fontWeight="700">$</text>
                    </svg>
                    <span style={{ color: '#fff', fontSize: '11px', fontFamily: 'Inter, sans-serif', textShadow: '0 1px 3px rgba(0,0,0,0.7)' }}>
                      {reel.token_count}
                    </span>
                  </div>

                  {/* Close button */}
                  <button
                    onClick={onClose}
                    style={{
                      background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(6px)',
                      border: '1px solid rgba(255,255,255,0.3)', borderRadius: '50%',
                      width: '44px', height: '44px', cursor: 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                    aria-label="Close"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round">
                      <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                  </button>
                </div>
              </div>
            )
          })}
        </div>
        {showManage && currentReel && canManage && (
          <div onClick={() => setShowManage(false)} style={{ position: 'fixed', inset: 0, zIndex: 940, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'flex-end' }}>
            <div onClick={event => event.stopPropagation()} style={{ width: '100%', borderRadius: '20px 20px 0 0', background: 'var(--card)', padding: '12px 16px calc(20px + env(safe-area-inset-bottom))', ...manageSheetDrag.sheetStyle }}>
              <div {...manageSheetDrag.handleProps} style={{ touchAction: 'none', cursor: 'grab', padding: '0 0 16px' }}><div style={{ width: 36, height: 4, borderRadius: 99, background: 'var(--border)', margin: '0 auto' }} /></div>
              {onReplace && <button onClick={() => { setShowManage(false); onReplace(currentReel) }} style={{ width: '100%', padding: '14px', border: 'none', borderBottom: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: 15, cursor: 'pointer' }}>Replace</button>}
              {onDelete && <button onClick={() => { setShowManage(false); onDelete(currentReel) }} style={{ width: '100%', padding: '14px', border: 'none', background: 'transparent', color: '#ef4444', fontSize: 15, cursor: 'pointer' }}>Delete</button>}
            </div>
          </div>
        )}
      </div>

      {showComments && reels[currentIdx] && (
        <CommentSheet
          reelId={reels[currentIdx].id}
          creatorId={reels[currentIdx].creator_id ?? creatorId}
          onClose={() => setShowComments(false)}
          zIndex={950}
        />
      )}
    </>
  )
}
