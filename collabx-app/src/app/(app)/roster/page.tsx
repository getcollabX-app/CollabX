'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { startCheckout } from '@/lib/checkout'

type RosterStatus = 'trial' | 'subscribed' | 'expired'
type FilterTab = 'all' | RosterStatus

type RosterEntry = {
  id: string
  fan_id: string
  creator_id: string
  status: RosterStatus
  trial_started_at: string | null
  subscribed_at: string | null
  expires_at: string
  created_at: string
  creator: {
    id: string
    display_name: string | null
    city: string | null
    user_type: string | null
    avatar_url: string | null
    subscription_price: number | null
    base_rate: number | null
  }
}

const STATUS_COLORS: Record<RosterStatus, { bg: string; border: string; text: string }> = {
  trial: { bg: 'rgba(251,191,36,0.1)', border: 'rgba(251,191,36,0.25)', text: '#FBBF24' },
  subscribed: { bg: 'rgba(74,222,128,0.1)', border: 'rgba(74,222,128,0.25)', text: '#4ADE80' },
  expired: { bg: 'rgba(255,255,255,0.05)', border: 'rgba(255,255,255,0.1)', text: 'rgba(255,255,255,0.35)' },
}

function daysLeft(expiresAt: string): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
}

export default function RosterPage() {
  const { user, loading } = useAuth()
  const router = useRouter()

  const [roster, setRoster] = useState<RosterEntry[]>([])
  const [fetching, setFetching] = useState(true)
  const [tab, setTab] = useState<FilterTab>('all')
  const [checkingOut, setCheckingOut] = useState<string | null>(null)

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (user) fetchRoster()
  }, [user])

  const fetchRoster = async () => {
    if (!user) return
    const { data, error } = await supabase
      .from('roster')
      .select('*, creator:profiles!roster_creator_id_fkey(id, display_name, city, user_type, avatar_url, subscription_price, base_rate)')
      .eq('fan_id', user.id)
      .order('created_at', { ascending: false })

    if (error) console.error('roster fetch error:', error)
    if (data) setRoster(data as RosterEntry[])
    setFetching(false)
  }

  const handleSubscribe = async (entry: RosterEntry) => {
    if (!user) return
    setCheckingOut(entry.id)
    try {
      await startCheckout({
        type: 'content_access',
        referenceId: entry.creator_id,
        amountCents: Math.round((entry.creator.subscription_price ?? 9.99) * 100),
        description: `Roster — ${entry.creator.display_name}`,
        returnPath: '/roster',
        userId: user.id,
      })
    } catch (e: any) {
      console.error('checkout error:', e)
      alert(e.message ?? 'Checkout failed')
    } finally {
      setCheckingOut(null)
    }
  }

  if (loading || fetching) return <AuthLoadingScreen />

  const filtered = tab === 'all' ? roster : roster.filter(r => r.status === tab)

  const counts: Record<FilterTab, number> = {
    all: roster.length,
    subscribed: roster.filter(r => r.status === 'subscribed').length,
    trial: roster.filter(r => r.status === 'trial').length,
    expired: roster.filter(r => r.status === 'expired').length,
  }

  const TABS: { key: FilterTab; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'subscribed', label: 'Subscribed' },
    { key: 'trial', label: 'Trial' },
    { key: 'expired', label: 'Expired' },
  ]

  return (
    <div className="page-root" style={{ minHeight: '100vh', background: '#0A0908' }}>
      <div style={{ maxWidth: '640px', margin: '0 auto', padding: '24px 16px 100px' }}>

        {/* Header */}
        <div style={{ marginBottom: '24px' }}>
          <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontWeight: 700, fontSize: '28px', color: '#F2EDE6', margin: '0 0 4px' }}>
            My Roster
          </h1>
          <p style={{ fontSize: '13px', color: 'rgba(242,237,230,0.45)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
            Creators you follow and their access status
          </p>
        </div>

        {/* Filter tabs */}
        <div style={{ display: 'flex', gap: '6px', marginBottom: '20px', overflowX: 'auto', paddingBottom: '2px' }}>
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              style={{
                padding: '7px 14px', borderRadius: '20px', border: 'none', cursor: 'pointer',
                background: tab === key ? '#FFFFFF' : 'rgba(255,255,255,0.07)',
                color: tab === key ? '#0A0908' : 'rgba(242,237,230,0.55)',
                fontFamily: 'Space Grotesk, sans-serif', fontWeight: 600, fontSize: '13px',
                flexShrink: 0, transition: 'all 0.15s',
              }}
            >
              {label}
              {counts[key] > 0 && (
                <span style={{
                  marginLeft: '6px', fontSize: '11px',
                  opacity: tab === key ? 0.6 : 0.5,
                }}>
                  {counts[key]}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* List */}
        {filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: 'rgba(242,237,230,0.35)' }}>
            <div style={{ fontSize: '36px', marginBottom: '12px' }}>
              {tab === 'all' ? '👥' : tab === 'expired' ? '⏰' : '✨'}
            </div>
            <p style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '15px', fontWeight: 600, color: 'rgba(242,237,230,0.5)', margin: '0 0 6px' }}>
              {tab === 'all' ? 'Your roster is empty' : `No ${tab} creators`}
            </p>
            <p style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', margin: '0 0 20px' }}>
              {tab === 'all' ? 'Discover creators and swipe right to add them' : 'Check a different filter tab'}
            </p>
            {tab === 'all' && (
              <button
                onClick={() => router.push('/discover')}
                style={{
                  padding: '11px 24px', borderRadius: '12px', border: 'none',
                  background: '#FFFFFF', color: '#0A0908', fontFamily: 'Space Grotesk, sans-serif',
                  fontWeight: 700, fontSize: '14px', cursor: 'pointer',
                }}
              >
                Discover Creators
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {filtered.map(entry => {
              const c = entry.creator
              const colors = STATUS_COLORS[entry.status]
              const isTrial = entry.status === 'trial'
              const trialing = isTrial && daysLeft(entry.expires_at) > 0
              const days = isTrial ? daysLeft(entry.expires_at) : null

              return (
                <div
                  key={entry.id}
                  style={{
                    background: '#111010', border: '1px solid rgba(255,255,255,0.07)',
                    borderRadius: '14px', padding: '14px 16px',
                    opacity: entry.status === 'expired' ? 0.65 : 1,
                  }}
                >
                  {/* Trial expiry banner */}
                  {isTrial && (
                    <div style={{
                      marginBottom: '12px', padding: '7px 12px', borderRadius: '8px',
                      background: trialing ? 'rgba(251,191,36,0.08)' : 'rgba(226,75,74,0.08)',
                      border: `1px solid ${trialing ? 'rgba(251,191,36,0.2)' : 'rgba(226,75,74,0.2)'}`,
                      fontSize: '12px', color: trialing ? '#FBBF24' : '#E24B4A',
                      fontFamily: 'Space Grotesk, sans-serif', fontWeight: 600,
                    }}>
                      {trialing
                        ? `Trial ends in ${days} day${days === 1 ? '' : 's'} — subscribe to keep access`
                        : 'Trial expired — subscribe to restore access'}
                    </div>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {/* Avatar */}
                    <div style={{
                      width: '48px', height: '48px', borderRadius: '12px', flexShrink: 0,
                      background: c.avatar_url ? 'transparent' : 'linear-gradient(135deg, #1a1030, #0d1a1a)',
                      border: '1.5px solid rgba(255,255,255,0.08)',
                      overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                      onClick={() => router.push(`/profile/${c.id}`)}
                    >
                      {c.avatar_url ? (
                        <img src={c.avatar_url} alt={c.display_name ?? ''} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '18px', fontWeight: 700, color: 'rgba(255,255,255,0.3)' }}>
                          {c.display_name?.[0]?.toUpperCase() ?? '?'}
                        </span>
                      )}
                    </div>

                    {/* Info */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '3px' }}>
                        <span
                          style={{ fontFamily: 'Space Grotesk, sans-serif', fontWeight: 600, fontSize: '15px', color: '#F2EDE6', cursor: 'pointer' }}
                          onClick={() => router.push(`/profile/${c.id}`)}
                        >
                          {c.display_name ?? 'Creator'}
                        </span>
                        <span style={{
                          padding: '2px 8px', borderRadius: '10px', fontSize: '10px', fontWeight: 700,
                          background: colors.bg, border: `1px solid ${colors.border}`, color: colors.text,
                          fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '0.4px', textTransform: 'uppercase',
                          flexShrink: 0,
                        }}>
                          {entry.status}
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: 'rgba(242,237,230,0.45)', fontFamily: 'Space Grotesk, sans-serif' }}>
                        {c.city ?? 'Creator'}
                        {c.subscription_price && ` · $${c.subscription_price}/mo`}
                      </div>
                    </div>

                    {/* Actions */}
                    <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
                      <button
                        onClick={() => router.push(`/messages?to=${c.id}`)}
                        style={{
                          padding: '7px 12px', borderRadius: '8px',
                          background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)',
                          color: 'rgba(242,237,230,0.7)', fontFamily: 'Space Grotesk, sans-serif',
                          fontWeight: 600, fontSize: '12px', cursor: 'pointer',
                        }}
                      >
                        Msg
                      </button>
                      {(entry.status === 'trial' || entry.status === 'expired') && (
                        <button
                          onClick={() => handleSubscribe(entry)}
                          disabled={checkingOut === entry.id}
                          style={{
                            padding: '7px 12px', borderRadius: '8px', border: 'none',
                            background: '#9B6FE8', color: '#fff', fontFamily: 'Space Grotesk, sans-serif',
                            fontWeight: 700, fontSize: '12px', cursor: checkingOut === entry.id ? 'wait' : 'pointer',
                            opacity: checkingOut === entry.id ? 0.7 : 1,
                          }}
                        >
                          Subscribe
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
