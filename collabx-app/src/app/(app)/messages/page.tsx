'use client'

import { useEffect, useState, useRef, useCallback, Suspense, useMemo } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import ChatSkeleton from '@/components/ChatSkeleton'
import { supabase, createManagedChannel, type ChannelHandle } from '@/lib/supabase'
import { getTier, getTierColor, getTierTextColor } from '@/lib/tiers'
import { qt } from '@/lib/queryWithTimeout'
import { usePageData, notReady } from '@/lib/pageData'
import { useResumeRefresh } from '@/hooks/useResumeRefresh'
import { DateField } from '@/components/CalendarPicker'

const PLATFORM_FEE_RATE = 0.06

type CreatorInboxTab = 'booked' | 'subscribed' | 'general'

function formatMsgTime(iso: string): string {
  const d = new Date(iso)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

// ── Booking card components ──────────────────────────────────────────────────

function isBookingContent(content: unknown): boolean {
  try {
    const p = typeof content === 'string' ? JSON.parse(content) : content
    return p != null && typeof p === 'object' && 'date' in (p as object) && 'time' in (p as object)
  } catch { return false }
}

function normalizeMsg(msg: any): any {
  if (msg.message_type && msg.message_type !== 'text') return msg
  if (isBookingContent(msg.content) && (!msg.message_type || msg.message_type === 'text')) {
    return { ...msg, message_type: msg.booking_request_id ? 'booking_request' : 'booking_request' }
  }
  return msg
}

function BookingCard({ msg, req, siblingIds, userId, onAccept, onDecline, onCounter }: {
  msg: any; req: any | null; siblingIds: string[]; userId: string
  onAccept: () => void; onDecline: () => void; onCounter: () => void
}) {
  let cardData: any = {}
  try { cardData = JSON.parse(msg.content) } catch {}

  const mt = msg.message_type
  const isLatest = req ? siblingIds[siblingIds.length - 1] === msg.id : false
  const isMine = msg.sender_id === userId
  const status: string = req?.status ?? ''
  const actionable = req && isLatest && (status === 'pending' || status === 'countered') && !isMine

  const STATUS_LABEL: Record<string, string> = { pending: 'Pending', countered: 'Counter', declined: 'Declined', accepted: 'Accepted', paid: 'Paid', confirmed: 'Confirmed' }
  const STATUS_COLOR: Record<string, string> = { pending: 'rgba(155,111,232,0.9)', countered: '#f59e0b', declined: '#ef4444', accepted: '#22c55e', paid: '#22c55e', confirmed: '#22c55e' }

  let dateDisplay = ''
  if (cardData.date) {
    try {
      const d = new Date(cardData.date + 'T00:00:00')
      dateDisplay = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
    } catch { dateDisplay = cardData.date }
  }

  const isCounter = mt === 'booking_counter'
  const counterAmount = isCounter && cardData.amount && parseFloat(cardData.amount) > 0 ? `$${parseFloat(cardData.amount).toFixed(0)}` : null

  return (
    <div style={{ maxWidth: '260px', margin: '6px auto', background: '#1c1528', borderRadius: '20px', overflow: 'hidden', boxShadow: '0 4px 20px rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.06)' }}>
      {/* Label row */}
      <div style={{ padding: '14px 16px 6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.35)', fontFamily: 'Nunito Sans, sans-serif', letterSpacing: '0.6px', textTransform: 'uppercase' }}>
          {isCounter ? 'Counter Offer' : 'Booking Request'}
        </span>
        {req && status && (
          <span style={{ fontSize: '10px', fontWeight: 600, fontFamily: 'Nunito Sans, sans-serif', color: isLatest ? (STATUS_COLOR[status] ?? 'rgba(155,111,232,0.9)') : 'rgba(255,255,255,0.25)' }}>
            {isLatest ? (STATUS_LABEL[status] ?? status) : 'Superseded'}
          </span>
        )}
      </div>

      {/* Main info */}
      <div style={{ padding: '4px 16px 16px' }}>
        {counterAmount && (
          <div style={{ fontSize: '28px', fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, color: '#fff', lineHeight: 1.1, marginBottom: '6px' }}>
            {counterAmount}
          </div>
        )}
        {dateDisplay ? (
          <div style={{ fontSize: counterAmount ? '14px' : '22px', fontFamily: counterAmount ? 'Nunito Sans, sans-serif' : 'Georgia, serif', fontStyle: counterAmount ? 'normal' : 'italic', fontWeight: 300, color: counterAmount ? 'rgba(255,255,255,0.7)' : '#fff', lineHeight: 1.2, marginBottom: '5px' }}>
            {dateDisplay}
          </div>
        ) : !req ? (
          <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.3)', fontFamily: 'Nunito Sans, sans-serif' }}>Loading…</div>
        ) : null}
        {cardData.time && (
          <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.45)', fontFamily: 'Nunito Sans, sans-serif', marginBottom: '2px' }}>
            {cardData.time}{cardData.end_time ? ` – ${cardData.end_time}` : ''}
          </div>
        )}
        {cardData.notes && (
          <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.32)', fontFamily: 'Nunito Sans, sans-serif', fontStyle: 'italic', lineHeight: 1.45, marginTop: '8px' }}>
            "{cardData.notes}"
          </div>
        )}
        {req && !actionable && isLatest && isMine && (status === 'pending' || status === 'countered') && (
          <div style={{ marginTop: '10px', fontSize: '11px', color: 'rgba(255,255,255,0.25)', fontFamily: 'Nunito Sans, sans-serif', fontStyle: 'italic' }}>
            Awaiting response…
          </div>
        )}
      </div>

      {/* Action buttons */}
      {actionable && (
        <>
          <div style={{ padding: '0 14px 10px' }}>
            <button onClick={onAccept} style={{ width: '100%', padding: '12px 0', borderRadius: '12px', border: 'none', background: 'rgba(255,255,255,0.92)', color: '#111', fontSize: '15px', fontWeight: 600, fontFamily: 'Nunito Sans, sans-serif', cursor: 'pointer', letterSpacing: '0.1px' }}>
              Accept
            </button>
          </div>
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.07)', display: 'flex' }}>
            <button onClick={onDecline} style={{ flex: 1, padding: '12px 0', background: 'none', border: 'none', borderRight: '1px solid rgba(255,255,255,0.07)', color: '#ef4444', fontSize: '13px', fontFamily: 'Nunito Sans, sans-serif', cursor: 'pointer' }}>
              Decline
            </button>
            <button onClick={onCounter} style={{ flex: 1, padding: '12px 0', background: 'none', border: 'none', color: 'rgba(255,255,255,0.45)', fontSize: '13px', fontFamily: 'Nunito Sans, sans-serif', cursor: 'pointer' }}>
              Suggest Adjustment
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function CollabFeeCard({ msg, req, userId, paying, onPay }: {
  msg: any; req: any | null; userId: string; paying: boolean; onPay: () => void
}) {
  if (!req) return null
  const status: string = req.status
  const subtotal = parseFloat(String(req.amount))
  const fee = Math.round(subtotal * PLATFORM_FEE_RATE * 100) / 100
  const total = subtotal + fee
  const canPay = userId === req.booker_id && status === 'accepted'
  return (
    <div style={{ maxWidth: '320px', margin: '4px auto', background: 'var(--card)', border: '1px solid rgba(155,111,232,0.3)', borderRadius: '16px', overflow: 'hidden' }}>
      <div style={{ background: 'rgba(155,111,232,0.1)', borderBottom: '1px solid rgba(155,111,232,0.18)', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '15px', color: 'var(--text)' }}>Collab Fee</span>
        {(status === 'paid' || status === 'confirmed') && (
          <span style={{ fontSize: '10px', fontWeight: 500, fontFamily: 'Nunito Sans, sans-serif', textTransform: 'uppercase', letterSpacing: '0.6px', color: '#0d9488', background: 'rgba(13,148,136,0.1)', padding: '2px 7px', borderRadius: '99px' }}>Paid</span>
        )}
      </div>
      <div style={{ padding: '12px 14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '7px' }}>
          <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>Subtotal</span>
          <span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif' }}>${subtotal.toFixed(2)}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '10px', marginBottom: '10px', borderBottom: '1px solid var(--border)' }}>
          <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>Platform fee</span>
          <span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif' }}>${fee.toFixed(2)}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: canPay ? '12px' : '0' }}>
          <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif' }}>Total</span>
          <span style={{ fontSize: '20px', fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, color: 'var(--text)' }}>${total.toFixed(2)}</span>
        </div>
        {canPay && (
          <button onClick={onPay} disabled={paying} style={{ width: '100%', padding: '11px', borderRadius: '10px', border: 'none', background: paying ? 'var(--border)' : '#7C3AED', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: paying ? 'not-allowed' : 'pointer', fontFamily: 'Nunito Sans, sans-serif', opacity: paying ? 0.6 : 1 }}>
            {paying ? 'Redirecting…' : `Pay $${total.toFixed(2)}`}
          </button>
        )}
      </div>
    </div>
  )
}

function ConfirmedCard({ req }: { req: any | null }) {
  return (
    <div style={{ maxWidth: '320px', margin: '4px auto', background: 'var(--card)', border: '1px solid rgba(13,148,136,0.3)', borderRadius: '16px', overflow: 'hidden' }}>
      <div style={{ background: 'rgba(13,148,136,0.1)', borderBottom: '1px solid rgba(13,148,136,0.15)', padding: '10px 14px' }}>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '15px', color: 'var(--text)' }}>Booking Confirmed</span>
      </div>
      <div style={{ padding: '12px 14px' }}>
        <div style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', lineHeight: 1.5 }}>
          Payment received.{req?.date ? ` See you on ${req.date}.` : ' The booking is confirmed.'}
        </div>
      </div>
    </div>
  )
}

function DeclinedCard() {
  return (
    <div style={{ maxWidth: '320px', margin: '4px auto', background: 'var(--card)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '16px', overflow: 'hidden' }}>
      <div style={{ background: 'rgba(239,68,68,0.07)', borderBottom: '1px solid rgba(239,68,68,0.15)', padding: '10px 14px' }}>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '15px', color: 'var(--text)' }}>Booking Declined</span>
      </div>
      <div style={{ padding: '12px 14px' }}>
        <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>This booking request was declined.</span>
      </div>
    </div>
  )
}

function MessagesPage() {
  const { user, profile, loading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()

  const { data: convsCached, status: convsStatus, reload: reloadConvs } = usePageData<any[]>('cx_messages_cache', async () => {
    if (!user) notReady()
    const { data: convData, error } = await qt(supabase
      .from('conversations').select('*')
      .or(`participant_1.eq.${user.id},participant_2.eq.${user.id}`)
      .order('created_at', { ascending: false }), 6000, 'messages.convs')
    if (error || !convData) throw new Error(error?.message ?? 'fetch-failed')
    return await Promise.all(convData.map(async conv => {
      const otherId = conv.participant_1 === user.id ? conv.participant_2 : conv.participant_1
      const { data: p } = await qt(supabase
        .from('profiles').select('id, display_name, user_type, avatar_url').eq('id', otherId).single(), 3000, 'messages.profile')
      return { ...conv, otherProfile: p }
    }))
  }, [user?.id])
  const [conversations, setConversations] = useState<any[]>(convsCached ?? [])
  useEffect(() => { if (convsCached && convsCached.length > 0) setConversations(convsCached) }, [convsCached])
  const loadingConvs = convsStatus === 'loading' && conversations.length === 0

  const [selectedConv, setSelectedConv] = useState<any>(null)
  const [messages, setMessages] = useState<any[]>([])
  const [newMessage, setNewMessage] = useState('')
  const [ghostMode, setGhostMode] = useState(false)
  const [ghostChannel, setGhostChannel] = useState<ChannelHandle | null>(null)
  const ghostHandleRef = useRef<ChannelHandle | null>(null)
  const [fetchError, setFetchError] = useState(false)
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list')
  const [showTyping, setShowTyping] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const [bookerIds, setBookerIds] = useState<Set<string>>(new Set())
  const [subscriberIds, setSubscriberIds] = useState<Set<string>>(new Set())
  const [inboxTab, setInboxTab] = useState<CreatorInboxTab>('general')

  // ── Booking flow ─────────────────────────────────────────────────────────────
  const [creatorListing, setCreatorListing] = useState<any>(null)
  const [showBookingPopup, setShowBookingPopup] = useState(false)
  const [bkDate, setBkDate] = useState('')
  const [bkFromTime, setBkFromTime] = useState('')
  const [bkToTime, setBkToTime] = useState('')
  const [bkIdea, setBkIdea] = useState('')
  const [submittingBk, setSubmittingBk] = useState(false)
  const [bookingRequests, setBookingRequests] = useState<Record<string, any>>({})
  const [showCounterModal, setShowCounterModal] = useState<string | null>(null)
  const [counterAmount, setCounterAmount] = useState('')
  const [counterDate, setCounterDate] = useState('')
  const [counterTime, setCounterTime] = useState('')
  const [submittingCounter, setSubmittingCounter] = useState(false)
  const [payingRequestId, setPayingRequestId] = useState<string | null>(null)

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    const handlePopState = () => { if (!document.referrer) router.replace('/discover') }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [router])

  // URL param handling: open specific conv or create one — runs once when conversations load
  const urlHandledRef = useRef(false)
  useEffect(() => {
    if (!user || conversations.length === 0 || urlHandledRef.current) return
    urlHandledRef.current = true
    const convId = searchParams.get('conv')
    if (convId) {
      const match = conversations.find((c: any) => c.id === convId)
      if (match) { openConversation(match); return }
    }
    const creatorId = searchParams.get('creator')
    if (creatorId) { void findOrCreateConversation(creatorId, conversations) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, conversations.length])

  // Creator inbox categorisation: load once when user + conversations available
  useEffect(() => {
    if (!user || !isCreator) return
    supabase.from('bookings').select('booker_id').eq('creator_id', user.id).neq('status', 'cancelled')
      .then(({ data }) => { if (data) setBookerIds(new Set(data.map((b: any) => b.booker_id))) })
    supabase.from('roster').select('fan_id').eq('creator_id', user.id).eq('status', 'subscribed')
      .then(({ data }) => { if (data) setSubscriberIds(new Set(data.map((r: any) => r.fan_id))) })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isCreator])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Reload booking requests when new booking messages arrive
  useEffect(() => {
    const unloaded = messages.filter((m: any) => m.booking_request_id && !bookingRequests[m.booking_request_id])
    if (unloaded.length > 0) loadBookingRequests(messages)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length])

  useEffect(() => {
    if (!selectedConv || ghostMode) return
    fetchMessages(selectedConv.id)
    setBookingRequests({})
    // Load creator listing when the viewer is a booker in a creator's thread
    const otherId = selectedConv.participant_1 === user?.id ? selectedConv.participant_2 : selectedConv.participant_1
    const otherType = selectedConv.otherProfile?.user_type
    if (!isCreator && (otherType === 'creator' || otherType === 'verified_creator')) {
      loadCreatorListing(otherId)
    } else {
      setCreatorListing(null)
    }

    const handle = createManagedChannel(`messages:${selectedConv.id}`, (ch) => {
      ch.on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'messages',
        filter: `conversation_id=eq.${selectedConv.id}`,
      }, (payload: any) => {
        const incoming = normalizeMsg(payload.new)
        setMessages(prev => {
          const idx = prev.findIndex((m: any) => m.id === incoming.id)
          if (idx === -1) return [...prev, incoming]
          // Only overwrite if realtime brings more info (has booking fields)
          const existing = prev[idx]
          if (!existing.booking_request_id && incoming.booking_request_id) {
            const next = [...prev]; next[idx] = incoming; return next
          }
          return prev
        })
        if (incoming.booking_request_id) {
          loadBookingRequests([incoming])
        }
      }).subscribe()
    })
    return () => handle.unregister()
  }, [selectedConv, ghostMode])

  const openConversation = (conv: any) => {
    setSelectedConv(conv)
    setMobileView('chat')
  }

  const findOrCreateConversation = async (creatorId: string, allConvs: any[]) => {
    if (!user) return
    const existing = allConvs.find(c =>
      c.participant_1 === creatorId || c.participant_2 === creatorId
    )
    if (existing) {
      openConversation(existing)
      return
    }
    // DB pre-check with both orderings before inserting — prevents duplicate rows
    // when allConvs was stale or the other user created the conversation first
    const { data: dbCheck } = await supabase
      .from('conversations')
      .select('*')
      .or(`and(participant_1.eq.${user.id},participant_2.eq.${creatorId}),and(participant_1.eq.${creatorId},participant_2.eq.${user.id})`)
      .limit(1)
      .maybeSingle()
    if (dbCheck) {
      const { data: otherProfile } = await supabase
        .from('profiles').select('id, display_name, user_type, avatar_url').eq('id', creatorId).single()
      openConversation({ ...dbCheck, otherProfile })
      return
    }
    const { data: newConv } = await supabase
      .from('conversations')
      .insert({ participant_1: user.id, participant_2: creatorId })
      .select()
      .single()
    if (newConv) {
      const { data: otherProfile } = await supabase
        .from('profiles').select('id, display_name, user_type, avatar_url').eq('id', creatorId).single()
      const enriched = { ...newConv, otherProfile }
      setConversations(prev => [enriched, ...prev])
      openConversation(enriched)
    }
  }


  const fetchMessages = async (convId: string) => {
    try {
      const { data, error } = await qt(supabase
        .from('messages').select('*').eq('conversation_id', convId).order('created_at', { ascending: true }), 5000, 'messages.thread')
      if (error) { setFetchError(true); return }
      if (data) {
        const normalized = data.map(normalizeMsg)
        setMessages(normalized)
        loadBookingRequests(normalized)
      }
    } catch { setFetchError(true) }
  }

  useResumeRefresh(async () => {
    reloadConvs()
    if (selectedConv && !ghostMode) await fetchMessages(selectedConv.id)
  })

  const filteredConversations = useMemo(() => {
    if (!isCreator) return conversations
    const otherId = (conv: any) => conv.otherProfile?.id
    if (inboxTab === 'booked') return conversations.filter(c => bookerIds.has(otherId(c)))
    if (inboxTab === 'subscribed') return conversations.filter(c => subscriberIds.has(otherId(c)))
    return conversations.filter(c => !bookerIds.has(otherId(c)) && !subscriberIds.has(otherId(c)))
  }, [conversations, inboxTab, isCreator, bookerIds, subscriberIds])

  // ─── Ghost Session ───────────────────────────────────────────────────────────
  const startGhostSession = useCallback(() => {
    if (!selectedConv || !user) return
    setMessages([])
    setGhostMode(true)

    const handle = createManagedChannel(`ghost:${selectedConv.id}`,
      (ch) => {
        ch.on('broadcast', { event: 'ghost_message' }, ({ payload }: any) => {
          setMessages(prev => [...prev, {
            id: payload.id, sender_id: payload.sender_id,
            content: payload.content, is_ghost: true, created_at: payload.created_at,
          }])
        })
        ch.on('broadcast', { event: 'ghost_end' }, () => {
          setMessages([]); setGhostMode(false)
          ghostHandleRef.current?.unregister()
          ghostHandleRef.current = null
          setGhostChannel(null)
        })
        ch.subscribe()
      },
      { config: { broadcast: { self: false } } },
    )
    ghostHandleRef.current = handle
    setGhostChannel(handle)
  }, [selectedConv, user])

  const endGhostSession = useCallback(async () => {
    if (!ghostChannel) return
    await ghostChannel.send({ type: 'broadcast', event: 'ghost_end', payload: {} })
    ghostChannel.unregister()
    ghostHandleRef.current = null
    setGhostChannel(null); setGhostMode(false); setMessages([])
  }, [ghostChannel])

  // ─── Send ────────────────────────────────────────────────────────────────────
  const sendMessage = async () => {
    if (!newMessage.trim() || !selectedConv || !user) return
    const content = newMessage.trim()
    setNewMessage('')
    if (ghostMode && ghostChannel) {
      const payload = { id: `ghost-${Date.now()}`, sender_id: user.id, content, created_at: new Date().toISOString() }
      setMessages(prev => [...prev, { ...payload, is_ghost: true }])
      await ghostChannel.send({ type: 'broadcast', event: 'ghost_message', payload })
      return
    }

    const optimistic = {
      id: `opt-${Date.now()}`, conversation_id: selectedConv.id,
      sender_id: user.id, content, is_ghost: false, created_at: new Date().toISOString(),
    }
    setMessages(prev => [...prev, optimistic])

    let data: any = null
    let sendErr: any = null
    try {
      const result = await qt(supabase.from('messages').insert({
        conversation_id: selectedConv.id, sender_id: user.id, content, is_ghost: false,
      }).select().single(), 10000, 'messages.send')
      data = result.data
      sendErr = result.error
    } catch (error) { sendErr = error }
    if (data) {
      setMessages(prev => prev.map(m => m.id === optimistic.id ? data : m))
      const recipientId = selectedConv.participant_1 === user.id
        ? selectedConv.participant_2
        : selectedConv.participant_1
      fetch('/api/notify/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipientId }),
      }).catch(() => {})
    } else if (sendErr) {
      setMessages(prev => prev.map(m => m.id === optimistic.id ? { ...m, failed: true } : m))
    }
  }

  const retryMessage = async (msg: any) => {
    if (!selectedConv || !user) return
    setMessages(prev => prev.map(m => m.id === msg.id ? { ...m, failed: false } : m))
    const { data, error: sendErr } = await supabase.from('messages').insert({
      conversation_id: selectedConv.id, sender_id: user.id, content: msg.content, is_ghost: false,
    }).select().single()
    if (data) {
      setMessages(prev => prev.map(m => m.id === msg.id ? data : m))
    } else if (sendErr) {
      setMessages(prev => prev.map(m => m.id === msg.id ? { ...m, failed: true } : m))
    }
  }

  // ── Booking helpers ───────────────────────────────────────────────────────────
  const loadCreatorListing = async (creatorId: string) => {
    const { data } = await supabase
      .from('creator_listings')
      .select('creator_bookings_enabled, ask_for_offers_creators, creator_rates, booker_note')
      .eq('profile_id', creatorId)
      .maybeSingle()
    setCreatorListing(data ?? null)
  }

  const loadBookingRequests = async (msgs: any[]) => {
    const ids = [...new Set(msgs.filter(m => m.booking_request_id).map(m => m.booking_request_id))] as string[]
    if (!ids.length) return
    const { data } = await supabase.from('booking_requests').select('*').in('id', ids)
    if (data) {
      const map: Record<string, any> = {}
      data.forEach((r: any) => { map[r.id] = r })
      setBookingRequests(prev => ({ ...prev, ...map }))
    }
  }

  const openBookingPopup = () => {
    if (!creatorListing) return
    const hasRate = creatorListing.creator_rates?.[0]?.amount
    const acceptsOffers = creatorListing.ask_for_offers_creators
    if (!hasRate && !acceptsOffers) {
      // Creator hasn't set up bookings — inform booker and nudge creator
      supabase.from('messages').insert({
        conversation_id: selectedConv.id, sender_id: user!.id,
        content: "This creator hasn't set up bookings yet.", is_ghost: false,
      }).then(() => {})
      const creatorId = selectedConv.participant_1 === user!.id ? selectedConv.participant_2 : selectedConv.participant_1
      fetch('/api/notify/booking', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'setup_reminder', creatorId, conversationId: selectedConv.id }),
      }).catch(() => {})
      return
    }
    setBkDate(''); setBkFromTime(''); setBkToTime(''); setBkIdea('')
    setShowBookingPopup(true)
  }

  const sendBookingRequest = async () => {
    if (!user || !selectedConv || submittingBk || !bkDate || !bkFromTime) return
    const creatorId = selectedConv.participant_1 === user.id ? selectedConv.participant_2 : selectedConv.participant_1
    setSubmittingBk(true)
    const { data: bkReq, error } = await supabase.from('booking_requests').insert({
      booker_id: user.id, creator_id: creatorId, conversation_id: selectedConv.id,
      date: bkDate, time: bkFromTime, notes: bkIdea.trim() || null, amount: 0,
    }).select().single()
    if (error || !bkReq) { setSubmittingBk(false); return }
    await supabase.from('booking_offers').insert({
      booking_request_id: bkReq.id, offered_by: user.id, amount: 0,
      date: bkDate, time: bkFromTime, notes: bkIdea.trim() || null,
    })
    const content = JSON.stringify({ date: bkDate, time: bkFromTime, end_time: bkToTime || null, notes: bkIdea.trim() || null, amount: 0 })
    const { data: newMsg, error: msgErr } = await supabase.from('messages').insert({
      conversation_id: selectedConv.id, sender_id: user.id, content,
      message_type: 'booking_request', booking_request_id: bkReq.id, is_ghost: false,
    }).select().single()
    if (msgErr || !newMsg) {
      const { data: fallback } = await supabase.from('messages').insert({
        conversation_id: selectedConv.id, sender_id: user.id, content, is_ghost: false,
      }).select().single()
      const synthetic = {
        ...(fallback ?? { id: `local-${Date.now()}`, conversation_id: selectedConv.id, sender_id: user.id, content, is_ghost: false, created_at: new Date().toISOString() }),
        message_type: 'booking_request',
        booking_request_id: bkReq.id,
      }
      setMessages(prev => {
        const idx = prev.findIndex((m: any) => m.id === synthetic.id)
        if (idx === -1) return [...prev, synthetic]
        const next = [...prev]; next[idx] = synthetic; return next
      })
    } else {
      setMessages(prev => {
        const idx = prev.findIndex((m: any) => m.id === newMsg.id)
        if (idx === -1) return [...prev, newMsg]
        const next = [...prev]; next[idx] = newMsg; return next
      })
    }
    setBookingRequests(prev => ({ ...prev, [bkReq.id]: bkReq }))
    fetch('/api/notify/booking', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'created', creatorId, fanId: user.id, conversationId: selectedConv.id }),
    }).catch(() => {})
    setSubmittingBk(false)
    setShowBookingPopup(false)
  }

  const handleAccept = async (requestId: string) => {
    if (!user || !selectedConv) return
    const req = bookingRequests[requestId]
    if (!req) return
    const { error } = await supabase.from('booking_requests')
      .update({ status: 'accepted', updated_at: new Date().toISOString() }).eq('id', requestId)
    if (error) return
    setBookingRequests(prev => ({ ...prev, [requestId]: { ...prev[requestId], status: 'accepted' } }))
    await supabase.from('messages').insert({
      conversation_id: selectedConv.id, sender_id: user.id,
      content: JSON.stringify({ amount: req.amount }),
      message_type: 'collab_fee', booking_request_id: requestId, is_ghost: false,
    })
    fetch('/api/notify/booking', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'accepted', fanId: req.booker_id, creatorId: req.creator_id, conversationId: selectedConv.id }),
    }).catch(() => {})
  }

  const handleDecline = async (requestId: string) => {
    if (!user || !selectedConv) return
    const req = bookingRequests[requestId]
    if (!req) return
    const { error } = await supabase.from('booking_requests')
      .update({ status: 'declined', updated_at: new Date().toISOString() }).eq('id', requestId)
    if (error) return
    setBookingRequests(prev => ({ ...prev, [requestId]: { ...prev[requestId], status: 'declined' } }))
    await supabase.from('messages').insert({
      conversation_id: selectedConv.id, sender_id: user.id,
      content: '{}', message_type: 'booking_declined', booking_request_id: requestId, is_ghost: false,
    })
    fetch('/api/notify/booking', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'declined', fanId: req.booker_id, creatorId: req.creator_id, conversationId: selectedConv.id }),
    }).catch(() => {})
  }

  const handleCounter = async (requestId: string) => {
    if (!user || !selectedConv || !counterAmount || parseFloat(counterAmount) <= 0 || submittingCounter) return
    const req = bookingRequests[requestId]
    if (!req) return
    setSubmittingCounter(true)
    const newAmount = parseFloat(counterAmount)
    await supabase.from('booking_offers').insert({
      booking_request_id: requestId, offered_by: user.id, amount: newAmount,
      date: counterDate || null, time: counterTime || null,
      location: req.location, duration: req.duration, notes: req.notes,
    })
    await supabase.from('booking_requests')
      .update({ status: 'countered', amount: newAmount, updated_at: new Date().toISOString() }).eq('id', requestId)
    setBookingRequests(prev => ({ ...prev, [requestId]: { ...prev[requestId], status: 'countered', amount: newAmount } }))
    const content = JSON.stringify({ amount: newAmount, date: counterDate || null, time: counterTime || null })
    await supabase.from('messages').insert({
      conversation_id: selectedConv.id, sender_id: user.id, content,
      message_type: 'booking_counter', booking_request_id: requestId, is_ghost: false,
    })
    const notifyTarget = user.id === req.creator_id ? req.booker_id : null
    const notifyCreator = user.id === req.booker_id ? req.creator_id : null
    fetch('/api/notify/booking', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'countered',
        fanId: notifyTarget ?? req.booker_id,
        creatorId: notifyCreator ?? req.creator_id,
        conversationId: selectedConv.id,
      }),
    }).catch(() => {})
    setSubmittingCounter(false)
    setShowCounterModal(null)
    setCounterAmount(''); setCounterDate(''); setCounterTime('')
  }

  const handlePayBooking = async (requestId: string) => {
    if (!user || payingRequestId) return
    const req = bookingRequests[requestId]
    if (!req) return
    setPayingRequestId(requestId)
    try {
      const { startCheckout } = await import('@/lib/checkout')
      const subtotal = parseFloat(String(req.amount))
      const fee = Math.round(subtotal * PLATFORM_FEE_RATE * 100) / 100
      const total = subtotal + fee
      await startCheckout({
        type: 'booking', referenceId: requestId,
        amountCents: Math.round(total * 100),
        description: `Collab booking — $${subtotal.toFixed(2)}`,
        returnPath: `/messages?conv=${selectedConv.id}`,
        userId: user.id,
      })
    } catch {
      setPayingRequestId(null)
    }
  }

  const selectConversation = (conv: any) => {
    if (ghostMode) endGhostSession()
    setSelectedConv(conv)
    setMessages([])
    setGhostMode(false)
    setMobileView('chat')
    setShowTyping(true)
    setTimeout(() => setShowTyping(false), 2200)
  }

  const backToList = () => {
    if (ghostMode) endGhostSession()
    setMobileView('list')
  }

  if (loading) return <ChatSkeleton />

  if (fetchError) return (
    <div style={{ background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center' }}>
      <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Something went wrong</p>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px', fontFamily: 'Nunito Sans, sans-serif' }}>Check your connection and try again</p>
      <button onClick={() => { setFetchError(false); reloadConvs() }} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontSize: '13px', cursor: 'pointer', marginBottom: '12px', fontFamily: 'Nunito Sans, sans-serif' }}>Retry</button>
      <button onClick={() => router.push('/discover')} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif' }}>← Back to Discover</button>
    </div>
  )

  const GHOST = '#9B6FE8'

  const INBOX_TABS: { key: CreatorInboxTab; label: string }[] = [
    { key: 'booked', label: 'Booked' },
    { key: 'subscribed', label: 'Subscribed' },
    { key: 'general', label: 'General' },
  ]

  // Full-page empty state
  if (!loadingConvs && conversations.length === 0) {
    return (
      <div style={{
        background: 'var(--bg)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <div style={{ textAlign: 'center', padding: '60px 24px' }}>
          <p style={{
            fontFamily: 'Georgia, serif', fontStyle: 'italic',
            fontSize: '20px', color: 'var(--text)', marginBottom: '8px',
          }}>
            No messages yet
          </p>
          <p style={{
            fontSize: '13px', color: 'var(--text-muted)',
            fontFamily: 'Nunito Sans, sans-serif', marginBottom: '24px',
          }}>
            Add creators to your Roster to start chatting
          </p>
          <button
            onClick={() => router.push('/discover')}
            style={{
              background: 'var(--teal)', color: '#fff',
              border: 'none', borderRadius: '10px', padding: '12px 24px',
              fontSize: '13px', fontFamily: 'Nunito Sans, sans-serif',
              fontWeight: 500, cursor: 'pointer',
            }}
          >
            Discover Creators
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="page-root" style={{ minHeight: '100%', background: 'var(--bg)' }}>
      <div style={{ height: 'calc(100dvh - var(--bottom-nav-h))', display: 'flex', flexDirection: 'column' }}>
        <div
          className="msg-grid"
          style={{
            display: 'grid', gridTemplateColumns: '280px 1fr',
            flex: 1, overflow: 'hidden', borderTop: '1px solid var(--border)',
          }}
        >

          {/* ── Sidebar ─────────────────────────────────────────────────────── */}
          <div
            className={mobileView === 'chat' ? 'msg-sidebar msg-sidebar-hidden' : 'msg-sidebar'}
            style={{ borderRight: '1px solid var(--border)', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--bg)' }}
          >
            <div style={{
              padding: '14px 16px', borderBottom: '1px solid var(--border)',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <h3 style={{
                fontSize: '15px', fontWeight: 500, color: 'var(--text)',
                fontFamily: 'Georgia, serif', fontStyle: 'italic', margin: 0,
              }}>
                Messages
              </h3>
            </div>

            {/* Creator inbox tabs */}
            {isCreator && (
              <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
                {INBOX_TABS.map(({ key, label }) => (
                  <button
                    key={key}
                    onClick={() => setInboxTab(key)}
                    style={{
                      flex: 1, padding: '9px 4px', border: 'none', cursor: 'pointer',
                      background: 'transparent',
                      color: inboxTab === key ? 'var(--text)' : 'var(--text-muted)',
                      fontFamily: 'Nunito Sans, sans-serif',
                      fontWeight: inboxTab === key ? 500 : 400,
                      fontSize: '11px', letterSpacing: '0.3px',
                      borderBottom: inboxTab === key ? '2px solid var(--teal)' : '2px solid transparent',
                      transition: 'all 0.15s',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <div style={{ flex: 1, overflowY: 'auto' }}>
              {loadingConvs ? (
                <div style={{ padding: '12px' }}>
                  {[...Array(4)].map((_, i) => (
                    <div key={i} style={{ display: 'flex', gap: '10px', alignItems: 'center', padding: '10px 0' }}>
                      <div className="skeleton" style={{ width: '40px', height: '40px', borderRadius: '50%', flexShrink: 0 }} />
                      <div style={{ flex: 1 }}>
                        <div className="skeleton" style={{ height: '13px', width: '60%', marginBottom: '6px', borderRadius: '4px' }} />
                        <div className="skeleton" style={{ height: '11px', width: '40%', borderRadius: '4px' }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filteredConversations.length === 0 ? (
                <div style={{ padding: '32px 16px', textAlign: 'center' }}>
                  <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', margin: '0 0 4px' }}>
                    {isCreator && inboxTab !== 'general' ? `No ${inboxTab} conversations` : 'No conversations yet'}
                  </p>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', margin: 0 }}>
                    {isCreator ? 'Conversations appear here once fans message you' : 'Message a creator from their profile'}
                  </p>
                </div>
              ) : (
                filteredConversations.map(conv => {
                  const other = conv.otherProfile
                  const isActive = selectedConv?.id === conv.id
                  const isBooked = isCreator && bookerIds.has(other?.id)
                  const isSub = isCreator && subscriberIds.has(other?.id)
                  const fanTier = isCreator ? getTier((other as any)?.lifetime_spend ?? 0) : 'Member'
                  return (
                    <div
                      key={conv.id}
                      onClick={() => selectConversation(conv)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '11px',
                        padding: '14px', cursor: 'pointer',
                        borderBottom: '1px solid var(--border)',
                        background: isActive ? 'rgba(13,148,136,0.07)' : 'transparent',
                        borderLeft: isActive ? '3px solid var(--teal)' : '3px solid transparent',
                        transition: 'background .1s',
                      }}
                    >
                      <div style={{
                        width: '40px', height: '40px', borderRadius: '50%', flexShrink: 0,
                        background: 'var(--card)', border: '1px solid var(--border)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '16px', fontWeight: 300,
                        color: 'var(--text-muted)',
                      }}>
                        {other?.display_name?.[0]?.toUpperCase() ?? '?'}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{
                            fontSize: '14px', fontWeight: 400, color: 'var(--text)',
                            fontFamily: 'Georgia, serif', fontStyle: 'italic',
                          }}>
                            {other?.display_name ?? 'Unknown'}
                          </span>
                          {isBooked && (
                            <span style={{ fontSize: '9px', padding: '1px 5px', borderRadius: '4px', background: 'rgba(34,197,94,0.1)', color: 'var(--green)', fontFamily: 'Nunito Sans, sans-serif' }}>
                              BOOKED
                            </span>
                          )}
                          {isSub && !isBooked && (
                            <span style={{ fontSize: '9px', padding: '1px 5px', borderRadius: '4px', background: 'rgba(155,111,232,0.1)', color: '#9B6FE8', fontFamily: 'Nunito Sans, sans-serif' }}>
                              SUB
                            </span>
                          )}
                          {fanTier !== 'Member' && (
                            <span style={{
                              fontSize: '9px', fontWeight: 500,
                              padding: '2px 7px', borderRadius: '99px',
                              background: getTierColor(fanTier),
                              color: getTierTextColor(fanTier),
                              letterSpacing: '0.06em',
                              fontFamily: 'Nunito Sans, sans-serif',
                            }}>
                              {fanTier.toUpperCase()}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', fontFamily: 'Nunito Sans, sans-serif' }}>
                          Tap to open
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>

          {/* ── Chat pane ───────────────────────────────────────────────────── */}
          <div
            className={mobileView === 'list' ? 'msg-chat msg-chat-hidden' : 'msg-chat'}
            style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', background: 'var(--bg)' }}
          >
            {!selectedConv ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>
                  Select a conversation
                </p>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', fontFamily: 'Nunito Sans, sans-serif' }}>
                  or message a creator from their profile
                </p>
              </div>
            ) : (
              <>
                {/* Chat header */}
                <div
                  onClick={() => router.push(`/profile/${selectedConv.otherProfile?.id}`)}
                  style={{
                    padding: '12px 16px 10px', borderBottom: '1px solid var(--border)',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0, background: 'var(--card)', cursor: 'pointer', position: 'relative',
                  }}
                >
                  {/* Back button */}
                  <button
                    className="msg-back-btn"
                    onClick={e => { e.stopPropagation(); backToList() }}
                    style={{
                      position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)',
                      background: 'none', border: 'none', cursor: 'pointer',
                      color: 'var(--text-muted)', fontSize: '20px', lineHeight: 1, padding: 0,
                    }}
                  >
                    ←
                  </button>

                  {/* Right actions: Book + Ghost */}
                  <div
                    onClick={e => e.stopPropagation()}
                    style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)', display: 'flex', alignItems: 'center', gap: '6px' }}
                  >
                    {/* Book button — bookers only, in a creator thread, not in ghost mode */}
                    {!isCreator && !ghostMode && creatorListing !== undefined && (
                      selectedConv.otherProfile?.user_type === 'creator' || selectedConv.otherProfile?.user_type === 'verified_creator'
                    ) && (
                      <button
                        onClick={openBookingPopup}
                        style={{ padding: '5px 10px', borderRadius: '8px', cursor: 'pointer', border: '1px solid rgba(155,111,232,0.3)', background: 'rgba(155,111,232,0.08)', color: '#9B6FE8', fontSize: '11px', fontWeight: 500, fontFamily: 'Nunito Sans, sans-serif' }}
                      >
                        Book
                      </button>
                    )}
                    {/* Ghost button */}
                    {!ghostMode ? (
                      <button
                        onClick={startGhostSession}
                        style={{
                          padding: '5px 10px', borderRadius: '8px', cursor: 'pointer',
                          border: '1px solid rgba(155,111,232,0.25)', background: 'rgba(155,111,232,0.06)',
                          color: 'rgba(155,111,232,0.8)', fontSize: '11px', fontWeight: 500,
                          fontFamily: 'Nunito Sans, sans-serif',
                        }}
                      >
                        👻
                      </button>
                    ) : (
                      <button
                        onClick={endGhostSession}
                        style={{
                          padding: '5px 10px', borderRadius: '8px', cursor: 'pointer',
                          border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.06)',
                          color: 'var(--red)', fontSize: '11px', fontWeight: 500,
                          fontFamily: 'Nunito Sans, sans-serif',
                        }}
                      >
                        End
                      </button>
                    )}
                  </div>

                  {/* Avatar */}
                  <div style={{
                    width: '40px', height: '40px', borderRadius: '50%', flexShrink: 0,
                    background: selectedConv.otherProfile?.avatar_url ? 'transparent' : 'var(--teal)',
                    border: ghostMode ? '2px solid rgba(155,111,232,0.4)' : 'none',
                    overflow: 'hidden',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    {selectedConv.otherProfile?.avatar_url ? (
                      <img
                        src={selectedConv.otherProfile.avatar_url}
                        alt=""
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <span style={{
                        fontFamily: 'Nunito Sans, sans-serif', fontSize: '16px',
                        fontWeight: 500, color: '#fff',
                      }}>
                        {selectedConv.otherProfile?.display_name?.[0]?.toUpperCase() ?? '?'}
                      </span>
                    )}
                  </div>

                  {/* Name */}
                  <div style={{
                    fontFamily: 'Nunito Sans, sans-serif', fontSize: '13px',
                    fontWeight: 500, color: 'var(--text)', marginTop: '4px',
                  }}>
                    {selectedConv.otherProfile?.display_name ?? 'Unknown'}
                  </div>

                  {ghostMode && (
                    <div style={{ fontSize: '10px', color: GHOST, fontFamily: 'Nunito Sans, sans-serif', letterSpacing: '0.5px', marginTop: '2px' }}>
                      GHOST SESSION ACTIVE
                    </div>
                  )}
                  <div style={{ fontSize: '8px', color: 'rgba(155,111,232,0.4)', fontFamily: 'monospace', marginTop: '1px' }}>v11</div>
                </div>

                {/* Ghost banner */}
                {ghostMode && (
                  <div style={{
                    background: 'rgba(155,111,232,0.07)', borderBottom: '1px solid rgba(155,111,232,0.15)',
                    padding: '8px 18px', fontSize: '11px', color: GHOST,
                    display: 'flex', alignItems: 'center', gap: '6px',
                    fontFamily: 'Nunito Sans, sans-serif', flexShrink: 0,
                  }}>
                    👻 Messages are not saved. Both sides clear when session ends.
                  </div>
                )}

                {/* Messages */}
                <div style={{ flex: 1, overflowY: 'auto', padding: '18px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {messages.length === 0 && (
                    <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', padding: '30px', fontFamily: 'Nunito Sans, sans-serif' }}>
                      {ghostMode ? '👻 Ghost session active. Messages vanish when ended.' : 'Say hello.'}
                    </div>
                  )}
                  {showTyping && (
                    <div style={{
                      alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: '5px',
                      padding: '10px 14px', background: 'var(--card)',
                      borderRadius: '14px 14px 14px 3px', border: '1px solid var(--border)',
                    }}>
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                    </div>
                  )}
                  {messages.map((msg, i) => {
                    // ── DIAGNOSTIC v2: raw check, no isBookingContent ────────
                    const _c = msg.content
                    const _hasDate = _c != null && (
                      (typeof _c === 'string' && (_c.includes('"date"') || _c.includes("'date'"))) ||
                      (typeof _c === 'object' && 'date' in (_c as object))
                    )
                    if (_hasDate) {
                      return (
                        <div key={msg.id} style={{ margin: '8px 0', padding: '10px 14px', background: 'rgba(155,111,232,0.15)', borderRadius: '12px', border: '1px solid rgba(155,111,232,0.4)', fontFamily: 'Nunito Sans, sans-serif', fontSize: '11px', color: '#9B6FE8' }}>
                          <div style={{ fontWeight: 700, marginBottom: '4px' }}>📋 BOOKING MSG (raw check)</div>
                          <div>mt: {String(msg.message_type ?? 'undefined')} | content type: {typeof msg.content}</div>
                          <div>br_id: {String(msg.booking_request_id ?? 'null')}</div>
                          <div>ibc: {String(isBookingContent(msg.content))}</div>
                          <div style={{ wordBreak: 'break-all', opacity: 0.7, marginTop: '2px' }}>{typeof msg.content === 'string' ? msg.content.slice(0, 80) : JSON.stringify(msg.content).slice(0, 80)}</div>
                        </div>
                      )
                    }
                    // ── Booking card types ──────────────────────────────────
                    const mt = msg.message_type
                    if ((mt && mt !== 'text') || msg.booking_request_id || isBookingContent(msg.content)) {
                      const req = msg.booking_request_id ? bookingRequests[msg.booking_request_id] : null
                      const sibIds = msg.booking_request_id
                        ? messages.filter((m: any) => m.booking_request_id === msg.booking_request_id).map((m: any) => m.id)
                        : []
                      return (
                        <div key={msg.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', marginTop: '10px', marginBottom: '4px' }}>
                          {(!mt || mt === 'booking_request' || mt === 'booking_counter' || (msg.booking_request_id && mt !== 'collab_fee' && mt !== 'booking_declined' && mt !== 'booking_confirmed') || (mt === 'text' && isBookingContent(msg.content))) && (
                            <BookingCard
                              msg={msg} req={req} siblingIds={sibIds} userId={user?.id ?? ''}
                              onAccept={() => handleAccept(msg.booking_request_id)}
                              onDecline={() => handleDecline(msg.booking_request_id)}
                              onCounter={() => { setShowCounterModal(msg.booking_request_id); setCounterAmount('') }}
                            />
                          )}
                          {mt === 'collab_fee' && (
                            <CollabFeeCard
                              msg={msg} req={req} userId={user?.id ?? ''}
                              paying={payingRequestId === msg.booking_request_id}
                              onPay={() => handlePayBooking(msg.booking_request_id)}
                            />
                          )}
                          {mt === 'booking_declined' && <DeclinedCard />}
                          {mt === 'booking_confirmed' && <ConfirmedCard req={req} />}
                          {msg.created_at && (
                            <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', marginTop: '3px', textAlign: 'center' }}>
                              {formatMsgTime(msg.created_at)}
                            </span>
                          )}
                        </div>
                      )
                    }
                    // ── Regular text bubble ─────────────────────────────────
                    // Last resort: booking JSON should never render as plain text
                    if (isBookingContent(msg.content)) {
                      const _req = msg.booking_request_id ? bookingRequests[msg.booking_request_id] : null
                      const _sib = msg.booking_request_id
                        ? messages.filter((m: any) => m.booking_request_id === msg.booking_request_id).map((m: any) => m.id)
                        : []
                      return (
                        <div key={msg.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', marginTop: '10px', marginBottom: '4px' }}>
                          <BookingCard msg={{ ...msg, message_type: msg.message_type || 'booking_request' }} req={_req} siblingIds={_sib} userId={user?.id ?? ''}
                            onAccept={() => handleAccept(msg.booking_request_id)}
                            onDecline={() => handleDecline(msg.booking_request_id)}
                            onCounter={() => { setShowCounterModal(msg.booking_request_id); setCounterAmount('') }}
                          />
                          {msg.created_at && <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', marginTop: '3px', textAlign: 'center' }}>{formatMsgTime(msg.created_at)}</span>}
                        </div>
                      )
                    }
                    const isMine = msg.sender_id === user?.id
                    const prevMsg = messages[i - 1]
                    const differentSender = i > 0 && (prevMsg?.sender_id !== msg.sender_id || (prevMsg?.message_type && prevMsg.message_type !== 'text'))
                    return (
                      <div
                        key={msg.id}
                        style={{
                          display: 'flex', flexDirection: 'column',
                          alignItems: isMine ? 'flex-end' : 'flex-start',
                          marginTop: differentSender ? '8px' : '0',
                        }}
                      >
                        <div style={{
                          maxWidth: '75%', padding: '10px 14px',
                          fontSize: '14px', lineHeight: 1.55,
                          background: msg.failed
                            ? 'rgba(239,68,68,0.08)'
                            : isMine
                              ? (ghostMode ? 'rgba(155,111,232,0.6)' : 'var(--teal)')
                              : (ghostMode ? 'rgba(155,111,232,0.12)' : 'var(--card)'),
                          color: msg.failed ? '#ef4444' : (isMine ? '#fff' : 'var(--text)'),
                          borderRadius: isMine ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                          border: msg.failed ? '1px solid rgba(239,68,68,0.2)' : (!isMine && !ghostMode ? '1px solid var(--border)' : 'none'),
                          fontFamily: 'Nunito Sans, sans-serif',
                        }}>
                          {msg.content}
                        </div>
                        {msg.failed ? (
                          <button
                            onClick={() => retryMessage(msg)}
                            style={{
                              marginTop: '3px', background: 'none', border: 'none',
                              color: '#ef4444', fontSize: '10px', cursor: 'pointer',
                              fontFamily: 'Nunito Sans, sans-serif', padding: 0,
                            }}
                          >
                            Failed · Tap to retry
                          </button>
                        ) : msg.created_at ? (
                          <span style={{
                            fontSize: '10px', color: 'var(--text-muted)',
                            fontFamily: 'Nunito Sans, sans-serif', marginTop: '3px',
                          }}>
                            {formatMsgTime(msg.created_at)}
                          </span>
                        ) : null}
                      </div>
                    )
                  })}
                  {/* ── DBG v11: in-flow panel, always at bottom of messages ── */}
                  <div style={{ background: '#0a001a', borderRadius: '10px', padding: '8px 12px', fontFamily: 'monospace', fontSize: '9px', color: '#00ff88', border: '1px solid rgba(0,255,136,0.35)', marginTop: '8px', flexShrink: 0 }}>
                    <div style={{ color: '#ff0', marginBottom: '3px', fontWeight: 'bold' }}>▶ DBG v11 | {messages.length} msgs</div>
                    {messages.length === 0 && <div>no messages in state</div>}
                    {messages.slice(0, 6).map((m, i) => {
                      const c = m.content
                      const hasDate = c != null && ((typeof c === 'string' && c.includes('"date"')) || (typeof c === 'object' && c !== null && 'date' in (c as object)))
                      const prev = c == null ? 'NULL' : (typeof c === 'string' ? c.slice(0, 28) : (typeof c === 'object' ? '{OBJ:' + JSON.stringify(c).slice(0, 18) + '}' : String(c).slice(0, 28)))
                      return (
                        <div key={i} style={{ color: hasDate ? '#ffa500' : '#00ff88', lineHeight: 1.6 }}>
                          [{i}] t:{typeof c}|mt:{m.message_type ?? '?'}|dt:{String(hasDate)}|&quot;{prev}&quot;
                        </div>
                      )
                    })}
                  </div>
                  <div ref={messagesEndRef} />
                </div>

                {/* Input */}
                <div style={{
                  padding: '10px 14px',
                  paddingBottom: 'calc(10px + env(safe-area-inset-bottom))',
                  borderTop: '1px solid var(--border)',
                  background: 'var(--bg)', flexShrink: 0,
                  display: 'flex', alignItems: 'center',
                }}>
                  <div style={{
                    flex: 1, display: 'flex', alignItems: 'center',
                    background: 'var(--card)',
                    border: `1px solid ${ghostMode ? 'rgba(155,111,232,0.3)' : 'var(--border)'}`,
                    borderRadius: '99px',
                    padding: '2px 2px 2px 16px',
                  }}>
                    <input
                      type="text"
                      value={newMessage}
                      onChange={e => setNewMessage(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && sendMessage()}
                      placeholder={ghostMode ? '👻 Not saved…' : 'Message…'}
                      style={{
                        flex: 1, background: 'none', border: 'none', outline: 'none',
                        color: 'var(--text)', fontSize: '14px', padding: '8px 0',
                        fontFamily: 'Nunito Sans, sans-serif',
                      }}
                    />
                    <button
                      onClick={sendMessage}
                      style={{
                        width: '36px', height: '36px', borderRadius: '50%', border: 'none',
                        background: ghostMode ? GHOST : 'var(--teal)',
                        color: '#fff', cursor: 'pointer', flexShrink: 0,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        transition: 'background .2s',
                      }}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="12" y1="19" x2="12" y2="5"/>
                        <polyline points="5 12 12 5 19 12"/>
                      </svg>
                    </button>
                  </div>
                </div>

                {/* ── Booking popup modal ───────────────────────────────── */}
                {showBookingPopup && (
                  <div style={{ position: 'fixed', inset: 0, zIndex: 200, display: 'flex', alignItems: 'flex-end', background: 'rgba(0,0,0,0.5)', paddingBottom: 'var(--bottom-nav-h)' }} onClick={() => setShowBookingPopup(false)}>
                    <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: '520px', margin: '0 auto', background: 'var(--bg)', borderRadius: '20px 20px 0 0', padding: '20px 20px 24px', maxHeight: 'calc(var(--vh, 1dvh) * 100 - var(--bottom-nav-h))', overflowY: 'auto' }}>
                      <div style={{ width: '36px', height: '4px', borderRadius: '2px', background: 'var(--border)', margin: '0 auto 18px' }} />
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '22px' }}>
                        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)' }}>Book a Collab</span>
                        <button onClick={() => setShowBookingPopup(false)} style={{ background: 'none', border: 'none', fontSize: '22px', color: 'var(--text-muted)', cursor: 'pointer', lineHeight: 1 }}>×</button>
                      </div>

                      {/* Date */}
                      <div style={{ marginBottom: '14px' }}>
                        <p style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 6px' }}>Date</p>
                        <DateField value={bkDate} onChange={setBkDate} />
                      </div>

                      {/* From / To times */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
                        <div>
                          <p style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 6px' }}>Collab from</p>
                          <input type="time" value={bkFromTime} onChange={e => setBkFromTime(e.target.value)} style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Nunito Sans, sans-serif', boxSizing: 'border-box' }} />
                        </div>
                        <div>
                          <p style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 6px' }}>To</p>
                          <input type="time" value={bkToTime} onChange={e => setBkToTime(e.target.value)} style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Nunito Sans, sans-serif', boxSizing: 'border-box' }} />
                        </div>
                      </div>

                      {/* Collab idea */}
                      <div style={{ marginBottom: '22px' }}>
                        <p style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 6px' }}>Collab idea</p>
                        <textarea value={bkIdea} onChange={e => setBkIdea(e.target.value.slice(0, 300))} placeholder="Describe your idea…" rows={3} style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Nunito Sans, sans-serif', outline: 'none', resize: 'none', boxSizing: 'border-box' }} />
                      </div>

                      <button
                        onClick={sendBookingRequest}
                        disabled={submittingBk || !bkDate || !bkFromTime}
                        style={{ width: '100%', padding: '14px', borderRadius: '12px', border: 'none', background: bkDate && bkFromTime ? '#9B6FE8' : 'var(--border)', color: bkDate && bkFromTime ? '#fff' : 'var(--text-muted)', fontSize: '15px', fontWeight: 600, cursor: (submittingBk || !bkDate || !bkFromTime) ? 'not-allowed' : 'pointer', fontFamily: 'Nunito Sans, sans-serif', letterSpacing: '0.3px', opacity: submittingBk ? 0.6 : 1 }}
                      >
                        {submittingBk ? 'Sending…' : 'Send'}
                      </button>
                    </div>
                  </div>
                )}

                {/* ── Counter offer modal ───────────────────────────────── */}
                {showCounterModal && (
                  <div style={{ position: 'fixed', inset: 0, zIndex: 200, display: 'flex', alignItems: 'flex-end', background: 'rgba(0,0,0,0.5)' }} onClick={() => setShowCounterModal(null)}>
                    <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: '520px', margin: '0 auto', background: 'var(--bg)', borderRadius: '20px 20px 0 0', padding: '24px 20px calc(24px + env(safe-area-inset-bottom))' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)' }}>Reply with Offer</span>
                        <button onClick={() => setShowCounterModal(null)} style={{ background: 'none', border: 'none', fontSize: '22px', color: 'var(--text-muted)', cursor: 'pointer', lineHeight: 1 }}>×</button>
                      </div>
                      <div style={{ marginBottom: '14px' }}>
                        <p style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 8px' }}>Your offer</p>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'var(--card)', border: '1px solid var(--teal)', borderRadius: '10px', padding: '12px 14px' }}>
                          <span style={{ fontSize: '18px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', flexShrink: 0 }}>$</span>
                          <input type="number" min="1" inputMode="numeric" value={counterAmount} onChange={e => setCounterAmount(e.target.value)} placeholder="0" autoFocus style={{ flex: 1, border: 'none', background: 'none', outline: 'none', fontSize: '18px', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif' }} />
                        </div>
                      </div>
                      {[
                        { label: 'Preferred date', value: counterDate, setter: setCounterDate, type: 'date' },
                        { label: 'Preferred time', value: counterTime, setter: setCounterTime, type: 'time' },
                      ].map(({ label, value, setter, type }) => (
                        <div key={label} style={{ marginBottom: '12px' }}>
                          <p style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 6px' }}>{label}</p>
                          <input type={type} value={value} onChange={e => setter(e.target.value)} style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Nunito Sans, sans-serif', outline: 'none', boxSizing: 'border-box' }} />
                        </div>
                      ))}
                      <button
                        onClick={() => handleCounter(showCounterModal)}
                        disabled={submittingCounter || !(parseFloat(counterAmount) > 0)}
                        style={{ width: '100%', padding: '14px', borderRadius: '12px', border: 'none', background: '#9B6FE8', color: '#fff', fontSize: '15px', fontWeight: 500, cursor: submittingCounter ? 'not-allowed' : 'pointer', fontFamily: 'Nunito Sans, sans-serif', marginTop: '8px', opacity: submittingCounter ? 0.6 : 1 }}
                      >
                        {submittingCounter ? 'Sending…' : 'Send Offer'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

        </div>
      </div>
    </div>
  )
}

export default function MessagesPageWrapper() {
  return (
    <Suspense>
      <MessagesPage />
    </Suspense>
  )
}
