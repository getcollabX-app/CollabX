'use client'

import { useEffect, useState, useRef, useCallback, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import type { RealtimeChannel } from '@supabase/supabase-js'

function MessagesPage() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()

  const [conversations, setConversations] = useState<any[]>([])
  const [selectedConv, setSelectedConv] = useState<any>(null)
  const [messages, setMessages] = useState<any[]>([])
  const [newMessage, setNewMessage] = useState('')
  const [ghostMode, setGhostMode] = useState(false)
  const [ghostChannel, setGhostChannel] = useState<RealtimeChannel | null>(null)
  const [loadingConvs, setLoadingConvs] = useState(true)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (user) fetchConversations()
  }, [user])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Regular message subscription (non-ghost)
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
          // Avoid duplicate from our own optimistic update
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
      const { data: profile } = await supabase
        .from('profiles')
        .select('id, display_name, user_type')
        .eq('id', otherId)
        .single()
      return { ...conv, otherProfile: profile }
    }))

    setConversations(enriched)
    setLoadingConvs(false)

    const convId = searchParams.get('conv')
    if (convId) {
      const match = enriched.find(c => c.id === convId)
      if (match) setSelectedConv(match)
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

  // ─── Ghost Session ──────────────────────────────────────────────────────────

  const startGhostSession = useCallback(() => {
    if (!selectedConv || !user) return
    // Clear regular messages, enter ghost mode
    setMessages([])
    setGhostMode(true)

    const ch = supabase.channel(`ghost:${selectedConv.id}`, {
      config: { broadcast: { self: false } },
    })

    ch.on('broadcast', { event: 'ghost_message' }, ({ payload }) => {
      setMessages(prev => [...prev, {
        id: payload.id,
        sender_id: payload.sender_id,
        content: payload.content,
        is_ghost: true,
        created_at: payload.created_at,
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
    // Broadcast end event so other party clears too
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
      // Ghost: broadcast only, never touch DB
      const payload = {
        id: `ghost-${Date.now()}`,
        sender_id: user.id,
        content,
        created_at: new Date().toISOString(),
      }
      // Add to own UI immediately (self: false means broadcast doesn't echo back)
      setMessages(prev => [...prev, { ...payload, is_ghost: true }])
      await ghostChannel.send({ type: 'broadcast', event: 'ghost_message', payload })
      return
    }

    // Regular: optimistic + DB
    const optimistic = {
      id: `opt-${Date.now()}`,
      conversation_id: selectedConv.id,
      sender_id: user.id,
      content,
      is_ghost: false,
      created_at: new Date().toISOString(),
    }
    setMessages(prev => [...prev, optimistic])

    const { data } = await supabase.from('messages').insert({
      conversation_id: selectedConv.id,
      sender_id: user.id,
      content,
      is_ghost: false,
    }).select().single()

    if (data) {
      setMessages(prev => prev.map(m => m.id === optimistic.id ? data : m))
    }
  }

  const selectConversation = (conv: any) => {
    if (ghostMode) endGhostSession()
    setSelectedConv(conv)
    setMessages([])
    setGhostMode(false)
  }

  if (loading) return null

  const GHOST = '#9B6FE8'

  return (
    <div style={{ minHeight: '100vh', background: '#0A0908' }}>
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', paddingBottom: '72px' }}>
        <div style={{
          display: 'grid', gridTemplateColumns: '280px 1fr',
          flex: 1, overflow: 'hidden', borderTop: '1px solid rgba(255,255,255,0.06)',
        }}>

          {/* Sidebar */}
          <div style={{ borderRight: '1px solid rgba(255,255,255,0.06)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }}>Messages</h3>
            </div>
            <div style={{ flex: 1, overflowY: 'auto' }}>
              {loadingConvs ? (
                <div style={{ padding: '20px', textAlign: 'center', color: 'rgba(242,237,230,0.25)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>Loading…</div>
              ) : conversations.length === 0 ? (
                <div style={{ padding: '32px 16px', textAlign: 'center', color: 'rgba(242,237,230,0.25)' }}>
                  <p style={{ fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>No conversations yet</p>
                  <p style={{ fontSize: '11px', marginTop: '4px', fontFamily: 'Space Grotesk, sans-serif' }}>Message a creator from their profile</p>
                </div>
              ) : (
                conversations.map(conv => {
                  const other = conv.otherProfile
                  const isActive = selectedConv?.id === conv.id
                  return (
                    <div
                      key={conv.id}
                      onClick={() => selectConversation(conv)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '11px',
                        padding: '12px 14px', cursor: 'pointer',
                        borderBottom: '1px solid rgba(255,255,255,0.04)',
                        background: isActive ? '#181717' : 'transparent',
                        transition: 'background .1s',
                      }}
                    >
                      <div style={{
                        width: '38px', height: '38px', borderRadius: '50%', flexShrink: 0,
                        background: '#1F1E1E',
                        border: '1px solid rgba(255,255,255,0.08)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontFamily: 'Cormorant Garamond, serif', fontSize: '15px', fontWeight: 600, color: 'rgba(255,255,255,0.4)',
                      }}>
                        {other?.display_name?.[0]?.toUpperCase() ?? '?'}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }}>
                          {other?.display_name ?? 'Unknown'}
                        </div>
                        <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.3)', marginTop: '2px', fontFamily: 'Space Grotesk, sans-serif' }}>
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
          {!selectedConv ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'rgba(242,237,230,0.25)' }}>
              <p style={{ fontSize: '14px', fontWeight: 600, color: 'rgba(242,237,230,0.35)', fontFamily: 'Space Grotesk, sans-serif' }}>Select a conversation</p>
              <p style={{ fontSize: '12px', marginTop: '4px', fontFamily: 'Space Grotesk, sans-serif' }}>or message a creator from their profile</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>

              {/* Chat header */}
              <div style={{
                padding: '12px 18px', borderBottom: '1px solid rgba(255,255,255,0.06)',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{
                    width: '34px', height: '34px', borderRadius: '50%',
                    background: ghostMode ? `rgba(155,111,232,0.2)` : '#1F1E1E',
                    border: `1px solid ${ghostMode ? 'rgba(155,111,232,0.4)' : 'rgba(255,255,255,0.08)'}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontFamily: 'Cormorant Garamond, serif', fontSize: '14px', fontWeight: 600, color: 'rgba(255,255,255,0.4)',
                    transition: 'all .3s',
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

                <div style={{ display: 'flex', gap: '8px' }}>
                  {!ghostMode ? (
                    <button
                      onClick={startGhostSession}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '6px',
                        padding: '7px 13px', borderRadius: '8px', cursor: 'pointer',
                        border: '1px solid rgba(155,111,232,0.25)',
                        background: 'rgba(155,111,232,0.06)',
                        color: 'rgba(155,111,232,0.7)', fontSize: '12px', fontWeight: 600,
                        fontFamily: 'Space Grotesk, sans-serif',
                      }}
                    >
                      👻 Start Ghost Session
                    </button>
                  ) : (
                    <button
                      onClick={endGhostSession}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '6px',
                        padding: '7px 13px', borderRadius: '8px', cursor: 'pointer',
                        border: `1px solid rgba(248,113,113,0.3)`,
                        background: 'rgba(248,113,113,0.06)',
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
                  background: `rgba(155,111,232,0.07)`,
                  borderBottom: `1px solid rgba(155,111,232,0.15)`,
                  padding: '8px 18px', fontSize: '11px', color: GHOST,
                  display: 'flex', alignItems: 'center', gap: '6px',
                  fontFamily: 'Space Grotesk, sans-serif',
                }}>
                  👻 Messages are not saved. Both sides clear when session ends.
                </div>
              )}

              {/* Messages */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '18px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {messages.length === 0 && (
                  <div style={{ textAlign: 'center', color: 'rgba(242,237,230,0.25)', fontSize: '13px', padding: '30px', fontFamily: 'Space Grotesk, sans-serif' }}>
                    {ghostMode ? '👻 Ghost session active. Messages vanish when ended.' : 'Say hello.'}
                  </div>
                )}
                {messages.map(msg => {
                  const isMine = msg.sender_id === user?.id
                  return (
                    <div
                      key={msg.id}
                      style={{
                        maxWidth: '68%', padding: '10px 14px',
                        fontSize: '14px', lineHeight: 1.55,
                        alignSelf: isMine ? 'flex-end' : 'flex-start',
                        background: isMine
                          ? (ghostMode ? `rgba(155,111,232,0.6)` : '#FFFFFF')
                          : (ghostMode ? `rgba(155,111,232,0.12)` : '#181717'),
                        color: isMine
                          ? (ghostMode ? '#fff' : '#0A0908')
                          : '#F2EDE6',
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
                background: ghostMode ? `rgba(155,111,232,0.04)` : 'transparent',
              }}>
                <input
                  type="text"
                  value={newMessage}
                  onChange={e => setNewMessage(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && sendMessage()}
                  placeholder={ghostMode ? '👻 Not saved…' : 'Message…'}
                  style={{
                    flex: 1, padding: '10px 14px', borderRadius: '24px',
                    background: '#181717',
                    border: `1px solid ${ghostMode ? 'rgba(155,111,232,0.3)' : 'rgba(255,255,255,0.07)'}`,
                    color: '#F2EDE6', fontSize: '14px', outline: 'none',
                    fontFamily: 'Space Grotesk, sans-serif',
                  }}
                />
                <button
                  onClick={sendMessage}
                  style={{
                    width: '38px', height: '38px', borderRadius: '50%', border: 'none',
                    background: ghostMode ? GHOST : '#FFFFFF',
                    color: ghostMode ? '#fff' : '#0A0908',
                    fontSize: '16px', cursor: 'pointer', flexShrink: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    transition: 'background .2s',
                  }}
                >
                  ↑
                </button>
              </div>
            </div>
          )}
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
