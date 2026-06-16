'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

type BookingStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'disputed'

type Booking = {
  id: string
  booker_id: string
  creator_id: string
  content_type: string | null
  shoot_date: string
  total_amount: number
  escrow_held: number | null
  status: BookingStatus
  notes: string | null
  booker_confirmed: boolean | null
  creator_confirmed: boolean | null
  created_at: string
}

type Profile = {
  id: string
  display_name: string | null
  avatar_url: string | null
  user_type: string | null
}

// ─── Shared helpers ───────────────────────────────────────────────────────────

const STATUS_STYLE: Record<string, { color: string; bg: string }> = {
  pending:   { color: '#f59e0b',       bg: 'rgba(245,158,11,0.1)' },
  confirmed: { color: 'var(--teal)',   bg: 'rgba(13,148,136,0.1)' },
  completed: { color: 'var(--text-muted)', bg: 'var(--border)' },
  cancelled: { color: 'var(--text-muted)', bg: 'var(--border)' },
  disputed:  { color: '#ef4444',       bg: 'rgba(239,68,68,0.1)' },
}

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.cancelled
  return (
    <span style={{
      padding: '2px 8px', borderRadius: '20px', fontSize: '10px', fontWeight: 500,
      background: s.bg, color: s.color, fontFamily: 'Space Grotesk, sans-serif',
      flexShrink: 0,
    }}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  )
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

// ─── Fan view ─────────────────────────────────────────────────────────────────

type FanTab = 'upcoming' | 'past'

function FanView({
  bookings,
  profiles,
  paymentStatus,
}: {
  bookings: Booking[]
  profiles: Record<string, Profile>
  paymentStatus: string | null
}) {
  const router = useRouter()
  const [tab, setTab] = useState<FanTab>('upcoming')
  const [clearedAt, setClearedAt] = useState<number | null>(() => {
    if (typeof window === 'undefined') return null
    const v = localStorage.getItem('bookings_cleared_at')
    return v ? Number(v) : null
  })

  const upcoming = bookings.filter(b => ['pending', 'confirmed'].includes(b.status))
  const allPast   = bookings.filter(b => ['completed', 'cancelled', 'disputed'].includes(b.status))
  const past = clearedAt
    ? allPast.filter(b => new Date(b.created_at).getTime() > clearedAt)
    : allPast

  const current = tab === 'upcoming' ? upcoming : past

  const clearPast = () => {
    const t = Date.now()
    localStorage.setItem('bookings_cleared_at', String(t))
    setClearedAt(t)
  }

  const TABS: { key: FanTab; label: string }[] = [
    { key: 'upcoming', label: 'Upcoming' },
    { key: 'past',     label: 'Past' },
  ]

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', paddingBottom: 'calc(72px + env(safe-area-inset-bottom))' }}>
      <div style={{ maxWidth: '640px', margin: '0 auto', padding: '20px 16px 0' }}>

        <h1 style={{
          fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
          fontSize: '24px', color: 'var(--text)', margin: '0 0 20px',
        }}>
          Bookings
        </h1>

        {paymentStatus === 'success' && (
          <div style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '10px', padding: '12px 16px', marginBottom: '16px', fontSize: '13px', color: 'var(--green)', fontFamily: 'Space Grotesk, sans-serif' }}>
            ✓ Payment successful — your booking request has been sent to the creator.
          </div>
        )}
        {paymentStatus === 'cancelled' && (
          <div style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: '10px', padding: '12px 16px', marginBottom: '16px', fontSize: '13px', color: '#f59e0b', fontFamily: 'Space Grotesk, sans-serif' }}>
            Payment cancelled. You were not charged.
          </div>
        )}

        {/* Tabs row */}
        <div style={{ display: 'flex', alignItems: 'center', borderBottom: '1px solid var(--border)', marginBottom: '0' }}>
          <div style={{ display: 'flex', flex: 1 }}>
            {TABS.map(({ key, label }) => (
              <button key={key} onClick={() => setTab(key)} style={{
                padding: '9px 14px', background: 'none', border: 'none', cursor: 'pointer',
                color: tab === key ? 'var(--teal)' : 'var(--text-muted)',
                fontFamily: 'Space Grotesk, sans-serif', fontWeight: tab === key ? 500 : 400,
                fontSize: '13px',
                borderBottom: `2px solid ${tab === key ? 'var(--teal)' : 'transparent'}`,
                marginBottom: '-1px', transition: 'color .15s, border-color .15s',
              }}>
                {label}
              </button>
            ))}
          </div>
          {tab === 'past' && past.length > 0 && (
            <button onClick={clearPast} style={{
              background: 'none', border: 'none', cursor: 'pointer',
              fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif',
              padding: '4px 2px',
            }}>
              Clear
            </button>
          )}
        </div>

        {/* Cards */}
        {current.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '64px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '36px', marginBottom: '14px' }}>📅</div>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', margin: '0 0 8px' }}>
              {tab === 'upcoming' ? 'No upcoming bookings' : 'No past bookings'}
            </p>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 22px' }}>
              Discover creators and book your first session
            </p>
            <button onClick={() => router.push('/discover')} style={{
              padding: '11px 24px', borderRadius: '12px',
              border: '1px solid var(--border)', background: 'transparent',
              color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif',
              fontSize: '14px', cursor: 'pointer',
            }}>
              Discover creators →
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '12px' }}>
            {current.map(b => {
              const creator = profiles[b.creator_id]
              const fee = Math.round(b.total_amount * 0.08)
              return (
                <div key={b.id} style={{
                  background: 'var(--card)', border: '1px solid var(--border)',
                  borderRadius: '14px', padding: '14px 16px',
                  opacity: tab === 'past' ? 0.65 : 1,
                }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '5px', flexWrap: 'wrap' }}>
                        <span style={{
                          fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
                          fontSize: '15px', color: 'var(--text)',
                        }}>
                          {creator?.display_name ?? 'Creator'}
                        </span>
                        <StatusBadge status={b.status} />
                      </div>
                      <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
                        {b.content_type ?? 'Session'} · {formatDate(b.shoot_date)}
                      </p>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>
                        ${b.total_amount}
                      </div>
                      <div style={{ fontSize: '10px', color: '#f59e0b', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px', whiteSpace: 'nowrap' }}>
                        + ${fee} fee
                      </div>
                    </div>
                  </div>
                  {b.notes && (
                    <div style={{ marginTop: '10px', padding: '8px 10px', background: 'var(--bg)', borderRadius: '8px', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', borderLeft: '2px solid var(--border)' }}>
                      {b.notes}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

      </div>
    </div>
  )
}

// ─── Creator view ─────────────────────────────────────────────────────────────

type CreatorTabKey = 'roster' | 'studio' | 'brands'

function CreatorView({
  bookings,
  profiles,
  rosterFanIds,
  paymentStatus,
  userId,
  refetch,
}: {
  bookings: Booking[]
  profiles: Record<string, Profile>
  rosterFanIds: Set<string>
  paymentStatus: string | null
  userId: string
  refetch: () => void
}) {
  const [tab, setTab] = useState<CreatorTabKey>('roster')
  const [acting, setActing] = useState<string | null>(null)
  const [actingError, setActingError] = useState<string | null>(null)

  const mine = bookings.filter(b => b.creator_id === userId)

  const tabBookings: Record<CreatorTabKey, Booking[]> = {
    roster: mine.filter(b => rosterFanIds.has(b.booker_id)),
    studio: mine.filter(b => profiles[b.booker_id]?.user_type === 'studio'),
    brands: mine.filter(b => profiles[b.booker_id]?.user_type === 'brand'),
  }

  const current = tabBookings[tab]

  const runAction = async (bookingId: string, fn: () => Promise<void>) => {
    setActing(bookingId)
    setActingError(null)
    const timeout = setTimeout(() => {
      setActing(null)
      setActingError('Request timed out. Please try again.')
      setTimeout(() => setActingError(null), 4000)
    }, 8000)
    try {
      await fn()
      clearTimeout(timeout)
      refetch()
    } catch {
      clearTimeout(timeout)
      setActingError('Something went wrong. Please try again.')
      setTimeout(() => setActingError(null), 4000)
    } finally {
      setActing(null)
    }
  }

  const acceptBooking = (b: Booking) => runAction(b.id, async () => {
    const { error } = await supabase.from('bookings').update({
      status: 'confirmed',
      released_amount: Math.round(b.total_amount * 0.2),
    }).eq('id', b.id)
    if (error) throw error
    fetch('/api/notify/booking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'confirmed', fanId: b.booker_id }),
    }).catch(() => {})
  })

  const declineBooking = (b: Booking) => {
    if (!window.confirm('Decline this booking? The booker will be notified.')) return
    runAction(b.id, async () => {
      const { error } = await supabase.from('bookings').update({ status: 'cancelled' }).eq('id', b.id)
      if (error) throw error
      fetch('/api/notify/booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'declined', fanId: b.booker_id }),
      }).catch(() => {})
    })
  }

  const confirmShoot = (b: Booking) => runAction(b.id, async () => {
    const { data, error } = await supabase
      .from('bookings')
      .update({ creator_confirmed: true })
      .eq('id', b.id)
      .select()
      .single()
    if (error) throw error
    if (data?.booker_confirmed && data?.creator_confirmed) {
      const { error: e2 } = await supabase.from('bookings').update({ status: 'completed' }).eq('id', b.id)
      if (e2) throw e2
    }
  })

  const TABS: { key: CreatorTabKey; label: string }[] = [
    { key: 'roster', label: 'Roster' },
    { key: 'studio', label: 'Studio' },
    { key: 'brands', label: 'Brands' },
  ]

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', paddingBottom: 'calc(72px + env(safe-area-inset-bottom))' }}>
      <div style={{ maxWidth: '760px', margin: '0 auto', padding: '20px 16px 0' }}>

        <h1 style={{
          fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
          fontSize: '24px', color: 'var(--text)', margin: '0 0 20px',
        }}>
          Bookings
        </h1>

        {paymentStatus === 'success' && (
          <div style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '10px', padding: '12px 16px', marginBottom: '16px', fontSize: '13px', color: 'var(--green)', fontFamily: 'Space Grotesk, sans-serif' }}>
            ✓ Payment received — new booking request awaiting your confirmation.
          </div>
        )}

        {/* Tabs */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', marginBottom: '0' }}>
          {TABS.map(({ key, label }) => {
            const count = tabBookings[key].length
            return (
              <button key={key} onClick={() => setTab(key)} style={{
                padding: '9px 16px', background: 'none', border: 'none', cursor: 'pointer',
                color: tab === key ? 'var(--teal)' : 'var(--text-muted)',
                fontFamily: 'Space Grotesk, sans-serif', fontWeight: tab === key ? 500 : 400,
                fontSize: '13px',
                borderBottom: `2px solid ${tab === key ? 'var(--teal)' : 'transparent'}`,
                marginBottom: '-1px', transition: 'color .15s, border-color .15s',
                display: 'flex', alignItems: 'center', gap: '5px',
              }}>
                {label}
                {count > 0 && (
                  <span style={{
                    fontSize: '10px', borderRadius: '10px', padding: '1px 5px',
                    background: 'rgba(13,148,136,0.15)', color: 'var(--teal)',
                  }}>
                    {count}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {/* Action error banner */}
        {actingError && (
          <div style={{ margin: '12px 0 0', padding: '10px 14px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '10px', fontSize: '13px', color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif' }}>
            {actingError}
          </div>
        )}

        {/* Cards / empty */}
        {(tab === 'studio' || tab === 'brands') && current.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '64px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '36px', marginBottom: '14px' }}>🔜</div>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', margin: '0 0 6px' }}>
              Coming soon
            </p>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
              {tab === 'studio' ? 'Studio' : 'Brand'} bookings will appear here
            </p>
          </div>
        ) : current.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '64px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '36px', marginBottom: '14px' }}>📅</div>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', margin: '0 0 6px' }}>
              No bookings yet
            </p>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
              Roster bookings from your fans appear here
            </p>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '12px' }}>
              {current.map(b => {
                const booker = profiles[b.booker_id]
                const isActing = acting === b.id
                const shootPassed = new Date() >= new Date(b.shoot_date)

                return (
                  <div key={b.id} style={{
                    background: 'var(--card)', border: '1px solid var(--border)',
                    borderRadius: '14px', padding: '14px 16px',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
                      {/* Booker */}
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', flex: 1, minWidth: 0 }}>
                        <div style={{
                          width: '34px', height: '34px', borderRadius: '50%', flexShrink: 0,
                          background: 'var(--bg)', border: '1px solid var(--border)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          overflow: 'hidden',
                        }}>
                          {booker?.avatar_url ? (
                            <img src={booker.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '14px', color: 'var(--text-muted)' }}>
                              {booker?.display_name?.[0]?.toUpperCase() ?? '?'}
                            </span>
                          )}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
                            <span style={{
                              fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
                              fontSize: '15px', color: 'var(--text)',
                            }}>
                              {booker?.display_name ?? 'Fan'}
                            </span>
                            <StatusBadge status={b.status} />
                          </div>
                          <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
                            {b.content_type ?? 'Session'} · {formatDate(b.shoot_date)}
                          </p>
                        </div>
                      </div>

                      {/* Amount */}
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', whiteSpace: 'nowrap' }}>
                          ${b.total_amount}
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--green)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px', whiteSpace: 'nowrap' }}>
                          you receive ${b.total_amount}
                        </div>
                      </div>
                    </div>

                    {/* Pending actions */}
                    {b.status === 'pending' && (
                      <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                        <button onClick={() => declineBooking(b)} disabled={isActing} style={{
                          flex: 1, padding: '9px', borderRadius: '9px', cursor: 'pointer',
                          border: '1px solid rgba(239,68,68,0.25)', background: 'rgba(239,68,68,0.06)',
                          color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500,
                          fontSize: '13px', opacity: isActing ? 0.5 : 1,
                        }}>
                          Decline
                        </button>
                        <button onClick={() => acceptBooking(b)} disabled={isActing} style={{
                          flex: 1, padding: '9px', borderRadius: '9px', cursor: 'pointer',
                          border: 'none', background: 'var(--teal)', color: '#fff',
                          fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500,
                          fontSize: '13px', opacity: isActing ? 0.5 : 1,
                        }}>
                          {isActing ? 'Confirming…' : '✓ Confirm'}
                        </button>
                      </div>
                    )}

                    {/* Shoot complete button */}
                    {b.status === 'confirmed' && shootPassed && !b.creator_confirmed && (
                      <button onClick={() => confirmShoot(b)} disabled={isActing} style={{
                        width: '100%', marginTop: '12px', padding: '9px', borderRadius: '9px',
                        border: 'none', background: 'var(--green)', color: '#fff',
                        fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '13px',
                        cursor: 'pointer', opacity: isActing ? 0.5 : 1,
                      }}>
                        {isActing ? 'Confirming…' : '✓ Mark Shoot Complete'}
                      </button>
                    )}
                    {b.status === 'confirmed' && shootPassed && b.creator_confirmed && !b.booker_confirmed && (
                      <p style={{ margin: '10px 0 0', fontSize: '11px', color: '#f59e0b', fontFamily: 'Space Grotesk, sans-serif' }}>
                        ⏳ Waiting for booker to confirm
                      </p>
                    )}

                    {b.notes && (
                      <div style={{ marginTop: '10px', padding: '8px 10px', background: 'var(--bg)', borderRadius: '8px', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', borderLeft: '2px solid var(--border)' }}>
                        {b.notes}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <p style={{
              textAlign: 'center', fontSize: '11px', color: 'var(--text-muted)',
              fontFamily: 'Space Grotesk, sans-serif', margin: '20px 0 0',
              paddingTop: '16px', borderTop: '1px solid var(--border)',
            }}>
              8% platform fee is charged to the booker — you keep your full rate
            </p>
          </>
        )}

      </div>
    </div>
  )
}

// ─── Data loader ──────────────────────────────────────────────────────────────

function BookingsContent() {
  const { user, profile, loading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()

  const [bookings, setBookings]       = useState<Booking[]>([])
  const [profiles, setProfiles]       = useState<Record<string, Profile>>({})
  const [rosterFanIds, setRosterFanIds] = useState<Set<string>>(new Set())
  const [fetching, setFetching]       = useState(true)
  const [fetchError, setFetchError]   = useState(false)

  const paymentStatus = searchParams.get('payment')
  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (user && !loading) fetchAll()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, loading])

  const fetchAll = async () => {
    if (!user) return

    const { data: bData, error: bErr } = await supabase
      .from('bookings')
      .select('*')
      .or(`booker_id.eq.${user.id},creator_id.eq.${user.id}`)
      .order('shoot_date', { ascending: false })

    if (bErr) { setFetchError(true); setFetching(false); return }

    const allBookings = (bData ?? []) as Booking[]
    setBookings(allBookings)

    // Batch-fetch all counterpart profiles to avoid N+1
    const ids = new Set<string>()
    allBookings.forEach(b => {
      if (b.booker_id !== user.id)  ids.add(b.booker_id)
      if (b.creator_id !== user.id) ids.add(b.creator_id)
    })

    if (ids.size > 0) {
      const { data: pData } = await supabase
        .from('profiles')
        .select('id, display_name, avatar_url, user_type')
        .in('id', [...ids])
      const map: Record<string, Profile> = {}
      pData?.forEach((p: Profile) => { map[p.id] = p })
      setProfiles(map)
    }

    // Creator: load roster fan IDs for tab classification
    if (isCreator) {
      const { data: rData } = await supabase
        .from('roster')
        .select('fan_id')
        .eq('creator_id', user.id)
        .in('status', ['trial', 'subscribed'])
      setRosterFanIds(new Set(rData?.map((r: any) => r.fan_id) ?? []))
    }

    setFetching(false)
  }

  useEffect(() => {
    const handlePopState = () => { if (!document.referrer) router.replace('/discover') }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [router])

  if (loading || fetching) return <AuthLoadingScreen />

  if (fetchError) return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center' }}>
      <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Something went wrong</p>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif' }}>Check your connection and try again</p>
      <button onClick={() => { setFetchError(false); fetchAll() }} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontSize: '13px', cursor: 'pointer', marginBottom: '12px', fontFamily: 'Space Grotesk, sans-serif' }}>Retry</button>
      <button onClick={() => router.push('/discover')} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>← Back to Discover</button>
    </div>
  )

  if (isCreator) {
    return (
      <CreatorView
        bookings={bookings}
        profiles={profiles}
        rosterFanIds={rosterFanIds}
        paymentStatus={paymentStatus}
        userId={user!.id}
        refetch={fetchAll}
      />
    )
  }

  return (
    <FanView
      bookings={bookings.filter(b => b.booker_id === user?.id)}
      profiles={profiles}
      paymentStatus={paymentStatus}
    />
  )
}

export default function BookingsPage() {
  return (
    <Suspense>
      <BookingsContent />
    </Suspense>
  )
}
