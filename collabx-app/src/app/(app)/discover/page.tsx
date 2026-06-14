'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import type { Profile } from '@/types'

type DiscoverCreator = {
  id: string
  profile_id: string
  content_type: string | null
  available_now: boolean
  roster_price: number | null
  roster_perks: string | null
  profile: Profile
}

// ─── Expand overlay ────────────────────────────────────────────────────────────

function ExpandView({
  creator,
  onClose,
  onTrial,
}: {
  creator: DiscoverCreator
  onClose: () => void
  onTrial: () => void
}) {
  const router = useRouter()
  const p = creator.profile
  const price = creator.roster_price ?? 9.99
  const perks = creator.roster_perks
    ? creator.roster_perks.split('\n').filter(Boolean)
    : ['Exclusive content', 'Priority DMs', '3-day free trial']

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 200,
        background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)',
        display: 'flex', flexDirection: 'column', justifyContent: 'flex-end',
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div style={{
        background: '#111010', borderRadius: '20px 20px 0 0',
        maxHeight: '92vh', overflowY: 'auto',
        border: '1px solid rgba(255,255,255,0.08)',
        animation: 'slideUp 0.3s cubic-bezier(0.34,1.56,0.64,1)',
      }}>
        {/* Drag handle */}
        <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 0 4px' }}>
          <div style={{ width: '36px', height: '4px', borderRadius: '2px', background: 'rgba(255,255,255,0.15)' }} />
        </div>

        {/* Creator header */}
        <div style={{ padding: '16px 20px 20px', display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
          <div style={{
            width: '72px', height: '72px', borderRadius: '16px', flexShrink: 0,
            background: p.avatar_url ? 'transparent' : 'linear-gradient(135deg, #2a1f3d, #1a1030)',
            border: '1.5px solid rgba(255,255,255,0.1)',
            overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            {p.avatar_url ? (
              <img src={p.avatar_url} alt={p.display_name ?? ''} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', fontWeight: 700, color: 'rgba(255,255,255,0.4)' }}>
                {p.display_name?.[0]?.toUpperCase() ?? '?'}
              </span>
            )}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontWeight: 700, fontSize: '22px', color: '#F2EDE6', margin: 0 }}>
                {p.display_name ?? 'Creator'}
              </h2>
              {p.cx_verified && (
                <span style={{ fontSize: '14px' }}>✓</span>
              )}
            </div>
            <div style={{ fontSize: '12px', color: 'rgba(242,237,230,0.5)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '6px' }}>
              {[creator.content_type, p.city].filter(Boolean).join(' · ')}
            </div>
            {p.base_rate && (
              <div style={{ fontSize: '13px', color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 600 }}>
                From ${p.base_rate.toLocaleString()}
              </div>
            )}
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', fontSize: '22px', cursor: 'pointer', padding: '0', lineHeight: 1, flexShrink: 0 }}>
            ×
          </button>
        </div>

        {p.bio && (
          <div style={{ padding: '0 20px 20px', fontSize: '14px', color: 'rgba(242,237,230,0.7)', lineHeight: 1.6, fontFamily: 'Space Grotesk, sans-serif' }}>
            {p.bio}
          </div>
        )}

        {/* Roster section */}
        <div style={{
          margin: '0 16px 20px', padding: '16px',
          background: 'rgba(155,111,232,0.06)', border: '1px solid rgba(155,111,232,0.2)',
          borderRadius: '14px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <span style={{ fontFamily: 'Space Grotesk, sans-serif', fontWeight: 600, fontSize: '14px', color: '#F2EDE6' }}>
              Join Roster
            </span>
            <span style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', color: '#9B6FE8', fontWeight: 700 }}>
              ${price}/mo
            </span>
          </div>
          <ul style={{ margin: '0 0 14px', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {perks.map((perk, i) => (
              <li key={i} style={{ fontSize: '13px', color: 'rgba(242,237,230,0.7)', fontFamily: 'Space Grotesk, sans-serif', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ color: '#4ADE80', fontSize: '11px' }}>✓</span>
                {perk}
              </li>
            ))}
          </ul>
          <button
            onClick={onTrial}
            style={{
              width: '100%', padding: '12px', borderRadius: '10px', border: 'none',
              background: '#9B6FE8', color: '#fff', fontFamily: 'Space Grotesk, sans-serif',
              fontWeight: 700, fontSize: '14px', cursor: 'pointer',
            }}
          >
            Start Free Trial — 3 Days
          </button>
        </div>

        {/* Vault content grid */}
        <div style={{ padding: '0 16px 20px' }}>
          <div style={{ fontSize: '13px', fontWeight: 600, color: 'rgba(242,237,230,0.6)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '10px', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
            The Vault
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
            {[...Array(6)].map((_, i) => (
              <div key={i} style={{
                aspectRatio: '1', borderRadius: '8px',
                background: 'linear-gradient(135deg, #1a1521, #0f0d14)',
                border: '1px solid rgba(255,255,255,0.06)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                backdropFilter: 'blur(20px)',
                position: 'relative', overflow: 'hidden',
              }}>
                <div style={{
                  position: 'absolute', inset: 0,
                  background: `linear-gradient(${135 + i * 20}deg, rgba(155,111,232,0.08), rgba(74,222,128,0.04))`,
                }} />
                <span style={{ fontSize: '20px', opacity: 0.3 }}>🔒</span>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom action bar */}
        <div style={{
          padding: '12px 16px 28px', borderTop: '1px solid rgba(255,255,255,0.06)',
          display: 'flex', gap: '10px', position: 'sticky', bottom: 0,
          background: '#111010',
        }}>
          <button
            onClick={() => router.push(`/messages?to=${creator.profile_id}`)}
            style={{
              flex: 1, padding: '13px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.12)',
              background: 'transparent', color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif',
              fontWeight: 600, fontSize: '14px', cursor: 'pointer',
            }}
          >
            Message
          </button>
          <button
            onClick={() => router.push(`/profile/${creator.profile_id}`)}
            style={{
              flex: 1, padding: '13px', borderRadius: '12px', border: 'none',
              background: '#FFFFFF', color: '#0A0908', fontFamily: 'Space Grotesk, sans-serif',
              fontWeight: 700, fontSize: '14px', cursor: 'pointer',
            }}
          >
            Book Now
          </button>
        </div>
      </div>

      <style>{`
        @keyframes slideUp {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
      `}</style>
    </div>
  )
}

// ─── Main discover page ────────────────────────────────────────────────────────

export default function DiscoverPage() {
  const { user, loading } = useAuth()
  const router = useRouter()

  const [creators, setCreators] = useState<DiscoverCreator[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [fetching, setFetching] = useState(true)
  const [expanded, setExpanded] = useState<DiscoverCreator | null>(null)

  // Drag state
  const [dragX, setDragX] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [animating, setAnimating] = useState(false)
  const startXRef = useRef(0)

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (!user) return
    fetchCreators()
  }, [user])

  const fetchCreators = async () => {
    const { data, error } = await supabase
      .from('creator_listings')
      .select('id, profile_id, content_type, available_now, roster_price, roster_perks, profile:profiles(*)')
      .eq('visible', true)
      .order('is_boosted', { ascending: false })
      .order('created_at', { ascending: false })

    if (error) console.error('discover fetch error:', error)
    if (data) setCreators(data as unknown as DiscoverCreator[])
    setFetching(false)
  }

  const insertRoster = useCallback(async (creatorId: string) => {
    if (!user) return
    const { error } = await supabase.from('roster').upsert({
      fan_id: user.id,
      creator_id: creatorId,
      status: 'trial',
      trial_started_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
    }, { onConflict: 'fan_id,creator_id' })
    if (error) console.error('roster upsert error:', error)
  }, [user])

  const commitSwipe = useCallback((direction: 'left' | 'right') => {
    if (animating) return
    const creator = creators[currentIndex]
    if (!creator) return

    setAnimating(true)
    setIsDragging(false)

    const flyX = direction === 'right'
      ? (typeof window !== 'undefined' ? window.innerWidth + 150 : 600)
      : (typeof window !== 'undefined' ? -(window.innerWidth + 150) : -600)
    setDragX(flyX)

    if (direction === 'right') {
      insertRoster(creator.profile_id)
    }

    setTimeout(() => {
      setCurrentIndex(prev => prev + 1)
      setDragX(0)
      setAnimating(false)
    }, 320)
  }, [animating, creators, currentIndex, insertRoster])

  // Keyboard support
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (expanded) {
        if (e.key === 'Escape') setExpanded(null)
        return
      }
      if (e.key === 'ArrowRight') commitSwipe('right')
      else if (e.key === 'ArrowLeft') commitSwipe('left')
      else if ((e.key === 'Enter' || e.key === ' ') && creators[currentIndex]) {
        e.preventDefault()
        setExpanded(creators[currentIndex])
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [commitSwipe, expanded, creators, currentIndex])

  // Drag handlers
  const onPointerDown = (e: React.PointerEvent) => {
    if (animating || !creators[currentIndex]) return
    e.currentTarget.setPointerCapture(e.pointerId)
    startXRef.current = e.clientX
    setIsDragging(true)
    setDragX(0)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return
    setDragX(e.clientX - startXRef.current)
  }

  const onPointerUp = () => {
    if (!isDragging) return
    setIsDragging(false)
    if (dragX > 80) commitSwipe('right')
    else if (dragX < -80) commitSwipe('left')
    else {
      setDragX(0)
    }
  }

  const handleTrialFromExpand = () => {
    if (!expanded) return
    insertRoster(expanded.profile_id)
    setExpanded(null)
    commitSwipe('right')
  }

  if (loading || fetching) return <AuthLoadingScreen />

  const currentCreator = creators[currentIndex]
  const nextCreator = creators[currentIndex + 1]
  const isEnd = currentIndex >= creators.length

  const overlayOpacity = Math.min(Math.abs(dragX) / 80, 1)
  const showRight = dragX > 10
  const showLeft = dragX < -10

  const cardTransition = isDragging
    ? 'none'
    : animating
    ? 'transform 0.32s cubic-bezier(0.55,0,1,0.45)'
    : 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)'

  return (
    <div style={{
      minHeight: '100vh', background: '#0A0908', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
      paddingBottom: '80px', paddingTop: '20px', userSelect: 'none',
    }}>

      {isEnd ? (
        /* End of deck */
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', padding: '40px 20px' }}>
          <div style={{ fontSize: '48px' }}>✨</div>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontWeight: 700, fontSize: '28px', color: '#F2EDE6', margin: 0, textAlign: 'center' }}>
            You've seen everyone
          </h2>
          <p style={{ fontSize: '14px', color: 'rgba(242,237,230,0.5)', fontFamily: 'Space Grotesk, sans-serif', textAlign: 'center', maxWidth: '260px', margin: 0 }}>
            Check back soon for new creators, or browse the full directory.
          </p>
          <button
            onClick={() => setCurrentIndex(0)}
            style={{
              padding: '12px 24px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.15)',
              background: 'transparent', color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif',
              fontWeight: 600, fontSize: '14px', cursor: 'pointer', marginTop: '8px',
            }}
          >
            Start over
          </button>
          <button
            onClick={() => router.push('/browse')}
            style={{
              padding: '12px 24px', borderRadius: '12px', border: 'none',
              background: '#FFFFFF', color: '#0A0908', fontFamily: 'Space Grotesk, sans-serif',
              fontWeight: 700, fontSize: '14px', cursor: 'pointer',
            }}
          >
            Browse all creators
          </button>
        </div>
      ) : (
        <>
          {/* Card stack */}
          <div style={{ position: 'relative', width: '340px', maxWidth: 'calc(100vw - 32px)', height: '500px' }}>

            {/* Next card (peeking) */}
            {nextCreator && (
              <div style={{
                position: 'absolute', inset: 0, borderRadius: '20px',
                overflow: 'hidden', transform: 'scale(0.94) translateY(10px)',
                background: '#111010', border: '1px solid rgba(255,255,255,0.06)',
              }}>
                <CardBackground creator={nextCreator} />
              </div>
            )}

            {/* Current card */}
            {currentCreator && (
              <div
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                style={{
                  position: 'absolute', inset: 0, borderRadius: '20px',
                  overflow: 'hidden', cursor: isDragging ? 'grabbing' : 'grab',
                  transform: `translateX(${dragX}px) rotate(${dragX * 0.07}deg)`,
                  transition: cardTransition,
                  background: '#111010', border: '1px solid rgba(255,255,255,0.08)',
                  touchAction: 'none',
                }}
              >
                <CardBackground creator={currentCreator} />

                {/* Right swipe overlay (green) */}
                <div style={{
                  position: 'absolute', inset: 0, borderRadius: '20px',
                  background: 'linear-gradient(135deg, rgba(74,222,128,0.3), transparent)',
                  opacity: showRight ? overlayOpacity : 0,
                  display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-start',
                  padding: '24px',
                  pointerEvents: 'none',
                }}>
                  <div style={{
                    border: '3px solid #4ADE80', borderRadius: '8px', padding: '6px 12px',
                    color: '#4ADE80', fontSize: '22px', fontWeight: 900,
                    fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '2px',
                    transform: 'rotate(-15deg)',
                  }}>
                    JOIN
                  </div>
                </div>

                {/* Left swipe overlay (red) */}
                <div style={{
                  position: 'absolute', inset: 0, borderRadius: '20px',
                  background: 'linear-gradient(225deg, rgba(226,75,74,0.3), transparent)',
                  opacity: showLeft ? overlayOpacity : 0,
                  display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end',
                  padding: '24px',
                  pointerEvents: 'none',
                }}>
                  <div style={{
                    border: '3px solid #E24B4A', borderRadius: '8px', padding: '6px 12px',
                    color: '#E24B4A', fontSize: '22px', fontWeight: 900,
                    fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '2px',
                    transform: 'rotate(15deg)',
                  }}>
                    SKIP
                  </div>
                </div>

                {/* Bottom gradient + info */}
                <div style={{
                  position: 'absolute', bottom: 0, left: 0, right: 0,
                  background: 'linear-gradient(to top, rgba(10,9,8,0.95) 0%, rgba(10,9,8,0.6) 50%, transparent 100%)',
                  padding: '40px 20px 18px',
                }}>
                  <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <div>
                      <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontWeight: 700, fontSize: '26px', color: '#F2EDE6', margin: 0, lineHeight: 1.15 }}>
                        {currentCreator.profile.display_name ?? 'Creator'}
                      </h2>
                      <div style={{ fontSize: '13px', color: 'rgba(242,237,230,0.65)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '4px' }}>
                        {[currentCreator.content_type, currentCreator.profile.city].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    {currentCreator.available_now && (
                      <div style={{
                        padding: '4px 10px', borderRadius: '20px',
                        background: 'rgba(74,222,128,0.15)', border: '1px solid rgba(74,222,128,0.3)',
                        fontSize: '11px', fontWeight: 700, color: '#4ADE80',
                        fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '0.5px',
                        flexShrink: 0,
                      }}>
                        AVAIL
                      </div>
                    )}
                  </div>
                  {currentCreator.profile.base_rate && (
                    <div style={{ fontSize: '13px', color: 'rgba(242,237,230,0.55)', fontFamily: 'Space Grotesk, sans-serif' }}>
                      From ${currentCreator.profile.base_rate.toLocaleString()}
                    </div>
                  )}

                  {/* View more tap target */}
                  <button
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => { e.stopPropagation(); setExpanded(currentCreator) }}
                    style={{
                      marginTop: '10px', padding: '6px 14px', borderRadius: '20px',
                      background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.15)',
                      color: 'rgba(242,237,230,0.8)', fontSize: '12px', fontWeight: 600,
                      fontFamily: 'Space Grotesk, sans-serif', cursor: 'pointer',
                    }}
                  >
                    View more ↑
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Progress dots */}
          <div style={{ display: 'flex', gap: '5px', marginTop: '20px', alignItems: 'center' }}>
            {creators.slice(0, Math.min(creators.length, 10)).map((_, i) => (
              <div key={i} style={{
                width: i === currentIndex ? '18px' : '5px',
                height: '5px', borderRadius: '3px',
                background: i === currentIndex ? '#FFFFFF' : 'rgba(255,255,255,0.2)',
                transition: 'all 0.3s ease',
              }} />
            ))}
            {creators.length > 10 && (
              <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.3)', marginLeft: '2px', fontFamily: 'Space Grotesk, sans-serif' }}>
                +{creators.length - 10}
              </span>
            )}
          </div>

          {/* Action buttons */}
          <div style={{ display: 'flex', gap: '20px', marginTop: '24px', alignItems: 'center' }}>
            {/* Skip (left) */}
            <button
              onClick={() => commitSwipe('left')}
              style={{
                width: '54px', height: '54px', borderRadius: '50%',
                background: '#1a0e0e', border: '2px solid rgba(226,75,74,0.4)',
                color: '#E24B4A', fontSize: '22px', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'transform 0.15s', boxShadow: '0 4px 16px rgba(226,75,74,0.15)',
              }}
              title="Skip (←)"
            >
              ✕
            </button>

            {/* Expand */}
            <button
              onClick={() => currentCreator && setExpanded(currentCreator)}
              style={{
                width: '42px', height: '42px', borderRadius: '50%',
                background: '#1a1a1a', border: '1px solid rgba(255,255,255,0.12)',
                color: 'rgba(242,237,230,0.6)', fontSize: '16px', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
              title="View profile (Enter)"
            >
              ↑
            </button>

            {/* Join roster (right) */}
            <button
              onClick={() => commitSwipe('right')}
              style={{
                width: '54px', height: '54px', borderRadius: '50%',
                background: '#0e1a12', border: '2px solid rgba(74,222,128,0.4)',
                color: '#4ADE80', fontSize: '22px', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'transform 0.15s', boxShadow: '0 4px 16px rgba(74,222,128,0.15)',
              }}
              title="Add to roster (→)"
            >
              ♥
            </button>
          </div>

          {/* Hint */}
          <p style={{ fontSize: '11px', color: 'rgba(255,255,255,0.2)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '14px', letterSpacing: '0.3px' }}>
            Swipe right to join roster · Swipe left to skip
          </p>
        </>
      )}

      {expanded && (
        <ExpandView
          creator={expanded}
          onClose={() => setExpanded(null)}
          onTrial={handleTrialFromExpand}
        />
      )}
    </div>
  )
}

function CardBackground({ creator }: { creator: DiscoverCreator }) {
  const p = creator.profile
  if (p.avatar_url) {
    return (
      <img
        src={p.avatar_url}
        alt={p.display_name ?? ''}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        draggable={false}
      />
    )
  }
  return (
    <div style={{
      position: 'absolute', inset: 0,
      background: `linear-gradient(135deg, #1a1030 0%, #0d1a1a 50%, #1a1020 100%)`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <span style={{
        fontFamily: 'Cormorant Garamond, serif', fontSize: '96px', fontWeight: 700,
        color: 'rgba(255,255,255,0.06)',
      }}>
        {p.display_name?.[0]?.toUpperCase() ?? '?'}
      </span>
    </div>
  )
}
