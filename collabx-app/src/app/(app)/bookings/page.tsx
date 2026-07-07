'use client'

import { useState, useEffect, useRef, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { startCheckout } from '@/lib/checkout'
import PushNudge from '@/components/PushNudge'

type BookingStatus = 'pending' | 'awaiting_payment' | 'countered' | 'declined' | 'confirmed' | 'completed' | 'cancelled' | 'disputed'

type Booking = {
  id: string
  booker_id: string
  creator_id: string
  content_type: string | null
  shoot_date: string
  time_of_day: string | null
  total_amount: number
  escrow_held: number | null
  status: BookingStatus
  payment_status: string | null
  notes: string | null
  booker_confirmed: boolean | null
  creator_confirmed: boolean | null
  booker_phone: string | null
  booker_city: string | null
  counter_offer_date: string | null
  counter_offer_time: string | null
  counter_offer_fee: number | null
  created_at: string
}

type Profile = {
  id: string
  display_name: string | null
  avatar_url: string | null
  user_type: string | null
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const STATUS_STYLE: Record<string, { color: string; bg: string }> = {
  pending:          { color: '#f59e0b',           bg: 'rgba(245,158,11,0.1)' },
  awaiting_payment: { color: '#8b5cf6',           bg: 'rgba(139,92,246,0.1)' },
  countered:        { color: '#f59e0b',           bg: 'rgba(245,158,11,0.08)' },
  confirmed:        { color: 'var(--teal)',       bg: 'rgba(13,148,136,0.1)' },
  completed:        { color: 'var(--text-muted)', bg: 'var(--border)' },
  cancelled:        { color: 'var(--text-muted)', bg: 'var(--border)' },
  declined:         { color: 'var(--text-muted)', bg: 'var(--border)' },
  disputed:         { color: '#ef4444',           bg: 'rgba(239,68,68,0.1)' },
}

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.cancelled
  return (
    <span style={{ padding: '2px 8px', borderRadius: '20px', fontSize: '10px', fontWeight: 500, background: s.bg, color: s.color, fontFamily: 'Space Grotesk, sans-serif', flexShrink: 0 }}>
      {status.replace('_', ' ').charAt(0).toUpperCase() + status.replace('_', ' ').slice(1)}
    </span>
  )
}

function formatDate(d: string) {
  return new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function formatScheduleDate(d: string) {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

function todayStr() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function Avatar({ profile, size = 40 }: { profile: Profile | undefined; size?: number }) {
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', flexShrink: 0, background: 'var(--bg)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {profile?.avatar_url
        ? <img src={profile.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: size * 0.4, color: 'var(--text-muted)' }}>{profile?.display_name?.[0]?.toUpperCase() ?? '?'}</span>
      }
    </div>
  )
}

// ── Fan View ──────────────────────────────────────────────────────────────────

function FanView({ bookings, profiles, paymentStatus, userId, refetch }: {
  bookings: Booking[]
  profiles: Record<string, Profile>
  paymentStatus: string | null
  userId: string
  refetch: () => void
}) {
  const router = useRouter()
  const [tab, setTab] = useState<'bookings' | 'pending'>('bookings')
  const [acting, setActing] = useState<string | null>(null)
  const [cancelPopupId, setCancelPopupId] = useState<string | null>(null)

  const today = todayStr()

  const confirmedTab = bookings.filter(b => ['confirmed', 'completed', 'cancelled'].includes(b.status))
    .sort((a, b) => a.shoot_date.localeCompare(b.shoot_date))

  const pendingTab = bookings.filter(b => ['pending', 'awaiting_payment', 'countered', 'declined'].includes(b.status))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())

  const pendingActionCount = pendingTab.filter(b => ['awaiting_payment', 'countered'].includes(b.status)).length

  const current = tab === 'bookings' ? confirmedTab : pendingTab

  const runFanAction = async (bookingId: string, fn: () => Promise<void>) => {
    setActing(bookingId)
    const timeout = setTimeout(() => setActing(null), 8000)
    try { await fn(); clearTimeout(timeout); refetch() }
    catch { clearTimeout(timeout) }
    finally { setActing(null) }
  }

  const cancelBooking = (b: Booking) => runFanAction(b.id, async () => {
    const { error } = await supabase.from('bookings').update({ status: 'cancelled' }).eq('id', b.id)
    if (error) throw error
    setCancelPopupId(null)
    fetch('/api/notify/booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'fan_cancelled', creatorId: b.creator_id, bookingId: b.id }) }).catch(() => {})
  })

  const markComplete = (b: Booking) => runFanAction(b.id, async () => {
    const { data, error } = await supabase.from('bookings').update({ booker_confirmed: true }).eq('id', b.id).select().single()
    if (error) throw error
    if ((data as any)?.booker_confirmed && (data as any)?.creator_confirmed) {
      await supabase.from('bookings').update({ status: 'completed' }).eq('id', b.id)
    }
  })

  const declineCounter = (b: Booking) => runFanAction(b.id, async () => {
    const { error } = await supabase.from('bookings').update({ status: 'declined' }).eq('id', b.id)
    if (error) throw error
  })

  const acceptAndPay = async (b: Booking) => {
    setActing(b.id)
    try {
      const fee = b.counter_offer_fee ?? b.total_amount
      await startCheckout({
        type: 'booking',
        referenceId: b.id,
        amountCents: Math.round(fee * 1.08 * 100),
        description: `Booking with ${profiles[b.creator_id]?.display_name ?? 'creator'}`,
        returnPath: '/bookings',
        userId,
      })
    } catch { setActing(null) }
  }

  const payNow = async (b: Booking) => {
    setActing(b.id)
    try {
      await startCheckout({
        type: 'booking',
        referenceId: b.id,
        amountCents: Math.round(b.total_amount * 1.08 * 100),
        description: `Booking with ${profiles[b.creator_id]?.display_name ?? 'creator'}`,
        returnPath: '/bookings',
        userId,
      })
    } catch { setActing(null) }
  }

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', paddingBottom: 'calc(72px + env(safe-area-inset-bottom))' }}>
      <div style={{ maxWidth: '640px', margin: '0 auto', padding: '20px 16px 0' }}>

        <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '24px', color: 'var(--text)', margin: '0 0 12px' }}>
          Bookings
        </h1>
        <PushNudge userId={userId} copy="Get alerted the moment someone books you" />

        {paymentStatus === 'success' && (
          <div style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '10px', padding: '12px 16px', marginBottom: '16px', fontSize: '13px', color: 'var(--green)', fontFamily: 'Space Grotesk, sans-serif' }}>
            Payment successful — your booking has been confirmed.
          </div>
        )}
        {paymentStatus === 'cancelled' && (
          <div style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: '10px', padding: '12px 16px', marginBottom: '16px', fontSize: '13px', color: '#f59e0b', fontFamily: 'Space Grotesk, sans-serif' }}>
            Payment cancelled. You were not charged.
          </div>
        )}

        {/* Tabs */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', marginBottom: '0' }}>
          {([
            { key: 'bookings', label: 'Bookings', dot: 0 },
            { key: 'pending',  label: 'Pending',  dot: pendingActionCount },
          ] as { key: 'bookings' | 'pending'; label: string; dot: number }[]).map(({ key, label, dot }) => (
            <button key={key} onClick={() => setTab(key)} style={{ padding: '9px 14px', background: 'none', border: 'none', cursor: 'pointer', color: tab === key ? 'var(--teal)' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: tab === key ? 500 : 400, fontSize: '13px', borderBottom: `2px solid ${tab === key ? 'var(--teal)' : 'transparent'}`, marginBottom: '-1px', display: 'flex', alignItems: 'center', gap: '5px' }}>
              {label}
              {dot > 0 && <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--teal)', flexShrink: 0 }} />}
            </button>
          ))}
        </div>

        {/* Cards */}
        {current.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '64px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '36px', marginBottom: '14px' }}>📅</div>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', margin: '0 0 8px' }}>
              {tab === 'bookings' ? 'No bookings yet' : 'No pending requests'}
            </p>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 22px' }}>
              {tab === 'bookings' ? 'Discover creators and book your first session' : 'Booking requests you send will appear here'}
            </p>
            <button onClick={() => router.push('/discover')} style={{ padding: '11px 24px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '14px', cursor: 'pointer' }}>
              Discover creators →
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '12px' }}>
            {current.map(b => {
              const creator = profiles[b.creator_id]
              const isActing = acting === b.id
              const isPast = b.shoot_date <= today
              const isCancellable = b.status === 'confirmed' && b.shoot_date > today
              const isMarkable = b.status === 'confirmed' && isPast && !b.booker_confirmed

              return (
                <div key={b.id} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px 16px', opacity: ['cancelled', 'declined'].includes(b.status) ? 0.6 : 1 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                    <Avatar profile={creator} size={40} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '5px', flexWrap: 'wrap' }}>
                        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '15px', color: 'var(--text)' }}>
                          {creator?.display_name ?? 'Creator'}
                        </span>
                        <StatusBadge status={b.status} />
                      </div>
                      <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
                        {b.content_type ?? 'Session'} · {formatDate(b.shoot_date)}{b.time_of_day ? ` · ${b.time_of_day}` : ''}
                      </p>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>${b.total_amount}</div>
                      <div style={{ fontSize: '10px', color: '#f59e0b', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>+ ${Math.round(b.total_amount * 0.08)} fee</div>
                    </div>
                  </div>

                  {b.notes && (
                    <div style={{ marginTop: '10px', padding: '8px 10px', background: 'var(--bg)', borderRadius: '8px', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', borderLeft: '2px solid var(--border)' }}>{b.notes}</div>
                  )}

                  {/* TAB: BOOKINGS actions */}
                  {tab === 'bookings' && (
                    <>
                      {b.status === 'completed' && (
                        <p style={{ margin: '10px 0 0', fontSize: '12px', color: 'var(--green)', fontFamily: 'Space Grotesk, sans-serif' }}>Completed</p>
                      )}
                      {cancelPopupId === b.id ? (
                        <div style={{ marginTop: '12px', padding: '12px', background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.15)', borderRadius: '10px' }}>
                          <p style={{ fontSize: '12px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 10px' }}>
                            Are you sure you want to cancel this booking? This cannot be undone.
                          </p>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button onClick={() => setCancelPopupId(null)} style={{ flex: 1, padding: '8px', borderRadius: '8px', cursor: 'pointer', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '12px' }}>
                              Keep it
                            </button>
                            <button onClick={() => cancelBooking(b)} disabled={isActing} style={{ flex: 1, padding: '8px', borderRadius: '8px', cursor: 'pointer', border: 'none', background: 'rgba(239,68,68,0.1)', color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '12px', opacity: isActing ? 0.5 : 1 }}>
                              {isActing ? 'Cancelling…' : 'Yes, cancel'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: '8px', marginTop: isCancellable || isMarkable ? '12px' : '0' }}>
                          {isCancellable && (
                            <button onClick={() => setCancelPopupId(b.id)} style={{ flex: 1, padding: '9px', borderRadius: '9px', cursor: 'pointer', border: '1px solid rgba(239,68,68,0.25)', background: 'rgba(239,68,68,0.06)', color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '12px' }}>
                              Cancel
                            </button>
                          )}
                          {isMarkable && (
                            <button onClick={() => markComplete(b)} disabled={isActing} style={{ flex: 1, padding: '9px', borderRadius: '9px', cursor: 'pointer', border: 'none', background: 'var(--green)', color: '#fff', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '12px', opacity: isActing ? 0.5 : 1 }}>
                              {isActing ? 'Confirming…' : 'Mark Complete'}
                            </button>
                          )}
                          {b.status === 'confirmed' && !isPast && !isCancellable && null}
                        </div>
                      )}
                    </>
                  )}

                  {/* TAB: PENDING states */}
                  {tab === 'pending' && (
                    <>
                      {b.status === 'pending' && (
                        <p style={{ margin: '10px 0 0', fontSize: '12px', color: '#f59e0b', fontFamily: 'Space Grotesk, sans-serif' }}>
                          Waiting for creator to respond
                        </p>
                      )}

                      {b.status === 'awaiting_payment' && (
                        <div style={{ marginTop: '10px' }}>
                          <p style={{ fontSize: '12px', color: '#8b5cf6', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 8px' }}>
                            Creator accepted — make payment to confirm your booking
                          </p>
                          <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 10px', lineHeight: 1.5 }}>
                            20% of your payment secures the booking. We hold 80% in escrow until you confirm the shoot happened in the Bookings tab.
                          </p>
                          <button onClick={() => payNow(b)} disabled={isActing} style={{ width: '100%', padding: '10px', borderRadius: '10px', border: 'none', background: '#8b5cf6', color: '#fff', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '13px', cursor: 'pointer', opacity: isActing ? 0.5 : 1 }}>
                            {isActing ? 'Redirecting…' : `Pay Now · $${Math.round(b.total_amount * 1.08)} →`}
                          </button>
                        </div>
                      )}

                      {b.status === 'countered' && (
                        <div style={{ marginTop: '12px', padding: '10px 12px', background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: '10px' }}>
                          <p style={{ fontSize: '11px', fontWeight: 500, color: '#f59e0b', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 6px' }}>
                            Creator proposed new terms
                          </p>
                          <div style={{ display: 'flex', gap: '12px', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', flexWrap: 'wrap', marginBottom: '10px' }}>
                            {b.counter_offer_date && <span>{formatDate(b.counter_offer_date)}</span>}
                            {b.counter_offer_time && <span>{b.counter_offer_time}</span>}
                            {b.counter_offer_fee != null && <span>${b.counter_offer_fee}</span>}
                          </div>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button onClick={() => declineCounter(b)} disabled={isActing} style={{ flex: 1, padding: '8px', borderRadius: '8px', cursor: 'pointer', border: '1px solid rgba(239,68,68,0.25)', background: 'rgba(239,68,68,0.06)', color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '12px', opacity: isActing ? 0.5 : 1 }}>
                              Decline
                            </button>
                            <button onClick={() => acceptAndPay(b)} disabled={isActing} style={{ flex: 2, padding: '8px', borderRadius: '8px', cursor: 'pointer', border: 'none', background: '#8b5cf6', color: '#fff', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '12px', opacity: isActing ? 0.5 : 1 }}>
                              {isActing ? 'Redirecting…' : `Accept & Pay · $${Math.round((b.counter_offer_fee ?? b.total_amount) * 1.08)} →`}
                            </button>
                          </div>
                        </div>
                      )}

                      {b.status === 'declined' && (
                        <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
                            Booking declined
                          </p>
                          <button onClick={() => router.push(`/profile/${b.creator_id}`)} style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '12px', cursor: 'pointer' }}>
                            Book again
                          </button>
                        </div>
                      )}
                    </>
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

// ── Creator View ──────────────────────────────────────────────────────────────

function CreatorView({ bookings, profiles, rosterFanIds, paymentStatus, userId, refetch }: {
  bookings: Booking[]
  profiles: Record<string, Profile>
  rosterFanIds: Set<string>
  paymentStatus: string | null
  userId: string
  refetch: () => void
}) {
  const [tab, setTab] = useState<'requests' | 'schedule'>('requests')
  const [acting, setActing] = useState<string | null>(null)
  const [actingError, setActingError] = useState<string | null>(null)
  const [rejectPopupId, setRejectPopupId] = useState<string | null>(null)
  const [counterFormId, setCounterFormId] = useState<string | null>(null)
  const [counterDate, setCounterDate] = useState('')
  const [counterTime, setCounterTime] = useState('')
  const [counterFee, setCounterFee] = useState('')
  const [cancelPopupId, setCancelPopupId] = useState<string | null>(null)

  const today = todayStr()

  const mine = bookings.filter(b => b.creator_id === userId)
  const requests = mine.filter(b => ['pending', 'awaiting_payment', 'countered', 'declined'].includes(b.status))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  const schedule = mine.filter(b => ['confirmed', 'completed', 'cancelled'].includes(b.status))

  const pendingCount = requests.filter(b => b.status === 'pending').length
  const todayConfirmedCount = schedule.filter(b => b.status === 'confirmed' && b.shoot_date === today).length

  // Group schedule by date
  const grouped = schedule.reduce((acc, b) => {
    if (!acc[b.shoot_date]) acc[b.shoot_date] = []
    acc[b.shoot_date].push(b)
    return acc
  }, {} as Record<string, Booking[]>)
  const allDates = Object.keys(grouped).sort()
  const futureDates = allDates.filter(d => d >= today)
  const pastDates = allDates.filter(d => d < today).reverse()

  const runAction = async (bookingId: string, fn: () => Promise<void>) => {
    setActing(bookingId)
    setActingError(null)
    const timeout = setTimeout(() => {
      setActing(null)
      setActingError('Request timed out. Please try again.')
      setTimeout(() => setActingError(null), 4000)
    }, 8000)
    try { await fn(); clearTimeout(timeout); refetch() }
    catch { clearTimeout(timeout); setActingError('Something went wrong. Please try again.'); setTimeout(() => setActingError(null), 4000) }
    finally { setActing(null) }
  }

  const approveBooking = async (b: Booking) => {
    // Conflict check against local bookings
    const conflicts = bookings.filter(x =>
      x.id !== b.id &&
      x.creator_id === userId &&
      ['confirmed', 'awaiting_payment'].includes(x.status) &&
      x.shoot_date === b.shoot_date
    )
    if (conflicts.length > 0) {
      const conflictFan = profiles[conflicts[0].booker_id]?.display_name ?? 'another fan'
      const conflictTime = conflicts[0].time_of_day
      let msg = `You have a booking with ${conflictFan}`
      if (conflictTime) msg += ` at ${conflictTime}`
      msg += ` on that date. Cancel it to accept this one.`
      setActingError(msg)
      setTimeout(() => setActingError(null), 6000)
      return
    }
    runAction(b.id, async () => {
      const { error } = await supabase.from('bookings').update({ status: 'awaiting_payment' }).eq('id', b.id)
      if (error) throw error
      fetch('/api/notify/booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'awaiting_payment', fanId: b.booker_id, bookingId: b.id }) }).catch(() => {})
    })
  }

  const confirmDecline = (b: Booking) => runAction(b.id, async () => {
    const { error } = await supabase.from('bookings').update({ status: 'declined' }).eq('id', b.id)
    if (error) throw error
    setRejectPopupId(null)
    fetch('/api/notify/booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'declined', fanId: b.booker_id, bookingId: b.id }) }).catch(() => {})
  })

  const counterBooking = (b: Booking) => runAction(b.id, async () => {
    const { error } = await supabase.from('bookings').update({ status: 'countered', counter_offer_date: counterDate || null, counter_offer_time: counterTime || null, counter_offer_fee: counterFee ? parseFloat(counterFee) : null }).eq('id', b.id)
    if (error) throw error
    setCounterFormId(null); setCounterDate(''); setCounterTime(''); setCounterFee('')
    fetch('/api/notify/booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'countered', fanId: b.booker_id, bookingId: b.id }) }).catch(() => {})
  })

  const confirmShoot = (b: Booking) => runAction(b.id, async () => {
    const { error } = await supabase.from('bookings').update({ status: 'completed', creator_confirmed: true }).eq('id', b.id)
    if (error) throw error
  })

  const cancelScheduled = (b: Booking) => runAction(b.id, async () => {
    const { error } = await supabase.from('bookings').update({ status: 'cancelled' }).eq('id', b.id)
    if (error) throw error
    setCancelPopupId(null)
    fetch('/api/notify/booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'cancelled', fanId: b.booker_id, bookingId: b.id }) }).catch(() => {})
  })

  const renderBookerBadge = (b: Booking) => {
    if (rosterFanIds.has(b.booker_id)) return <span style={{ padding: '1px 7px', borderRadius: '10px', fontSize: '10px', background: 'rgba(139,92,246,0.12)', color: '#8b5cf6', fontFamily: 'Space Grotesk, sans-serif' }}>Roster</span>
    const ut = profiles[b.booker_id]?.user_type
    if (ut === 'studio') return <span style={{ padding: '1px 7px', borderRadius: '10px', fontSize: '10px', background: 'rgba(13,148,136,0.1)', color: 'var(--teal)', fontFamily: 'Space Grotesk, sans-serif' }}>Studio</span>
    if (ut === 'brand') return <span style={{ padding: '1px 7px', borderRadius: '10px', fontSize: '10px', background: 'rgba(245,158,11,0.1)', color: '#f59e0b', fontFamily: 'Space Grotesk, sans-serif' }}>Brand</span>
    return null
  }

  const RequestCard = ({ b }: { b: Booking }) => {
    const booker = profiles[b.booker_id]
    const isActing = acting === b.id
    return (
      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px 16px', opacity: b.status === 'declined' ? 0.55 : 1 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
          <Avatar profile={booker} size={40} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', marginBottom: '4px', flexWrap: 'wrap' }}>
              <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '15px', color: 'var(--text)' }}>{booker?.display_name ?? 'Fan'}</span>
              {renderBookerBadge(b)}
              <StatusBadge status={b.status} />
            </div>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
              {b.content_type ?? 'Session'} · {formatDate(b.shoot_date)}{b.time_of_day ? ` · ${b.time_of_day}` : ''}
            </p>
            {(b.booker_city || b.booker_phone) && (
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '2px 0 0' }}>
                {[b.booker_city, b.booker_phone].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>${b.total_amount}</div>
            <div style={{ fontSize: '10px', color: 'var(--green)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>you keep ${b.total_amount}</div>
          </div>
        </div>

        {b.notes && (
          <div style={{ marginTop: '10px', padding: '8px 10px', background: 'var(--bg)', borderRadius: '8px', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', borderLeft: '2px solid var(--border)' }}>{b.notes}</div>
        )}

        {/* Pending — Accept / Decline flow */}
        {b.status === 'pending' && (
          <>
            {rejectPopupId === b.id ? (
              <div style={{ marginTop: '12px', padding: '12px', background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.15)', borderRadius: '10px' }}>
                <p style={{ fontSize: '12px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 10px' }}>Propose different terms instead?</p>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button onClick={() => { setRejectPopupId(null); setCounterFormId(b.id) }} style={{ flex: 1, padding: '8px', borderRadius: '8px', cursor: 'pointer', border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '12px' }}>
                    Yes, counter
                  </button>
                  <button onClick={() => confirmDecline(b)} disabled={isActing} style={{ flex: 1, padding: '8px', borderRadius: '8px', cursor: 'pointer', border: '1px solid rgba(239,68,68,0.25)', background: 'rgba(239,68,68,0.06)', color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '12px', opacity: isActing ? 0.5 : 1 }}>
                    {isActing ? 'Declining…' : 'No, decline'}
                  </button>
                </div>
              </div>
            ) : counterFormId === b.id ? (
              <div style={{ marginTop: '12px', padding: '12px', background: 'rgba(139,92,246,0.05)', border: '1px solid rgba(139,92,246,0.15)', borderRadius: '10px' }}>
                <p style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 10px' }}>Propose new terms</p>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                  <input type="date" value={counterDate} onChange={e => setCounterDate(e.target.value)} style={{ flex: 1, padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '12px' }} />
                  <input type="text" value={counterTime} onChange={e => setCounterTime(e.target.value)} placeholder="Time (e.g. 3pm)" style={{ flex: 1, padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '12px' }} />
                </div>
                <input type="number" value={counterFee} onChange={e => setCounterFee(e.target.value)} placeholder="Proposed fee (optional)" style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '12px', boxSizing: 'border-box' }} />
                <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                  <button onClick={() => { setCounterFormId(null); setCounterDate(''); setCounterTime(''); setCounterFee('') }} style={{ flex: 1, padding: '8px', borderRadius: '8px', cursor: 'pointer', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '12px' }}>
                    Cancel
                  </button>
                  <button onClick={() => counterBooking(b)} disabled={isActing || (!counterDate && !counterTime && !counterFee)} style={{ flex: 2, padding: '8px', borderRadius: '8px', cursor: 'pointer', border: 'none', background: '#8b5cf6', color: '#fff', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '12px', opacity: (isActing || (!counterDate && !counterTime && !counterFee)) ? 0.5 : 1 }}>
                    {isActing ? 'Sending…' : 'Send Counter →'}
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                <button onClick={() => setRejectPopupId(b.id)} disabled={isActing} style={{ flex: 1, padding: '9px', borderRadius: '9px', cursor: 'pointer', border: '1px solid rgba(239,68,68,0.25)', background: 'rgba(239,68,68,0.06)', color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '13px', opacity: isActing ? 0.5 : 1 }}>
                  Decline
                </button>
                <button onClick={() => approveBooking(b)} disabled={isActing} style={{ flex: 1, padding: '9px', borderRadius: '9px', cursor: 'pointer', border: 'none', background: 'var(--teal)', color: '#fff', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '13px', opacity: isActing ? 0.5 : 1 }}>
                  {isActing ? 'Accepting…' : 'Accept'}
                </button>
              </div>
            )}
          </>
        )}

        {b.status === 'awaiting_payment' && (
          <p style={{ margin: '10px 0 0', fontSize: '11px', color: '#8b5cf6', fontFamily: 'Space Grotesk, sans-serif' }}>
            Waiting for fan payment
          </p>
        )}

        {b.status === 'countered' && (
          <div style={{ marginTop: '10px', padding: '8px 10px', background: 'rgba(245,158,11,0.05)', border: '1px solid rgba(245,158,11,0.15)', borderRadius: '8px', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
            <span style={{ color: '#f59e0b', fontWeight: 500 }}>Counter sent: </span>
            {b.counter_offer_date && <span>{formatDate(b.counter_offer_date)} </span>}
            {b.counter_offer_time && <span>{b.counter_offer_time} </span>}
            {b.counter_offer_fee != null && <span>${b.counter_offer_fee} </span>}
            <span style={{ color: 'var(--text-muted)' }}>· Waiting for fan response</span>
          </div>
        )}
      </div>
    )
  }

  const ScheduleCard = ({ b }: { b: Booking }) => {
    const booker = profiles[b.booker_id]
    const isActing = acting === b.id
    const isToday = b.shoot_date === today
    const isFuture = b.shoot_date > today
    const isLocked = b.status === 'confirmed' && isFuture

    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '12px 0', borderBottom: '1px solid var(--border)' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', marginBottom: '2px', flexWrap: 'wrap' }}>
            <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '14px', color: 'var(--text)' }}>{booker?.display_name ?? 'Fan'}</span>
            {renderBookerBadge(b)}
            <StatusBadge status={b.status} />
          </div>
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
            {b.time_of_day ?? 'Time TBD'}{b.content_type ? ` · ${b.content_type}` : ''} · ${b.total_amount}
          </p>
        </div>

        {b.status === 'confirmed' && (
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexShrink: 0 }}>
            {cancelPopupId === b.id ? (
              <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
                <div style={{ background: 'var(--card)', borderRadius: '16px', padding: '24px', maxWidth: '320px', width: '100%', border: '1px solid var(--border)' }}>
                  <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)', margin: '0 0 8px' }}>Cancel booking?</p>
                  <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 20px', lineHeight: 1.5 }}>Are you sure you want to cancel this booking? This cannot be undone.</p>
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button onClick={() => setCancelPopupId(null)} style={{ flex: 1, padding: '10px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', cursor: 'pointer' }}>Keep it</button>
                    <button onClick={() => cancelScheduled(b)} disabled={isActing} style={{ flex: 1, padding: '10px', borderRadius: '10px', border: 'none', background: 'rgba(239,68,68,0.1)', color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '13px', cursor: 'pointer', opacity: isActing ? 0.5 : 1 }}>
                      {isActing ? 'Cancelling…' : 'Cancel booking'}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
            <button onClick={() => setCancelPopupId(b.id)} style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid rgba(239,68,68,0.25)', background: 'rgba(239,68,68,0.06)', color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif', fontSize: '11px', cursor: 'pointer' }}>
              Cancel
            </button>
            <button
              onClick={() => !isLocked && confirmShoot(b)}
              disabled={isActing || isLocked}
              title={isLocked ? 'Available on the day of the booking' : undefined}
              style={{ padding: '6px 10px', borderRadius: '8px', border: 'none', background: isLocked ? 'var(--border)' : 'var(--green)', color: isLocked ? 'var(--text-muted)' : '#fff', fontFamily: 'Space Grotesk, sans-serif', fontSize: '11px', cursor: isLocked ? 'not-allowed' : 'pointer', opacity: isActing ? 0.5 : 1, display: 'flex', alignItems: 'center', gap: '4px' }}
            >
              {isLocked && (
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              )}
              {isToday || !isFuture ? 'Mark Complete' : 'Confirm'}
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', paddingBottom: 'calc(72px + env(safe-area-inset-bottom))' }}>
      <div style={{ maxWidth: '640px', margin: '0 auto', padding: '20px 16px 0' }}>

        <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '24px', color: 'var(--text)', margin: '0 0 20px' }}>
          Bookings
        </h1>

        {paymentStatus === 'success' && (
          <div style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '10px', padding: '12px 16px', marginBottom: '16px', fontSize: '13px', color: 'var(--green)', fontFamily: 'Space Grotesk, sans-serif' }}>
            Payment received — new booking request awaiting your confirmation.
          </div>
        )}

        {/* Tabs */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', marginBottom: '0' }}>
          {([
            { key: 'requests', label: 'Requests', dot: pendingCount },
            { key: 'schedule', label: 'Schedule', dot: todayConfirmedCount },
          ] as { key: 'requests' | 'schedule'; label: string; dot: number }[]).map(({ key, label, dot }) => (
            <button key={key} onClick={() => setTab(key)} style={{ padding: '9px 16px', background: 'none', border: 'none', cursor: 'pointer', color: tab === key ? 'var(--teal)' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: tab === key ? 500 : 400, fontSize: '13px', borderBottom: `2px solid ${tab === key ? 'var(--teal)' : 'transparent'}`, marginBottom: '-1px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              {label}
              {dot > 0 && (
                <span style={{ minWidth: '18px', height: '18px', borderRadius: '9px', background: 'var(--teal)', color: '#fff', fontSize: '10px', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px' }}>{dot}</span>
              )}
            </button>
          ))}
        </div>

        {actingError && (
          <div style={{ margin: '12px 0 0', padding: '10px 14px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '10px', fontSize: '13px', color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif' }}>
            {actingError}
          </div>
        )}

        {/* REQUESTS TAB */}
        {tab === 'requests' && (
          requests.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '64px 20px', textAlign: 'center' }}>
              <div style={{ fontSize: '36px', marginBottom: '14px' }}>📬</div>
              <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', margin: '0 0 6px' }}>No requests yet</p>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>Incoming booking requests will appear here</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '12px' }}>
              {requests.map(b => <RequestCard key={b.id} b={b} />)}
            </div>
          )
        )}

        {/* SCHEDULE TAB */}
        {tab === 'schedule' && (
          futureDates.length === 0 && pastDates.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '64px 20px', textAlign: 'center' }}>
              <div style={{ fontSize: '36px', marginBottom: '14px' }}>📅</div>
              <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', margin: '0 0 6px' }}>Schedule is clear</p>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>Confirmed bookings will appear here</p>
            </div>
          ) : (
            <div style={{ paddingTop: '12px' }}>
              {/* Upcoming / today */}
              {futureDates.map(d => (
                <div key={d} style={{ marginBottom: '20px' }}>
                  <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '15px', color: d === today ? 'var(--teal)' : 'var(--text)', margin: '0 0 2px' }}>
                    {formatScheduleDate(d)}{d === today ? ' · Today' : ''}
                  </p>
                  {grouped[d].map(b => <ScheduleCard key={b.id} b={b} />)}
                </div>
              ))}

              {/* Past */}
              {pastDates.length > 0 && (
                <div style={{ marginTop: '24px' }}>
                  <p style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 12px' }}>Past Bookings</p>
                  <div style={{ opacity: 0.5 }}>
                    {pastDates.map(d => (
                      <div key={d} style={{ marginBottom: '16px' }}>
                        <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '14px', color: 'var(--text)', margin: '0 0 2px' }}>{formatScheduleDate(d)}</p>
                        {grouped[d].map(b => {
                          const booker = profiles[b.booker_id]
                          return (
                            <div key={b.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                              <div>
                                <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '13px', color: 'var(--text)', marginRight: '8px' }}>{booker?.display_name ?? 'Fan'}</span>
                                <StatusBadge status={b.status} />
                                <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '2px 0 0' }}>
                                  {b.time_of_day ?? 'Time TBD'}{b.content_type ? ` · ${b.content_type}` : ''} · ${b.total_amount}
                                </p>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p style={{ textAlign: 'center', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '20px 0 0', paddingTop: '16px', borderTop: '1px solid var(--border)' }}>
                8% platform fee is charged to the booker — you keep your full rate
              </p>
            </div>
          )
        )}
      </div>
    </div>
  )
}

// ── Data loader ───────────────────────────────────────────────────────────────

function BookingsContent() {
  const { user, profile, loading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()

  const [bookings, setBookings]         = useState<Booking[]>([])
  const [profiles, setProfiles]         = useState<Record<string, Profile>>({})
  const [rosterFanIds, setRosterFanIds] = useState<Set<string>>(new Set())
  const [fetching, setFetching]         = useState(() => {
    try {
      const cached = localStorage.getItem('cx_bookings_cache')
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Date.now() - parsed.savedAt < 10 * 60 * 1000 && Array.isArray(parsed.bookings) && parsed.bookings.length > 0) return false
      }
    } catch {}
    return true
  })
  const [fetchError, setFetchError]     = useState(false)
  const lastFetchRef = useRef(Date.now())
  const fetchAllRef = useRef<() => void>(() => {})
  const hasHydratedFromCacheRef = useRef(false)

  const paymentStatus = searchParams.get('payment')
  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    try {
      const cached = localStorage.getItem('cx_bookings_cache')
      if (cached) {
        const p = JSON.parse(cached)
        const ageMs = Date.now() - p.savedAt
        if (ageMs < 10 * 60 * 1000 && Array.isArray(p.bookings) && p.bookings.length > 0) {
          setBookings(p.bookings)
          if (p.profiles) setProfiles(p.profiles as Record<string, Profile>)
          setFetching(false)
          hasHydratedFromCacheRef.current = true
        }
      }
    } catch {}
  }, [])

  useEffect(() => {
    if (user && !loading) fetchAll()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, loading])

  useEffect(() => {
    if (!user) return
    const creatorChannel = supabase
      .channel('user-bookings-creator-' + user.id)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'bookings',
        filter: `creator_id=eq.${user.id}`,
      }, (payload) => {
        setBookings(prev => prev.map(b =>
          b.id === (payload.new as any).id ? { ...b, ...(payload.new as any) } : b
        ))
      })
      .subscribe()
    const fanChannel = supabase
      .channel('user-bookings-fan-' + user.id)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'bookings',
        filter: `booker_id=eq.${user.id}`,
      }, (payload) => {
        setBookings(prev => prev.map(b =>
          b.id === (payload.new as any).id ? { ...b, ...(payload.new as any) } : b
        ))
      })
      .subscribe()
    return () => {
      supabase.removeChannel(creatorChannel)
      supabase.removeChannel(fanChannel)
    }
  }, [user?.id])

  const fetchAll = async () => {
    if (!user) return
    lastFetchRef.current = Date.now()

    const { data: bData, error: bErr } = await supabase
      .from('bookings')
      .select('*')
      .or(`booker_id.eq.${user.id},creator_id.eq.${user.id}`)
      .order('shoot_date', { ascending: false })

    if (bErr) { setFetchError(true); setFetching(false); return }

    let allBookings = (bData ?? []) as Booking[]

    // Auto-promote paid awaiting_payment → confirmed
    const toPromote = allBookings.filter(b => b.status === 'awaiting_payment' && b.payment_status === 'paid')
    if (toPromote.length > 0) {
      await supabase.from('bookings').update({ status: 'confirmed' }).in('id', toPromote.map(b => b.id))
      allBookings = allBookings.map(b => toPromote.some(p => p.id === b.id) ? { ...b, status: 'confirmed' as BookingStatus } : b)
    }

    setBookings(allBookings)

    let profilesMap: Record<string, Profile> = {}
    const ids = new Set<string>()
    allBookings.forEach(b => {
      if (b.booker_id !== user.id)  ids.add(b.booker_id)
      if (b.creator_id !== user.id) ids.add(b.creator_id)
    })

    if (ids.size > 0) {
      const { data: pData } = await supabase.from('profiles').select('id, display_name, avatar_url, user_type').in('id', [...ids])
      pData?.forEach((p: Profile) => { profilesMap[p.id] = p })
      setProfiles(profilesMap)
    }

    if (isCreator) {
      const { data: rData } = await supabase.from('roster').select('fan_id').eq('creator_id', user.id).in('status', ['trial', 'subscribed'])
      setRosterFanIds(new Set(rData?.map((r: any) => r.fan_id) ?? []))
    }

    setFetching(false)
    if (allBookings.length > 0) {
      try {
        localStorage.setItem('cx_bookings_cache', JSON.stringify({ bookings: allBookings, profiles: profilesMap, savedAt: Date.now() }))
      } catch {}
    }
  }

  useEffect(() => {
    const handlePopState = () => { if (!document.referrer) router.replace('/discover') }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [router])

  fetchAllRef.current = fetchAll

  useEffect(() => {
    if (!fetching) return
    const timeout = setTimeout(() => {
      setFetching(false)
      console.warn('Bookings fetch timed out, forcing loading false')
    }, 10000)
    return () => clearTimeout(timeout)
  }, [fetching])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetchRef.current > 60000) {
        lastFetchRef.current = Date.now()
        fetchAllRef.current()
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  if (loading || fetching) return <AuthLoadingScreen />

  if (fetchError) return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center' }}>
      <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Something went wrong</p>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif' }}>Check your connection and try again</p>
      <button onClick={() => { setFetchError(false); fetchAll() }} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontSize: '13px', cursor: 'pointer', marginBottom: '12px', fontFamily: 'Space Grotesk, sans-serif' }}>Retry</button>
      <button onClick={() => router.push('/discover')} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Back to Discover</button>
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
      userId={user!.id}
      refetch={fetchAll}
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
