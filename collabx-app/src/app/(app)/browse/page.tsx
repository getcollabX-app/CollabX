'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import Navbar from '@/components/layout/Navbar'

const CATEGORIES = ['All','Solo','Couples','GG','GB','Group','BDSM & Dom','Roleplay','Fetish & Kink','Outdoor','Lifestyle & GFE','Studio/Pro','Custom']
const CITIES = ['All Cities','LA','NYC','Miami','Atlanta','Vegas','Chicago','Austin','Seattle','Denver','DC']
const BG_GRADIENTS = [
  'linear-gradient(135deg,#2A1F14,#3D2D1A)',
  'linear-gradient(135deg,#14202A,#1A2D3D)',
  'linear-gradient(135deg,#1F2A14,#2A3D1A)',
  'linear-gradient(135deg,#2A1428,#3D1A38)',
  'linear-gradient(135deg,#28201A,#3A2E22)',
  'linear-gradient(135deg,#1A2028,#22283A)',
  'linear-gradient(135deg,#201A2A,#2E2238)',
  'linear-gradient(135deg,#1A2820,#223A28)',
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
  const [activeCategory, setActiveCategory] = useState('All')
  const [viewMode, setViewMode] = useState('grid')
  const [loadingCreators, setLoadingCreators] = useState(true)
  const [favorites, setFavorites] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => { fetchCreators() }, [])
  useEffect(() => { applyFilters() }, [search, city, typeFilter, travelFilter, activeCategory, creators])

  const fetchCreators = async () => {
    const { data } = await supabase
      .from('creator_listings')
      .select(`*, profile:profiles(*)`)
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
    if (activeCategory !== 'All') result = result.filter(c => c.categories?.includes(activeCategory))
    setFiltered(result)
  }

  const toggleFav = (id: string) => {
    setFavorites(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const selStyle = {
    padding: '8px 28px 8px 12px', borderRadius: '8px',
    background: '#1E1915', border: '1.5px solid #2A2318',
    fontSize: '12px', outline: 'none', cursor: 'pointer', color: '#F2EDE6',
    appearance: 'none' as const,
  }

  if (loading) return null

  return (
    <div style={{ minHeight: '100vh', background: '#0A0908' }}>
      <Navbar />
      <div style={{ paddingTop: '58px' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px 20px' }}>

          {/* Breadcrumb */}
          <div style={{ fontSize: '11px', color: '#524C44', marginBottom: '12px' }}>
            <span style={{ cursor: 'pointer', color: '#857D73' }} onClick={() => router.push('/')}>Home</span>
            {' › '}
            <span style={{ color: '#C0B8AE', fontWeight: 500 }}>Browse</span>
          </div>

          {/* Header */}
          <div style={{ marginBottom: '20px' }}>
            <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', fontWeight: 600, marginBottom: '3px', color: '#F2EDE6' }}>
              Browse Creators
            </h1>
            <p style={{ color: '#857D73', fontSize: '13px' }}>
              {filtered.length} verified creators ready to collab or book
            </p>
          </div>

          {/* Filter bar */}
          <div style={{
            background: '#161210', border: '1px solid #2A2318', borderRadius: '13px',
            padding: '13px 14px', display: 'flex', flexWrap: 'wrap' as const, gap: '9px',
            alignItems: 'center', marginBottom: '14px',
          }}>
            {/* Search */}
            <div style={{ flex: 1, minWidth: '150px', position: 'relative' as const }}>
              <span style={{ position: 'absolute' as const, left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#524C44', fontSize: '13px', pointerEvents: 'none' as const }}>🔍</span>
              <input
                type="text"
                placeholder="Search creators, styles, locations..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                style={{
                  width: '100%', padding: '8px 12px 8px 32px', borderRadius: '8px',
                  background: '#1E1915', border: '1.5px solid #2A2318',
                  fontSize: '13px', outline: 'none', color: '#F2EDE6',
                }}
              />
            </div>

            {/* City */}
            <select value={city} onChange={e => setCity(e.target.value)} style={selStyle}>
              {CITIES.map(c => <option key={c} style={{ background: '#1E1915' }}>{c}</option>)}
            </select>

            {/* Type */}
            <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} style={selStyle}>
              <option value="" style={{ background: '#1E1915' }}>👤 All Types</option>
              <option value="verified_creator" style={{ background: '#1E1915' }}>✦ Verified</option>
              <option value="creator" style={{ background: '#1E1915' }}>Creator</option>
            </select>

            {/* Travel */}
            <select value={travelFilter} onChange={e => setTravelFilter(e.target.value)} style={selStyle}>
              <option value="" style={{ background: '#1E1915' }}>✈️ Travel: Any</option>
              <option value="yes" style={{ background: '#1E1915' }}>Will Travel</option>
              <option value="no" style={{ background: '#1E1915' }}>Local Only</option>
            </select>

            {/* View toggle */}
            <div style={{ display: 'flex', border: '1.5px solid #2A2318', borderRadius: '8px', overflow: 'hidden' }}>
              <button
                onClick={() => setViewMode('grid')}
                style={{
                  padding: '7px 11px', border: 'none', cursor: 'pointer', fontSize: '14px',
                  background: viewMode === 'grid' ? '#2A2318' : '#1E1915',
                  color: viewMode === 'grid' ? '#B8895A' : '#857D73',
                }}
              >⊞</button>
              <button
                onClick={() => setViewMode('map')}
                style={{
                  padding: '7px 11px', border: 'none', cursor: 'pointer', fontSize: '14px',
                  background: viewMode === 'map' ? '#2A2318' : '#1E1915',
                  color: viewMode === 'map' ? '#B8895A' : '#857D73',
                }}
              >🗺</button>
            </div>
          </div>

          {/* Category chips */}
          <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap' as const, marginBottom: '20px' }}>
            {CATEGORIES.map(cat => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                style={{
                  padding: '5px 13px', borderRadius: '20px', fontSize: '11px', fontWeight: 500,
                  cursor: 'pointer', transition: 'all .2s', whiteSpace: 'nowrap' as const,
                  border: `1.5px solid ${activeCategory === cat ? '#B8895A' : '#2A2318'}`,
                  background: activeCategory === cat ? 'rgba(184,137,90,0.1)' : '#161210',
                  color: activeCategory === cat ? '#B8895A' : '#857D73',
                }}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Grid */}
          {loadingCreators ? (
            <div style={{ textAlign: 'center', padding: '60px', color: '#857D73' }}>
              Loading creators...
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '60px', color: '#857D73' }}>
              <div style={{ fontSize: '40px', marginBottom: '12px', opacity: 0.4 }}>🔍</div>
              <p style={{ fontWeight: 600, fontSize: '15px', marginBottom: '5px', color: '#C0B8AE' }}>No creators found</p>
              <p style={{ fontSize: '13px' }}>Try adjusting your filters or check back soon</p>
            </div>
          ) : (
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
              gap: '14px',
            }}>
              {filtered.map((creator, idx) => {
                const profile = creator.profile
                const isFav = favorites.has(creator.id)
                const bg = BG_GRADIENTS[idx % BG_GRADIENTS.length]
                const isVerified = profile?.user_type === 'verified_creator'
                return (
                  <div
                    key={creator.id}
                    onClick={() => router.push(`/profile/${profile?.id}`)}
                    style={{
                      borderRadius: '14px', overflow: 'hidden',
                      border: '1px solid #2A2318', background: '#161210',
                      cursor: 'pointer', transition: 'all .25s',
                      display: 'flex', flexDirection: 'column' as const,
                    }}
                    onMouseEnter={e => {
                      (e.currentTarget as HTMLElement).style.transform = 'translateY(-4px)'
                      ;(e.currentTarget as HTMLElement).style.boxShadow = '0 16px 40px rgba(0,0,0,0.4)'
                      ;(e.currentTarget as HTMLElement).style.borderColor = '#3A3025'
                    }}
                    onMouseLeave={e => {
                      (e.currentTarget as HTMLElement).style.transform = 'translateY(0)'
                      ;(e.currentTarget as HTMLElement).style.boxShadow = 'none'
                      ;(e.currentTarget as HTMLElement).style.borderColor = '#2A2318'
                    }}
                  >
                    {/* Cover */}
                    <div style={{ aspectRatio: '3/4', position: 'relative' as const, background: bg, overflow: 'hidden' }}>
                      <div style={{
                        position: 'absolute' as const, top: '50%', left: '50%',
                        transform: 'translate(-50%,-50%)',
                        fontFamily: 'Cormorant Garamond, serif', fontSize: '80px',
                        fontWeight: 600, color: 'rgba(255,255,255,0.07)',
                        userSelect: 'none' as const, pointerEvents: 'none' as const,
                      }}>
                        {profile?.display_name?.[0]?.toUpperCase() ?? '?'}
                      </div>
                      <button
                        onClick={e => { e.stopPropagation(); toggleFav(creator.id) }}
                        style={{
                          position: 'absolute' as const, top: '10px', right: '10px',
                          width: '28px', height: '28px', borderRadius: '50%',
                          background: 'rgba(0,0,0,0.45)', border: 'none',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: '12px', cursor: 'pointer',
                        }}
                      >
                        {isFav ? '❤️' : '🤍'}
                      </button>
                      {isVerified && (
                        <div style={{
                          position: 'absolute' as const, top: '10px', left: '10px',
                          background: 'rgba(184,137,90,0.9)', color: '#fff',
                          fontSize: '10px', fontWeight: 700,
                          padding: '2px 8px', borderRadius: '20px',
                        }}>✦ Verified</div>
                      )}
                    </div>

                    {/* Body */}
                    <div style={{ padding: '11px 12px 13px', borderTop: '1px solid #2A2318', background: '#161210' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                        <span style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const, flex: 1 }}>
                          {profile?.display_name ?? 'Creator'}
                        </span>
                        <span style={{ fontSize: '14px', fontWeight: 700, color: '#B8895A', flexShrink: 0, marginLeft: '6px' }}>
                          {profile?.base_rate ? `$${profile.base_rate}` : 'TBD'}
                        </span>
                      </div>
                      <div style={{ fontSize: '11px', color: '#857D73', marginBottom: '6px' }}>
                        📍 {profile?.location ?? profile?.city ?? 'Location TBD'}
                      </div>
                      <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' as const, alignItems: 'center' }}>
                        {!isVerified && (
                          <span style={{
                            padding: '2px 8px', borderRadius: '20px', fontSize: '10px', fontWeight: 600,
                            background: '#1E1915', color: '#857D73', border: '1px solid #2A2318',
                          }}>Creator</span>
                        )}
                        {profile?.travel_willing && (
                          <span style={{
                            padding: '2px 8px', borderRadius: '20px', fontSize: '10px', fontWeight: 600,
                            background: 'rgba(77,158,120,0.1)', color: '#4D9E78',
                            border: '1px solid rgba(77,158,120,0.2)',
                          }}>✈ Travels</span>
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
    </div>
  )
}