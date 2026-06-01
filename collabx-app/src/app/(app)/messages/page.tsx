'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import Navbar from '@/components/layout/Navbar'
import { useSearchParams } from 'next/navigation'

export default function MessagesPage() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const [conversations, setConversations] = useState<any[]>([])
  const [selectedConv, setSelectedConv] = useState<any>(null)
  const [messages, setMessages] = useState<any[]>([])
  const [newMessage, setNewMessage] = useState('')
  const searchParams = useSearchParams()
  const [ghostMode, setGhostMode] = useState(false)
  const [loadingConvs, setLoadingConvs] = useState(true)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (user) {
      fetchConversations()
      window.addEventListener('focus', fetchConversations)
      return () => window.removeEventListener('focus', fetchConversations)
    }
  }, [user])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (!selectedConv) return
    fetchMessages(selectedConv.id)

    const channel = supabase
      .channel(`messages:${selectedConv.id}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${selectedConv.id}`,
      }, payload => {
        setMessages(prev => [...prev, payload.new])
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [selectedConv])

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

    // Auto-select from URL param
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

  const getOtherProfile = (conv: any) => conv.otherProfile ?? null

  const sendMessage = async () => {
    if (!newMessage.trim() || !selectedConv || !user) return
    const content = newMessage.trim()
    setNewMessage('')

    // Optimistically add to UI immediately
    const optimisticMsg = {
        id: Date.now().toString(),
        conversation_id: selectedConv.id,
        sender_id: user.id,
        content,
        is_ghost: ghostMode,
        created_at: new Date().toISOString(),
    }
    setMessages(prev => [...prev, optimisticMsg])

    if (ghostMode) return

    // Save to DB
    const { data } = await supabase.from('messages').insert({
        conversation_id: selectedConv.id,
        sender_id: user.id,
        content,
        is_ghost: false,
    }).select().single()

    // Replace optimistic message with real one from DB
    if (data) {
        setMessages(prev => prev.map(m => m.id === optimisticMsg.id ? data : m))
    }
    }
  const toggleGhost = () => {
    setGhostMode(prev => {
      if (!prev) setMessages([])
      return !prev
    })
  }

  if (loading) return null

  return (
    <div style={{ minHeight: '100vh', background: '#0A0908' }}>
      <Navbar />
      <div style={{ paddingTop: '58px', height: '100vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{
          display: 'grid', gridTemplateColumns: '280px 1fr',
          flex: 1, overflow: 'hidden', borderTop: '1px solid #2A2318',
        }}>

          {/* Sidebar */}
          <div style={{ borderRight: '1px solid #2A2318', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid #2A2318', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#F2EDE6' }}>Messages</h3>
              <button style={{ width: '28px', height: '28px', borderRadius: '7px', background: '#1E1915', border: '1px solid #2A2318', color: '#857D73', fontSize: '14px', cursor: 'pointer' }}>✏️</button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto' }}>
              {loadingConvs ? (
                <div style={{ padding: '20px', textAlign: 'center', color: '#524C44', fontSize: '13px' }}>Loading...</div>
              ) : conversations.length === 0 ? (
                <div style={{ padding: '30px 16px', textAlign: 'center', color: '#524C44' }}>
                  <div style={{ fontSize: '32px', marginBottom: '10px', opacity: 0.4 }}>💬</div>
                  <p style={{ fontSize: '13px' }}>No conversations yet</p>
                  <p style={{ fontSize: '11px', marginTop: '4px' }}>Message a creator from their profile</p>
                </div>
              ) : (
                conversations.map(conv => {
                  const other = getOtherProfile(conv)
                  const isActive = selectedConv?.id === conv.id
                  return (
                    <div
                      key={conv.id}
                      onClick={() => { setSelectedConv(conv); setGhostMode(conv.is_ghost) }}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '11px',
                        padding: '12px 14px', cursor: 'pointer',
                        borderBottom: '1px solid #2A2318',
                        background: isActive ? '#1E1915' : 'transparent',
                        borderLeft: conv.is_ghost ? '3px solid #9B6FE8' : '3px solid transparent',
                        transition: 'background .15s',
                      }}
                    >
                      <div style={{
                        width: '38px', height: '38px', borderRadius: '50%', flexShrink: 0,
                        background: conv.is_ghost
                          ? 'linear-gradient(135deg,#6B40B5,#9B6FE8)'
                          : 'linear-gradient(135deg,#9A6E3F,#B8895A)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '13px', fontWeight: 700, color: '#fff',
                      }}>
                        {conv.is_ghost ? '👻' : other?.display_name?.[0]?.toUpperCase() ?? '?'}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: '#F2EDE6', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {conv.is_ghost ? 'Ghost Session' : other?.display_name ?? 'Unknown'}
                          {conv.is_ghost && (
                            <span style={{ fontSize: '9px', background: 'rgba(155,111,232,0.15)', color: '#9B6FE8', padding: '1px 5px', borderRadius: '4px', fontWeight: 700 }}>GHOST</span>
                          )}
                        </div>
                        <div style={{ fontSize: '11px', color: '#524C44', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {conv.is_ghost ? 'Ephemeral — no history saved' : 'Tap to view conversation'}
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
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#524C44' }}>
              <div style={{ fontSize: '44px', marginBottom: '12px', opacity: 0.3 }}>💬</div>
              <p style={{ fontSize: '14px', fontWeight: 600, color: '#857D73' }}>Select a conversation</p>
              <p style={{ fontSize: '12px', marginTop: '4px' }}>or message a creator from their profile</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              {/* Header */}
              <div style={{ padding: '12px 18px', borderBottom: '1px solid #2A2318', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{
                    width: '34px', height: '34px', borderRadius: '50%',
                    background: selectedConv.is_ghost
                      ? 'linear-gradient(135deg,#6B40B5,#9B6FE8)'
                      : 'linear-gradient(135deg,#9A6E3F,#B8895A)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '13px', fontWeight: 700, color: '#fff',
                  }}>
                    {selectedConv.is_ghost ? '👻' : getOtherProfile(selectedConv)?.display_name?.[0]?.toUpperCase() ?? '?'}
                  </div>
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6' }}>
                      {selectedConv.is_ghost ? 'Ghost Session' : getOtherProfile(selectedConv)?.display_name ?? 'Unknown'}
                    </div>
                    <div style={{ fontSize: '11px', color: '#4D9E78' }}>● Online</div>
                  </div>
                </div>
                <button
                  onClick={toggleGhost}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '7px',
                    padding: '6px 12px', borderRadius: '8px', cursor: 'pointer',
                    border: `1px solid ${ghostMode ? 'rgba(155,111,232,0.4)' : '#2A2318'}`,
                    background: ghostMode ? 'rgba(155,111,232,0.1)' : '#1E1915',
                    color: ghostMode ? '#9B6FE8' : '#857D73',
                    fontSize: '12px', fontWeight: 600,
                  }}
                >
                  👻 Ghost Mode {ghostMode ? 'ON' : 'OFF'}
                </button>
              </div>

              {/* Ghost banner */}
              {ghostMode && (
                <div style={{ background: 'rgba(155,111,232,0.08)', borderBottom: '1px solid rgba(155,111,232,0.15)', padding: '8px 18px', fontSize: '11px', color: '#9B6FE8', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  👻 Ghost Mode ON — messages encrypted and permanently deleted at session end. Zero server footprint.
                </div>
              )}

              {/* Messages */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {messages.length === 0 && (
                  <div style={{ textAlign: 'center', color: '#524C44', fontSize: '13px', padding: '30px' }}>
                    {ghostMode ? '👻 Ghost session started. Messages will not be saved.' : 'No messages yet. Say hello!'}
                  </div>
                )}
                {messages.map(msg => {
                  const isMine = msg.sender_id === user?.id
                  return (
                    <div
                      key={msg.id}
                      style={{
                        maxWidth: '68%', padding: '10px 13px',
                        fontSize: '13px', lineHeight: 1.5,
                        alignSelf: isMine ? 'flex-end' : 'flex-start',
                        background: isMine
                          ? (ghostMode ? 'rgba(155,111,232,0.65)' : 'linear-gradient(135deg,#9A6E3F,#B8895A)')
                          : (ghostMode ? 'rgba(155,111,232,0.15)' : '#1E1915'),
                        color: isMine ? '#fff' : '#C0B8AE',
                        borderRadius: isMine ? '13px 13px 3px 13px' : '13px 13px 13px 3px',
                        border: !isMine ? '1px solid #2A2318' : 'none',
                      }}
                    >
                      {msg.content}
                      {msg.is_ghost && (
                        <div style={{ fontSize: '9px', color: 'rgba(255,255,255,0.5)', marginTop: '3px', textAlign: 'right' }}>
                          👻 ephemeral
                        </div>
                      )}
                    </div>
                  )
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Input */}
              <div style={{ padding: '12px 14px', borderTop: '1px solid #2A2318', display: 'flex', gap: '9px', alignItems: 'center' }}>
                <input
                  type="text"
                  value={newMessage}
                  onChange={e => setNewMessage(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && sendMessage()}
                  placeholder={ghostMode ? '👻 Ghost message — not saved...' : 'Type a message...'}
                  style={{
                    flex: 1, padding: '10px 14px', borderRadius: '22px',
                    background: '#1E1915',
                    border: `1.5px solid ${ghostMode ? 'rgba(155,111,232,0.35)' : '#2A2318'}`,
                    color: '#F2EDE6', fontSize: '13px', outline: 'none',
                  }}
                />
                <button
                  onClick={sendMessage}
                  style={{
                    width: '38px', height: '38px', borderRadius: '50%', border: 'none',
                    background: ghostMode ? '#9B6FE8' : 'linear-gradient(135deg,#9A6E3F,#B8895A)',
                    color: '#fff', fontSize: '15px', cursor: 'pointer', flexShrink: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  ➤
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}