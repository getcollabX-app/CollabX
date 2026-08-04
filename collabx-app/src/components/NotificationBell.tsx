'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase, createManagedChannel } from '@/lib/supabase'

type NotifRow = {
  id: string
  type: 'like' | 'message' | 'booking' | 'coins' | 'match' | string
  title: string
  body: string | null
  read: boolean
  created_at: string
  reference_id: string | null
  reference_type: string | null
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days}d ago`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function notifNavTarget(n: NotifRow): string {
  if (n.type === 'like' || n.type === 'match') return '/likes'
  if (n.type === 'message') return '/chat'
  if (n.type === 'booking') return '/bookings'
  if (n.type === 'coins') return '/me/earnings'
  return '/feed'
}

export default function NotificationBell({ userId, dark }: { userId?: string; dark?: boolean }) {
  const router = useRouter()
  const [showPanel, setShowPanel] = useState(false)
  const [notifs, setNotifs] = useState<NotifRow[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [notifsLoading, setNotifsLoading] = useState(false)

  useEffect(() => {
    if (!userId) return
    const checkUnread = async () => {
      const { count } = await supabase
        .from('notifications' as any)
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('read', false)
      setUnreadCount(count ?? 0)
    }
    checkUnread()
    const handle = createManagedChannel(`notif-dot:${userId}`, (ch) => {
      ch.on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'notifications',
        filter: `user_id=eq.${userId}`,
      }, () => { checkUnread() }).subscribe()
    })
    return () => handle.unregister()
  }, [userId])

  const fetchNotifications = useCallback(async () => {
    if (!userId) return
    setNotifsLoading(true)
    const { data } = await supabase
      .from('notifications' as any)
      .select('id, type, title, body, read, created_at, reference_id, reference_type')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50)
    const rows = (data ?? []) as NotifRow[]
    setNotifs(rows)
    setNotifsLoading(false)
    if (rows.some(n => !n.read)) {
      await supabase
        .from('notifications' as any)
        .update({ read: true })
        .eq('user_id', userId)
        .eq('read', false)
      setUnreadCount(0)
      setNotifs(prev => prev.map(n => ({ ...n, read: true })))
    }
  }, [userId])

  const openPanel = useCallback(() => {
    setShowPanel(true)
    fetchNotifications()
  }, [fetchNotifications])

  const iconFor = (type: string) => {
    if (type === 'like') return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="#ef4444" stroke="none"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
    )
    if (type === 'match') return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9B6FE8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
    )
    if (type === 'message') return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--teal)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
    )
    if (type === 'booking') return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--green)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
    )
    if (type === 'coins') return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
    )
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
    )
  }

  return (
    <>
      <button
        onClick={openPanel}
        style={{ background: dark ? 'rgba(0,0,0,0.36)' : 'var(--card)', border: dark ? '1px solid rgba(255,255,255,0.24)' : '1px solid var(--border)', borderRadius: '999px', cursor: 'pointer', padding: '6px', color: dark ? '#fff' : 'var(--text)', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', boxShadow: dark ? '0 1px 5px rgba(0,0,0,0.75)' : 'none' }}
        aria-label="Notifications"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
        </svg>
        {unreadCount > 0 && (
          <div style={{ position: 'absolute', top: '4px', right: '4px', width: '8px', height: '8px', borderRadius: '50%', background: '#9B6FE8', border: '1.5px solid rgba(0,0,0,0.4)' }} />
        )}
      </button>

      {showPanel && (
        <>
          <div
            onClick={() => setShowPanel(false)}
            style={{ position: 'fixed', inset: 0, zIndex: 700, background: 'rgba(0,0,0,0.55)' }}
          />
          <div style={{
            position: 'fixed', top: 0, right: 0, bottom: 0,
            width: 'min(360px, 100vw)',
            zIndex: 701,
            background: 'var(--bg)',
            borderLeft: '1px solid var(--border)',
            display: 'flex', flexDirection: 'column',
            boxShadow: '-8px 0 32px rgba(0,0,0,0.35)',
          }}>
            <div style={{ padding: '20px 20px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
              <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)' }}>Notifications</span>
              <button onClick={() => setShowPanel(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '4px', display: 'flex' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto' }}>
              {notifsLoading ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px' }}>
                  <div style={{ width: 22, height: 22, borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: '#9B6FE8', animation: 'spin 0.7s linear infinite' }} />
                </div>
              ) : notifs.length === 0 ? (
                <div style={{ padding: '40px 24px', textAlign: 'center' }}>
                  <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>No notifications yet.</p>
                </div>
              ) : (
                notifs.map(n => (
                  <div
                    key={n.id}
                    onClick={() => { setShowPanel(false); router.push(notifNavTarget(n)) }}
                    style={{
                      display: 'flex', alignItems: 'flex-start', gap: '14px',
                      padding: '14px 20px',
                      borderBottom: '1px solid var(--border)',
                      borderLeft: n.read ? 'none' : '3px solid #9B6FE8',
                      background: n.read ? 'transparent' : 'rgba(155,111,232,0.06)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--card)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {iconFor(n.type)}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '14px', fontWeight: n.read ? 400 : 500, color: 'var(--text)', fontFamily: 'Inter, sans-serif', marginBottom: '2px' }}>{n.title}</div>
                      {n.body && <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.4 }}>{n.body}</div>}
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginTop: '4px' }}>{relativeTime(n.created_at)}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </>
  )
}
