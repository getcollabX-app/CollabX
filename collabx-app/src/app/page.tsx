'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

const CITY_DATA = [
  { name: 'All Cities', aliases: ['all'] },
  { name: 'LA', aliases: ['la', 'los angeles', 'los', 'l.a', 'california'] },
  { name: 'NYC', aliases: ['nyc', 'new york', 'ny', 'n.y', 'manhattan'] },
  { name: 'Miami', aliases: ['miami', 'miam', 'mia', 'florida'] },
  { name: 'Atlanta', aliases: ['atlanta', 'atl', 'georgia'] },
  { name: 'Vegas', aliases: ['vegas', 'las vegas', 'veg', 'lv', 'nevada'] },
  { name: 'Chicago', aliases: ['chicago', 'chi', 'chic', 'illinois'] },
  { name: 'Austin', aliases: ['austin', 'aus', 'texas'] },
  { name: 'Seattle', aliases: ['seattle', 'sea', 'washington'] },
  { name: 'Denver', aliases: ['denver', 'den', 'colorado'] },
  { name: 'DC', aliases: ['dc', 'washington dc', 'wash', 'd.c'] },
  { name: 'London', aliases: ['london', 'lon', 'uk'] },
  { name: 'Toronto', aliases: ['toronto', 'tor', 'canada'] },
  { name: 'Sydney', aliases: ['sydney', 'syd', 'australia'] },
]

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

function fuzzyCities(input: string) {
  if (!input.trim()) return CITY_DATA
  const q = input.toLowerCase().trim()
  return CITY_DATA.filter(c => {
    if (c.name.toLowerCase().includes(q)) return true
    return c.aliases.some(a => a.includes(q))
  })
}

export default function HomePage() {
  const { user, profile } = useAuth()
  const router = useRouter()

  const [creators, setCreators] = useState<any[]>([])
  const [filtered, setFiltered] = useState<any[]>([])
  const [search, setSearch] = useState('')
  const [city, setCity] = useState('All Cities')
  const [cityInput, setCityInput] = useState('')
  const [showCityDropdown, setShowCityDropdown] = useState(false)
  const [typeFilter, setTypeFilter] = useState('')
  const [travelFilter, setTravelFilter] = useState('')
  const [loadingCreators, setLoadingCreators] = useState(true)
  const [favorites, setFavorites] = useState<Set<string>>(new Set())
  const cityRef = useRef<HTMLDivElement>(null)
  const [ageVerified, setAgeVerified] = useState(false)

  // No redirect for logged-in users — they stay on this page

  useEffect(() => {
    if (localStorage.getItem('collabx-age-verified') === 'true') setAgeVerified(true)
  }, [])

  useEffect(() => { fetchCreators() }, [])
  useEffect(() => { applyFilters() }, [search, city, typeFilter, travelFilter, creators])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (cityRef.current && !cityRef.current.contains(e.target as Node)) {
        setShowCityDropdown(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const fetchCreators = async () => {
    fetch('/api/boosts/expire', { method: 'POST' }).catch(() => {})
    const { data, error } = await supabase
      .from('creator_listings')
      .select('*, profile:profiles(*)')
      .eq('visible', true)
      .order('is_boosted', { ascending: false })
      .order('boost_expires_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
    if (error) console.error('Creator listings query failed:', error)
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
    setFiltered(result)
  }

  const selectCity = (name: string) => {
    setCity(name)
    setCityInput(name === 'All Cities' ? '' : name)
    setShowCityDropdown(false)
  }

  const toggleFav = (id: string) => setFavorites(prev => {
    const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n
  })

  const handleListFree = () => {
    if (user) router.push('/profile')
    else router.push('/signup')
  }

  const cityMatches = fuzzyCities(cityInput)

  const selStyle: React.CSSProperties = {
    padding: '8px 12px', borderRadius: '8px', background: '#111010',
    border: '1px solid rgba(255,255,255,0.08)', fontSize: '12px',
    outline: 'none', cursor: 'pointer', color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif',
  }

  return (
    <div className="page-root" style={{ minHeight: '100vh', background: '#0A0908', color: '#F2EDE6' }}>

      {/* Age verification gate */}
      {!ageVerified && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 9999,
          background: 'rgba(10,9,8,0.88)', backdropFilter: 'blur(20px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '20px',
        }}>
          <div style={{
            background: '#111010', borderRadius: '20px',
            border: '1px solid rgba(255,255,255,0.09)',
            padding: '44px 40px', maxWidth: '420px', width: '100%',
            boxShadow: '0 24px 80px rgba(0,0,0,0.7)',
            textAlign: 'center',
          }}>
            <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', fontWeight: 600, color: '#F2EDE6', marginBottom: '16px' }}>
              Collab<span style={{ color: '#FFFFFF' }}>X</span>
            </div>
            <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '72px', fontWeight: 700, color: '#FFFFFF', lineHeight: 1, marginBottom: '20px' }}>
              18+
            </div>
            <p style={{ fontSize: '14px', color: 'rgba(242,237,230,0.65)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6, marginBottom: '32px' }}>
              This platform contains adult content. You must be 18 or older to enter.
            </p>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                onClick={() => { localStorage.setItem('collabx-age-verified', 'true'); setAgeVerified(true) }}
                style={{
                  flex: 1, padding: '13px', borderRadius: '10px', border: 'none',
                  background: '#FFFFFF', color: '#0A0908', fontSize: '14px', fontWeight: 600,
                  cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
                }}
              >
                I am 18 or older
              </button>
              <button
                onClick={() => { window.location.href = 'https://www.google.com' }}
                style={{
                  flex: 1, padding: '13px', borderRadius: '10px',
                  border: '1px solid rgba(255,255,255,0.1)',
                  background: 'transparent', color: 'rgba(242,237,230,0.55)',
                  fontSize: '14px', fontWeight: 500,
                  cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
                }}
              >
                Exit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Frosted glass top bar — only for logged-out visitors (logged-in users get SideNav's top bar) */}
      {!user && (
        <header style={{
          position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
          height: '56px', display: 'flex', alignItems: 'center',
          justifyContent: 'space-between', padding: '0 24px',
          background: 'rgba(10,9,8,0.92)', backdropFilter: 'blur(20px)',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{
              width: '24px', height: '24px', borderRadius: '6px', background: '#FFFFFF',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontFamily: 'Cormorant Garamond, serif', fontWeight: 700, fontSize: '11px', color: '#0A0908',
            }}>CX</div>
            <span style={{ fontFamily: 'Cormorant Garamond, serif', fontWeight: 700, fontSize: '18px', color: '#F2EDE6', letterSpacing: '-0.4px' }}>
              Collab<span style={{ color: '#FFFFFF', fontStyle: 'italic' }}>X</span>
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Link href="/signin" style={{ padding: '7px 16px', borderRadius: '9px', fontSize: '13px', fontWeight: 500, border: '1px solid rgba(255,255,255,0.12)', background: 'transparent', color: 'rgba(255,255,255,0.7)' }}>Sign In</Link>
            <Link href="/signup" style={{ padding: '7px 16px', borderRadius: '9px', fontSize: '13px', fontWeight: 600, background: '#FFFFFF', color: '#0A0908' }}>Join Free</Link>
          </div>
        </header>
      )}

      {/* Browse grid — same experience as /browse */}
      <div style={{ paddingBottom: '80px', paddingTop: user ? '0' : '56px' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px 16px 0' }}>

          <div style={{ marginBottom: '20px' }}>
            <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '30px', fontWeight: 600, marginBottom: '4px', color: '#F2EDE6' }}>Browse Creators</h1>
            <p style={{ color: 'rgba(242,237,230,0.65)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>
              {filtered.length} creators
            </p>
          </div>

          {/* Filters */}
          <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '12px', padding: '12px 14px', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginBottom: '24px' }}>
            <div style={{ flex: 1, minWidth: '160px', position: 'relative' }}>
              <svg style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', opacity: 0.35 }} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
              <input
                type="text"
                placeholder="Search creators, styles, locations…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                style={{ width: '100%', padding: '8px 12px 8px 32px', borderRadius: '8px', background: '#181717', border: '1px solid rgba(255,255,255,0.07)', fontSize: '13px', outline: 'none', color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }}
              />
            </div>

            <div ref={cityRef} style={{ position: 'relative', minWidth: '140px' }}>
              <input
                type="text"
                placeholder="City…"
                value={cityInput}
                onChange={e => {
                  setCityInput(e.target.value)
                  setShowCityDropdown(true)
                  if (!e.target.value) setCity('All Cities')
                }}
                onFocus={() => setShowCityDropdown(true)}
                style={{ ...selStyle, cursor: 'text', width: '100%' }}
              />
              {showCityDropdown && (
                <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 50, background: '#181717', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '8px', maxHeight: '220px', overflowY: 'auto', boxShadow: '0 8px 24px rgba(0,0,0,0.5)' }}>
                  {cityMatches.length === 0 ? (
                    <div style={{ padding: '10px 12px', fontSize: '12px', color: 'rgba(242,237,230,0.45)', fontFamily: 'Space Grotesk, sans-serif' }}>Not available in this city yet</div>
                  ) : cityMatches.map(c => (
                    <div
                      key={c.name}
                      onMouseDown={() => selectCity(c.name)}
                      style={{ padding: '9px 12px', fontSize: '12px', cursor: 'pointer', color: city === c.name ? '#FFFFFF' : 'rgba(242,237,230,0.75)', background: city === c.name ? 'rgba(255,255,255,0.08)' : 'transparent', fontFamily: 'Space Grotesk, sans-serif' }}
                      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.05)' }}
                      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = city === c.name ? 'rgba(255,255,255,0.08)' : 'transparent' }}
                    >
                      {c.name}
                    </div>
                  ))}
                </div>
              )}
            </div>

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

          {loadingCreators ? (
            <div className="browse-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '8px' }}>
              {[...Array(8)].map((_, i) => (
                <div key={i} style={{ borderRadius: '12px', overflow: 'hidden' }}>
                  <div className="skeleton" style={{ aspectRatio: '3/4' }} />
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
                  <button onClick={handleListFree} style={{ padding: '11px 24px', borderRadius: '10px', background: '#FFFFFF', color: '#0A0908', fontSize: '13px', fontWeight: 600, fontFamily: 'Space Grotesk, sans-serif', border: 'none', cursor: 'pointer' }}>
                    List for free →
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Featured creators horizontal scroll */}
              <div style={{ marginBottom: '28px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 600, color: 'rgba(255,255,255,0.45)', textTransform: 'uppercase', letterSpacing: '1px', fontFamily: 'Space Grotesk, sans-serif' }}>Featured</div>
                  <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.45)', fontFamily: 'Space Grotesk, sans-serif' }}>scroll →</div>
                </div>
                <div style={{ display: 'flex', gap: '10px', overflowX: 'auto', paddingBottom: '8px', scrollbarWidth: 'none' }}>
                  {filtered.slice(0, Math.min(8, filtered.length)).map((creator, idx) => {
                    const p = creator.profile
                    const bg = BG_GRADIENTS[idx % BG_GRADIENTS.length]
                    const isBoosted = creator.is_boosted && creator.boost_expires_at && new Date(creator.boost_expires_at) > new Date()
                    return (
                      <div key={`feat-${creator.id}`} onClick={() => router.push(`/profile/${p?.id}`)} style={{ flexShrink: 0, width: '120px', cursor: 'pointer' }}>
                        <div style={{ width: '120px', height: '160px', borderRadius: '12px', background: bg, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', padding: '10px', position: 'relative', overflow: 'hidden' }}>
                          {p?.avatar_url && <img src={p.avatar_url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
                          <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-65%)', fontFamily: 'Cormorant Garamond, serif', fontSize: '56px', fontWeight: 600, color: 'rgba(255,255,255,0.07)', userSelect: 'none', pointerEvents: 'none' }}>
                            {p?.display_name?.[0]?.toUpperCase() ?? '?'}
                          </div>
                          <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '60%', background: 'linear-gradient(to top, rgba(10,9,8,0.95) 0%, transparent 100%)' }} />
                          <div style={{ position: 'relative', zIndex: 1 }}>
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#FFFFFF', fontFamily: 'Space Grotesk, sans-serif' }}>{p?.display_name ?? '—'}</div>
                            {p?.base_rate && <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.7)', fontFamily: 'Space Grotesk, sans-serif' }}>${p.base_rate}</div>}
                          </div>
                          {isBoosted && <span style={{ position: 'absolute', top: '8px', left: '8px', fontSize: '9px', fontWeight: 700, color: '#F59E0B', background: 'rgba(245,158,11,0.15)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: '20px', padding: '2px 6px', fontFamily: 'Space Grotesk, sans-serif', backdropFilter: 'blur(8px)' }}>⚡ Boosted</span>}
                          {creator.accept_bookings && <span style={{ position: 'absolute', top: '8px', right: '8px', width: '7px', height: '7px', borderRadius: '50%', background: '#4ADE80', boxShadow: '0 0 6px rgba(74,222,128,0.7)' }} />}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                <div style={{ fontSize: '11px', fontWeight: 600, color: 'rgba(255,255,255,0.45)', textTransform: 'uppercase', letterSpacing: '1px', fontFamily: 'Space Grotesk, sans-serif' }}>All Creators</div>
                <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.06)' }} />
              </div>

              {creators.length < 10 && (
                <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '18px 24px', marginBottom: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '2px', fontFamily: 'Space Grotesk, sans-serif' }}>Be one of the first creators on CollabX</div>
                    <div style={{ fontSize: '12px', color: 'rgba(242,237,230,0.65)', fontFamily: 'Space Grotesk, sans-serif' }}>Early listings get maximum visibility. Free to join.</div>
                  </div>
                  <button onClick={handleListFree} style={{ padding: '9px 20px', borderRadius: '9px', background: '#FFFFFF', color: '#0A0908', fontSize: '12px', fontWeight: 600, fontFamily: 'Space Grotesk, sans-serif', whiteSpace: 'nowrap', border: 'none', cursor: 'pointer' }}>
                    List for free →
                  </button>
                </div>
              )}

              <div className="browse-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '8px' }}>
                {filtered.map((creator, idx) => {
                  const p = creator.profile
                  const isFav = favorites.has(creator.id)
                  const bg = BG_GRADIENTS[idx % BG_GRADIENTS.length]
                  const isVerified = p?.user_type === 'verified_creator'
                  const isBoosted = creator.is_boosted && creator.boost_expires_at && new Date(creator.boost_expires_at) > new Date()
                  const topCats = (creator.categories || []).slice(0, 2)

                  return (
                    <div
                      key={creator.id}
                      className="card-lift"
                      onClick={() => router.push(`/profile/${p?.id}`)}
                      style={{ borderRadius: '12px', overflow: 'hidden', background: '#111010', cursor: 'pointer', border: '1px solid rgba(255,255,255,0.07)' }}
                    >
                      {/* Cover */}
                      <div style={{ aspectRatio: '3/4', position: 'relative', background: bg, overflow: 'hidden' }}>
                        {p?.avatar_url && <img src={p.avatar_url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
                        <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-60%)', fontFamily: 'Cormorant Garamond, serif', fontSize: '72px', fontWeight: 600, color: 'rgba(255,255,255,0.05)', userSelect: 'none', pointerEvents: 'none' }}>
                          {p?.display_name?.[0]?.toUpperCase() ?? '?'}
                        </div>
                        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '55%', background: 'linear-gradient(to top, rgba(10,9,8,0.95) 0%, rgba(10,9,8,0.55) 55%, transparent 100%)' }} />
                        {/* Name + rate — fully visible */}
                        <div style={{ position: 'absolute', bottom: '10px', left: '12px', right: '36px' }}>
                          <div style={{ fontSize: '13px', fontWeight: 700, color: '#FFFFFF', marginBottom: '1px', fontFamily: 'Space Grotesk, sans-serif' }}>{p?.display_name ?? 'Creator'}</div>
                          {p?.base_rate && <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.8)', fontFamily: 'Space Grotesk, sans-serif' }}>${p.base_rate}/session</div>}
                        </div>
                        <div style={{ position: 'absolute', top: '8px', left: '8px', display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                          {isBoosted && <span style={{ background: 'rgba(245,158,11,0.15)', backdropFilter: 'blur(8px)', color: '#F59E0B', fontSize: '9px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', border: '1px solid rgba(245,158,11,0.3)', fontFamily: 'Space Grotesk, sans-serif' }}>⚡ Boosted</span>}
                          {isVerified && <span style={{ background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(8px)', color: '#FFFFFF', fontSize: '9px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.2)', fontFamily: 'Space Grotesk, sans-serif' }}>Verified</span>}
                          {creator.accept_bookings && <span style={{ display: 'flex', alignItems: 'center', gap: '3px', background: 'rgba(74,222,128,0.15)', backdropFilter: 'blur(8px)', color: '#4ADE80', fontSize: '9px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', border: '1px solid rgba(74,222,128,0.25)', fontFamily: 'Space Grotesk, sans-serif' }}><span style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#4ADE80', display: 'inline-block' }} />Available</span>}
                        </div>
                        <button
                          onClick={e => { e.stopPropagation(); toggleFav(creator.id) }}
                          style={{ position: 'absolute', top: '8px', right: '8px', width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(0,0,0,0.45)', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', cursor: 'pointer', color: isFav ? '#F87171' : '#FFFFFF' }}
                        >
                          {isFav ? '♥' : '♡'}
                        </button>
                      </div>
                      {/* Footer — fully visible */}
                      <div style={{ padding: '10px 12px 12px' }}>
                        <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.55)', marginBottom: '5px', fontFamily: 'Space Grotesk, sans-serif' }}>
                          {p?.location ?? p?.city ?? '—'}{p?.travel_willing && ' · Travels'}
                        </div>
                        {topCats.length > 0 && (
                          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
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
