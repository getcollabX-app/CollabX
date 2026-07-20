'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { qt, getTimeoutCount } from '@/lib/queryWithTimeout'
import VerifiedBadge from '@/components/VerifiedBadge'

export default function AvailableNowPage() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const [creators, setCreators] = useState<any[]>([])
  const [loadingCreators, setLoadingCreators] = useState(true)

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    fetchAvailable()
  }, [])

  useEffect(() => {
    const onReturn = async () => { const t = getTimeoutCount(); await fetchAvailable(); if (getTimeoutCount() > t) window.location.reload() }
    window.addEventListener('cx-return', onReturn)
    return () => window.removeEventListener('cx-return', onReturn)
  }, [])

  const fetchAvailable = async () => {
    try {
      const { data } = await qt(supabase
        .from('creator_listings')
        .select('*, profile:profiles(*)')
        .eq('visible', true)
        .eq('accept_bookings', true), 6000, 'available.creators')
      if (data) {
        const userId = (await qt(supabase.auth.getUser(), 3000, 'available.user')).data.user?.id
        setCreators(userId ? data.filter((c: any) => c.profile_id !== userId) : data)
      }
    } catch {
    } finally {
      setLoadingCreators(false)
    }
  }

  const handleMessage = async (creatorId: string) => {
    if (!user) return
    const { data: existing } = await supabase
      .from('conversations')
      .select('id')
      .or(`and(participant_1.eq.${user.id},participant_2.eq.${creatorId}),and(participant_1.eq.${creatorId},participant_2.eq.${user.id})`)
      .maybeSingle()

    if (existing) {
      router.push(`/chat?conv=${existing.id}`)
      return
    }
    const { data: newConv } = await supabase
      .from('conversations')
      .insert({ participant_1: user.id, participant_2: creatorId, is_ghost: false })
      .select()
      .single()
    if (newConv) router.push(`/chat?conv=${newConv.id}`)
  }

  if (loading) return <AuthLoadingScreen />

  return (
    <div style={{ background: '#0A0908', paddingBottom: 'calc(var(--bottom-nav-h) + 20px)' }}>
      <div style={{ maxWidth: '680px', margin: '0 auto', padding: '28px 20px' }}>

        {/* Header */}
        <div style={{ marginBottom: '28px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
            <span style={{
              width: '8px', height: '8px', borderRadius: '50%',
              background: '#4ADE80', display: 'inline-block',
              boxShadow: '0 0 8px rgba(74,222,128,0.6)',
            }} />
            <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', fontWeight: 600, color: '#F2EDE6' }}>
              Available Now
            </h1>
          </div>
          <p style={{ fontSize: '13px', color: 'rgba(242,237,230,0.65)' }}>
            Creators ready to connect right now
          </p>
        </div>

        {loadingCreators ? (
          <div style={{ textAlign: 'center', padding: '60px', color: 'rgba(242,237,230,0.5)', fontSize: '13px' }}>
            Loading…
          </div>
        ) : creators.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '80px 20px' }}>
            <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: 'rgba(74,222,128,0.07)', border: '1px solid rgba(74,222,128,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
              <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'rgba(74,222,128,0.35)', display: 'inline-block' }} />
            </div>
            <h3 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '24px', fontWeight: 600, color: '#F2EDE6', marginBottom: '8px' }}>
              All quiet right now
            </h3>
            <p style={{ fontSize: '14px', color: 'rgba(242,237,230,0.65)', marginBottom: '6px', lineHeight: 1.65, fontFamily: 'Space Grotesk, sans-serif' }}>
              No creators available at the moment.
            </p>
            <p style={{ fontSize: '13px', color: 'rgba(242,237,230,0.45)', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif' }}>
              Check back soon or browse the full catalogue.
            </p>
            <button
              onClick={() => router.push('/discover')}
              style={{ padding: '11px 24px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.12)', background: 'transparent', color: 'rgba(242,237,230,0.75)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}
            >
              Browse all creators
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {creators.map(c => {
              const p = c.profile
              return (
                <div
                  key={c.id}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '14px',
                    padding: '16px',
                    background: '#111010',
                    border: '1px solid rgba(255,255,255,0.06)',
                    borderRadius: '12px',
                  }}
                >
                  {/* Avatar */}
                  <div style={{
                    width: '48px', height: '48px', borderRadius: '50%', flexShrink: 0,
                    background: '#1F1E1E',
                    border: '1px solid rgba(255,255,255,0.08)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontFamily: 'Cormorant Garamond, serif', fontSize: '20px', fontWeight: 600, color: 'rgba(255,255,255,0.3)',
                    position: 'relative',
                  }}>
                    {p?.display_name?.[0]?.toUpperCase() ?? '?'}
                    <span style={{
                      position: 'absolute', bottom: '1px', right: '1px',
                      width: '10px', height: '10px', borderRadius: '50%',
                      background: '#4ADE80',
                      border: '2px solid #0A0908',
                    }} />
                  </div>

                  {/* Info */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '3px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {p?.display_name ?? 'Creator'}
                      {p?.user_type === 'verified_creator' && <VerifiedBadge size={16} />}
                    </div>
                    <div style={{ fontSize: '12px', color: 'rgba(242,237,230,0.65)' }}>
                      {p?.location ?? p?.city ?? 'Location not set'}
                      {p?.base_rate ? ` · $${p.base_rate}/session` : ''}
                    </div>
                  </div>

                  {/* Actions */}
                  <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
                    <button
                      onClick={() => handleMessage(p?.id)}
                      style={{
                        padding: '8px 14px', borderRadius: '8px', fontSize: '12px', fontWeight: 600,
                        border: '1px solid rgba(255,255,255,0.12)', background: 'transparent',
                        color: '#F2EDE6', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
                      }}
                    >
                      Chat
                    </button>
                    <button
                      onClick={() => router.push(`/profile/${p?.id}`)}
                      style={{
                        padding: '8px 14px', borderRadius: '8px', fontSize: '12px', fontWeight: 600,
                        border: 'none', background: '#FFFFFF',
                        color: '#0A0908', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
                      }}
                    >
                      Book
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
