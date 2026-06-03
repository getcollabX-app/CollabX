'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

const CATEGORIES = ['Solo','Couples','GG','GB','Group','BDSM & Dom','Roleplay','Fetish & Kink','Outdoor','Lifestyle & GFE','Studio/Pro','Custom']
const CITIES = ['All Cities','LA','NYC','Miami','Atlanta','Vegas','Chicago','Austin','Seattle','Denver','DC']
const BG_GRADIENTS = [
  'linear-gradient(135deg,#1A1A2E,#16213E)',
  'linear-gradient(135deg,#1A1A1A,#2D1B2E)',
  'linear-gradient(135deg,#0D1B2A,#1B2838)',
  'linear-gradient(135deg,#1A0A0A,#2E1414)',
  'linear-gradient(135deg,#0A1A0A,#142E14)',
  'linear-gradient(135deg,#1A1A0A,#2E2E14)',
  'linear-gradient(135deg,#1A0A1A,#2E142E)',
  'linear-gradient(135deg,#0A1A1A,#14282E)',
]

export default function BrowsePage() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const [creators, setCreators] = useState<any[]>([])
  const [filtered, setFiltered] = useState<any[]>([])
  const [search, setSearch] = useState('')
  const [city, setCity] = useState('All Cities')
  const [typeFilter, setTypeFilter] = useState('')
  const [travelFilter, setTravelFilter] = useState('')
  const [activeCategories, setActiveCategories] = useState<string[]>([])
  const [loadingCreators, setLoadingCreators] = useState(true)
  const [favorites, setFavorites] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => { fetchCreators() }, [])
  useEffect(() => { applyFilters() }, [search, city, typeFilter, travelFilter, activeCategories, creators])

  const fetchCreators = async () => {
    const { data } = await supabase
      .from('creator_listings')
      .select('*, profile:profiles(*)')
      .eq('visible', true)
    if (data) setCreators(data)
    setLoadingCreators(false)
  }

  const applyFilters = () => {
    let result = [...creators]
    if (search) {
      const q = search.toLowerCase()
      result = result.filter(c =>
        c.profile?.display_name?.toLowerCase().includes(q) ||
        c.profile?.location?.toLowerCase().includes(q) ||
        c.categories?.some((cat: string) => cat.toLowerCase().includes(q))
      )
    }
    if (city !== 'All Cities') result = result.filter(c => c.profile?.city === city)
    if (typeFilter) result = result.filter(c => c.profile?.user_type === typeFilter)
    if (travelFilter === 'yes') result = result.filter(c => c.profile?.travel_willing === true)
    if (travelFilter === 'no') result = result.filter(c => !c.profile?.travel_willing)

    if (activeCategories.length > 0) {
      // Sort: all-match first, partial-match below
      const allMatch = result.filter(c =>
        activeCategories.every(cat => c.categories?.includes(cat))
      )
      const partialMatch = result.filter(c =>
        !activeCategories.every(cat => c.categories?.includes(cat)) &&
        activeCategories.some(cat => c.categories?.includes(cat))
      )
      result = [...allMatch, ...partialMatch]
    }

    setFiltered(result)
  }

  const toggleCategory = (cat: string) => {
    setActiveCategories(prev =>
      prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]
    )
  }

  const toggleFav = (id: string) => {
    setFavorites(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const selStyle = {
    padding: '8px 12px', borderRadius: '8px',
    background: '#111010', border: '1px solid rgba(255,255,255,0.08)',
    fontSize: '12px', outline: 'none', cursor: 'pointer', color: '#F2EDE6',
    fontFamily: 'Space Grotesk, sans-serif',
  }

  if (loading) return null

  // For partial-match highlighting when filters active
  const isPartialMatch = (creator: any) =>
    activeCategories.length > 0 &&
    !activeCategories.every(cat => creator.categories?.includes(cat)) &&
    activeCategories.some(cat => creator.categories?.includes(cat))

  return (
    <div style={{ minHeight: '100vh', background: '#0A0908' }}>
      <div style={{ paddingBottom: '80px' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px 20px' }}>

          {/* Header */}
          <div style={{ marginBottom: '20px' }}>
            <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '30px', fontWeight: 600, marginBottom: '4px', color: '#F2EDE6' }}>
              Browse Creators
            </h1>
            <p style={{ color: 'rgba(242,237,230,0.4)', fontSize: '13px' }}>
              {filtered.length} creators
              {activeCategories.length > 0 && ` · ${activeCategories.join(', ')}`}
            </p>
          </div>

          {/* Filter bar */}
          <div style={{
            background: '#111010', border: '1px solid rgba(255,255,255,0.07)',
            borderRadius: '12px', padding: '12px 14px',
            display: 'flex', flexWrap: 'wrap' as const, gap: '8px',
            alignItems: 'center', marginBottom: '12px',
          }}>
            <div style={{ flex: 1, minWidth: '160px', position: 'relative' as const }}>
              <svg style={{ position: 'absolute' as const, left: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' as const, opacity: 0.3 }} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
              <input
                type="text"
                placeholder="Search creators, styles, locations…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                style={{
                  width: '100%', padding: '8px 12px 8px 32px', borderRadius: '8px',
                  background: '#181717', border: '1px solid rgba(255,255,255,0.07)',
                  fontSize: '13px', outline: 'none', color: '#F2EDE6',
                  fontFamily: 'Space Grotesk, sans-serif',
                }}
              />
            </div>
            <select value={city} onChange={e => setCity(e.target.value)} style={selStyle}>
              {CITIES.map(c => <option key={c} style={{ background: '#111010' }}>{c}</option>)}
            </select>
            <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} style={selStyle}>
              <option value="" style={{ background: '#111010' }}>All Types</option>
              <option value="verified_creator" style={{ background: '#111010' }}>Verified</option>
              <option value="creator" style={{ background: '#111010' }}>Creator</option>
            </select>
            <select value={travelFilter} onChange={e => setTravelFilter(e.target.value)} style={selStyle}>
              <option value="" style={{ background: '#111010' }}>Travel: Any</option>
              <option value="yes" style={{ background: '#111010' }}>Will Travel</option>
              <option value="no" style={{ background: '#111010' }}>Local Only</option>
            </select>
          </div>

          {/* Category chips — multi-select */}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' as const, marginBottom: '24px', alignItems: 'center' }}>
            {activeCategories.length > 0 && (
              <button
                onClick={() => setActiveCategories([])}
                style={{
                  padding: '5px 12px', borderRadius: '20px', fontSize: '11px', fontWeight: 600,
                  cursor: 'pointer', border: '1px solid rgba(255,255,255,0.2)',
                  background: 'rgba(255,255,255,0.08)', color: '#FFFFFF',
                  fontFamily: 'Space Grotesk, sans-serif',
                }}
              >
                Clear ×
              </button>
            )}
            {CATEGORIES.map(cat => {
              const active = activeCategories.includes(cat)
              return (
                <button
                  key={cat}
                  onClick={() => toggleCategory(cat)}
                  style={{
                    padding: '5px 13px', borderRadius: '20px', fontSize: '11px', fontWeight: 500,
                    cursor: 'pointer', transition: 'all .15s', whiteSpace: 'nowrap' as const,
                    border: `1px solid ${active ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.07)'}`,
                    background: active ? 'rgba(255,255,255,0.1)' : 'transparent',
                    color: active ? '#FFFFFF' : 'rgba(242,237,230,0.4)',
                    fontFamily: 'Space Grotesk, sans-serif',
                  }}
                >
                  {cat}
                </button>
              )
            })}
          </div>

          {/* Grid */}
          {loadingCreators ? (
            <div style={{ textAlign: 'center', padding: '80px', color: 'rgba(242,237,230,0.3)', fontSize: '13px' }}>
              Loading…
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '80px 20px' }}>
              <p style={{ fontWeight: 600, fontSize: '15px', marginBottom: '6px', color: 'rgba(242,237,230,0.6)' }}>No creators found</p>
              <p style={{ fontSize: '13px', color: 'rgba(242,237,230,0.35)' }}>Try adjusting your filters</p>
            </div>
          ) : (
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))',
              gap: '2px',
            }}>
              {filtered.map((creator, idx) => {
                const profile = creator.profile
                const isFav = favorites.has(creator.id)
                const bg = BG_GRADIENTS[idx % BG_GRADIENTS.length]
                const isVerified = profile?.user_type === 'verified_creator'
                const partial = isPartialMatch(creator)
                return (
                  <div
                    key={creator.id}
                    onClick={() => router.push(`/profile/${profile?.id}`)}
                    style={{
                      overflow: 'hidden',
                      background: '#111010',
                      cursor: 'pointer',
                      opacity: partial ? 0.55 : 1,
                      transition: 'opacity .15s',
                      borderRadius: '2px',
                    }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.opacity = '1' }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.opacity = partial ? '0.55' : '1' }}
                  >
                    {/* Cover */}
                    <div style={{ aspectRatio: '3/4', position: 'relative' as const, background: bg, overflow: 'hidden' }}>
                      <div style={{
                        position: 'absolute' as const, top: '50%', left: '50%',
                        transform: 'translate(-50%,-50%)',
                        fontFamily: 'Cormorant Garamond, serif', fontSize: '80px',
                        fontWeight: 600, color: 'rgba(255,255,255,0.05)',
                        userSelect: 'none' as const, pointerEvents: 'none' as const,
                      }}>
                        {profile?.display_name?.[0]?.toUpperCase() ?? '?'}
                      </div>
                      <button
                        onClick={e => { e.stopPropagation(); toggleFav(creator.id) }}
                        style={{
                          position: 'absolute' as const, top: '10px', right: '10px',
                          width: '28px', height: '28px', borderRadius: '50%',
                          background: 'rgba(0,0,0,0.5)', border: 'none',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: '13px', cursor: 'pointer',
                        }}
                      >
                        {isFav ? '♥' : '♡'}
                      </button>
                      {isVerified && (
                        <div style={{
                          position: 'absolute' as const, top: '10px', left: '10px',
                          background: 'rgba(255,255,255,0.12)', backdropFilter: 'blur(8px)',
                          color: '#FFFFFF', fontSize: '10px', fontWeight: 600,
                          padding: '3px 9px', borderRadius: '20px',
                          border: '1px solid rgba(255,255,255,0.2)',
                          fontFamily: 'Space Grotesk, sans-serif',
                        }}>Verified</div>
                      )}
                      {partial && (
                        <div style={{
                          position: 'absolute' as const, bottom: '10px', left: '10px',
                          background: 'rgba(255,255,255,0.07)', backdropFilter: 'blur(8px)',
                          color: 'rgba(255,255,255,0.5)', fontSize: '10px', fontWeight: 500,
                          padding: '2px 8px', borderRadius: '20px',
                          border: '1px solid rgba(255,255,255,0.1)',
                          fontFamily: 'Space Grotesk, sans-serif',
                        }}>partial match</div>
                      )}
                    </div>

                    {/* Body */}
                    <div style={{ padding: '12px 13px 14px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '3px' }}>
                        <span style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const, flex: 1 }}>
                          {profile?.display_name ?? 'Creator'}
                        </span>
                        <span style={{ fontSize: '13px', fontWeight: 600, color: 'rgba(242,237,230,0.7)', flexShrink: 0, marginLeft: '8px' }}>
                          {profile?.base_rate ? `$${profile.base_rate}` : '—'}
                        </span>
                      </div>
                      <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.35)' }}>
                        {profile?.location ?? profile?.city ?? '—'}
                        {profile?.travel_willing && ' · Travels'}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
