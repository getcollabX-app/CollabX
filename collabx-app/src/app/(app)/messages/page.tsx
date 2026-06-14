'use client'

import { useEffect, useState, useRef, useCallback, Suspense, useMemo } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import type { RealtimeChannel } from '@supabase/supabase-js'

type CreatorInboxTab = 'booked' | 'subscribed' | 'general'

function MessagesPage() {
  const { user, profile, loading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()

  const [conversations, setConversations] = useState<any[]>([])
  const [selectedConv, setSelectedConv] = useState<any>(null)
  const [messages, setMessages] = useState<any[]>([])
  const [newMessage, setNewMessage] = useState('')
  const [ghostMode, setGhostMode] = useState(false)
  const [ghostChannel, setGhostChannel] = useState<RealtimeChannel | null>(null)
  const [loadingConvs, setLoadingConvs] = useState(true)
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list')
  const [showTyping, setShowTyping] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // Creator inbox classification
  const [bookerIds, setBookerIds] = useState<Set<string>>(new Set())
  const [subscriberIds, setSubscriberIds] = useState<Set<string>>(new Set())
  const [inboxTab, setInboxTab] = useState<CreatorInboxTab>('general')

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (user) fetchConversations()
  }, [user])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (!selectedConv || ghostMode) return
    fetchMessages(selectedConv.id)

    const channel = supabase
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

    return () => { supabase.removeChannel(channel) }
  }, [selectedConv, ghostMode])

  const fetchConversations = async () => {
    if (!user) return
    const { data: convData } = await supabase
      .from('conversations')
      .select('*')
      .or(`participant_1.eq.${user.id},participant_2.eq.${user.id}`)
      .order('created_at', { ascending: false })

    if (!convData) { setLoadingConvs(false); return }

    const enriched = await Promise.all(convData.map(async (conv) => {
      const otherId = conv.participant_1 === user.id ? conv.participant_2 : conv.participant_1
      const { data: p } = await supabase
        .from('profiles')
        .select('id, display_name, user_type')
        .eq('id', otherId)
        .single()
      return { ...conv, otherProfile: p }
    }))

    setConversations(enriched)
    setLoadingConvs(false)

    const convId = searchParams.get('conv')
    if (convId) {
      const match = enriched.find(c => c.id === convId)
      if (match) { setSelectedConv(match); setMobileView('chat') }
    }

    // For creators: fetch booker and subscriber sets to classify inbox
    if (profile?.user_type === 'creator' || profile?.user_type === 'verified_creator') {
      const [{ data: bookings }, { data: rosterRows }] = await Promise.all([
        supabase.from('bookings').select('booker_id').eq('creator_id', user.id).neq('status', 'cancelled'),
        supabase.from('roster').select('fan_id').eq('creator_id', user.id).eq('status', 'subscribed'),
      ])
      setBookerIds(new Set(bookings?.map((b: any) => b.booker_id) ?? []))
      setSubscriberIds(new Set(rosterRows?.map((r: any) => r.fan_id) ?? []))
    }
  }

  const fetchMessages = async (convId: string) => {
    const { data } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', convId)
      .order('created_at', { ascending: true })
    if (data) setMessages(data)
  }

  // Filter conversations for creator inbox tabs
  const filteredConversations = useMemo(() => {
    if (!isCreator) return conversations
    const otherId = (conv: any) => conv.otherProfile?.id
    if (inboxTab === 'booked') return conversations.filter(c => bookerIds.has(otherId(c)))
    if (inboxTab === 'subscribed') return conversations.filter(c => subscriberIds.has(otherId(c)))
    return conversations.filter(c => !bookerIds.has(otherId(c)) && !subscriberIds.has(otherId(c)))
  }, [conversations, inboxTab, isCreator, bookerIds, subscriberIds])

  // ─── Ghost Session ──────────────────────────────────────────────────────────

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
      setMessages([])
      setGhostMode(false)
      setGhostChannel(null)
      ch.unsubscribe()
    })

    ch.subscribe()
    setGhostChannel(ch)
  }, [selectedConv, user])

  const endGhostSession = useCallback(async () => {
    if (!ghostChannel) return
    await ghostChannel.send({ type: 'broadcast', event: 'ghost_end', payload: {} })
    ghostChannel.unsubscribe()
    setGhostChannel(null)
    setGhostMode(false)
    setMessages([])
  }, [ghostChannel])

  // ─── Send ───────────────────────────────────────────────────────────────────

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

    const { data } = await supabase.from('messages').insert({
      conversation_id: selectedConv.id, sender_id: user.id, content, is_ghost: false,
    }).select().single()

    if (data) setMessages(prev => prev.map(m => m.id === optimistic.id ? data : m))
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

  const GHOST = '#9B6FE8'

  const INBOX_TABS: { key: CreatorInboxTab; label: string }[] = [
    { key: 'booked', label: 'Booked' },
    { key: 'subscribed', label: 'Subscribed' },
    { key: 'general', label: 'General' },
  ]

  return (
    <div className="page-root" style={{ minHeight: '100vh', background: '#0A0908' }}>
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', paddingBottom: '72px' }}>
        <div
          className="msg-grid"
          style={{
            display: 'grid', gridTemplateColumns: '280px 1fr',
            flex: 1, overflow: 'hidden', borderTop: '1px solid rgba(255,255,255,0.06)',
          }}
        >

          {/* Sidebar */}
          <div
            className={mobileView === 'chat' ? 'msg-sidebar msg-sidebar-hidden' : 'msg-sidebar'}
            style={{ borderRight: '1px solid rgba(255,255,255,0.06)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
          >
            <div style={{ padding: '14px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }}>Messages</h3>
            </div>

            {/* Creator inbox tabs */}
            {isCreator && (
              <div style={{
                display: 'flex', borderBottom: '1px solid rgba(255,255,255,0.06)',
                flexShrink: 0,
              }}>
                {INBOX_TABS.map(({ key, label }) => (
                  <button
                    key={key}
                    onClick={() => setInboxTab(key)}
                    style={{
                      flex: 1, padding: '9px 4px', border: 'none', cursor: 'pointer',
                      background: 'transparent',
                      color: inboxTab === key ? '#F2EDE6' : 'rgba(242,237,230,0.35)',
                      fontFamily: 'Space Grotesk, sans-serif', fontWeight: inboxTab === key ? 700 : 400,
                      fontSize: '11px', letterSpacing: '0.3px',
                      borderBottom: inboxTab === key ? '2px solid #FFFFFF' : '2px solid transparent',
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
                  {[...Array(4)].map((_,i) => (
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
                <div style={{ padding: '32px 16px', textAlign: 'center', color: 'rgba(242,237,230,0.45)' }}>
                  <p style={{ fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>
                    {isCreator && inboxTab !== 'general' ? `No ${inboxTab} conversations` : 'No conversations yet'}
                  </p>
                  <p style={{ fontSize: '11px', marginTop: '4px', fontFamily: 'Space Grotesk, sans-serif' }}>
                    {isCreator ? 'Conversations appear here once fans message you' : 'Message a creator from their profile'}
                  </p>
                </div>
              ) : (
                filteredConversations.map(conv => {
                  const other = conv.otherProfile
                  const isActive = selectedConv?.id === conv.id
                  const isBooked = isCreator && bookerIds.has(other?.id)
                  const isSub = isCreator && subscriberIds.has(other?.id)
                  return (
                    <div
                      key={conv.id}
                      onClick={() => selectConversation(conv)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '11px',
                        padding: '14px', cursor: 'pointer',
                        borderBottom: '1px solid rgba(255,255,255,0.04)',
                        background: isActive ? '#181717' : 'transparent',
                        transition: 'background .1s',
                      }}
                    >
                      <div style={{
                        width: '40px', height: '40px', borderRadius: '50%', flexShrink: 0,
                        background: '#1F1E1E', border: '1px solid rgba(255,255,255,0.08)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontFamily: 'Cormorant Garamond, serif', fontSize: '16px', fontWeight: 600, color: 'rgba(255,255,255,0.4)',
                      }}>
                        {other?.display_name?.[0]?.toUpperCase() ?? '?'}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }}>
                            {other?.display_name ?? 'Unknown'}
                          </span>
                          {isBooked && (
                            <span style={{ fontSize: '9px', padding: '1px 5px', borderRadius: '4px', background: 'rgba(74,222,128,0.1)', color: '#4ADE80', fontWeight: 700, fontFamily: 'Space Grotesk, sans-serif' }}>
                              BOOKED
                            </span>
                          )}
                          {isSub && !isBooked && (
                            <span style={{ fontSize: '9px', padding: '1px 5px', borderRadius: '4px', background: 'rgba(155,111,232,0.1)', color: '#9B6FE8', fontWeight: 700, fontFamily: 'Space Grotesk, sans-serif' }}>
                              SUB
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.5)', marginTop: '2px', fontFamily: 'Space Grotesk, sans-serif' }}>
                          Tap to open
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>

          {/* Chat pane */}
          <div
            className={mobileView === 'list' ? 'msg-chat msg-chat-hidden' : 'msg-chat'}
            style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}
          >
            {!selectedConv ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'rgba(242,237,230,0.45)' }}>
                <p style={{ fontSize: '14px', fontWeight: 600, color: 'rgba(242,237,230,0.55)', fontFamily: 'Space Grotesk, sans-serif' }}>Select a conversation</p>
                <p style={{ fontSize: '12px', marginTop: '4px', fontFamily: 'Space Grotesk, sans-serif' }}>or message a creator from their profile</p>
              </div>
            ) : (
              <>
                {/* Chat header */}
                <div style={{
                  padding: '12px 18px', borderBottom: '1px solid rgba(255,255,255,0.06)',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexShrink: 0,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button
                      className="msg-back-btn"
                      onClick={backToList}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(242,237,230,0.6)', fontSize: '20px', padding: '0 4px 0 0', lineHeight: 1, flexShrink: 0 }}
                    >
                      ←
                    </button>
                    <div style={{
                      width: '34px', height: '34px', borderRadius: '50%',
                      background: ghostMode ? 'rgba(155,111,232,0.2)' : '#1F1E1E',
                      border: `1px solid ${ghostMode ? 'rgba(155,111,232,0.4)' : 'rgba(255,255,255,0.08)'}`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontFamily: 'Cormorant Garamond, serif', fontSize: '14px', fontWeight: 600, color: 'rgba(255,255,255,0.4)',
                      transition: 'all .3s', flexShrink: 0,
                    }}>
                      {selectedConv.otherProfile?.display_name?.[0]?.toUpperCase() ?? '?'}
                    </div>
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }}>
                        {selectedConv.otherProfile?.display_name ?? 'Unknown'}
                      </div>
                      {ghostMode && (
                        <div style={{ fontSize: '10px', color: GHOST, fontFamily: 'Space Grotesk, sans-serif', fontWeight: 600, letterSpacing: '0.5px' }}>
                          GHOST SESSION ACTIVE
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ flexShrink: 0 }}>
                    {!ghostMode ? (
                      <button
                        onClick={startGhostSession}
                        style={{
                          display: 'flex', alignItems: 'center', gap: '6px',
                          padding: '7px 13px', borderRadius: '8px', cursor: 'pointer',
                          border: '1px solid rgba(155,111,232,0.25)', background: 'rgba(155,111,232,0.06)',
                          color: 'rgba(155,111,232,0.7)', fontSize: '12px', fontWeight: 600,
                          fontFamily: 'Space Grotesk, sans-serif',
                        }}
                      >
                        👻 Ghost
                      </button>
                    ) : (
                      <button
                        onClick={endGhostSession}
                        style={{
                          padding: '7px 13px', borderRadius: '8px', cursor: 'pointer',
                          border: '1px solid rgba(248,113,113,0.3)', background: 'rgba(248,113,113,0.06)',
                          color: '#F87171', fontSize: '12px', fontWeight: 600,
                          fontFamily: 'Space Grotesk, sans-serif',
                        }}
                      >
                        End Session
                      </button>
                    )}
                  </div>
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
                    <div style={{ textAlign: 'center', color: 'rgba(242,237,230,0.45)', fontSize: '13px', padding: '30px', fontFamily: 'Space Grotesk, sans-serif' }}>
                      {ghostMode ? '👻 Ghost session active. Messages vanish when ended.' : 'Say hello.'}
                    </div>
                  )}
                  {showTyping && (
                    <div style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: '5px', padding: '10px 14px', background: '#181717', borderRadius: '14px 14px 14px 3px', border: '1px solid rgba(255,255,255,0.06)' }}>
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                    </div>
                  )}
                  {messages.map(msg => {
                    const isMine = msg.sender_id === user?.id
                    return (
                      <div
                        key={msg.id}
                        style={{
                          maxWidth: '72%', padding: '10px 14px',
                          fontSize: '14px', lineHeight: 1.55,
                          alignSelf: isMine ? 'flex-end' : 'flex-start',
                          background: isMine
                            ? (ghostMode ? 'rgba(155,111,232,0.6)' : '#FFFFFF')
                            : (ghostMode ? 'rgba(155,111,232,0.12)' : '#181717'),
                          color: isMine ? (ghostMode ? '#fff' : '#0A0908') : '#F2EDE6',
                          borderRadius: isMine ? '14px 14px 3px 14px' : '14px 14px 14px 3px',
                          border: !isMine && !ghostMode ? '1px solid rgba(255,255,255,0.06)' : 'none',
                          fontFamily: 'Space Grotesk, sans-serif',
                        }}
                      >
                        {msg.content}
                      </div>
                    )
                  })}
                  <div ref={messagesEndRef} />
                </div>

                {/* Input */}
                <div style={{
                  padding: '12px 14px', borderTop: '1px solid rgba(255,255,255,0.06)',
                  display: 'flex', gap: '8px', alignItems: 'center',
                  background: ghostMode ? 'rgba(155,111,232,0.04)' : 'transparent', flexShrink: 0,
                }}>
                  <input
                    type="text"
                    value={newMessage}
                    onChange={e => setNewMessage(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && sendMessage()}
                    placeholder={ghostMode ? '👻 Not saved…' : 'Message…'}
                    style={{
                      flex: 1, padding: '10px 14px', borderRadius: '24px', background: '#181717',
                      border: `1px solid ${ghostMode ? 'rgba(155,111,232,0.3)' : 'rgba(255,255,255,0.07)'}`,
                      color: '#F2EDE6', fontSize: '14px', outline: 'none',
                      fontFamily: 'Space Grotesk, sans-serif',
                    }}
                  />
                  <button
                    onClick={sendMessage}
                    style={{
                      width: '40px', height: '40px', borderRadius: '50%', border: 'none',
                      background: ghostMode ? GHOST : '#FFFFFF',
                      color: ghostMode ? '#fff' : '#0A0908',
                      fontSize: '18px', cursor: 'pointer', flexShrink: 0,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      transition: 'background .2s',
                    }}
                  >
                    ↑
                  </button>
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
