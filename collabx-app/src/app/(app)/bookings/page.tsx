'use client'

import { useEffect, useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

type CreatorTab = 'incoming' | 'upcoming' | 'past'

const STATUS_COLOR: Record<string, string> = {
  pending: '#FBBF24', confirmed: '#4ADE80', completed: 'rgba(255,255,255,0.65)',
  cancelled: 'rgba(242,237,230,0.45)', disputed: '#F87171',
}
const STATUS_BG: Record<string, string> = {
  pending: 'rgba(251,191,36,0.1)', confirmed: 'rgba(74,222,128,0.1)',
  completed: 'rgba(255,255,255,0.05)', cancelled: 'rgba(255,255,255,0.03)',
  disputed: 'rgba(248,113,113,0.1)',
}

function StatusPill({ status }: { status: string }) {
  return (
    <span style={{
      padding: '3px 9px', borderRadius: '20px', fontSize: '10px', fontWeight: 600,
      background: STATUS_BG[status] ?? 'rgba(255,255,255,0.05)',
      color: STATUS_COLOR[status] ?? 'rgba(242,237,230,0.65)',
      fontFamily: 'Space Grotesk, sans-serif', border: `1px solid ${STATUS_COLOR[status] ?? 'rgba(255,255,255,0.1)'}22`,
    }}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  )
}

function BookingsContent() {
  const { user, profile, loading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [bookings, setBookings] = useState<any[]>([])
  const [loadingData, setLoadingData] = useState(true)
  const [tab, setTab] = useState<CreatorTab>('incoming')
  const [acting, setActing] = useState<string | null>(null)

  const paymentStatus = searchParams.get('payment')

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (user) fetchBookings()
  }, [user])

  const fetchBookings = async () => {
    if (!user) return
    const { data } = await supabase
      .from('bookings')
      .select('*')
      .or(`booker_id.eq.${user.id},creator_id.eq.${user.id}`)
      .order('created_at', { ascending: false })

    if (data) {
      const enriched = await Promise.all(data.map(async b => {
        const otherId = b.booker_id === user.id ? b.creator_id : b.booker_id
        const { data: p } = await supabase
          .from('profiles').select('display_name').eq('id', otherId).single()
        return {
          ...b,
          otherName: p?.display_name ?? 'Unknown',
          isCreatorSide: b.creator_id === user.id,
        }
      }))
      setBookings(enriched)
    }
    setLoadingData(false)
  }

  const acceptBooking = async (b: any) => {
    setActing(b.id)
    await supabase.from('bookings').update({
      status: 'confirmed',
      released_amount: Math.round(b.total_amount * 0.2),
    }).eq('id', b.id)
    await fetchBookings()
    setActing(null)
  }

  const declineBooking = async (b: any) => {
    if (!window.confirm('Decline this booking request? The booker will be notified.')) return
    setActing(b.id)
    await supabase.from('bookings').update({ status: 'cancelled' }).eq('id', b.id)
    await fetchBookings()
    setActing(null)
  }

  const confirmShoot = async (b: any) => {
    setActing(b.id)
    const update = b.isCreatorSide ? { creator_confirmed: true } : { booker_confirmed: true }
    const { data } = await supabase.from('bookings').update(update).eq('id', b.id).select().single()
    if (data?.booker_confirmed && data?.creator_confirmed) {
      await supabase.from('bookings').update({ status: 'completed' }).eq('id', b.id)
    }
    await fetchBookings()
    setActing(null)
  }

  // Payout after 8% platform fee
  const payout = (total: number) => Math.round(total * 0.92)

  if (loading) return (
    <div style={{ minHeight: '100vh', background: '#0A0908', paddingBottom: '80px' }}>
      <div style={{ maxWidth: '960px', margin: '0 auto', padding: '28px 20px' }}>
        {[...Array(4)].map((_, i) => (
          <div key={i} className="skeleton" style={{ height: '80px', borderRadius: '10px', marginBottom: '8px' }} />
        ))}
      </div>
    </div>
  )

  // ─── Creator view ─────────────────────────────────────────────────────────
  if (isCreator) {
    const creatorBookings = bookings.filter(b => b.isCreatorSide)
    const incoming = creatorBookings.filter(b => b.status === 'pending')
    const upcoming = creatorBookings.filter(b => b.status === 'confirmed')
    const past = creatorBookings.filter(b => ['completed', 'cancelled', 'disputed'].includes(b.status))

    const tabData = { incoming, upcoming, past }
    const current = tabData[tab]

    const TabBtn = ({ t, label }: { t: CreatorTab; label: string }) => {
      const count = tabData[t].length
      const active = tab === t
      return (
        <button
          onClick={() => setTab(t)}
          style={{
            flex: 1, padding: '9px 8px', borderRadius: '7px', border: 'none', cursor: 'pointer',
            background: active ? 'rgba(255,255,255,0.09)' : 'transparent',
            color: active ? '#FFFFFF' : 'rgba(242,237,230,0.45)',
            fontSize: '12px', fontWeight: active ? 600 : 400,
            fontFamily: 'Space Grotesk, sans-serif', transition: 'all .15s',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
          }}
        >
          {label}
          {count > 0 && (
            <span style={{
              background: active ? '#FFFFFF' : 'rgba(255,255,255,0.1)',
              color: active ? '#0A0908' : 'rgba(255,255,255,0.55)',
              borderRadius: '10px', padding: '1px 6px', fontSize: '10px', fontWeight: 700,
            }}>{count}</span>
          )}
        </button>
      )
    }

    return (
      <div className="page-root" style={{ minHeight: '100vh', background: '#0A0908', paddingBottom: '80px' }}>
        <div style={{ maxWidth: '960px', margin: '0 auto', padding: '24px 20px' }}>

          <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', fontWeight: 600, color: '#F2EDE6', marginBottom: '4px' }}>
            Bookings
          </h1>
          <p style={{ fontSize: '12px', color: 'rgba(242,237,230,0.5)', marginBottom: '16px', fontFamily: 'Space Grotesk, sans-serif' }}>
            Manage your booking requests and shoots
          </p>

          {paymentStatus === 'success' && (
            <div style={{
              background: 'rgba(74,222,128,0.08)', border: '1px solid rgba(74,222,128,0.25)',
              borderRadius: '10px', padding: '12px 16px', marginBottom: '20px',
              fontSize: '13px', color: '#4ADE80', fontFamily: 'Space Grotesk, sans-serif',
            }}>
              ✓ Payment successful — your booking request has been sent to the creator.
            </div>
          )}
          {paymentStatus === 'cancelled' && (
            <div style={{
              background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)',
              borderRadius: '10px', padding: '12px 16px', marginBottom: '20px',
              fontSize: '13px', color: '#FBBF24', fontFamily: 'Space Grotesk, sans-serif',
            }}>
              Payment cancelled. Your booking was not charged.
            </div>
          )}

          {/* Tabs */}
          <div style={{ display: 'flex', gap: '2px', marginBottom: '20px', background: '#111010', borderRadius: '10px', padding: '4px', border: '1px solid rgba(255,255,255,0.06)' }}>
            <TabBtn t="incoming" label="Incoming" />
            <TabBtn t="upcoming" label="Upcoming" />
            <TabBtn t="past" label="Past" />
          </div>

          {loadingData ? (
            [...Array(3)].map((_, i) => (
              <div key={i} className="skeleton" style={{ height: '80px', borderRadius: '10px', marginBottom: '8px' }} />
            ))
          ) : current.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '60px 20px' }}>
              <p style={{ fontSize: '14px', color: 'rgba(242,237,230,0.5)', fontFamily: 'Space Grotesk, sans-serif' }}>
                {tab === 'incoming' ? 'No pending requests' : tab === 'upcoming' ? 'No confirmed bookings yet' : 'No past bookings'}
              </p>
              {tab === 'incoming' && (
                <p style={{ fontSize: '12px', color: 'rgba(242,237,230,0.35)', marginTop: '6px', fontFamily: 'Space Grotesk, sans-serif' }}>
                  New requests will appear here when fans book you
                </p>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {current.map(b => {
                const isActing = acting === b.id
                const shootPassed = new Date() >= new Date(b.shoot_date)
                const myConfirmed = b.isCreatorSide ? b.creator_confirmed : b.booker_confirmed
                const theirConfirmed = b.isCreatorSide ? b.booker_confirmed : b.creator_confirmed

                return (
                  <div key={b.id} style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '12px', padding: '16px 18px' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>

                      {/* Booking info */}
                      <div style={{ flex: 1, minWidth: '180px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }}>
                            {b.otherName}
                          </span>
                          <StatusPill status={b.status} />
                        </div>
                        <div style={{ fontSize: '12px', color: 'rgba(242,237,230,0.6)', fontFamily: 'Space Grotesk, sans-serif', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                          <span>{b.content_type}</span>
                          <span>·</span>
                          <span>{new Date(b.shoot_date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
                        </div>
                      </div>

                      {/* Amounts + actions */}
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px', flexShrink: 0 }}>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: '18px', fontWeight: 700, color: 'rgba(255,255,255,0.85)', fontFamily: 'Space Grotesk, sans-serif' }}>${b.total_amount}</div>
                          {b.status === 'completed' && (
                            <div style={{ fontSize: '11px', color: '#4ADE80', fontFamily: 'Space Grotesk, sans-serif' }}>
                              Your payout: <strong>${payout(b.total_amount)}</strong>
                            </div>
                          )}
                          {b.status === 'confirmed' && (
                            <div style={{ fontSize: '11px', color: '#FBBF24', fontFamily: 'Space Grotesk, sans-serif' }}>
                              ${b.escrow_held} in escrow
                            </div>
                          )}
                          {b.status === 'pending' && (
                            <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.5)', fontFamily: 'Space Grotesk, sans-serif' }}>
                              You earn: ${payout(b.total_amount)}
                            </div>
                          )}
                        </div>

                        {/* Incoming: Accept / Decline */}
                        {b.status === 'pending' && (
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                              onClick={() => declineBooking(b)}
                              disabled={isActing}
                              style={{ padding: '7px 14px', borderRadius: '8px', border: '1px solid rgba(248,113,113,0.25)', background: 'rgba(248,113,113,0.06)', color: '#F87171', fontSize: '12px', fontWeight: 600, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', opacity: isActing ? 0.5 : 1 }}
                            >
                              Decline
                            </button>
                            <button
                              onClick={() => acceptBooking(b)}
                              disabled={isActing}
                              style={{ padding: '7px 14px', borderRadius: '8px', border: 'none', background: '#FFFFFF', color: '#0A0908', fontSize: '12px', fontWeight: 600, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', opacity: isActing ? 0.5 : 1 }}
                            >
                              {isActing ? 'Accepting…' : '✓ Accept'}
                            </button>
                          </div>
                        )}

                        {/* Upcoming: confirm shoot done */}
                        {b.status === 'confirmed' && shootPassed && !myConfirmed && (
                          <button
                            onClick={() => confirmShoot(b)}
                            disabled={isActing}
                            style={{ padding: '7px 16px', borderRadius: '8px', border: 'none', background: '#4ADE80', color: '#0A0908', fontSize: '12px', fontWeight: 600, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', opacity: isActing ? 0.5 : 1 }}
                          >
                            {isActing ? 'Confirming…' : '✓ Confirm Shoot Done'}
                          </button>
                        )}
                        {b.status === 'confirmed' && shootPassed && myConfirmed && !theirConfirmed && (
                          <span style={{ fontSize: '11px', color: '#FBBF24', fontFamily: 'Space Grotesk, sans-serif' }}>⏳ Waiting for booker to confirm</span>
                        )}
                        {b.status === 'confirmed' && !shootPassed && (
                          <span style={{ fontSize: '11px', color: 'rgba(242,237,230,0.4)', fontFamily: 'Space Grotesk, sans-serif' }}>Shoot upcoming</span>
                        )}
                        {b.status === 'completed' && (
                          <span style={{ fontSize: '11px', color: '#4ADE80', fontFamily: 'Space Grotesk, sans-serif' }}>✓ Funds released</span>
                        )}
                      </div>
                    </div>

                    {b.notes && (
                      <div style={{ marginTop: '12px', padding: '10px 12px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px', fontSize: '12px', color: 'rgba(242,237,230,0.6)', fontFamily: 'Space Grotesk, sans-serif', borderLeft: '2px solid rgba(255,255,255,0.07)' }}>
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

  // ─── Fan view ─────────────────────────────────────────────────────────────
  const fanBookings = bookings.filter(b => b.booker_id === user?.id)

  return (
    <div className="page-root" style={{ minHeight: '100vh', background: '#0A0908', paddingBottom: '80px' }}>
      <div style={{ maxWidth: '760px', margin: '0 auto', padding: '24px 20px' }}>

        <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', fontWeight: 600, color: '#F2EDE6', marginBottom: '4px' }}>
          My Bookings
        </h1>
        <p style={{ fontSize: '12px', color: 'rgba(242,237,230,0.5)', marginBottom: '16px', fontFamily: 'Space Grotesk, sans-serif' }}>
          Your booking history with creators
        </p>

        {paymentStatus === 'success' && (
          <div style={{
            background: 'rgba(74,222,128,0.08)', border: '1px solid rgba(74,222,128,0.25)',
            borderRadius: '10px', padding: '12px 16px', marginBottom: '20px',
            fontSize: '13px', color: '#4ADE80', fontFamily: 'Space Grotesk, sans-serif',
          }}>
            ✓ Payment successful — your booking request has been sent to the creator.
          </div>
        )}
        {paymentStatus === 'cancelled' && (
          <div style={{
            background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)',
            borderRadius: '10px', padding: '12px 16px', marginBottom: '20px',
            fontSize: '13px', color: '#FBBF24', fontFamily: 'Space Grotesk, sans-serif',
          }}>
            Payment cancelled. Your booking was not charged.
          </div>
        )}

        {loadingData ? (
          [...Array(3)].map((_, i) => (
            <div key={i} className="skeleton" style={{ height: '72px', borderRadius: '10px', marginBottom: '8px' }} />
          ))
        ) : fanBookings.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '80px 20px' }}>
            <div style={{ fontSize: '32px', marginBottom: '14px', opacity: 0.25 }}>📅</div>
            <p style={{ fontSize: '15px', fontWeight: 600, color: 'rgba(242,237,230,0.65)', marginBottom: '6px', fontFamily: 'Space Grotesk, sans-serif' }}>No bookings yet</p>
            <p style={{ fontSize: '13px', color: 'rgba(242,237,230,0.4)', marginBottom: '28px', fontFamily: 'Space Grotesk, sans-serif' }}>Browse creators and book your first session</p>
            <button
              onClick={() => router.push('/browse')}
              style={{ padding: '11px 24px', borderRadius: '10px', background: '#FFFFFF', color: '#0A0908', fontSize: '13px', fontWeight: 600, border: 'none', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
            >
              Browse Creators
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {fanBookings.map(b => (
              <div
                key={b.id}
                style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '12px', padding: '16px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}
              >
                <div style={{ flex: 1, minWidth: '180px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '5px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }}>{b.otherName}</span>
                    <StatusPill status={b.status} />
                  </div>
                  <div style={{ fontSize: '12px', color: 'rgba(242,237,230,0.6)', fontFamily: 'Space Grotesk, sans-serif', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    <span>{b.content_type}</span>
                    <span>·</span>
                    <span>{new Date(b.shoot_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontSize: '16px', fontWeight: 700, color: 'rgba(255,255,255,0.85)', fontFamily: 'Space Grotesk, sans-serif' }}>${b.total_amount}</div>
                  {b.status === 'confirmed' && (
                    <div style={{ fontSize: '11px', color: '#FBBF24', fontFamily: 'Space Grotesk, sans-serif' }}>${b.escrow_held} held</div>
                  )}
                  {b.status === 'completed' && (
                    <div style={{ fontSize: '11px', color: '#4ADE80', fontFamily: 'Space Grotesk, sans-serif' }}>✓ Completed</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default function BookingsPage() {
  return (
    <Suspense>
      <BookingsContent />
    </Suspense>
  )
}
