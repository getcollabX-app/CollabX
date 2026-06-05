'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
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
    const { data } = await supabase.from('creator_listings').select('*, profile:profiles(*)').eq('visible', true)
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
      const allMatch = result.filter(c => activeCategories.every(cat => c.categories?.includes(cat)))
      const partial = result.filter(c =>
        !activeCategories.every(cat => c.categories?.includes(cat)) &&
        activeCategories.some(cat => c.categories?.includes(cat))
      )
      result = [...allMatch, ...partial]
    }
    setFiltered(result)
  }

  const toggleCategory = (cat: string) =>
    setActiveCategories(prev => prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat])

  const toggleFav = (id: string) => setFavorites(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })

  const isPartialMatch = (c: any) =>
    activeCategories.length > 0 &&
    !activeCategories.every(cat => c.categories?.includes(cat)) &&
    activeCategories.some(cat => c.categories?.includes(cat))

  const selStyle = {
    padding: '8px 12px', borderRadius: '8px', background: '#111010',
    border: '1px solid rgba(255,255,255,0.08)', fontSize: '12px',
    outline: 'none', cursor: 'pointer', color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif',
  }

  if (loading) return <AuthLoadingScreen />

  return (
    <div className="page-root" style={{ minHeight: '100vh', background: '#0A0908' }}>
      <div style={{ paddingBottom: '80px' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px 16px' }}>

          <div style={{ marginBottom: '20px' }}>
            <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '30px', fontWeight: 600, marginBottom: '4px', color: '#F2EDE6' }}>Browse Creators</h1>
            <p style={{ color: 'rgba(242,237,230,0.65)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>
              {filtered.length} creators{activeCategories.length > 0 && ` · ${activeCategories.join(', ')}`}
            </p>
          </div>

          {/* Filters */}
          <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '12px', padding: '12px 14px', display: 'flex', flexWrap: 'wrap' as const, gap: '8px', alignItems: 'center', marginBottom: '12px' }}>
            <div style={{ flex: 1, minWidth: '160px', position: 'relative' as const }}>
              <svg style={{ position: 'absolute' as const, left: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' as const, opacity: 0.35 }} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
              <input type="text" placeholder="Search creators, styles, locations…" value={search} onChange={e => setSearch(e.target.value)} style={{ width: '100%', padding: '8px 12px 8px 32px', borderRadius: '8px', background: '#181717', border: '1px solid rgba(255,255,255,0.07)', fontSize: '13px', outline: 'none', color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }} />
            </div>
            <select value={city} onChange={e => setCity(e.target.value)} style={selStyle}>{CITIES.map(c => <option key={c} style={{ background: '#111010' }}>{c}</option>)}</select>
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

          {/* Category chips */}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' as const, marginBottom: '24px', alignItems: 'center' }}>
            {activeCategories.length > 0 && (
              <button onClick={() => setActiveCategories([])} style={{ padding: '5px 12px', borderRadius: '20px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.08)', color: '#FFFFFF', fontFamily: 'Space Grotesk, sans-serif' }}>Clear ×</button>
            )}
            {CATEGORIES.map(cat => {
              const active = activeCategories.includes(cat)
              return (
                <button key={cat} onClick={() => toggleCategory(cat)} style={{ padding: '5px 13px', borderRadius: '20px', fontSize: '11px', fontWeight: 500, cursor: 'pointer', transition: 'all .15s', whiteSpace: 'nowrap' as const, border: `1px solid ${active ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.07)'}`, background: active ? 'rgba(255,255,255,0.1)' : 'transparent', color: active ? '#FFFFFF' : 'rgba(242,237,230,0.65)', fontFamily: 'Space Grotesk, sans-serif' }}>{cat}</button>
              )
            })}
          </div>

          {loadingCreators ? (
            <div className="browse-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '8px' }}>
              {[...Array(8)].map((_, i) => (
                <div key={i} style={{ borderRadius: '12px', overflow: 'hidden' }}>
                  <div className="skeleton" style={{ aspectRatio: '3/4' as const }} />
                  <div style={{ padding: '12px', background: '#111010' }}>
                    <div className="skeleton" style={{ height: '14px', marginBottom: '6px', width: '70%' }} />
                    <div className="skeleton" style={{ height: '11px', width: '50%' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '80px 20px' }}>
              <p style={{ fontWeight: 600, fontSize: '15px', marginBottom: '6px', color: 'rgba(242,237,230,0.75)', fontFamily: 'Space Grotesk, sans-serif' }}>No creators found</p>
              <p style={{ fontSize: '13px', color: 'rgba(242,237,230,0.55)', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif' }}>Try adjusting your filters</p>
              {creators.length === 0 && (
                <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '16px', padding: '32px', maxWidth: '400px', margin: '0 auto' }}>
                  <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '24px', fontWeight: 600, color: '#F2EDE6', marginBottom: '8px' }}>Be one of the first creators</div>
                  <p style={{ fontSize: '13px', color: 'rgba(242,237,230,0.65)', marginBottom: '20px', lineHeight: 1.65, fontFamily: 'Space Grotesk, sans-serif' }}>
                    CollabX is just getting started. List your profile for free and get discovered first.
                  </p>
                  <Link href="/signup" style={{ display: 'inline-block', padding: '11px 24px', borderRadius: '10px', background: '#FFFFFF', color: '#0A0908', fontSize: '13px', fontWeight: 600, fontFamily: 'Space Grotesk, sans-serif' }}>List for free →</Link>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Featured creators horizontal scroll */}
              {filtered.length > 0 && (
                <div style={{ marginBottom: '28px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                    <div style={{ fontSize: '11px', fontWeight: 600, color: 'rgba(255,255,255,0.45)', textTransform: 'uppercase', letterSpacing: '1px', fontFamily: 'Space Grotesk, sans-serif' }}>Featured</div>
                    <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.45)', fontFamily: 'Space Grotesk, sans-serif' }}>scroll →</div>
                  </div>
                  <div style={{ display: 'flex', gap: '10px', overflowX: 'auto', paddingBottom: '8px', scrollbarWidth: 'none' as const, msOverflowStyle: 'none' as const }}>
                    {filtered.slice(0, Math.min(8, filtered.length)).map((creator, idx) => {
                      const p = creator.profile
                      const bg = BG_GRADIENTS[idx % BG_GRADIENTS.length]
                      return (
                        <div key={`feat-${creator.id}`} onClick={() => router.push(`/profile/${p?.id}`)} style={{ flexShrink: 0, width: '120px', cursor: 'pointer' }}>
                          <div style={{ width: '120px', height: '160px', borderRadius: '12px', background: bg, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', padding: '10px', position: 'relative', overflow: 'hidden' }}>
                            <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-65%)', fontFamily: 'Cormorant Garamond, serif', fontSize: '56px', fontWeight: 600, color: 'rgba(255,255,255,0.07)', userSelect: 'none', pointerEvents: 'none' }}>
                              {p?.display_name?.[0]?.toUpperCase() ?? '?'}
                            </div>
                            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '60%', background: 'linear-gradient(to top, rgba(10,9,8,0.95) 0%, transparent 100%)' }} />
                            <div style={{ position: 'relative', zIndex: 1 }}>
                              <div style={{ fontSize: '11px', fontWeight: 700, color: '#FFFFFF', fontFamily: 'Space Grotesk, sans-serif' }}>{p?.display_name ?? '—'}</div>
                              {p?.base_rate && <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.7)', fontFamily: 'Space Grotesk, sans-serif' }}>${p.base_rate}</div>}
                            </div>
                            {creator.accept_bookings && <span style={{ position: 'absolute', top: '8px', right: '8px', width: '7px', height: '7px', borderRadius: '50%', background: '#4ADE80', boxShadow: '0 0 6px rgba(74,222,128,0.7)' }} />}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Section divider */}
              {filtered.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 600, color: 'rgba(255,255,255,0.45)', textTransform: 'uppercase', letterSpacing: '1px', fontFamily: 'Space Grotesk, sans-serif' }}>All Creators</div>
                  <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.06)' }} />
                </div>
              )}

              {creators.length < 10 && (
                <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '18px 24px', marginBottom: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '2px', fontFamily: 'Space Grotesk, sans-serif' }}>Be one of the first creators on CollabX</div>
                    <div style={{ fontSize: '12px', color: 'rgba(242,237,230,0.65)', fontFamily: 'Space Grotesk, sans-serif' }}>Early listings get maximum visibility. Free to join.</div>
                  </div>
                  <Link href="/signup" style={{ padding: '9px 20px', borderRadius: '9px', background: '#FFFFFF', color: '#0A0908', fontSize: '12px', fontWeight: 600, fontFamily: 'Space Grotesk, sans-serif', whiteSpace: 'nowrap' as const }}>List for free →</Link>
                </div>
              )}

              <div className="browse-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '8px' }}>
                {filtered.map((creator, idx) => {
                  const p = creator.profile
                  const isFav = favorites.has(creator.id)
                  const bg = BG_GRADIENTS[idx % BG_GRADIENTS.length]
                  const isVerified = p?.user_type === 'verified_creator'
                  const partial = isPartialMatch(creator)
                  const topCats = (creator.categories || []).slice(0, 2)

                  return (
                    <div key={creator.id} className="card-lift" onClick={() => router.push(`/profile/${p?.id}`)} style={{ borderRadius: '12px', overflow: 'hidden', background: '#111010', cursor: 'pointer', opacity: partial ? 0.6 : 1, border: '1px solid rgba(255,255,255,0.07)' }}>

                      {/* Cover */}
                      <div style={{ aspectRatio: '3/4', position: 'relative' as const, background: bg, overflow: 'hidden' }}>
                        <div style={{ position: 'absolute' as const, top: '50%', left: '50%', transform: 'translate(-50%,-60%)', fontFamily: 'Cormorant Garamond, serif', fontSize: '72px', fontWeight: 600, color: 'rgba(255,255,255,0.05)', userSelect: 'none' as const, pointerEvents: 'none' as const }}>
                          {p?.display_name?.[0]?.toUpperCase() ?? '?'}
                        </div>

                        {/* Gradient overlay */}
                        <div style={{ position: 'absolute' as const, bottom: 0, left: 0, right: 0, height: '55%', background: 'linear-gradient(to top, rgba(10,9,8,0.95) 0%, rgba(10,9,8,0.55) 55%, transparent 100%)' }} />

                        {/* Name + rate on cover */}
                        <div style={{ position: 'absolute' as const, bottom: '10px', left: '12px', right: '36px' }}>
                          <div style={{ fontSize: '13px', fontWeight: 700, color: '#FFFFFF', marginBottom: '1px', fontFamily: 'Space Grotesk, sans-serif' }}>{p?.display_name ?? 'Creator'}</div>
                          {p?.base_rate && <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.8)', fontFamily: 'Space Grotesk, sans-serif' }}>${p.base_rate}/session</div>}
                        </div>

                        {/* Badges top-left */}
                        <div style={{ position: 'absolute' as const, top: '8px', left: '8px', display: 'flex', gap: '4px', flexWrap: 'wrap' as const }}>
                          {isVerified && <span style={{ background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(8px)', color: '#FFFFFF', fontSize: '9px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.2)', fontFamily: 'Space Grotesk, sans-serif' }}>Verified</span>}
                          {creator.accept_bookings && <span style={{ display: 'flex', alignItems: 'center', gap: '3px', background: 'rgba(74,222,128,0.15)', backdropFilter: 'blur(8px)', color: '#4ADE80', fontSize: '9px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', border: '1px solid rgba(74,222,128,0.25)', fontFamily: 'Space Grotesk, sans-serif' }}><span style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#4ADE80', display: 'inline-block' }} />Available</span>}
                        </div>

                        {/* Fav top-right */}
                        <button onClick={e => { e.stopPropagation(); toggleFav(creator.id) }} style={{ position: 'absolute' as const, top: '8px', right: '8px', width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(0,0,0,0.45)', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', cursor: 'pointer', color: isFav ? '#F87171' : '#FFFFFF' }}>
                          {isFav ? '♥' : '♡'}
                        </button>
                      </div>

                      {/* Footer */}
                      <div style={{ padding: '10px 12px 12px' }}>
                        <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.55)', marginBottom: '5px', fontFamily: 'Space Grotesk, sans-serif' }}>
                          {p?.location ?? p?.city ?? '—'}{p?.travel_willing && ' · Travels'}
                        </div>
                        {topCats.length > 0 && (
                          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' as const }}>
                            {topCats.map((cat: string) => (
                              <span key={cat} style={{ padding: '2px 7px', borderRadius: '20px', fontSize: '10px', background: 'rgba(255,255,255,0.06)', color: 'rgba(242,237,230,0.65)', border: '1px solid rgba(255,255,255,0.07)', fontFamily: 'Space Grotesk, sans-serif' }}>{cat}</span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
