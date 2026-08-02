'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase, createManagedChannel, type ChannelHandle } from '@/lib/supabase'
import { qt } from '@/lib/queryWithTimeout'
import { useClientGeneration } from '@/hooks/useClientGeneration'

// Create admin@collabxapp.com in Supabase → Authentication → Users, then paste the UUID here
const ADMIN_USER_ID = '88806565-01b8-49ea-b518-2afa3be4da04'

function formatTime(iso: string): string {
  const d = new Date(iso)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

export default function SupportPage() {
  const router = useRouter()
  const { user, loading } = useAuth()
  const resumeGeneration = useClientGeneration()

  const [convId, setConvId] = useState<string | null>(null)
  const [messages, setMessages] = useState<any[]>([])
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [convLoading, setConvLoading] = useState(true)

  const channelRef = useRef<ChannelHandle | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (!user) return

    const init = async () => {
      try {
      const { data: existing } = await qt(supabase
        .from('conversations')
        .select('id')
        .or(
          `and(participant_1.eq.${user.id},participant_2.eq.${ADMIN_USER_ID}),` +
          `and(participant_1.eq.${ADMIN_USER_ID},participant_2.eq.${user.id})`,
        )
        .maybeSingle(), 6000, 'support.convs')

      let id: string
      if ((existing as any)?.id) {
        id = (existing as any).id
      } else {
        const { data: newConv, error } = await supabase
          .from('conversations')
          .insert({ participant_1: user.id, participant_2: ADMIN_USER_ID } as any)
          .select('id')
          .single()
        if (error || !newConv) { setConvLoading(false); return }
        id = (newConv as any).id
      }

      setConvId(id)

      const { data: msgs } = await qt(supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', id)
        .order('created_at', { ascending: true }), 6000, 'support.msgs')
      setMessages(msgs ?? [])

      channelRef.current = createManagedChannel(`support:${id}`, (ch) => {
        ch.on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` },
          (payload: any) => {
            setMessages(prev => {
              if (prev.some((m: any) => m.id === payload.new.id)) return prev
              return [...prev, payload.new]
            })
          },
        ).subscribe()
      })
      } catch {} finally { setConvLoading(false) }
    }

    void init()

    return () => {
      channelRef.current?.unregister()
      channelRef.current = null
    }
  }, [user?.id, resumeGeneration])

  const send = async () => {
    if (!text.trim() || sending || !convId || !user) return
    const content = text.trim()
    setText('')
    setSending(true)
    const optId = `opt-${Date.now()}`
    const optimistic = { id: optId, conversation_id: convId, sender_id: user.id, content, created_at: new Date().toISOString() }
    setMessages(prev => [...prev, optimistic])

    supabase
      .from('messages')
      .insert({ conversation_id: convId, sender_id: user.id, content } as any)
      .select()
      .single()
      .then(
        ({ data }: any) => {
          if (data) setMessages(prev => prev.map((m: any) => m.id === optId ? data : m))
          setSending(false)
        },
        () => {
          setMessages(prev => prev.filter((m: any) => m.id !== optId))
          setText(content)
          setSending(false)
        },
      )
  }

  if (loading) return <div style={{ position: 'fixed', inset: 0, background: 'var(--bg)', zIndex: 1 }} />
  if (!user) { router.push('/signin'); return null }

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
      {/* Top bar */}
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', paddingTop: 'calc(16px + env(safe-area-inset-top))', background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
        <button
          onClick={() => router.back()}
          style={{ position: 'absolute', left: '16px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', padding: '4px', display: 'flex', alignItems: 'center' }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>Contact Support</span>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '80px 16px calc(var(--bottom-nav-h) + 72px)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ textAlign: 'center', padding: '8px 0 12px' }}>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>
            Our team typically responds within 24 hours.
          </span>
        </div>

        {convLoading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}>
            <div style={{ width: '24px', height: '24px', borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: 'var(--teal)', animation: 'spin 0.75s linear infinite' }} />
          </div>
        ) : messages.length === 0 ? (
          <p style={{ textAlign: 'center', fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', padding: '20px 0', lineHeight: 1.55 }}>
            Send us a message — we&apos;re here to help.
          </p>
        ) : (
          messages.map((msg: any) => {
            const isMine = msg.sender_id === user.id
            return (
              <div key={msg.id} style={{ display: 'flex', flexDirection: 'column', alignItems: isMine ? 'flex-end' : 'flex-start' }}>
                <div style={{
                  maxWidth: '75%', padding: '10px 14px', fontSize: '14px', lineHeight: 1.55,
                  background: isMine ? 'var(--teal)' : 'var(--card)',
                  color: isMine ? '#fff' : 'var(--text)',
                  borderRadius: isMine ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                  border: isMine ? 'none' : '1px solid var(--border)',
                  fontFamily: 'Nunito Sans, sans-serif',
                  wordBreak: 'break-word',
                }}>
                  {msg.content}
                </div>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', marginTop: '3px' }}>
                  {formatTime(msg.created_at)}
                </span>
              </div>
            )
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input bar */}
      <div style={{ position: 'fixed', bottom: 'var(--bottom-nav-h)', left: 0, right: 0, padding: '10px 14px', borderTop: '1px solid var(--border)', background: 'var(--bg)', display: 'flex', alignItems: 'center', gap: '8px', zIndex: 50 }}>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '99px', padding: '2px 2px 2px 16px' }}>
          <input
            type="text"
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send() } }}
            placeholder="Message Support…"
            disabled={convLoading}
            style={{ flex: 1, background: 'none', border: 'none', outline: 'none', color: 'var(--text)', fontSize: '14px', padding: '8px 0', fontFamily: 'Nunito Sans, sans-serif' }}
          />
          <button
            onClick={() => void send()}
            disabled={!text.trim() || sending || convLoading}
            style={{
              width: '36px', height: '36px', borderRadius: '50%', border: 'none', flexShrink: 0,
              background: text.trim() && !sending ? 'var(--teal)' : 'var(--border)',
              color: '#fff',
              cursor: text.trim() && !sending ? 'pointer' : 'not-allowed',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'background 0.15s',
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>
            </svg>
          </button>
        </div>
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
