'use client'

import { useState, Suspense } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { usePageData } from '@/lib/pageData'
import { useResumeRefresh } from '@/hooks/useResumeRefresh'

// This page used to read from the legacy `bookings` table — a schema the live
// booking flow (booking requests created/accepted/paid from chat) never wrote
// to. Every "View All" link, the desktop sidenav's Bookings item, and booking
// push-notification deep-links all point here, so that mismatch meant the one
// place explicitly designed to answer "where can I track my bookings?" showed
// nothing relevant to what was actually happening. Rewired to the real table
// (booking_requests) that chat/messages' booking cards actually read and write.

type BookingRequest = {
  id: string
  booker_id: string
  creator_id: string
  conversation_id: string
  date: string | null
  time: string | null
  end_time: string | null
  location: string | null
  amount: number
  status: string
  created_at: string
}

type Profile = {
  id: string
  display_name: string | null
  avatar_url: string | null
}

const STATUS_STYLE: Record<string, { color: string; bg: string; label: string }> = {
  pending:    { color: '#f59e0b', bg: 'rgba(245,158,11,0.1)', label: 'Awaiting response' },
  countered:  { color: '#f59e0b', bg: 'rgba(245,158,11,0.1)', label: 'Counter offer' },
  accepted:   { color: '#8b5cf6', bg: 'rgba(139,92,246,0.1)', label: 'Awaiting payment' },
  declined:   { color: 'var(--text-muted)', bg: 'var(--border)', label: 'Declined' },
  paid:       { color: 'var(--teal)', bg: 'rgba(13,148,136,0.1)', label: 'Confirmed' },
  confirmed:  { color: 'var(--teal)', bg: 'rgba(13,148,136,0.1)', label: 'Confirmed' },
}

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLE[status] ?? { color: 'var(--text-muted)', bg: 'var(--border)', label: status }
  return (
    <span style={{ padding: '3px 9px', borderRadius: '20px', fontSize: '10px', fontWeight: 600, background: s.bg, color: s.color, fontFamily: 'Inter, sans-serif', flexShrink: 0, letterSpacing: '0.2px' }}>
      {s.label}
    </span>
  )
}

function Avatar({ profile, size = 44 }: { profile: Profile | undefined; size?: number }) {
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', flexShrink: 0, background: 'var(--card)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {profile?.avatar_url
        ? <img src={profile.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: size * 0.4, color: 'var(--text-muted)' }}>{profile?.display_name?.[0]?.toUpperCase() ?? '?'}</span>}
    </div>
  )
}

function formatDate(d: string | null): string {
  if (!d) return 'Date not set'
  try {
    const [y, m, day] = d.split('-').map(Number)
    return new Date(y, m - 1, day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
  } catch { return d }
}

function todayStr(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function BookingRow({ req, otherParty, isCreator, onOpen }: {
  req: BookingRequest; otherParty: Profile | undefined; isCreator: boolean; onOpen: () => void
}) {
  return (
    <div
      onClick={onOpen}
      style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '14px 16px', borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
    >
      <Avatar profile={otherParty} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '3px' }}>
          <span style={{ fontFamily: 'Inter, sans-serif', fontWeight: 600, fontSize: '14px', color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {otherParty?.display_name ?? (isCreator ? 'A fan' : 'Creator')}
          </span>
          <StatusBadge status={req.status} />
        </div>
        <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>
          {formatDate(req.date)}{req.time ? ` · ${req.time}${req.end_time ? `–${req.end_time}` : ''}` : ''}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '2px' }}>
          {req.location && <span style={{ fontSize: '11px', color: 'rgba(155,111,232,0.75)', fontFamily: 'Inter, sans-serif' }}>📍 {req.location}</span>}
          <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', fontWeight: 500, marginLeft: 'auto' }}>
            {parseFloat(String(req.amount)) > 0 ? `$${parseFloat(String(req.amount)).toFixed(0)}` : 'No rate set'}
          </span>
        </div>
      </div>
      <span style={{ fontSize: '16px', color: 'var(--text-muted)', flexShrink: 0 }}>›</span>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: '8px' }}>
      <div style={{ padding: '16px 16px 8px', fontSize: '11px', fontWeight: 700, letterSpacing: '0.6px', textTransform: 'uppercase', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>
        {title}
      </div>
      {children}
    </div>
  )
}

function BookingsContent() {
  const router = useRouter()
  const { user, loading } = useAuth()
  const [tabEntry, setTabEntry] = useState(() => {
    try { return sessionStorage.getItem('cx_tab_entry:/bookings') ?? 'initial' } catch { return 'initial' }
  })

  const { data, status, reload } = usePageData<{ requests: BookingRequest[]; profiles: Record<string, Profile> }>(
    'cx_bookings_v1',
    async () => {
      if (loading || !user) return null
      const { data: rows, error } = await supabase
        .from('booking_requests')
        .select('*')
        .or(`booker_id.eq.${user.id},creator_id.eq.${user.id}`)
        .order('date', { ascending: true, nullsFirst: false })
      if (error) throw error
      const requests = (rows ?? []) as BookingRequest[]
      const otherIds = [...new Set(requests.map(r => (r.booker_id === user.id ? r.creator_id : r.booker_id)))]
      const profiles: Record<string, Profile> = {}
      if (otherIds.length > 0) {
        const { data: profileRows } = await supabase.from('profiles').select('id, display_name, avatar_url').in('id', otherIds)
        for (const p of (profileRows ?? []) as Profile[]) profiles[p.id] = p
      }
      return { requests, profiles }
    },
    [user?.id, tabEntry],
    { replaceWithEmpty: true },
  )

  useResumeRefresh(async () => { reload() })

  const requests = data?.requests ?? []
  const profiles = data?.profiles ?? {}
  const today = todayStr()

  // Every booking here can only be acted on from the conversation it lives in
  // (accept/decline/counter/pay all happen on the booking card in chat) — this
  // page is the tracker, not a second place to duplicate those actions.
  const openInChat = (req: BookingRequest) => router.push(`/chat?conv=${req.conversation_id}`)

  const upcoming = requests.filter(r => (r.status === 'paid' || r.status === 'confirmed') && (!r.date || r.date >= today))
  const needsResponse = requests.filter(r => r.status === 'pending' || r.status === 'countered')
  const awaitingPayment = requests.filter(r => r.status === 'accepted')
  const past = requests.filter(r =>
    r.status === 'declined' || ((r.status === 'paid' || r.status === 'confirmed') && r.date && r.date < today),
  )

  const loadingList = status === 'loading' && requests.length === 0

  return (
    <div className="page-root" style={{ minHeight: '100dvh', background: 'var(--bg)', paddingBottom: 'calc(var(--bottom-nav-h) + 20px)' }}>
      <div style={{ padding: '20px 16px 8px' }}>
        <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '26px', color: 'var(--text)', margin: '0 0 6px' }}>
          Bookings
        </h1>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.5, margin: 0 }}>
          Every collab you've requested or been asked to book, in one place. Tap any booking to open its conversation — that's where you accept, decline, set a rate, or pay.
        </p>
      </div>

      {loadingList ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0' }}>
          <div style={{ width: 26, height: 26, borderRadius: '50%', border: '2.5px solid var(--border)', borderTopColor: 'var(--teal)', animation: 'spin 0.8s linear infinite' }} />
        </div>
      ) : requests.length === 0 ? (
        <div style={{ padding: '60px 24px', textAlign: 'center' }}>
          <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', color: 'var(--text)', margin: '0 0 8px' }}>No bookings yet</p>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.6 }}>
            Send a booking request from a creator's profile, or accept one someone sends you — it'll show up here.
          </p>
        </div>
      ) : (
        <>
          {needsResponse.length > 0 && (
            <Section title="Needs your response">
              {needsResponse.map(r => (
                <BookingRow key={r.id} req={r} otherParty={profiles[r.booker_id === user?.id ? r.creator_id : r.booker_id]} isCreator={r.creator_id === user?.id} onOpen={() => openInChat(r)} />
              ))}
            </Section>
          )}
          {awaitingPayment.length > 0 && (
            <Section title="Awaiting payment">
              {awaitingPayment.map(r => (
                <BookingRow key={r.id} req={r} otherParty={profiles[r.booker_id === user?.id ? r.creator_id : r.booker_id]} isCreator={r.creator_id === user?.id} onOpen={() => openInChat(r)} />
              ))}
            </Section>
          )}
          {upcoming.length > 0 && (
            <Section title="Upcoming">
              {upcoming.map(r => (
                <BookingRow key={r.id} req={r} otherParty={profiles[r.booker_id === user?.id ? r.creator_id : r.booker_id]} isCreator={r.creator_id === user?.id} onOpen={() => openInChat(r)} />
              ))}
            </Section>
          )}
          {past.length > 0 && (
            <Section title="Past">
              {past.map(r => (
                <BookingRow key={r.id} req={r} otherParty={profiles[r.booker_id === user?.id ? r.creator_id : r.booker_id]} isCreator={r.creator_id === user?.id} onOpen={() => openInChat(r)} />
              ))}
            </Section>
          )}
        </>
      )}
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
