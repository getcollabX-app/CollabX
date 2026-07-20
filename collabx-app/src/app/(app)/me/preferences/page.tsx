'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { qt, getTimeoutCount } from '@/lib/queryWithTimeout'

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} style={{ width: '42px', height: '24px', borderRadius: '12px', padding: 0, border: 'none', cursor: 'pointer', flexShrink: 0, background: on ? 'var(--teal)' : 'var(--border)', transition: 'background .2s', position: 'relative' }}>
      <div style={{ width: '18px', height: '18px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', transition: 'left .2s', left: on ? '21px' : '3px' }} />
    </button>
  )
}

const sectionHead: React.CSSProperties = {
  fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)',
  fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase',
  letterSpacing: '0.8px', margin: '0 0 14px',
}

export default function PreferencesPage() {
  const router = useRouter()
  const { user, loading } = useAuth()

  const [acceptBookings, setAcceptBookings] = useState(false)
  const [availableNow, setAvailableNow] = useState(false)
  const [toast, setToast] = useState('')
  const [fetching, setFetching] = useState(true)
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | null>(null)

  useEffect(() => {
    if (!loading && !user) router.push('/discover')
  }, [user, loading, router])

  useEffect(() => {
    if (!user) return
    fetchData()
  }, [user])

  useEffect(() => {
    if (!user) return
    const onReturn = async () => { const t = getTimeoutCount(); await fetchData(true); if (getTimeoutCount() > t) window.location.reload() }
    window.addEventListener('cx-return', onReturn)
    return () => window.removeEventListener('cx-return', onReturn)
  }, [user])

  useEffect(() => {
    if (typeof Notification !== 'undefined') {
      setNotifPermission(Notification.permission)
    }
  }, [])

  const fetchData = async (silent = false) => {
    if (!user) return
    if (!silent) setFetching(true)
    try {
      const [{ data: pd }, { data: ld }] = await Promise.all([
        qt(supabase.from('profiles').select('available_now').eq('id', user.id).single(), 6000, 'prefs.profile'),
        qt(supabase.from('creator_listings').select('accept_bookings').eq('profile_id', user.id).maybeSingle(), 6000, 'prefs.listing'),
      ])
      if (pd) setAvailableNow((pd as any).available_now ?? false)
      if (ld) setAcceptBookings((ld as any).accept_bookings ?? false)
    } catch {
    } finally {
      setFetching(false)
    }
  }

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2000)
  }

  const toggleAcceptBookings = async () => {
    if (!user) return
    const next = !acceptBookings
    setAcceptBookings(next)
    const { error } = await supabase.from('creator_listings').update({ accept_bookings: next } as any).eq('profile_id', user.id)
    if (error) showToast('Something went wrong')
  }

  const toggleAvailableNow = async () => {
    if (!user) return
    const next = !availableNow
    setAvailableNow(next)
    const { error } = await supabase.from('profiles').update({ available_now: next } as any).eq('id', user.id)
    if (error) showToast('Something went wrong')
  }

  if (loading || fetching) return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: '24px', height: '24px', borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: 'var(--teal)', animation: 'spin 0.8s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)' }}>
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
        <button onClick={() => router.back()} style={{ position: 'absolute', left: '16px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', padding: '4px', display: 'flex', alignItems: 'center' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>Change Preferences</span>
      </div>

      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '80px 16px 100px' }}>

        {/* Section 1: Availability */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px', marginBottom: '12px' }}>
          <p style={sectionHead}>Availability</p>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: '1px solid var(--border)' }}>
            <div>
              <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Accept bookings</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>Allow others to send booking requests</div>
            </div>
            <Toggle on={acceptBookings} onToggle={toggleAcceptBookings} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0' }}>
            <div>
              <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Available now</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>Show a green dot on your profile</div>
            </div>
            <Toggle on={availableNow} onToggle={toggleAvailableNow} />
          </div>
        </div>

        {/* Section 2: Notifications */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px', marginBottom: '12px' }}>
          <p style={sectionHead}>Notifications</p>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 0' }}>
            <div>
              <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Push notifications</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>
                {notifPermission === 'granted' ? 'Notifications are enabled' : notifPermission === 'denied' ? 'Blocked — enable in browser settings' : 'Get alerts for messages, matches & bookings'}
              </div>
            </div>
            {notifPermission === 'granted' ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--teal)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                On
              </div>
            ) : notifPermission === 'denied' ? (
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>Blocked</span>
            ) : (
              <button
                onClick={async () => {
                  if (!user) return
                  const { registerPush } = await import('@/lib/push')
                  await registerPush(user.id)
                  if (typeof Notification !== 'undefined') setNotifPermission(Notification.permission)
                }}
                style={{ padding: '7px 14px', borderRadius: '8px', border: 'none', background: '#9B6FE8', color: '#fff', fontSize: '12px', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, cursor: 'pointer', flexShrink: 0 }}
              >
                Enable
              </button>
            )}
          </div>
        </div>
      </div>

      {toast && (
        <div style={{ position: 'fixed', bottom: 'calc(var(--bottom-nav-h) + 20px)', left: '50%', transform: 'translateX(-50%)', background: 'rgba(239,68,68,0.9)', color: '#fff', padding: '10px 20px', borderRadius: '99px', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif', zIndex: 999, whiteSpace: 'nowrap' }}>{toast}</div>
      )}
    </div>
  )
}
