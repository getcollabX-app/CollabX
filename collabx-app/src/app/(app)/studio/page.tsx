'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { AuthLoadingScreen, useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { qt, getTimeoutCount } from '@/lib/queryWithTimeout'

const FILTERS = ['All', 'Available now', 'Solo', 'Couples', 'Editorial', 'Lifestyle', 'Travel']

type StudioCreator = {
  id: string
  profile_id: string
  categories: string[] | null
  roster_price: number | null
  display_name: string | null
  city: string | null
  base_rate: number | null
  avatar_url: string | null
  available_now: boolean | null
  is_boosted: boolean | null
}

export default function StudioPage() {
  const router = useRouter()
  const { profile } = useAuth()
  const [creators, setCreators] = useState<StudioCreator[]>([])
  const [fetching, setFetching] = useState(true)
  const [fetchError, setFetchError] = useState(false)
  const [activeFilter, setActiveFilter] = useState('All')

  const doFetch = async (silent = false) => {
    if (!silent) setFetching(true)
    setFetchError(false)
    try {
      const { data: rpcData, error: rpcErr } = await qt(supabase.rpc('get_weighted_creators'), 6000, 'studio.rpc')
      if (!rpcErr && rpcData) {
        setCreators((rpcData as any[]).filter((row: any) => row.profile_id !== profile?.id).map(row => ({
          id: row.listing_id,
          profile_id: row.profile_id,
          categories: row.categories,
          roster_price: row.roster_price,
          display_name: row.display_name,
          city: row.city,
          base_rate: row.base_rate,
          avatar_url: row.avatar_url,
          available_now: row.available_now,
          is_boosted: row.is_boosted,
        })))
        return
      }

      const { data, error } = await qt(supabase
        .from('creator_listings')
        .select('*, profiles(*)')
        .eq('visible', true)
        .order('is_boosted', { ascending: false })
        .order('created_at', { ascending: false }), 6000, 'studio.listings')
      if (error) { setFetchError(true); return }
      setCreators(((data ?? []) as any[]).filter((row: any) => row.profile_id !== profile?.id).map(row => ({
        id: row.id,
        profile_id: row.profile_id,
        categories: row.categories,
        roster_price: row.roster_price,
        display_name: row.profiles?.display_name,
        city: row.profiles?.city,
        base_rate: row.profiles?.base_rate,
        avatar_url: row.profiles?.avatar_url,
        available_now: row.profiles?.available_now,
        is_boosted: row.is_boosted,
      })))
    } catch {
      setFetchError(true)
    } finally {
      setFetching(false)
    }
  }

  useEffect(() => { doFetch() }, [])

  useEffect(() => {
    const onReturn = async () => { const t = getTimeoutCount(); await doFetch(true); if (getTimeoutCount() > t) window.location.reload() }
    window.addEventListener('cx-return', onReturn)
    return () => window.removeEventListener('cx-return', onReturn)
  }, [])

  if (profile && profile.user_type !== 'studio' && profile.user_type !== 'brand') {
    router.replace('/discover')
    return null
  }

  const filtered = creators.filter(c => {
    if (activeFilter === 'All') return true
    if (activeFilter === 'Available now') return !!c.available_now
    return c.categories?.includes(activeFilter)
  })

  if (fetching) return <AuthLoadingScreen />

  if (fetchError) return (
    <div style={{ background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center' }}>
      <img src="/fox-logo.png" width="60" height="60" style={{ objectFit: 'contain', marginBottom: '20px', opacity: 0.5 }} alt="" />
      <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Something went wrong</p>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif' }}>Check your connection and try again</p>
      <button onClick={() => doFetch()} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Retry</button>
    </div>
  )

  return (
    <div className="page-root" style={{ background: 'var(--bg)' }}>
      <div style={{ paddingBottom: 'calc(var(--bottom-nav-h) + 20px)' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px 20px' }}>

          <div style={{ marginBottom: '20px' }}>
            <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '28px', color: 'var(--text)', margin: '0 0 6px' }}>
              Studios &amp; Brands
            </h1>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
              Discover creators for your next project
            </p>
          </div>

          {/* Filter pills */}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '24px' }}>
            {FILTERS.map(f => (
              <button
                key={f}
                onClick={() => setActiveFilter(f)}
                style={{
                  padding: '6px 14px', borderRadius: '99px', fontSize: '12px', cursor: 'pointer',
                  border: `1px solid ${activeFilter === f ? 'var(--teal)' : 'var(--border)'}`,
                  background: activeFilter === f ? 'rgba(13,148,136,0.1)' : 'transparent',
                  color: activeFilter === f ? 'var(--teal)' : 'var(--text-muted)',
                  fontFamily: 'Space Grotesk, sans-serif', transition: 'all .15s',
                }}
              >{f}</button>
            ))}
          </div>

          {/* Grid */}
          {filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '80px 20px' }}>
              <img src="/fox-logo.png" width="48" height="48" style={{ objectFit: 'contain', marginBottom: '16px', opacity: 0.4 }} alt="" />
              <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                No creators match this filter
              </p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '12px' }}>
              {filtered.map(c => (
                <div
                  key={c.id}
                  onClick={() => router.push('/profile/' + c.profile_id)}
                  style={{
                    borderRadius: '16px', overflow: 'hidden',
                    background: 'var(--card)', border: '1px solid var(--border)',
                    cursor: 'pointer', transition: 'transform .15s',
                  }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(-2px)' }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = 'none' }}
                >
                  {/* Photo 16:9 */}
                  <div style={{ position: 'relative', aspectRatio: '16/9', overflow: 'hidden', background: 'var(--bg)' }}>
                    {c.avatar_url ? (
                      <img src={c.avatar_url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '48px', fontWeight: 300, color: 'rgba(0,0,0,0.08)' }}>
                          {c.display_name?.[0]?.toUpperCase() ?? '?'}
                        </span>
                      </div>
                    )}
                    <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '60%', background: 'linear-gradient(to top, rgba(0,0,0,0.75) 0%, transparent 100%)', pointerEvents: 'none' }} />
                    <div style={{ position: 'absolute', bottom: '10px', left: '12px', right: c.base_rate ? '80px' : '12px' }}>
                      <div style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '16px', color: '#fff', lineHeight: 1.2 }}>
                        {c.display_name ?? 'Creator'}
                      </div>
                      {c.city && (
                        <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.6)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>
                          {c.city}
                        </div>
                      )}
                    </div>
                    {c.base_rate && (
                      <div style={{ position: 'absolute', bottom: '10px', right: '12px', fontSize: '12px', color: '#fff', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>
                        ${c.base_rate.toLocaleString()}
                      </div>
                    )}
                    {c.available_now && (
                      <div style={{ position: 'absolute', top: '10px', right: '10px', width: '8px', height: '8px', borderRadius: '50%', background: '#22c55e', boxShadow: '0 0 6px rgba(34,197,94,0.7)' }} />
                    )}
                  </div>
                  {/* Categories */}
                  {c.categories && c.categories.length > 0 && (
                    <div style={{ padding: '10px 12px', display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                      {c.categories.slice(0, 3).map((cat: string) => (
                        <span key={cat} style={{ padding: '2px 8px', borderRadius: '20px', fontSize: '10px', background: 'var(--border)', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                          {cat}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
