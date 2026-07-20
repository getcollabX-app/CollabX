'use client'

/*
 * SQL — run in Supabase Dashboard → SQL Editor
 * ALTER TABLE roster ADD COLUMN IF NOT EXISTS is_favorite boolean NOT NULL DEFAULT false;
 * CREATE INDEX IF NOT EXISTS roster_favorite_idx ON roster(fan_id, is_favorite);
 */

import { useState, useEffect, useRef, useCallback, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { qt, getTimeoutCount } from '@/lib/queryWithTimeout'

type RosterStatus = 'trial' | 'subscribed' | 'expired'
type FilterTab = 'all' | RosterStatus

type CreatorProfile = {
  id: string
  display_name: string | null
  city: string | null
  avatar_url: string | null
  subscription_price: number | null
}

type RosterEntry = {
  id: string
  fan_id: string
  creator_id: string
  status: RosterStatus
  is_favorite: boolean
  trial_started_at: string | null
  subscribed_at: string | null
  expires_at: string
  created_at: string
  profiles: CreatorProfile
}

type LastMessage = {
  content: string
  created_at: string
  sender_id: string
}

function daysLeft(expiresAt: string): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
}

function formatTime(iso: string): string {
  const d = new Date(iso)
  const diff = (Date.now() - d.getTime()) / 1000
  if (diff < 60) return 'now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m`
  if (diff < 86400) return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
  return `${d.getMonth() + 1}/${d.getDate()}`
}

// ─── Favorites story circle ───────────────────────────────────────────────────
function StoryCircle({ entry, onTap, onLongPress }: { entry: RosterEntry; onTap: () => void; onLongPress: () => void }) {
  const p = entry.profiles
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const firedRef = useRef(false)

  const handlePointerDown = () => {
    firedRef.current = false
    timerRef.current = setTimeout(() => {
      firedRef.current = true
      onLongPress()
    }, 500)
  }
  const handlePointerUp = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    if (!firedRef.current) onTap()
  }
  const handlePointerCancel = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
  }

  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px', flexShrink: 0, cursor: 'pointer' }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
    >
      <div style={{
        width: '52px', height: '52px', borderRadius: '50%', padding: '2px',
        background: 'conic-gradient(var(--teal) 0%, #2dd4bf 50%, var(--teal) 100%)',
      }}>
        <div style={{
          width: '100%', height: '100%', borderRadius: '50%',
          border: '2px solid var(--bg)', overflow: 'hidden',
          background: 'var(--card)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          {p.avatar_url ? (
            <img src={p.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', fontWeight: 300, color: 'var(--text-muted)' }}>
              {p.display_name?.[0]?.toUpperCase() ?? '?'}
            </span>
          )}
        </div>
      </div>
      <span style={{
        fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif',
        maxWidth: '52px', textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>
        {p.display_name?.split(' ')[0] ?? 'Creator'}
      </span>
    </div>
  )
}

// ─── Avatar circle (message list) ─────────────────────────────────────────────
function AvatarCircle({ profile, subscribed }: { profile: CreatorProfile; subscribed: boolean }) {
  const inner = (
    <div style={{
      width: '100%', height: '100%', borderRadius: '50%',
      border: subscribed ? '2px solid var(--bg)' : '1px solid var(--border)',
      background: 'var(--card)', overflow: 'hidden',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      {profile.avatar_url ? (
        <img src={profile.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '13px', fontWeight: 300, color: 'var(--text-muted)' }}>
          {profile.display_name?.[0]?.toUpperCase() ?? '?'}
        </span>
      )}
    </div>
  )

  if (subscribed) {
    return (
      <div style={{
        width: '40px', height: '40px', borderRadius: '50%', flexShrink: 0, padding: '2px',
        background: 'conic-gradient(var(--teal) 0%, #2dd4bf 50%, var(--teal) 100%)',
      }}>
        {inner}
      </div>
    )
  }
  return (
    <div style={{ width: '36px', height: '36px', borderRadius: '50%', flexShrink: 0 }}>
      {inner}
    </div>
  )
}

// ─── Main page inner ──────────────────────────────────────────────────────────
function RosterPageInner() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()

  const [roster, setRoster] = useState<RosterEntry[]>([])
  const [lastMessages, setLastMessages] = useState<Record<string, LastMessage>>({})
  const [convIdsByCreator, setConvIdsByCreator] = useState<Record<string, string>>({})
  const [fetching, setFetching] = useState(true)
  const [fetchError, setFetchError] = useState(false)
  const [tab, setTab] = useState<FilterTab>('all')
  const [showBanner, setShowBanner] = useState(false)

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (searchParams.get('sent') === '1') setShowBanner(true)
  }, [searchParams])

  useEffect(() => {
    if (user) fetchAll()
  }, [user])

  useEffect(() => {
    if (!user) return
    const onReturn = async () => { const t = getTimeoutCount(); await fetchAll(); if (getTimeoutCount() > t) window.location.reload() }
    window.addEventListener('cx-return', onReturn)
    return () => window.removeEventListener('cx-return', onReturn)
  }, [user])

  const fetchAll = async () => {
    if (!user) return
    try {

    const { data: rosterData, error: rosterErr } = await qt(supabase
      .from('roster')
      .select('*, profiles!roster_creator_id_fkey(id, display_name, city, avatar_url, subscription_price)')
      .eq('fan_id', user.id)
      .order('created_at', { ascending: false }), 6000, 'roster.roster')

    if (rosterErr) { setFetchError(true); setFetching(false); return }

    const { data: convData } = await qt(supabase
      .from('conversations')
      .select('id, participant_1, participant_2')
      .or(`participant_1.eq.${user.id},participant_2.eq.${user.id}`), 6000, 'roster.convs')

    const convByCreator: Record<string, string> = {}
    const convIds: string[] = []
    const creatorByConv: Record<string, string> = {}

    convData?.forEach(conv => {
      const otherId = conv.participant_1 === user.id ? conv.participant_2 : conv.participant_1
      convByCreator[otherId] = conv.id
      convIds.push(conv.id)
      creatorByConv[conv.id] = otherId
    })

    if (convIds.length > 0) {
      const { data: msgs } = await qt(supabase
        .from('messages')
        .select('conversation_id, content, created_at, sender_id')
        .in('conversation_id', convIds)
        .order('created_at', { ascending: false })
        .limit(500), 6000, 'roster.msgs')

      const msgMap: Record<string, LastMessage> = {}
      msgs?.forEach(msg => {
        const creatorId = creatorByConv[msg.conversation_id]
        if (creatorId && !msgMap[creatorId]) {
          msgMap[creatorId] = { content: msg.content, created_at: msg.created_at, sender_id: msg.sender_id }
        }
      })
      setLastMessages(msgMap)
    }

    if (rosterData) setRoster(rosterData as unknown as RosterEntry[])
    setConvIdsByCreator(convByCreator)
    setFetching(false)

    } catch {
      setFetchError(true)
      setFetching(false)
    }
  }

  const toggleFavorite = useCallback(async (entry: RosterEntry) => {
    const newVal = !entry.is_favorite
    setRoster(prev => prev.map(r => r.id === entry.id ? { ...r, is_favorite: newVal } : r))
    await supabase.from('roster').update({ is_favorite: newVal }).eq('id', entry.id)
    if (newVal && user) {
      try {
        await supabase.from('notifications').insert({
          user_id: entry.creator_id,
          type: 'roster_favorite',
          from_user_id: user.id,
          message: 'Someone added you to their favorites',
          read: false,
        })
      } catch {
        // notifications table may not exist
      }
    }
  }, [user])

  const navigateToConv = (entry: RosterEntry) => {
    router.push(`/chat?creator=${entry.creator_id}`)
  }

  useEffect(() => {
    const handlePopState = () => { if (!document.referrer) router.replace('/discover') }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [router])

  if (loading || fetching) return <AuthLoadingScreen />

  if (fetchError) return (
    <div style={{ background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center' }}>
      <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Something went wrong</p>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif' }}>Check your connection and try again</p>
      <button onClick={() => { setFetchError(false); fetchAll() }} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontSize: '13px', cursor: 'pointer', marginBottom: '12px', fontFamily: 'Space Grotesk, sans-serif' }}>Retry</button>
      <button onClick={() => router.push('/discover')} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>← Back to Discover</button>
    </div>
  )

  const favorites = roster.filter(r => r.is_favorite)
  const filtered = tab === 'all' ? roster : roster.filter(r => r.status === tab)

  const counts: Record<FilterTab, number> = {
    all: roster.length,
    subscribed: roster.filter(r => r.status === 'subscribed').length,
    trial: roster.filter(r => r.status === 'trial').length,
    expired: roster.filter(r => r.status === 'expired').length,
  }

  const TABS: { key: FilterTab; label: string }[] = [
    { key: 'all',        label: 'All' },
    { key: 'subscribed', label: 'Subscribed' },
    { key: 'trial',      label: 'Trial' },
    { key: 'expired',    label: 'Expired' },
  ]

  return (
    <div style={{ background: 'var(--bg)' }}>

      {/* Post-first-message banner */}
      {showBanner && (
        <div style={{
          margin: '0', padding: '10px 16px 10px 14px',
          borderLeft: '3px solid var(--teal)',
          background: 'rgba(13,148,136,0.07)',
          display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px',
        }}>
          <p style={{ fontSize: '12px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6, margin: 0 }}>
            Creators prioritize messages from subscribers and bookers. Subscribe or book to move to the top.
          </p>
          <button
            onClick={() => setShowBanner(false)}
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '18px', padding: 0, lineHeight: 1, flexShrink: 0 }}
          >
            ×
          </button>
        </div>
      )}

      <div style={{ maxWidth: '640px', margin: '0 auto', padding: '20px 16px 0' }}>

        <h1 style={{
          fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
          fontSize: '24px', color: 'var(--text)', margin: '0 0 20px',
        }}>
          Roster
        </h1>

        {/* Favorites row */}
        {favorites.length > 0 && (
          <div style={{ marginBottom: '20px' }}>
            <div style={{
              fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)',
              fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase',
              letterSpacing: '0.8px', marginBottom: '10px',
            }}>
              Favorites
            </div>
            <div style={{ display: 'flex', gap: '14px', overflowX: 'auto', paddingBottom: '4px' }}>
              {favorites.map(entry => (
                <StoryCircle
                  key={entry.id}
                  entry={entry}
                  onTap={() => router.push(`/profile/${entry.profiles.id}`)}
                  onLongPress={() => toggleFavorite(entry)}
                />
              ))}
            </div>
          </div>
        )}

        {/* Filter tabs */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', marginBottom: '0' }}>
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              style={{
                padding: '9px 12px', background: 'none', border: 'none',
                cursor: 'pointer',
                color: tab === key ? 'var(--teal)' : 'var(--text-muted)',
                fontFamily: 'Space Grotesk, sans-serif',
                fontWeight: tab === key ? 500 : 400,
                fontSize: '13px',
                borderBottom: `2px solid ${tab === key ? 'var(--teal)' : 'transparent'}`,
                marginBottom: '-1px',
                transition: 'color 0.15s, border-color 0.15s',
                whiteSpace: 'nowrap',
              }}
            >
              {label}
              {counts[key] > 0 && (
                <span style={{ marginLeft: '5px', fontSize: '10px', opacity: 0.55 }}>
                  {counts[key]}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Empty state */}
        {roster.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '64px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '40px', marginBottom: '14px' }}>👥</div>
            <p style={{
              fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
              fontSize: '22px', color: 'var(--text)', margin: '0 0 8px',
            }}>
              Your Roster is empty
            </p>
            <p style={{
              fontSize: '13px', color: 'var(--text-muted)',
              fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 24px', maxWidth: '220px', lineHeight: 1.5,
            }}>
              Discover creators and swipe right to add them
            </p>
            <button
              onClick={() => router.push('/discover')}
              style={{
                padding: '12px 28px', borderRadius: '12px', border: 'none',
                background: 'var(--teal)', color: '#fff',
                fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500,
                fontSize: '14px', cursor: 'pointer',
              }}
            >
              Discover Creators
            </button>
          </div>

        ) : filtered.length === 0 ? (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px' }}>
            No {tab} creators
          </div>

        ) : (
          <div>
            {filtered.map(entry => {
              const p = entry.profiles
              if (!p?.id) return null // creator was deleted/banned
              const lastMsg = lastMessages[p.id]
              const isSub = entry.status === 'subscribed'
              const isTrial = entry.status === 'trial'
              const isExpired = entry.status === 'expired'
              const days = isTrial ? daysLeft(entry.expires_at) : null

              return (
                <div
                  key={entry.id}
                  onClick={() => navigateToConv(entry)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '12px',
                    padding: '14px 0', cursor: 'pointer',
                    borderBottom: '1px solid var(--border)',
                    opacity: isExpired ? 0.55 : 1,
                  }}
                >
                  <AvatarCircle profile={p} subscribed={isSub} />

                  {/* Text */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                      <span style={{
                        fontFamily: 'Space Grotesk, sans-serif', fontWeight: 400,
                        fontSize: '14px', color: 'var(--text)',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>
                        {p.display_name ?? 'Creator'}
                      </span>
                      {isTrial && days !== null && (
                        <span style={{
                          fontSize: '10px', padding: '1px 6px', borderRadius: '8px', flexShrink: 0,
                          background: 'rgba(245,158,11,0.1)', color: '#f59e0b',
                          fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500,
                        }}>
                          {days}d left
                        </span>
                      )}
                      {isExpired && (
                        <span style={{
                          fontSize: '10px', padding: '1px 6px', borderRadius: '8px', flexShrink: 0,
                          background: 'var(--border)', color: 'var(--text-muted)',
                          fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500,
                        }}>
                          expired
                        </span>
                      )}
                    </div>
                    <p style={{
                      fontSize: '11px', color: 'var(--text-muted)', margin: 0,
                      fontFamily: 'Space Grotesk, sans-serif',
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>
                      {lastMsg ? lastMsg.content : 'Tap to send a message'}
                    </p>
                  </div>

                  {/* Timestamp + star */}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px', flexShrink: 0 }}>
                    {lastMsg && (
                      <span style={{ fontSize: '9px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                        {formatTime(lastMsg.created_at)}
                      </span>
                    )}
                    <button
                      onClick={e => { e.stopPropagation(); toggleFavorite(entry) }}
                      style={{
                        background: 'none', border: 'none', cursor: 'pointer',
                        padding: '2px', lineHeight: 1, fontSize: '16px',
                        color: entry.is_favorite ? '#f59e0b' : 'var(--text-muted)',
                        opacity: entry.is_favorite ? 1 : 0.3,
                        transition: 'color 0.15s, opacity 0.15s',
                      }}
                    >
                      ★
                    </button>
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

export default function RosterPage() {
  return (
    <Suspense>
      <RosterPageInner />
    </Suspense>
  )
}
