'use client'

/*
 * ROSTER SQL — run in Supabase Dashboard → SQL Editor
 *
 * CREATE TABLE IF NOT EXISTS roster (
 *   id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 *   fan_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
 *   creator_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
 *   status text NOT NULL DEFAULT 'trial'
 *     CHECK (status IN ('trial','subscribed','expired')),
 *   trial_started_at timestamptz DEFAULT now(),
 *   subscribed_at timestamptz,
 *   expires_at timestamptz DEFAULT now() + interval '3 days',
 *   created_at timestamptz DEFAULT now(),
 *   UNIQUE (fan_id, creator_id)
 * );
 * ALTER TABLE roster ENABLE ROW LEVEL SECURITY;
 * CREATE POLICY "Users manage own roster" ON roster
 *   FOR ALL USING (auth.uid() = fan_id);
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { startCheckout } from '@/lib/checkout'

type CreatorProfile = {
  id: string
  display_name: string | null
  city: string | null
  bio: string | null
  avatar_url: string | null
  base_rate: number | null
  rates: Array<{ amount: number; unit: string; label: string }> | null
  subscription_price: number | null
  available_now: boolean | null
  cx_verified: boolean | null
}

type Creator = {
  id: string
  profile_id: string
  content_type: string | null
  categories: string[] | null
  rating: number | null
  roster_price: number | null
  roster_perks: string | null
  profiles: CreatorProfile
}

// ─── Toast ────────────────────────────────────────────────────────────────────
function Toast({ message }: { message: string }) {
  return (
    <div style={{
      position: 'fixed', bottom: '80px', left: '50%', transform: 'translateX(-50%)',
      background: 'var(--teal)', color: '#fff',
      padding: '10px 20px', borderRadius: '24px',
      fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', fontWeight: 500,
      zIndex: 300, animation: 'fadeUp 0.3s ease',
      pointerEvents: 'none', whiteSpace: 'nowrap',
    }}>
      {message}
    </div>
  )
}

// ─── Stars ────────────────────────────────────────────────────────────────────
function Stars({ rating }: { rating: number }) {
  const r = Math.round(Math.max(0, Math.min(5, rating)))
  return (
    <span style={{ color: '#f59e0b', fontSize: '12px', letterSpacing: '0.5px' }}>
      {'★'.repeat(r)}{'☆'.repeat(5 - r)}
    </span>
  )
}

// ─── Photo layer (card background) ───────────────────────────────────────────
function PhotoLayer({ creator }: { creator: Creator }) {
  const p = creator.profiles
  if (p.avatar_url) {
    return (
      <img
        src={p.avatar_url}
        alt=""
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        draggable={false}
      />
    )
  }
  return (
    <div style={{
      position: 'absolute', inset: 0,
      background: 'linear-gradient(135deg, var(--card) 0%, var(--bg) 100%)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <span style={{
        fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '100px', fontWeight: 300,
        color: 'var(--border)',
      }}>
        {p.display_name?.[0]?.toUpperCase() ?? '?'}
      </span>
    </div>
  )
}

// ─── Expand View ──────────────────────────────────────────────────────────────
function ExpandView({
  creator,
  user,
  isOnRoster,
  onClose,
  onAddToRoster,
}: {
  creator: Creator
  user: any
  isOnRoster: boolean
  onClose: () => void
  onAddToRoster: () => void
}) {
  const router = useRouter()
  const p = creator.profiles

  const [showBooking, setShowBooking] = useState(false)
  const [bookDate, setBookDate] = useState('')
  const [bookNotes, setBookNotes] = useState('')
  const [bookLoading, setBookLoading] = useState(false)
  const [msgTooltip, setMsgTooltip] = useState(false)

  const perks = creator.roster_perks
    ? creator.roster_perks.split('\n').filter(Boolean)
    : ['Exclusive content', 'Priority messaging', '3-day free trial']

  const handleAddToRoster = () => {
    if (!user) { router.push('/signup'); return }
    onAddToRoster()
  }

  const handleMessage = () => {
    if (isOnRoster) {
      router.push('/roster')
    } else {
      setMsgTooltip(true)
      setTimeout(() => setMsgTooltip(false), 2500)
    }
  }

  const handleUnlock = async () => {
    if (!user) { router.push('/signup'); return }
    try {
      await startCheckout({
        type: 'content_access',
        referenceId: p.id,
        amountCents: Math.round((p.subscription_price ?? 9.99) * 100),
        description: `Vault — ${p.display_name ?? 'Creator'}`,
        returnPath: '/discover',
        userId: user.id,
      })
    } catch (e: any) {
      alert(e.message ?? 'Failed to start checkout')
    }
  }

  const handleBook = async () => {
    if (!user) { router.push('/signup'); return }
    if (!bookDate) return
    setBookLoading(true)
    try {
      const rate = p.base_rate ?? 350
      const { data: booking, error } = await supabase.from('bookings').insert({
        creator_id: p.id,
        booker_id: user.id,
        shoot_date: bookDate,
        content_type: creator.content_type ?? 'session',
        notes: bookNotes || null,
        total_amount: rate,
        bid_amount: rate,
        escrow_held: Math.round(rate * 0.8),
        released_amount: Math.round(rate * 0.2),
        status: 'pending',
      }).select().single()

      if (error || !booking) throw new Error(error?.message ?? 'Could not create booking')

      await startCheckout({
        type: 'booking',
        referenceId: booking.id,
        amountCents: Math.round(rate * 100),
        description: `Session with ${p.display_name ?? 'Creator'}`,
        returnPath: '/bookings',
        userId: user.id,
      })
    } catch (e: any) {
      alert(e.message ?? 'Booking failed')
      setBookLoading(false)
    }
  }

  const todayStr = new Date().toISOString().split('T')[0]

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 200,
      background: 'var(--bg)',
      display: 'flex', flexDirection: 'column',
      animation: 'slideUpFull 0.3s cubic-bezier(0.34,1.56,0.64,1)',
    }}>
      {/* Scrollable content */}
      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: '20px' }}>

        {/* Close */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '16px 16px 0' }}>
          <button onClick={onClose} style={{
            background: 'var(--card)', border: '1px solid var(--border)',
            borderRadius: '50%', width: '36px', height: '36px',
            cursor: 'pointer', color: 'var(--text)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '20px', fontWeight: 300, lineHeight: 1,
          }}>×</button>
        </div>

        {/* Avatar + name */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '16px 16px 24px' }}>
          <div style={{
            width: '72px', height: '72px', borderRadius: '50%',
            background: 'var(--card)', border: '2px solid var(--border)',
            overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: '12px', flexShrink: 0,
          }}>
            {p.avatar_url ? (
              <img src={p.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '26px', fontWeight: 300, color: 'var(--text-muted)' }}>
                {p.display_name?.[0]?.toUpperCase() ?? '?'}
              </span>
            )}
          </div>
          <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)', margin: '0 0 6px', textAlign: 'center' }}>
            {p.display_name ?? 'Creator'}
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>
            {p.city && <span>{p.city}</span>}
            {p.city && creator.rating != null && <span style={{ opacity: 0.4 }}>·</span>}
            {creator.rating != null && <Stars rating={creator.rating} />}
          </div>
        </div>

        {/* Roster section */}
        <div style={{ margin: '0 16px 20px', padding: '16px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: perks.length ? '10px' : '14px' }}>
            <span style={{ fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', color: 'var(--text)' }}>Roster</span>
            <span style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', color: 'var(--teal)', fontWeight: 500 }}>
              {creator.roster_price != null ? `$${creator.roster_price}/mo` : 'Free'}
            </span>
          </div>
          {perks.length > 0 && (
            <ul style={{ margin: '0 0 14px', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {perks.map((perk, i) => (
                <li key={i} style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ color: 'var(--green)', fontSize: '11px' }}>✓</span>
                  {perk}
                </li>
              ))}
            </ul>
          )}
          {isOnRoster ? (
            <div style={{ padding: '10px', borderRadius: '10px', background: 'rgba(13,148,136,0.08)', border: '1px solid rgba(13,148,136,0.2)', textAlign: 'center', fontSize: '13px', color: 'var(--teal)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>
              ✓ On your roster
            </div>
          ) : (
            <>
              <button onClick={handleAddToRoster} style={{
                width: '100%', padding: '12px', borderRadius: '10px', border: 'none',
                background: 'var(--teal)', color: '#fff',
                fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer',
              }}>
                Add to Roster
              </button>
              <p style={{ textAlign: 'center', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '8px 0 0' }}>
                3-day free trial · cancel anytime
              </p>
            </>
          )}
        </div>

        {/* Rates */}
        {(p.base_rate || (p.rates && p.rates.length > 0)) && (
          <div style={{ margin: '0 16px 20px' }}>
            <div style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '10px' }}>
              Rates
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {p.base_rate && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--card)', borderRadius: '10px', border: '1px solid var(--border)' }}>
                  <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>{creator.content_type ?? 'Session'}</span>
                  <span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>${p.base_rate.toLocaleString()}</span>
                </div>
              )}
              {p.rates?.map((rate, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--card)', borderRadius: '10px', border: '1px solid var(--border)' }}>
                  <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>{rate.label ?? rate.unit}</span>
                  <span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>${rate.amount.toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Content grid */}
        <div style={{ margin: '0 16px 24px' }}>
          <div style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '10px' }}>
            Content
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            {[...Array(6)].map((_, i) => (
              <div key={i} style={{ aspectRatio: '1', borderRadius: '12px', overflow: 'hidden', background: 'var(--card)', border: '1px solid var(--border)', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {p.avatar_url && (
                  <img src={p.avatar_url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(14px) brightness(0.55)', transform: 'scale(1.15)' }} />
                )}
                <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '18px' }}>🔒</span>
                  <button onClick={handleUnlock} style={{
                    padding: '4px 10px', borderRadius: '20px', border: 'none',
                    background: 'var(--teal)', color: '#fff',
                    fontSize: '10px', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, cursor: 'pointer',
                  }}>
                    Unlock
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom action bar */}
      <div style={{ padding: '12px 16px', paddingBottom: 'calc(12px + env(safe-area-inset-bottom))', borderTop: '1px solid var(--border)', background: 'var(--bg)', display: 'flex', gap: '10px' }}>
        <div style={{ flex: 1, position: 'relative' }}>
          <button onClick={handleMessage} style={{
            width: '100%', padding: '13px', borderRadius: '12px',
            border: '1px solid var(--border)', background: 'var(--card)',
            color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif',
            fontWeight: 500, fontSize: '14px', cursor: 'pointer',
          }}>
            Message
          </button>
          {msgTooltip && (
            <div style={{
              position: 'absolute', bottom: 'calc(100% + 6px)', left: '50%', transform: 'translateX(-50%)',
              background: 'var(--text)', color: 'var(--bg)',
              padding: '6px 12px', borderRadius: '8px',
              fontSize: '12px', fontFamily: 'Space Grotesk, sans-serif', whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}>
              Add to Roster to message
            </div>
          )}
        </div>
        <button onClick={() => setShowBooking(true)} style={{
          flex: 1, padding: '13px', borderRadius: '12px', border: 'none',
          background: 'var(--teal)', color: '#fff',
          fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer',
        }}>
          Book
        </button>
      </div>

      {/* Booking modal */}
      {showBooking && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 10, background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button onClick={() => setShowBooking(false)} style={{ background: 'none', border: 'none', color: 'var(--text)', cursor: 'pointer', fontSize: '20px', padding: 0, lineHeight: 1 }}>←</button>
            <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>
              Book {p.display_name}
            </span>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '24px 16px' }}>
            {p.base_rate && (
              <div style={{ padding: '13px 16px', background: 'var(--card)', borderRadius: '12px', border: '1px solid var(--border)', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>{creator.content_type ?? 'Session'}</span>
                <span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>${p.base_rate.toLocaleString()}</span>
              </div>
            )}
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '6px' }}>Date</label>
              <input type="date" value={bookDate} onChange={e => setBookDate(e.target.value)} min={todayStr} style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif' }} />
            </div>
            <div style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '6px' }}>Notes (optional)</label>
              <textarea value={bookNotes} onChange={e => setBookNotes(e.target.value)} placeholder="What's the shoot about?" rows={4} style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif', resize: 'none' }} />
            </div>
          </div>
          <div style={{ padding: '12px 16px', paddingBottom: 'calc(12px + env(safe-area-inset-bottom))', borderTop: '1px solid var(--border)' }}>
            <button onClick={handleBook} disabled={!bookDate || bookLoading} style={{
              width: '100%', padding: '14px', borderRadius: '12px', border: 'none',
              background: !bookDate || bookLoading ? 'var(--border)' : 'var(--teal)',
              color: !bookDate || bookLoading ? 'var(--text-muted)' : '#fff',
              fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '15px',
              cursor: !bookDate || bookLoading ? 'not-allowed' : 'pointer',
            }}>
              {bookLoading ? 'Processing…' : `Confirm Booking${p.base_rate ? ` · $${p.base_rate.toLocaleString()}` : ''}`}
            </button>
          </div>
        </div>
      )}

      <style>{`
        @keyframes slideUpFull {
          from { transform: translateY(100%); }
          to   { transform: translateY(0); }
        }
      `}</style>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function DiscoverPage() {
  const { user } = useAuth()
  const router = useRouter()

  const [creators, setCreators] = useState<Creator[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [fetching, setFetching] = useState(true)
  const [expanded, setExpanded] = useState<Creator | null>(null)
  const [rosterIds, setRosterIds] = useState<Set<string>>(new Set())
  const [toast, setToast] = useState<string | null>(null)

  const [dragX, setDragX] = useState(0)
  const [dragY, setDragY] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [animating, setAnimating] = useState(false)
  const startXRef = useRef(0)
  const startYRef = useRef(0)

  // Fetch unconditionally on mount
  useEffect(() => {
    supabase
      .from('creator_listings')
      .select('*, profiles(*)')
      .eq('visible', true)
      .order('is_boosted', { ascending: false })
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) console.error('discover fetch error:', error)
        if (data) setCreators(data as unknown as Creator[])
        setFetching(false)
      })
  }, [])

  // Load user's existing roster entries
  useEffect(() => {
    if (!user) return
    supabase.from('roster').select('creator_id').eq('fan_id', user.id).then(({ data }) => {
      if (data) setRosterIds(new Set(data.map((r: any) => r.creator_id)))
    })
  }, [user])

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2000)
  }

  const insertRoster = useCallback(async (creatorProfileId: string) => {
    if (!user) { router.push('/signup'); return }
    const { error } = await supabase.from('roster').upsert({
      fan_id: user.id,
      creator_id: creatorProfileId,
      status: 'trial',
      trial_started_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
    }, { onConflict: 'fan_id,creator_id' })
    if (error) {
      console.error('roster upsert error:', error)
    } else {
      setRosterIds(prev => new Set([...prev, creatorProfileId]))
      showToast('Added to your Roster')
    }
  }, [user, router])

  const commitSwipe = useCallback((direction: 'left' | 'right') => {
    if (animating) return
    const creator = creators[currentIndex]
    if (!creator) return

    setAnimating(true)
    setIsDragging(false)
    setDragY(0)

    const flyX = direction === 'right' ? window.innerWidth + 150 : -(window.innerWidth + 150)
    setDragX(flyX)

    if (direction === 'right') {
      insertRoster(creator.profiles.id)
    }

    setTimeout(() => {
      setCurrentIndex(prev => prev + 1)
      setDragX(0)
      setAnimating(false)
    }, 320)
  }, [animating, creators, currentIndex, insertRoster])

  // Keyboard support
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (expanded) {
        if (e.key === 'Escape') setExpanded(null)
        return
      }
      if (e.key === 'ArrowRight') commitSwipe('right')
      else if (e.key === 'ArrowLeft') commitSwipe('left')
      else if (e.key === 'ArrowUp' && creators[currentIndex]) {
        e.preventDefault()
        setExpanded(creators[currentIndex])
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [commitSwipe, expanded, creators, currentIndex])

  const onPointerDown = (e: React.PointerEvent) => {
    if (animating || !creators[currentIndex]) return
    e.currentTarget.setPointerCapture(e.pointerId)
    startXRef.current = e.clientX
    startYRef.current = e.clientY
    setIsDragging(true)
    setDragX(0)
    setDragY(0)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return
    setDragX(e.clientX - startXRef.current)
    setDragY(e.clientY - startYRef.current)
  }

  const onPointerUp = () => {
    if (!isDragging) return
    setIsDragging(false)
    const dx = dragX
    const dy = dragY

    if (dy < -80 && Math.abs(dy) > Math.abs(dx)) {
      setDragX(0)
      setDragY(0)
      setExpanded(creators[currentIndex])
    } else if (dx > 80) {
      commitSwipe('right')
    } else if (dx < -80) {
      commitSwipe('left')
    } else {
      setDragX(0)
      setDragY(0)
    }
  }

  if (fetching) return <AuthLoadingScreen />

  const current = creators[currentIndex]
  const behind1 = creators[currentIndex + 1]
  const behind2 = creators[currentIndex + 2]
  const isEnd = currentIndex >= creators.length

  const overlayOpacity = Math.min(Math.abs(dragX) / 80, 1)
  const showRight = dragX > 10
  const showLeft = dragX < -10

  const cardTransition = isDragging
    ? 'none'
    : animating
    ? 'transform 0.32s cubic-bezier(0.55,0,1,0.45)'
    : 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)'

  const CARD_BASE: React.CSSProperties = {
    borderRadius: '20px',
    overflow: 'hidden',
    background: 'var(--card)',
    border: '1px solid var(--border)',
    boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
  }

  return (
    <div style={{
      height: 'calc(100vh - 60px)',
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      overflow: 'hidden', background: 'var(--bg)',
      userSelect: 'none',
    }}>
      {isEnd ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', padding: '40px 20px', textAlign: 'center' }}>
          <div style={{ fontSize: '48px' }}>✨</div>
          <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '26px', color: 'var(--text)', margin: 0 }}>
            You've seen everyone
          </h2>
          <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', maxWidth: '240px', margin: 0 }}>
            Check back soon for new creators joining CollabX.
          </p>
          <button
            onClick={() => setCurrentIndex(0)}
            style={{ padding: '12px 28px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer', marginTop: '8px' }}
          >
            Start over
          </button>
        </div>
      ) : (
        <div style={{
          position: 'relative',
          width: 'min(360px, calc(100vw - 32px))',
          height: 'min(580px, calc(100vh - 140px))',
        }}>
          {/* card-behind-2 */}
          {behind2 && (
            <div style={{ position: 'absolute', inset: 0, transform: 'scale(0.92) translateY(16px)', opacity: 0.4, ...CARD_BASE }}>
              <PhotoLayer creator={behind2} />
            </div>
          )}

          {/* card-behind-1 */}
          {behind1 && (
            <div style={{ position: 'absolute', inset: 0, transform: 'scale(0.96) translateY(8px)', opacity: 0.7, ...CARD_BASE }}>
              <PhotoLayer creator={behind1} />
            </div>
          )}

          {/* Current card */}
          {current && (
            <div
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              style={{
                position: 'absolute', inset: 0,
                transform: `translateX(${dragX}px) rotate(${dragX * 0.06}deg)`,
                transition: cardTransition,
                cursor: isDragging ? 'grabbing' : 'grab',
                touchAction: 'none',
                ...CARD_BASE,
              }}
            >
              <PhotoLayer creator={current} />

              {/* Progress bar — absolute top, thin segments */}
              <div style={{ position: 'absolute', top: 10, left: 10, right: 10, zIndex: 2, display: 'flex', gap: '2px' }}>
                {creators.map((_, i) => (
                  <div key={i} style={{
                    flex: 1, height: '2.5px', borderRadius: '1.5px',
                    background: i <= currentIndex ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.2)',
                    transition: 'background 0.3s',
                  }} />
                ))}
              </div>

              {/* Availability dot */}
              {current.profiles.available_now && (
                <div style={{
                  position: 'absolute', top: 12, right: 12, zIndex: 2,
                  width: '8px', height: '8px', borderRadius: '50%',
                  background: '#22c55e', boxShadow: '0 0 6px rgba(34,197,94,0.7)',
                }} />
              )}

              {/* Dark gradient overlay */}
              <div style={{
                position: 'absolute', bottom: 0, left: 0, right: 0, height: '55%', zIndex: 1,
                background: 'linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.5) 55%, transparent 100%)',
                pointerEvents: 'none',
              }} />

              {/* Location badge */}
              {current.profiles.city && (
                <div style={{
                  position: 'absolute', bottom: 70, left: 12, zIndex: 2,
                  padding: '4px 10px', borderRadius: '20px',
                  backdropFilter: 'blur(12px)', background: 'rgba(0,0,0,0.35)',
                  color: 'rgba(255,255,255,0.85)', fontSize: '11px',
                  fontFamily: 'Space Grotesk, sans-serif',
                  border: '1px solid rgba(255,255,255,0.1)',
                }}>
                  {current.profiles.city}
                </div>
              )}

              {/* Info area */}
              <div style={{
                position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 2,
                padding: '12px 16px 20px',
                height: '35%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end',
              }}>
                <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: '#fff', margin: '0 0 8px', lineHeight: 1.2 }}>
                  {current.profiles.display_name ?? 'Creator'}
                </h2>
                {(current.categories ?? []).length > 0 && (
                  <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '6px' }}>
                    {(current.categories ?? []).slice(0, 3).map((cat: string) => (
                      <span key={cat} style={{ padding: '2px 8px', borderRadius: '20px', fontSize: '10px', background: 'rgba(255,255,255,0.15)', color: '#fff', fontFamily: 'Space Grotesk, sans-serif' }}>
                        {cat}
                      </span>
                    ))}
                  </div>
                )}
                {current.profiles.bio && (
                  <p style={{
                    fontSize: '11px', color: 'rgba(255,255,255,0.6)',
                    margin: 0, lineHeight: 1.5,
                    overflow: 'hidden', display: '-webkit-box',
                    WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                  } as React.CSSProperties}>
                    {current.profiles.bio}
                  </p>
                )}
              </div>

              {/* Right overlay (JOIN) */}
              <div style={{
                position: 'absolute', inset: 0, zIndex: 3, borderRadius: '20px',
                background: 'linear-gradient(135deg, rgba(34,197,94,0.22), transparent)',
                opacity: showRight ? overlayOpacity : 0,
                pointerEvents: 'none',
                display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-start',
                padding: '24px',
              }}>
                <div style={{ border: '2px solid #22c55e', borderRadius: '8px', padding: '5px 12px', color: '#22c55e', fontSize: '18px', fontWeight: 400, fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '2px', transform: 'rotate(-12deg)' }}>
                  JOIN
                </div>
              </div>

              {/* Left overlay (PASS) */}
              <div style={{
                position: 'absolute', inset: 0, zIndex: 3, borderRadius: '20px',
                background: 'linear-gradient(225deg, rgba(239,68,68,0.22), transparent)',
                opacity: showLeft ? overlayOpacity : 0,
                pointerEvents: 'none',
                display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end',
                padding: '24px',
              }}>
                <div style={{ border: '2px solid #ef4444', borderRadius: '8px', padding: '5px 12px', color: '#ef4444', fontSize: '18px', fontWeight: 400, fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '2px', transform: 'rotate(12deg)' }}>
                  PASS
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {expanded && (
        <ExpandView
          creator={expanded}
          user={user}
          isOnRoster={rosterIds.has(expanded.profiles.id)}
          onClose={() => setExpanded(null)}
          onAddToRoster={() => insertRoster(expanded.profiles.id)}
        />
      )}

      {toast && <Toast message={toast} />}
    </div>
  )
}
