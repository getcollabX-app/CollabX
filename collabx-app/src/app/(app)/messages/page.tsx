'use client'

import { useEffect, useState, useRef, useCallback, Suspense, useMemo } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase, getClientGeneration, consumeThawReplay } from '@/lib/supabase'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { returnTimer } from '@/lib/returnTimer' // TEMP TIMING
import { getTier, getTierColor, getTierTextColor } from '@/lib/tiers'

type CreatorInboxTab = 'booked' | 'subscribed' | 'general'

function formatMsgTime(iso: string): string {
  const d = new Date(iso)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

function MessagesPage() {
  const { user, profile, loading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()

  const [conversations, setConversations] = useState<any[]>(() => {
    try {
      const p = JSON.parse(localStorage.getItem('cx_messages_cache') ?? 'null')
      if (Array.isArray(p?.conversations) && p.conversations.length > 0) return p.conversations
    } catch {}
    return []
  })
  const [selectedConv, setSelectedConv] = useState<any>(null)
  const [messages, setMessages] = useState<any[]>([])
  const [newMessage, setNewMessage] = useState('')
  const [ghostMode, setGhostMode] = useState(false)
  const [ghostChannel, setGhostChannel] = useState<RealtimeChannel | null>(null)
  const [loadingConvs, setLoadingConvs] = useState(() => {
    try {
      const p = JSON.parse(localStorage.getItem('cx_messages_cache') ?? 'null')
      return !(Array.isArray(p?.conversations) && p.conversations.length > 0)
    } catch { return true }
  })
  const [fetchError, setFetchError] = useState(false)
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list')
  const [showTyping, setShowTyping] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const [bookerIds, setBookerIds] = useState<Set<string>>(new Set())
  const [subscriberIds, setSubscriberIds] = useState<Set<string>>(new Set())
  const [inboxTab, setInboxTab] = useState<CreatorInboxTab>('general')

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'
  const channelStateRef = useRef<string>('initial') // TEMP TIMING
  const messagesLastFetchRef = useRef(Date.now())
  const fetchConvsCbRef = useRef<() => void>(() => {})

  useEffect(() => { returnTimer.mark('nav-mount', { page: 'messages' }) }, []) // TEMP TIMING

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    const handlePopState = () => { if (!document.referrer) router.replace('/discover') }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [router])

  useEffect(() => {
    if (user) fetchConversations()
  }, [user])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (!selectedConv || ghostMode) return
    fetchMessages(selectedConv.id)

    function subscribe() {
      return supabase
        .channel(`messages:${selectedConv.id}`)
        .on('postgres_changes', {
          event: 'INSERT', schema: 'public', table: 'messages',
          filter: `conversation_id=eq.${selectedConv.id}`,
        }, payload => {
          setMessages(prev => {
            if (prev.some(m => m.id === payload.new.id)) return prev
            return [...prev, payload.new]
          })
        })
        .subscribe()
    }

    let ch = subscribe(), chGen = getClientGeneration()
    const onReconnect = () => {
      channelStateRef.current = chGen !== getClientGeneration() ? 'discarded' : 'reused' // TEMP TIMING
      if (chGen === getClientGeneration()) supabase.removeChannel(ch)
      ch = subscribe(); chGen = getClientGeneration()
    }
    window.addEventListener('cx-realtime-reconnected', onReconnect)

    return () => {
      window.removeEventListener('cx-realtime-reconnected', onReconnect)
      if (chGen === getClientGeneration()) supabase.removeChannel(ch)
    }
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
        .from('profiles').select('id, display_name, user_type, avatar_url, lifetime_spend').eq('id', creatorId).single()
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
        .from('profiles').select('id, display_name, user_type, avatar_url, lifetime_spend').eq('id', creatorId).single()
      const enriched = { ...newConv, otherProfile }
      setConversations(prev => [enriched, ...prev])
      openConversation(enriched)
    }
  }

  const fetchConversations = async () => {
    if (!user) return
    messagesLastFetchRef.current = Date.now()
    returnTimer.mark('nav-refetch-start', { page: 'messages', gen: getClientGeneration() }) // TEMP TIMING
    const { data: convData, error: convErr } = await supabase
      .from('conversations')
      .select('*')
      .or(`participant_1.eq.${user.id},participant_2.eq.${user.id}`)
      .order('created_at', { ascending: false })

    if (convErr) { setFetchError(true); setLoadingConvs(false); return }
    if (!convData) { setLoadingConvs(false); return }

    const enriched = await Promise.all(convData.map(async (conv) => {
      const otherId = conv.participant_1 === user.id ? conv.participant_2 : conv.participant_1
      const { data: p } = await supabase
        .from('profiles').select('id, display_name, user_type, avatar_url, lifetime_spend').eq('id', otherId).single()
      return { ...conv, otherProfile: p }
    }))

    setConversations(enriched)
    setLoadingConvs(false)
    try { localStorage.setItem('cx_messages_cache', JSON.stringify({ conversations: enriched, savedAt: Date.now() })) } catch {}
    returnTimer.mark('nav-refetch-done', { page: 'messages', gen: getClientGeneration(), channelState: channelStateRef.current }) // TEMP TIMING

    // ?conv=id — open specific conversation
    const convId = searchParams.get('conv')
    if (convId) {
      const match = enriched.find(c => c.id === convId)
      if (match) { openConversation(match); return }
    }

    // ?creator=profileId — find or create conversation with that creator
    const creatorId = searchParams.get('creator')
    if (creatorId) {
      await findOrCreateConversation(creatorId, enriched)
      return
    }

    if (profile?.user_type === 'creator' || profile?.user_type === 'verified_creator') {
      const [{ data: bookings }, { data: rosterRows }] = await Promise.all([
        supabase.from('bookings').select('booker_id').eq('creator_id', user.id).neq('status', 'cancelled'),
        supabase.from('roster').select('fan_id').eq('creator_id', user.id).eq('status', 'subscribed'),
      ])
      setBookerIds(new Set(bookings?.map((b: any) => b.booker_id) ?? []))
      setSubscriberIds(new Set(rosterRows?.map((r: any) => r.fan_id) ?? []))
    }
  }

  fetchConvsCbRef.current = fetchConversations

  // ── Visibility-return refetch: thaw-aware ─────────────────────────────────
  useEffect(() => {
    const fallbackTimer = { current: null as ReturnType<typeof setTimeout> | null }
    const fetchTriggered = { current: false }
    const runFetch = () => {
      messagesLastFetchRef.current = Date.now()
      fetchConvsCbRef.current()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
        return
      }
      fetchTriggered.current = false
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
      fallbackTimer.current = setTimeout(() => {
        if (!fetchTriggered.current && Date.now() - messagesLastFetchRef.current > 60000) {
          fetchTriggered.current = true
          runFetch()
        }
      }, 4000)
    }
    const onSessionRecovered = () => {
      if (fetchTriggered.current) return
      if (!consumeThawReplay() && Date.now() - messagesLastFetchRef.current < 60000) return
      fetchTriggered.current = true
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
      runFetch()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('cx-session-recovered', onSessionRecovered)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('cx-session-recovered', onSessionRecovered)
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
    }
  }, [])

  const fetchMessages = async (convId: string) => {
    const { data } = await supabase
      .from('messages').select('*').eq('conversation_id', convId).order('created_at', { ascending: true })
    if (data) setMessages(data)
  }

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

    const ch = supabase.channel(`ghost:${selectedConv.id}`, {
      config: { broadcast: { self: false } },
    })
    ch.on('broadcast', { event: 'ghost_message' }, ({ payload }) => {
      setMessages(prev => [...prev, {
        id: payload.id, sender_id: payload.sender_id,
        content: payload.content, is_ghost: true, created_at: payload.created_at,
      }])
    })
    ch.on('broadcast', { event: 'ghost_end' }, () => {
      setMessages([]); setGhostMode(false); setGhostChannel(null); ch.unsubscribe()
    })
    ch.subscribe()
    setGhostChannel(ch)
  }, [selectedConv, user])

  const endGhostSession = useCallback(async () => {
    if (!ghostChannel) return
    await ghostChannel.send({ type: 'broadcast', event: 'ghost_end', payload: {} })
    ghostChannel.unsubscribe()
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

    const { data, error: sendErr } = await supabase.from('messages').insert({
      conversation_id: selectedConv.id, sender_id: user.id, content, is_ghost: false,
    }).select().single()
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

  if (loading) return <AuthLoadingScreen />

  if (fetchError) return (
    <div style={{ background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center' }}>
      <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Something went wrong</p>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif' }}>Check your connection and try again</p>
      <button onClick={() => { setFetchError(false); fetchConversations() }} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontSize: '13px', cursor: 'pointer', marginBottom: '12px', fontFamily: 'Space Grotesk, sans-serif' }}>Retry</button>
      <button onClick={() => router.push('/discover')} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>← Back to Discover</button>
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
            fontFamily: 'Space Grotesk, sans-serif', marginBottom: '24px',
          }}>
            Add creators to your Roster to start chatting
          </p>
          <button
            onClick={() => router.push('/discover')}
            style={{
              background: 'var(--teal)', color: '#fff',
              border: 'none', borderRadius: '10px', padding: '12px 24px',
              fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif',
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
                      fontFamily: 'Space Grotesk, sans-serif',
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
                  <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 4px' }}>
                    {isCreator && inboxTab !== 'general' ? `No ${inboxTab} conversations` : 'No conversations yet'}
                  </p>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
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
                            <span style={{ fontSize: '9px', padding: '1px 5px', borderRadius: '4px', background: 'rgba(34,197,94,0.1)', color: 'var(--green)', fontFamily: 'Space Grotesk, sans-serif' }}>
                              BOOKED
                            </span>
                          )}
                          {isSub && !isBooked && (
                            <span style={{ fontSize: '9px', padding: '1px 5px', borderRadius: '4px', background: 'rgba(155,111,232,0.1)', color: '#9B6FE8', fontFamily: 'Space Grotesk, sans-serif' }}>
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
                              fontFamily: 'Space Grotesk, sans-serif',
                            }}>
                              {fanTier.toUpperCase()}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', fontFamily: 'Space Grotesk, sans-serif' }}>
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
                <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                  Select a conversation
                </p>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', fontFamily: 'Space Grotesk, sans-serif' }}>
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

                  {/* Ghost button */}
                  <div
                    onClick={e => e.stopPropagation()}
                    style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)' }}
                  >
                    {!ghostMode ? (
                      <button
                        onClick={startGhostSession}
                        style={{
                          padding: '5px 10px', borderRadius: '8px', cursor: 'pointer',
                          border: '1px solid rgba(155,111,232,0.25)', background: 'rgba(155,111,232,0.06)',
                          color: 'rgba(155,111,232,0.8)', fontSize: '11px', fontWeight: 500,
                          fontFamily: 'Space Grotesk, sans-serif',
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
                          fontFamily: 'Space Grotesk, sans-serif',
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
                        fontFamily: 'Space Grotesk, sans-serif', fontSize: '16px',
                        fontWeight: 500, color: '#fff',
                      }}>
                        {selectedConv.otherProfile?.display_name?.[0]?.toUpperCase() ?? '?'}
                      </span>
                    )}
                  </div>

                  {/* Name */}
                  <div style={{
                    fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px',
                    fontWeight: 500, color: 'var(--text)', marginTop: '4px',
                  }}>
                    {selectedConv.otherProfile?.display_name ?? 'Unknown'}
                  </div>

                  {ghostMode && (
                    <div style={{ fontSize: '10px', color: GHOST, fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '0.5px', marginTop: '2px' }}>
                      GHOST SESSION ACTIVE
                    </div>
                  )}
                </div>

                {/* Ghost banner */}
                {ghostMode && (
                  <div style={{
                    background: 'rgba(155,111,232,0.07)', borderBottom: '1px solid rgba(155,111,232,0.15)',
                    padding: '8px 18px', fontSize: '11px', color: GHOST,
                    display: 'flex', alignItems: 'center', gap: '6px',
                    fontFamily: 'Space Grotesk, sans-serif', flexShrink: 0,
                  }}>
                    👻 Messages are not saved. Both sides clear when session ends.
                  </div>
                )}

                {/* Messages */}
                <div style={{ flex: 1, overflowY: 'auto', padding: '18px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {messages.length === 0 && (
                    <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', padding: '30px', fontFamily: 'Space Grotesk, sans-serif' }}>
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
                    const isMine = msg.sender_id === user?.id
                    const prevMsg = messages[i - 1]
                    const differentSender = i > 0 && prevMsg?.sender_id !== msg.sender_id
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
                          fontFamily: 'Space Grotesk, sans-serif',
                        }}>
                          {msg.content}
                        </div>
                        {msg.failed ? (
                          <button
                            onClick={() => retryMessage(msg)}
                            style={{
                              marginTop: '3px', background: 'none', border: 'none',
                              color: '#ef4444', fontSize: '10px', cursor: 'pointer',
                              fontFamily: 'Space Grotesk, sans-serif', padding: 0,
                            }}
                          >
                            Failed · Tap to retry
                          </button>
                        ) : msg.created_at ? (
                          <span style={{
                            fontSize: '10px', color: 'var(--text-muted)',
                            fontFamily: 'Space Grotesk, sans-serif', marginTop: '3px',
                          }}>
                            {formatMsgTime(msg.created_at)}
                          </span>
                        ) : null}
                      </div>
                    )
                  })}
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
                        fontFamily: 'Space Grotesk, sans-serif',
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
