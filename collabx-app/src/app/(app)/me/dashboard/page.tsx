'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { usePageData } from '@/lib/pageData'
import { qt } from '@/lib/queryWithTimeout'
import EntitlementControls from '@/components/EntitlementControls'
import { useEntitlements } from '@/hooks/useEntitlements'
import PurchaseCelebration from '@/components/PurchaseCelebration'

function timeAgo(ts: string) {
  const s = Math.floor((Date.now() - new Date(ts).getTime()) / 1000)
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

const STATUS_DOT: Record<string, string> = {
  pending: '#FBBF24',
  countered: '#FBBF24',
  accepted: '#8b5cf6',
  confirmed: '#22c55e',
  paid: '#22c55e',
  completed: '#9B5CF6',
  declined: '#ef4444',
  cancelled: '#ef4444',
}

export default function CreatorDashboardPage() {
  const { user, profile, loading } = useAuth()
  const router = useRouter()
  const { summary: entitlements, reload: reloadEntitlements, confirmedPurchase, clearConfirmedPurchase } = useEntitlements(user?.id)
  const [entitlementMode, setEntitlementMode] = useState<'superlikes' | 'boosts' | null>(null)
  const [entitlementMessage, setEntitlementMessage] = useState<string | null>(null)

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  const { data: dashData, status: dashStatus } = usePageData<{
    totalEarned: number; inEscrow: number; totalBookings: number; rosterSize: number
    statusCounts: { pending: number; confirmed: number; completed: number; cancelled: number }
    recentBookings: any[]; recentTxns: any[]
  }>('cx_dashboard_cache_v2', async () => {
    if (!user) return null
    // earnings_ledger (via get_earnings_summary) is the one place booking payouts
    // are actually recorded — the legacy `bookings` table and token_transactions
    // this used to read were both disconnected from the live booking flow
    // (booking_requests + transition_booking_request + settle_stripe_purchase),
    // so this widget could never show real booking income or real recent bookings.
    const [earningsRes, bookingReqRes, rosterRes] = await Promise.allSettled([
      qt(supabase.rpc('get_earnings_summary' as any, { p_offset: 0, p_limit: 5 } as any), 3000, 'dash.earnings'),
      qt(supabase.from('booking_requests').select('id, status, amount, date, booker_id').eq('creator_id', user.id).order('created_at', { ascending: false }), 3000, 'dash.booking-requests'),
      qt(supabase.from('roster').select('id', { count: 'exact', head: true }).eq('creator_id', user.id).in('status', ['trial', 'subscribed']), 3000, 'dash.roster'),
    ])
    let totalEarned = 0, inEscrow = 0, totalBookings = 0, rosterSize = 0
    let statusCounts = { pending: 0, confirmed: 0, completed: 0, cancelled: 0 }
    let recentTxns: any[] = []
    if (earningsRes.status === 'fulfilled' && earningsRes.value.data) {
      const summary = earningsRes.value.data as any
      totalEarned = Math.round((summary.total_earned_cents ?? 0)) / 100
      recentTxns = summary.transactions ?? []
    }
    let allBookingReqs: any[] = []
    if (bookingReqRes.status === 'fulfilled' && bookingReqRes.value.data) {
      allBookingReqs = bookingReqRes.value.data as any[]
      totalBookings = allBookingReqs.length
      // Accepted-but-unpaid is the closest booking_requests equivalent to "in escrow"
      // — a fee both sides agreed to that hasn't settled through Stripe yet.
      inEscrow = allBookingReqs.filter(b => b.status === 'accepted').reduce((s, b) => s + parseFloat(String(b.amount ?? 0)), 0)
      const counts = { pending: 0, confirmed: 0, completed: 0, cancelled: 0 }
      allBookingReqs.forEach(b => {
        if (b.status === 'pending' || b.status === 'countered') counts.pending++
        else if (b.status === 'accepted' || b.status === 'paid' || b.status === 'confirmed') counts.confirmed++
        else if (b.status === 'declined') counts.cancelled++
      })
      statusCounts = counts
    }
    if (rosterRes.status === 'fulfilled') rosterSize = (rosterRes.value as any).count ?? 0
    const recentRows = allBookingReqs.slice(0, 5)
    let recentBookings: any[] = []
    const bookerIds = [...new Set(recentRows.map(r => r.booker_id).filter(Boolean))]
    let profileMap: Record<string, any> = {}
    if (bookerIds.length) {
      const { data: profiles } = await qt(supabase.from('profiles').select('id, display_name, avatar_url').in('id', bookerIds), 3000, 'dash.bookers')
      if (profiles) profileMap = Object.fromEntries((profiles as any[]).map(p => [p.id, p]))
    }
    recentBookings = recentRows.map(r => ({ ...r, shoot_date: r.date, amount_cents: Math.round(parseFloat(String(r.amount ?? 0)) * 100), booker: profileMap[r.booker_id] ?? null }))
    return { totalEarned, inEscrow, totalBookings, rosterSize, statusCounts, recentBookings, recentTxns }
  })

  const totalEarned = dashData?.totalEarned ?? 0
  const inEscrow = dashData?.inEscrow ?? 0
  const totalBookings = dashData?.totalBookings ?? 0
  const rosterSize = dashData?.rosterSize ?? 0
  const statusCounts = dashData?.statusCounts ?? { pending: 0, confirmed: 0, completed: 0, cancelled: 0 }
  const recentBookings = dashData?.recentBookings ?? []
  const recentTxns = dashData?.recentTxns ?? []

  useEffect(() => {
    if (!loading && !user) router.replace('/signin')
    if (!loading && user && profile && !isCreator) router.replace('/profile')
  }, [user, loading, profile, isCreator, router])

  if (loading || dashStatus === 'loading') return <AuthLoadingScreen />
  if (!user || !profile || !isCreator) return null

  const boostActive = Boolean(entitlements.active_boost && new Date(entitlements.active_boost.ends_at) > new Date())
  const boostTimeLeft = entitlements.active_boost?.ends_at ? (() => {
    const ms = new Date(entitlements.active_boost.ends_at).getTime() - Date.now()
    if (ms <= 0) return null
    const h = Math.floor(ms / 3600000)
    const m = Math.floor((ms % 3600000) / 60000)
    return h > 0 ? `${h}h ${m}m` : `${m}m`
  })() : null

  const txnTypeLabel: Record<string, string> = { purchase: 'Token Purchase', gift: 'Gift Received', tip: 'Tip', reward: 'Reward' }

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100dvh', paddingBottom: 'calc(var(--bottom-nav-h) + 20px)' }}>
      <PurchaseCelebration purchase={confirmedPurchase} onClose={clearConfirmedPurchase} />
      {/* Top bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px 12px', borderBottom: '1px solid var(--border)' }}>
        <button onClick={() => router.back()} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', padding: '4px', display: 'flex', alignItems: 'center' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M19 12H5"/><path d="M12 5l-7 7 7 7"/></svg>
        </button>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', color: 'var(--text)' }}>Dashboard</span>
        <div style={{ width: '28px' }} />
      </div>

      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '16px' }}>

        {/* Stats 2x2 grid */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '16px' }}>
          {[
            { label: 'Total Earned', value: `$${totalEarned.toLocaleString()}` },
            { label: 'In Escrow', value: `$${inEscrow.toLocaleString()}` },
            { label: 'Total Bookings', value: totalBookings },
            { label: 'Roster Size', value: rosterSize },
          ].map(({ label, value }) => (
            <div key={label} style={{ background: 'var(--card)', borderRadius: '16px', padding: '20px', border: '1px solid var(--border)' }}>
              <div style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '28px', color: 'var(--teal)', marginBottom: '4px' }}>{value}</div>
              <div style={{ fontFamily: 'Inter, sans-serif', fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.6px' }}>{label}</div>
            </div>
          ))}
        </div>

        {/* Booking status pills */}
        <div style={{ background: 'var(--card)', borderRadius: '16px', padding: '16px', border: '1px solid var(--border)', marginBottom: '16px' }}>
          <p style={{ fontFamily: 'Inter, sans-serif', fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 12px' }}>Booking Status</p>
          <div style={{ display: 'flex', gap: '8px', overflowX: 'auto' }}>
            {(['pending', 'confirmed', 'completed', 'cancelled'] as const).map(s => (
              <div key={s} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px', borderRadius: '20px', background: 'var(--bg)', border: '1px solid var(--border)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                <div style={{ width: '7px', height: '7px', borderRadius: '50%', background: STATUS_DOT[s] }} />
                <span style={{ fontFamily: 'Inter, sans-serif', fontSize: '13px', color: 'var(--text)' }}>{statusCounts[s]}</span>
                <span style={{ fontFamily: 'Inter, sans-serif', fontSize: '12px', color: 'var(--text-muted)', textTransform: 'capitalize' }}>{s}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Boost */}
        <div style={{ background: 'var(--card)', borderRadius: '16px', padding: '16px', border: '1px solid var(--border)', marginBottom: '16px' }}>
          <p style={{ fontFamily: 'Inter, sans-serif', fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 12px' }}>Boost</p>
          {boostActive ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '18px' }}>🚀</span>
              <div>
                <div style={{ fontFamily: 'Inter, sans-serif', fontSize: '14px', color: '#22c55e', fontWeight: 500 }}>Boosted</div>
                {boostTimeLeft && <div style={{ fontFamily: 'Inter, sans-serif', fontSize: '12px', color: 'var(--text-muted)' }}>Expires in {boostTimeLeft}</div>}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontFamily: 'Inter, sans-serif', fontSize: '14px', color: 'var(--text-muted)' }}>Not Boosted</div>
                <div style={{ fontFamily: 'Inter, sans-serif', fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>Appear at the top of Discover</div>
              </div>
              <button
                onClick={() => setEntitlementMode('boosts')}
                style={{ padding: '9px 16px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500, cursor: 'pointer' }}
              >
                Activate Boost
              </button>
            </div>
          )}
          <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'flex-end' }}>
            <EntitlementControls summary={entitlements} mode={entitlementMode} setMode={setEntitlementMode} reload={reloadEntitlements} returnPath="/me/dashboard" onMessage={setEntitlementMessage} />
          </div>
          {entitlementMessage && <p style={{ margin: '8px 0 0', textAlign: 'right', color: 'var(--text-muted)', fontSize: '12px' }}>{entitlementMessage}</p>}
        </div>

        {/* Recent Bookings */}
        <div style={{ background: 'var(--card)', borderRadius: '16px', border: '1px solid var(--border)', marginBottom: '16px', overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
            <p style={{ fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500, color: 'var(--text)', margin: 0 }}>Recent Bookings</p>
            <button onClick={() => router.push('/bookings')} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px', color: 'var(--teal)', fontFamily: 'Inter, sans-serif' }}>View All →</button>
          </div>
          {recentBookings.length === 0 ? (
            <p style={{ padding: '20px', fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textAlign: 'center', margin: 0 }}>No bookings yet</p>
          ) : recentBookings.map(b => (
            <div key={b.id} onClick={() => router.push('/bookings')} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 16px', borderBottom: '1px solid var(--border)', cursor: 'pointer' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'var(--bg)', border: '1px solid var(--border)', overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {b.booker?.avatar_url
                  ? <img src={b.booker.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : <span style={{ fontFamily: 'Georgia, serif', fontSize: '14px', color: 'var(--text-muted)' }}>{b.booker?.display_name?.[0] ?? '?'}</span>}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'Inter, sans-serif', fontSize: '13px', color: 'var(--text)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {b.booker?.display_name ?? 'Fan'}
                </div>
                {b.shoot_date && <div style={{ fontFamily: 'Inter, sans-serif', fontSize: '11px', color: 'var(--text-muted)' }}>{new Date(b.shoot_date).toLocaleDateString()}</div>}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                {b.amount_cents && <span style={{ fontFamily: 'Inter, sans-serif', fontSize: '13px', color: 'var(--text)', fontWeight: 500 }}>${(b.amount_cents / 100).toFixed(0)}</span>}
                <span style={{ padding: '3px 8px', borderRadius: '20px', fontSize: '10px', fontWeight: 500, fontFamily: 'Inter, sans-serif', background: `${STATUS_DOT[b.status] ?? 'rgba(255,255,255,0.1)'}22`, color: STATUS_DOT[b.status] ?? 'var(--text-muted)' }}>
                  {b.status}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Recent Transactions */}
        <div style={{ background: 'var(--card)', borderRadius: '16px', border: '1px solid var(--border)', overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
            <p style={{ fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500, color: 'var(--text)', margin: 0 }}>Recent Transactions</p>
            <button onClick={() => router.push('/me/earnings')} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px', color: 'var(--teal)', fontFamily: 'Inter, sans-serif' }}>View All →</button>
          </div>
          {recentTxns.length === 0 ? (
            <p style={{ padding: '20px', fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textAlign: 'center', margin: 0 }}>No transactions yet</p>
          ) : recentTxns.map((t: any) => (
            <div key={t.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '18px' }}>{t.type === 'gift' ? '🎁' : t.type === 'purchase' ? '💰' : '✨'}</span>
                <div>
                  <div style={{ fontFamily: 'Inter, sans-serif', fontSize: '13px', color: 'var(--text)' }}>{txnTypeLabel[t.type] ?? t.type}</div>
                  <div style={{ fontFamily: 'Inter, sans-serif', fontSize: '11px', color: 'var(--text-muted)' }}>{timeAgo(t.created_at)}</div>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontFamily: 'Inter, sans-serif', fontSize: '13px', color: 'var(--teal)', fontWeight: 500 }}>+{t.amount} tokens</div>
                <div style={{ fontFamily: 'Inter, sans-serif', fontSize: '11px', color: 'var(--text-muted)' }}>${(t.amount / 100).toFixed(2)}</div>
              </div>
            </div>
          ))}
        </div>

      </div>
    </div>
  )
}
