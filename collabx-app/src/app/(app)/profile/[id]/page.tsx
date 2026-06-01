'use client'

import { useEffect, useState } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import Navbar from '@/components/layout/Navbar'

const CONTENT_EMOJIS = ['🎬','✨','🌟','💫','🔥','🎭','🌴','⭐','💎','🌺']
const BG_GRADIENTS = [
  'linear-gradient(135deg,#2A1F14,#3D2D1A)',
  'linear-gradient(135deg,#14202A,#1A2D3D)',
  'linear-gradient(135deg,#1F2A14,#2A3D1A)',
  'linear-gradient(135deg,#2A1428,#3D1A38)',
]

export default function CreatorProfilePage() {
  const { user, profile: myProfile, loading } = useAuth()
  const router = useRouter()
  const params = useParams()
  const id = params.id as string

  const [creator, setCreator] = useState<any>(null)
  const [listing, setListing] = useState<any>(null)
  const [loadingProfile, setLoadingProfile] = useState(true)
  const [bidAmount, setBidAmount] = useState('')
  const [shootDate, setShootDate] = useState('')
  const [contentType, setContentType] = useState('Solo')
  const [notes, setNotes] = useState('')
  const [bookingLoading, setBookingLoading] = useState(false)
  const [bookingSuccess, setBookingSuccess] = useState(false)
  const [bookingError, setBookingError] = useState('')
  const [activeTab, setActiveTab] = useState<'public' | 'private'>('public')
  const [isSubscribed, setIsSubscribed] = useState(false)

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (id) fetchCreator()
  }, [id])

  const fetchCreator = async () => {
    const { data: profileData } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', id)
      .single()

    const { data: listingData } = await supabase
      .from('creator_listings')
      .select('*')
      .eq('profile_id', id)
      .single()

    if (profileData) {
      setCreator(profileData)
      setBidAmount(profileData.base_rate?.toString() ?? '')
    }
    if (listingData) setListing(listingData)
    setLoadingProfile(false)
  }

  const handleBooking = async () => {
    if (!user || !creator) return
    if (!shootDate) { setBookingError('Please select a shoot date'); return }
    if (!bidAmount || isNaN(Number(bidAmount))) { setBookingError('Please enter a valid amount'); return }

    setBookingLoading(true)
    setBookingError('')

    const total = parseInt(bidAmount, 10)
    if (isNaN(total) || total <= 0) {
      setBookingError('Please enter a valid amount')
      setBookingLoading(false)
      return
    }
    const { error } = await supabase.from('bookings').insert({
      booker_id: user.id,
      creator_id: creator.id,
      shoot_date: shootDate,
      content_type: contentType,
      notes: notes || null,
      total_amount: total,
      escrow_held: Math.round(total * 0.8),
      released_amount:0,
      bid_amount: total,
      status: 'pending',
    })

    if (error) {
      setBookingError(error.message)
    } else {
      setBookingSuccess(true)
    }
    setBookingLoading(false)
  }

  const handleMessage = async () => {
    if (!user || !creator) return

    const { data: existing } = await supabase
      .from('conversations')
      .select('id')
      .or(`and(participant_1.eq.${user.id},participant_2.eq.${creator.id}),and(participant_1.eq.${creator.id},participant_2.eq.${user.id})`)
      .maybeSingle()

    if (existing) {
      router.push(`/messages?conv=${existing.id}`)
      return
    }

    const { data: newConv, error } = await supabase
      .from('conversations')
      .insert({ participant_1: user.id, participant_2: creator.id, is_ghost: false })
      .select()
      .single()

    if (error) { console.error(error); return }
    router.push(`/messages?conv=${newConv.id}`)
  }

  if (loading || loadingProfile) return null

  if (!creator) return (
    <div style={{ minHeight: '100vh', background: '#0A0908' }}>
      <Navbar />
      <div style={{ paddingTop: '58px', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '80vh' }}>
        <div style={{ textAlign: 'center', color: '#857D73' }}>
          <div style={{ fontSize: '40px', marginBottom: '12px' }}>🔍</div>
          <p style={{ fontSize: '16px', fontWeight: 600, color: '#C0B8AE' }}>Creator not found</p>
          <button onClick={() => router.push('/browse')} style={{ marginTop: '16px', padding: '9px 20px', borderRadius: '9px', border: '1px solid #2A2318', background: 'transparent', color: '#857D73', cursor: 'pointer', fontSize: '13px' }}>
            ← Back to Browse
          </button>
        </div>
      </div>
    </div>
  )

  const isVerified = creator.user_type === 'verified_creator'
  const initials = creator.display_name?.[0]?.toUpperCase() ?? '?'

  return (
    <div style={{ minHeight: '100vh', background: '#0A0908' }}>
      <Navbar />
      <div style={{ paddingTop: '58px' }}>
        <div style={{ maxWidth: '960px', margin: '0 auto', padding: '24px 20px' }}>

          {/* Back */}
          <button
            onClick={() => router.push('/browse')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#857D73', fontSize: '13px', background: 'none', border: 'none', cursor: 'pointer', marginBottom: '20px', padding: 0 }}
          >
            ← Back to Browse
          </button>

          {/* Profile header */}
          <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto', gap: '20px', alignItems: 'start', marginBottom: '28px' }}>
            {/* Avatar */}
            <div style={{
              width: '88px', height: '88px', borderRadius: '14px', flexShrink: 0,
              background: BG_GRADIENTS[0],
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontFamily: 'Cormorant Garamond, serif', fontSize: '36px', fontWeight: 600, color: 'rgba(255,255,255,0.15)',
              border: '1px solid #2A2318',
            }}>
              {initials}
            </div>

            {/* Info */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px', flexWrap: 'wrap' }}>
                <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '26px', fontWeight: 600, color: '#F2EDE6' }}>
                  {creator.display_name}
                </h1>
                {isVerified && (
                  <span style={{ background: 'rgba(184,137,90,0.9)', color: '#fff', fontSize: '10px', fontWeight: 700, padding: '2px 9px', borderRadius: '20px' }}>
                    ✦ Verified
                  </span>
                )}
              </div>
              <div style={{ fontSize: '12px', color: '#857D73', marginBottom: '10px' }}>
                📍 {creator.location ?? creator.city ?? 'Location not set'}
                {creator.travel_willing && ' · ✈️ Travels'}
              </div>
              {/* Trust badges */}
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
                <span style={{ padding: '3px 9px', borderRadius: '20px', fontSize: '11px', fontWeight: 600, background: 'rgba(77,158,120,0.1)', color: '#4D9E78', border: '1px solid rgba(77,158,120,0.2)' }}>📧 Email Verified</span>
                {creator.of_handle && <span style={{ padding: '3px 9px', borderRadius: '20px', fontSize: '11px', fontWeight: 600, background: 'rgba(77,98,196,0.1)', color: '#6D8EC4', border: '1px solid rgba(77,98,196,0.2)' }}>🔗 Socials Linked</span>}
                {isVerified && <span style={{ padding: '3px 9px', borderRadius: '20px', fontSize: '11px', fontWeight: 600, background: 'rgba(184,137,90,0.1)', color: '#B8895A', border: '1px solid rgba(184,137,90,0.2)' }}>✦ CollabX Verified</span>}
              </div>
              {/* Stats */}
              <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
                {[
                  { v: listing?.total_collabs ?? 0, l: 'Collabs' },
                  { v: listing?.rating ?? '—', l: 'Rating' },
                  { v: creator.response_time ?? '< 2hrs', l: 'Response' },
                ].map(({ v, l }) => (
                  <div key={l}>
                    <div style={{ fontSize: '17px', fontWeight: 700, color: '#B8895A' }}>{v}{l === 'Rating' && v !== '—' ? '★' : ''}</div>
                    <div style={{ fontSize: '10px', color: '#524C44', textTransform: 'uppercase', letterSpacing: '0.3px' }}>{l}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Verify socials */}
            {(creator.of_handle || creator.x_handle) && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {creator.of_handle && (
                  <a href={`https://onlyfans.com/${creator.of_handle}`} target="_blank" rel="noopener noreferrer" style={{ padding: '5px 12px', borderRadius: '8px', fontSize: '11px', fontWeight: 600, background: '#1E1915', border: '1px solid #2A2318', color: '#B8895A', textDecoration: 'none' }}>
                    OF ↗
                  </a>
                )}
                {creator.x_handle && (
                  <a href={`https://x.com/${creator.x_handle.replace('@','')}`} target="_blank" rel="noopener noreferrer" style={{ padding: '5px 12px', borderRadius: '8px', fontSize: '11px', fontWeight: 600, background: '#1E1915', border: '1px solid #2A2318', color: '#B8895A', textDecoration: 'none' }}>
                    X ↗
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Body grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: '20px', alignItems: 'start' }}>
            <div>
              {/* About */}
              {creator.bio && (
                <div style={{ background: '#161210', border: '1px solid #2A2318', borderRadius: '13px', padding: '20px', marginBottom: '14px' }}>
                  <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '10px' }}>About</h3>
                  <p style={{ fontSize: '13px', color: '#C0B8AE', lineHeight: 1.7 }}>{creator.bio}</p>
                </div>
              )}

              {/* Categories */}
              {listing?.categories?.length > 0 && (
                <div style={{ background: '#161210', border: '1px solid #2A2318', borderRadius: '13px', padding: '20px', marginBottom: '14px' }}>
                  <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '12px' }}>Content Categories</h3>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {listing.categories.map((cat: string) => (
                      <span key={cat} style={{ padding: '4px 11px', borderRadius: '20px', fontSize: '11px', background: 'rgba(184,137,90,0.08)', color: '#B8895A', border: '1px solid rgba(184,137,90,0.2)' }}>{cat}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* Catalogue */}
              <div style={{ background: '#161210', border: '1px solid #2A2318', borderRadius: '13px', padding: '20px' }}>
                {/* Tabs */}
                <div style={{ display: 'flex', gap: '0', marginBottom: '16px', border: '1px solid #2A2318', borderRadius: '9px', overflow: 'hidden' }}>
                  {(['public', 'private'] as const).map(tab => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      style={{
                        flex: 1, padding: '9px', fontSize: '12px', fontWeight: 600,
                        border: 'none', cursor: 'pointer', transition: 'all .2s',
                        background: activeTab === tab ? '#2A2318' : '#1E1915',
                        color: activeTab === tab ? '#B8895A' : '#857D73',
                      }}
                    >
                      {tab === 'public' ? '🎬 Public Samples' : '🔒 Private Catalogue'}
                    </button>
                  ))}
                </div>

                {activeTab === 'public' && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '8px' }}>
                    {CONTENT_EMOJIS.slice(0, 4).map((e, i) => (
                      <div key={i} style={{ aspectRatio: '1', borderRadius: '10px', background: '#1E1915', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '28px', border: '1px solid #2A2318', cursor: 'pointer' }}>
                        {e}
                      </div>
                    ))}
                  </div>
                )}

                {activeTab === 'private' && (
                  <>
                    {isSubscribed ? (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '8px' }}>
                        {CONTENT_EMOJIS.slice(4).map((e, i) => (
                          <div key={i} style={{ aspectRatio: '1', borderRadius: '10px', background: '#1E1915', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '28px', border: '1px solid #2A2318' }}>
                            {e}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ textAlign: 'center', padding: '30px 20px', background: '#1E1915', borderRadius: '10px', border: '1px solid #2A2318' }}>
                        <div style={{ fontSize: '32px', marginBottom: '10px' }}>🔒</div>
                        <h4 style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '6px' }}>Private Catalogue</h4>
                        <p style={{ fontSize: '12px', color: '#857D73', marginBottom: '16px', lineHeight: 1.5 }}>
                          Subscribe to unlock all private content from {creator.display_name}
                        </p>
                        <button
                          onClick={() => setIsSubscribed(true)}
                          style={{
                            padding: '9px 20px', borderRadius: '9px', border: 'none', cursor: 'pointer',
                            background: 'linear-gradient(135deg,#9A6E3F,#B8895A)', color: '#fff',
                            fontSize: '13px', fontWeight: 600,
                          }}
                        >
                          Subscribe · {creator.subscription_price ? `$${creator.subscription_price}/mo` : '$19.99/mo'}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Booking card */}
            <div style={{ background: '#161210', border: '1px solid #2A2318', borderRadius: '14px', padding: '20px', position: 'sticky', top: '70px' }}>
              <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '30px', fontWeight: 600, color: '#B8895A', marginBottom: '2px' }}>
                ${creator.base_rate ?? 'TBD'}
              </div>
              <div style={{ fontSize: '12px', color: '#857D73', marginBottom: '14px' }}>per session · negotiable</div>

              {/* Escrow guarantee */}
              <div style={{ background: 'rgba(77,158,120,0.07)', border: '1px solid rgba(77,158,120,0.18)', borderRadius: '9px', padding: '10px 12px', marginBottom: '14px', fontSize: '11px', color: '#4D9E78', display: 'flex', alignItems: 'center', gap: '6px' }}>
                🛡️ Payment protected by CollabX Escrow
              </div>

              {bookingSuccess ? (
                <div style={{ textAlign: 'center', padding: '20px', background: 'rgba(77,158,120,0.07)', borderRadius: '10px', border: '1px solid rgba(77,158,120,0.2)' }}>
                  <div style={{ fontSize: '28px', marginBottom: '8px' }}>✅</div>
                  <p style={{ fontSize: '14px', fontWeight: 600, color: '#4D9E78', marginBottom: '4px' }}>Booking Request Sent!</p>
                  <p style={{ fontSize: '12px', color: '#857D73' }}>The creator will respond shortly.</p>
                </div>
              ) : (
                <>
                  {bookingError && (
                    <div style={{ background: 'rgba(224,85,85,0.08)', border: '1px solid rgba(224,85,85,0.2)', borderRadius: '9px', padding: '9px 12px', marginBottom: '12px', fontSize: '12px', color: '#E05555' }}>
                      {bookingError}
                    </div>
                  )}

                  {/* Bid */}
                  <div style={{ marginBottom: '12px' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#857D73', marginBottom: '5px', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Your Offer ($)</label>
                    <input
                      type="number"
                      value={bidAmount}
                      onChange={e => setBidAmount(e.target.value)}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', background: '#1E1915', border: '1.5px solid #2A2318', color: '#F2EDE6', fontSize: '14px', outline: 'none' }}
                    />
                  </div>

                  {/* Date */}
                  <div style={{ marginBottom: '12px' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#857D73', marginBottom: '5px', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Shoot Date</label>
                    <input
                      type="date"
                      value={shootDate}
                      onChange={e => setShootDate(e.target.value)}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', background: '#1E1915', border: '1.5px solid #2A2318', color: '#F2EDE6', fontSize: '13px', outline: 'none' }}
                    />
                  </div>

                  {/* Content type */}
                  <div style={{ marginBottom: '12px' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#857D73', marginBottom: '5px', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Content Type</label>
                    <select
                      value={contentType}
                      onChange={e => setContentType(e.target.value)}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', background: '#1E1915', border: '1.5px solid #2A2318', color: '#F2EDE6', fontSize: '13px', outline: 'none', appearance: 'none' }}
                    >
                      {['Solo','Couples','GG','GB','Group','BDSM & Dom','Roleplay','Fetish & Kink','Outdoor','Lifestyle & GFE','Studio/Pro','Custom'].map(c => (
                        <option key={c} style={{ background: '#1E1915' }}>{c}</option>
                      ))}
                    </select>
                  </div>

                  {/* Notes */}
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#857D73', marginBottom: '5px', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Notes</label>
                    <textarea
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                      rows={2}
                      placeholder="Tell the creator what you have in mind..."
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', background: '#1E1915', border: '1.5px solid #2A2318', color: '#F2EDE6', fontSize: '13px', outline: 'none', resize: 'none' }}
                    />
                  </div>

                  <button
                    onClick={handleBooking}
                    disabled={bookingLoading}
                    style={{
                      width: '100%', padding: '12px', borderRadius: '10px', border: 'none',
                      background: 'linear-gradient(135deg,#9A6E3F,#B8895A)', color: '#fff',
                      fontSize: '14px', fontWeight: 600, cursor: bookingLoading ? 'not-allowed' : 'pointer',
                      opacity: bookingLoading ? 0.7 : 1, marginBottom: '8px',
                    }}
                  >
                    {bookingLoading ? 'Sending...' : 'Book Now · Escrow Protected'}
                  </button>

                  <button
                    onClick={handleMessage}
                    style={{
                      width: '100%', padding: '10px', borderRadius: '10px',
                      border: '1px solid #2A2318', background: 'transparent',
                      color: '#857D73', fontSize: '13px', fontWeight: 500, cursor: 'pointer',
                    }}
                  >
                    💬 Send Message
                  </button>

                  <p style={{ fontSize: '10px', color: '#524C44', textAlign: 'center', marginTop: '10px', lineHeight: 1.5 }}>
                    20% secures booking · 80% released after shoot verification
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}