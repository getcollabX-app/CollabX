'use client'

import { useEffect, useState, Suspense } from 'react'
import { useRouter, useParams, useSearchParams } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { startCheckout } from '@/lib/checkout'

const CONTENT_GRADIENTS = [
  'linear-gradient(135deg,#1A1A2E,#2D1B2E)',
  'linear-gradient(135deg,#1A0A0A,#2E1414)',
  'linear-gradient(135deg,#0A1A0A,#142E14)',
  'linear-gradient(135deg,#0D1B2A,#1B2838)',
  'linear-gradient(135deg,#1A1A0A,#2E2E14)',
  'linear-gradient(135deg,#1A0A1A,#2E142E)',
]
const BG_GRADIENTS = [
  'linear-gradient(135deg,#1A1A2E,#16213E)',
  'linear-gradient(135deg,#1A1A1A,#2D1B2E)',
  'linear-gradient(135deg,#0D1B2A,#1B2838)',
  'linear-gradient(135deg,#1A0A0A,#2E1414)',
]

function CreatorProfilePage() {
  const { user, profile: myProfile, loading } = useAuth()
  const router = useRouter()
  const params = useParams()
  const searchParams = useSearchParams()
  const id = params.id as string

  const [creator, setCreator] = useState<any>(null)
  const [listing, setListing] = useState<any>(null)
  const [loadingProfile, setLoadingProfile] = useState(true)
  const [bidAmount, setBidAmount] = useState('')
  const [shootDate, setShootDate] = useState('')
  const [contentType, setContentType] = useState('Solo')
  const [notes, setNotes] = useState('')
  const [bookingLoading, setBookingLoading] = useState(false)
  const [bookingError, setBookingError] = useState('')
  const [activeTab, setActiveTab] = useState<'public' | 'vault'>('public')
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [subLoading, setSubLoading] = useState(false)

  useEffect(() => {
    if (id) fetchCreator()
  }, [id])

  // Handle Stripe payment success redirect
  useEffect(() => {
    if (searchParams.get('payment') === 'success') {
      setIsSubscribed(true)
      setActiveTab('vault')
    }
  }, [searchParams])

  // Check existing subscription
  useEffect(() => {
    if (user && id) checkSubscription()
  }, [user, id])

  const fetchCreator = async () => {
    try {
      const [{ data: profileData }, { data: listingData }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', id).single(),
        supabase.from('creator_listings').select('*').eq('profile_id', id).single(),
      ])
      if (profileData) {
        setCreator(profileData)
        setBidAmount(profileData.base_rate?.toString() ?? '')
      }
      if (listingData) setListing(listingData)
    } finally {
      setLoadingProfile(false)
    }
  }

  const checkSubscription = async () => {
    // Check new content_access table
    const { data: access } = await supabase
      .from('content_access')
      .select('user_id')
      .eq('creator_id', id)
      .eq('user_id', user!.id)
      .maybeSingle()
    if (access) { setIsSubscribed(true); return }

    // Legacy fallback: NOWPayments subscriptions
    const { data: sub } = await supabase
      .from('subscriptions')
      .select('id')
      .eq('creator_id', id)
      .eq('subscriber_id', user!.id)
      .eq('active', true)
      .maybeSingle()
    if (sub) setIsSubscribed(true)
  }

  const handleBooking = async () => {
    if (!user) { router.push(`/signin?redirect=/profile/${id}`); return }
    if (!creator) return
    if (!shootDate) { setBookingError('Please select a shoot date'); return }
    const total = parseInt(bidAmount, 10)
    if (!total || total <= 0) { setBookingError('Please enter a valid amount'); return }

    setBookingLoading(true)
    setBookingError('')

    // 1. Create booking record
    const { data: booking, error: bookingErr } = await supabase.from('bookings').insert({
      booker_id: user.id,
      creator_id: creator.id,
      shoot_date: shootDate,
      content_type: contentType,
      notes: notes || null,
      total_amount: total,
      escrow_held: Math.round(total * 0.8),
      released_amount: 0,
      bid_amount: total,
      status: 'pending',
    }).select().single()

    if (bookingErr || !booking) {
      setBookingError(bookingErr?.message ?? 'Failed to create booking')
      setBookingLoading(false)
      return
    }

    try {
      await startCheckout({
        type: 'booking',
        referenceId: booking.id,
        amountCents: total * 100,
        description: `${contentType} with ${creator.display_name}`,
        returnPath: '/bookings',
        userId: user.id,
      })
    } catch (e) {
      console.error('Booking checkout error:', e)
      setBookingError('Failed to redirect to payment. Please try again.')
      setBookingLoading(false)
    }
  }

  const handleSubscribe = async () => {
    if (!user || !creator) return
    setSubLoading(true)
    try {
      await startCheckout({
        type: 'content_access',
        referenceId: creator.id,
        amountCents: Math.round((creator.subscription_price ?? 19.99) * 100),
        description: `The Vault — ${creator.display_name}`,
        returnPath: `/profile/${creator.id}`,
        userId: user.id,
      })
    } catch (e) {
      console.error('Vault checkout error:', e)
      setSubLoading(false)
    }
  }

  const handleMessage = async () => {
    if (!user) { router.push(`/signin?redirect=/profile/${id}`); return }
    if (!creator) return
    const { data: existing } = await supabase
      .from('conversations')
      .select('id')
      .or(`and(participant_1.eq.${user.id},participant_2.eq.${creator.id}),and(participant_1.eq.${creator.id},participant_2.eq.${user.id})`)
      .maybeSingle()

    if (existing) { router.push(`/messages?conv=${existing.id}`); return }

    const { data: newConv, error } = await supabase
      .from('conversations')
      .insert({ participant_1: user.id, participant_2: creator.id, is_ghost: false })
      .select().single()

    if (error) { console.error(error); return }
    router.push(`/messages?conv=${newConv.id}`)
  }

  if (loading || loadingProfile) return <AuthLoadingScreen />

  if (!creator) return (
    <div className="page-root" style={{ minHeight: '100vh', background: '#0A0908' }}>
      <div style={{ paddingBottom: '80px', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '80vh' }}>
        <div style={{ textAlign: 'center', color: 'rgba(242,237,230,0.65)' }}>
          <p style={{ fontSize: '16px', fontWeight: 600, color: 'rgba(242,237,230,0.6)', fontFamily: 'Space Grotesk, sans-serif' }}>Creator not found</p>
          <button onClick={() => router.push('/browse')} style={{ marginTop: '16px', padding: '9px 20px', borderRadius: '9px', border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: 'rgba(242,237,230,0.5)', cursor: 'pointer', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>
            ← Back to Browse
          </button>
        </div>
      </div>
    </div>
  )

  const isVerified = creator.user_type === 'verified_creator'

  const inputStyle = {
    width: '100%', padding: '9px 12px', borderRadius: '9px',
    background: '#181717', border: '1px solid rgba(255,255,255,0.08)',
    color: '#F2EDE6', fontSize: '13px', outline: 'none',
    fontFamily: 'Space Grotesk, sans-serif',
  }

  return (
    <div className="page-root" style={{ minHeight: '100vh', background: '#0A0908' }}>
      <div style={{ paddingBottom: '80px' }}>
        <div style={{ maxWidth: '960px', margin: '0 auto', padding: '24px 20px' }}>

          <button
            onClick={() => router.back()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'rgba(242,237,230,0.65)', fontSize: '13px', background: 'none', border: 'none', cursor: 'pointer', marginBottom: '16px', padding: 0, fontFamily: 'Space Grotesk, sans-serif' }}
          >
            ← Back
          </button>

          {searchParams.get('payment') === 'cancelled' && (
            <div style={{
              background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)',
              borderRadius: '10px', padding: '12px 16px', marginBottom: '20px',
              fontSize: '13px', color: '#FBBF24', fontFamily: 'Space Grotesk, sans-serif',
            }}>
              Payment cancelled. You were not charged.
            </div>
          )}

          {/* Profile header */}
          <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '20px', alignItems: 'start', marginBottom: '32px' }}>
            {/* Circular avatar with availability glow ring */}
            <div style={{ position: 'relative', flexShrink: 0, width: '92px', height: '92px' }}>
              <div style={{
                width: '88px', height: '88px', borderRadius: '50%',
                background: BG_GRADIENTS[0],
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontFamily: 'Cormorant Garamond, serif', fontSize: '34px', fontWeight: 600, color: 'rgba(255,255,255,0.2)',
                border: listing?.accept_bookings
                  ? '2px solid rgba(74,222,128,0.6)'
                  : '2px solid rgba(255,255,255,0.1)',
                boxShadow: listing?.accept_bookings
                  ? '0 0 18px rgba(74,222,128,0.25), inset 0 0 20px rgba(74,222,128,0.05)'
                  : 'none',
                transition: 'box-shadow 0.4s ease, border-color 0.4s ease',
              }}>
                {creator.display_name?.[0]?.toUpperCase() ?? '?'}
              </div>
              {listing?.accept_bookings && (
                <span style={{
                  position: 'absolute', bottom: '4px', right: '4px',
                  width: '14px', height: '14px', borderRadius: '50%',
                  background: '#4ADE80', border: '2px solid #0A0908',
                  boxShadow: '0 0 8px rgba(74,222,128,0.7)',
                }} />
              )}
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px', flexWrap: 'wrap' }}>
                <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', fontWeight: 600, color: '#F2EDE6' }}>
                  {creator.display_name}
                </h1>
                {isVerified && (
                  /* Premium verified badge — white diamond + checkmark */
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.18)', borderRadius: '20px', padding: '3px 10px 3px 7px' }}>
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
                      <path d="M8 1L10.5 5.5H15L11.5 8.5L13 13L8 10L3 13L4.5 8.5L1 5.5H5.5L8 1Z" fill="white" fillOpacity="0.9"/>
                      <path d="M5.5 8L7 9.5L10.5 6" stroke="#0A0908" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                    <span style={{ fontSize: '10px', fontWeight: 700, color: '#FFFFFF', fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '0.3px' }}>Verified</span>
                  </span>
                )}
              </div>
              <div style={{ fontSize: '13px', color: 'rgba(242,237,230,0.65)', marginBottom: '12px', fontFamily: 'Space Grotesk, sans-serif' }}>
                {creator.location ?? creator.city ?? 'Location not set'}
                {creator.travel_willing && ' · Travels'}
              </div>
              <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                {[
                  { v: listing?.total_collabs ?? 0, l: 'Collabs' },
                  { v: listing?.rating ? `${listing.rating}★` : '—', l: 'Rating' },
                  { v: creator.response_time ?? '< 2hrs', l: 'Response' },
                ].map(({ v, l }) => (
                  <div key={l}>
                    <div style={{ fontSize: '16px', fontWeight: 700, color: 'rgba(255,255,255,0.8)', fontFamily: 'Space Grotesk, sans-serif' }}>{v}</div>
                    <div style={{ fontSize: '10px', color: 'rgba(242,237,230,0.5)', textTransform: 'uppercase', letterSpacing: '0.5px', fontFamily: 'Space Grotesk, sans-serif' }}>{l}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Body */}
          <div className="profile-body-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: '20px', alignItems: 'start' }}>
            <div>
              {/* About */}
              {creator.bio && (
                <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '12px', padding: '20px', marginBottom: '12px' }}>
                  <h3 style={{ fontSize: '13px', fontWeight: 600, color: 'rgba(242,237,230,0.5)', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>About</h3>
                  <p style={{ fontSize: '14px', color: 'rgba(242,237,230,0.75)', lineHeight: 1.75, fontFamily: 'Space Grotesk, sans-serif' }}>{creator.bio}</p>
                </div>
              )}

              {/* Categories */}
              {listing?.categories?.length > 0 && (
                <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '12px', padding: '20px', marginBottom: '12px' }}>
                  <h3 style={{ fontSize: '13px', fontWeight: 600, color: 'rgba(242,237,230,0.5)', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>Categories</h3>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {listing.categories.map((cat: string) => (
                      <span key={cat} style={{
                        padding: '4px 12px', borderRadius: '20px', fontSize: '11px', fontWeight: 500,
                        background: 'rgba(255,255,255,0.06)', color: 'rgba(242,237,230,0.6)',
                        border: '1px solid rgba(255,255,255,0.08)', fontFamily: 'Space Grotesk, sans-serif',
                      }}>{cat}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* The Vault */}
              <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '12px', overflow: 'hidden' }}>
                <div style={{ display: 'flex', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                  {(['public', 'vault'] as const).map(tab => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      style={{
                        flex: 1, padding: '12px', fontSize: '12px', fontWeight: 600,
                        border: 'none', cursor: 'pointer', transition: 'all .15s',
                        background: activeTab === tab ? '#181717' : 'transparent',
                        color: activeTab === tab ? '#FFFFFF' : 'rgba(242,237,230,0.55)',
                        fontFamily: 'Space Grotesk, sans-serif',
                        borderBottom: activeTab === tab ? '2px solid #FFFFFF' : '2px solid transparent',
                      }}
                    >
                      {tab === 'public' ? 'Public' : '🔒 The Vault'}
                    </button>
                  ))}
                </div>

                <div style={{ padding: '16px' }}>
                  {activeTab === 'public' && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '6px' }}>
                      {CONTENT_GRADIENTS.map((grad, i) => (
                        <div key={i} style={{
                          aspectRatio: '1', borderRadius: '8px', background: grad,
                          border: '1px solid rgba(255,255,255,0.05)', cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          <span style={{ opacity: 0.2, fontSize: '18px' }}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/><path d="m21 15-5-5L5 21"/></svg>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeTab === 'vault' && (
                    isSubscribed ? (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '6px' }}>
                        {CONTENT_GRADIENTS.map((grad, i) => (
                          <div key={i} style={{
                            aspectRatio: '1', borderRadius: '8px', background: grad,
                            border: '1px solid rgba(255,255,255,0.05)',
                          }}>{/* unlocked content */}</div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ textAlign: 'center', padding: '36px 20px' }}>
                        <div style={{ fontSize: '10px', fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.25)', marginBottom: '14px', fontFamily: 'Space Grotesk, sans-serif' }}>
                          The Vault
                        </div>
                        <h4 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '22px', fontWeight: 600, color: '#F2EDE6', marginBottom: '8px' }}>
                          Exclusive content
                        </h4>
                        <p style={{ fontSize: '12px', color: 'rgba(242,237,230,0.65)', marginBottom: '20px', lineHeight: 1.65, fontFamily: 'Space Grotesk, sans-serif' }}>
                          Subscribe to unlock all of {creator.display_name}&apos;s private content.
                          Your payment is held safely — cancel anytime.
                        </p>
                        <button
                          onClick={handleSubscribe}
                          disabled={subLoading}
                          style={{
                            padding: '11px 28px', borderRadius: '10px', border: 'none', cursor: subLoading ? 'not-allowed' : 'pointer',
                            background: '#FFFFFF', color: '#0A0908',
                            fontSize: '14px', fontWeight: 600, opacity: subLoading ? 0.6 : 1,
                            fontFamily: 'Space Grotesk, sans-serif',
                          }}
                        >
                          {subLoading ? 'Redirecting…' : `Unlock · $${creator.subscription_price ?? '19.99'}/mo`}
                        </button>
                      </div>
                    )
                  )}
                </div>
              </div>
            </div>

            {/* Booking card */}
            <div className="profile-booking-card" style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '14px', padding: '22px', position: 'sticky', top: '20px' }}>

              <>
                  <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '32px', fontWeight: 600, color: '#F2EDE6', marginBottom: '2px' }}>
                    ${creator.base_rate ?? 'TBD'}
                  </div>
                  <div style={{ fontSize: '12px', color: 'rgba(242,237,230,0.55)', marginBottom: '18px', fontFamily: 'Space Grotesk, sans-serif' }}>per session · negotiable</div>

                  {/* Escrow split diagram */}
                  <div style={{ background: 'rgba(74,222,128,0.05)', border: '1px solid rgba(74,222,128,0.12)', borderRadius: '10px', padding: '12px 14px', marginBottom: '16px' }}>
                    <div style={{ fontSize: '10px', fontWeight: 600, color: 'rgba(74,222,128,0.8)', letterSpacing: '0.8px', textTransform: 'uppercase', marginBottom: '8px', fontFamily: 'Space Grotesk, sans-serif' }}>
                      Escrow — your money is safe
                    </div>
                    {/* Split bar */}
                    <div style={{ display: 'flex', borderRadius: '6px', overflow: 'hidden', height: '8px', marginBottom: '8px' }}>
                      <div style={{ width: '20%', background: '#4ADE80', opacity: 0.9 }} />
                      <div style={{ width: '80%', background: 'rgba(255,255,255,0.12)' }} />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '10px', color: '#4ADE80', fontFamily: 'Space Grotesk, sans-serif' }}>20% secures booking</span>
                      <span style={{ fontSize: '10px', color: 'rgba(242,237,230,0.55)', fontFamily: 'Space Grotesk, sans-serif' }}>80% released after shoot</span>
                    </div>
                  </div>

                  {bookingError && (
                    <div style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)', borderRadius: '8px', padding: '9px 12px', marginBottom: '12px', fontSize: '12px', color: '#F87171', fontFamily: 'Space Grotesk, sans-serif' }}>
                      {bookingError}
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '10px', fontWeight: 600, color: 'rgba(242,237,230,0.55)', marginBottom: '5px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>Your Offer ($)</label>
                      <input type="number" value={bidAmount} onChange={e => setBidAmount(e.target.value)} style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '10px', fontWeight: 600, color: 'rgba(242,237,230,0.55)', marginBottom: '5px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>Shoot Date</label>
                      <input type="date" value={shootDate} onChange={e => setShootDate(e.target.value)} style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '10px', fontWeight: 600, color: 'rgba(242,237,230,0.55)', marginBottom: '5px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>Content Type</label>
                      <select value={contentType} onChange={e => setContentType(e.target.value)} style={{ ...inputStyle, appearance: 'none' as const }}>
                        {['Solo','Couples','GG','GB','Group','BDSM & Dom','Roleplay','Fetish & Kink','Outdoor','Lifestyle & GFE','Studio/Pro','Custom'].map(c => (
                          <option key={c} style={{ background: '#181717' }}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '10px', fontWeight: 600, color: 'rgba(242,237,230,0.55)', marginBottom: '5px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>Notes</label>
                      <textarea
                        value={notes}
                        onChange={e => setNotes(e.target.value)}
                        rows={2}
                        placeholder="Tell the creator what you have in mind…"
                        style={{ ...inputStyle, resize: 'none' as const }}
                      />
                    </div>
                  </div>

                  <button
                    onClick={handleBooking}
                    disabled={bookingLoading}
                    style={{
                      width: '100%', padding: '13px', borderRadius: '10px', border: 'none',
                      background: '#FFFFFF', color: '#0A0908',
                      fontSize: '14px', fontWeight: 600, cursor: bookingLoading ? 'not-allowed' : 'pointer',
                      opacity: bookingLoading ? 0.6 : 1, marginBottom: '8px',
                      fontFamily: 'Space Grotesk, sans-serif',
                    }}
                  >
                    {bookingLoading ? 'Redirecting to payment…' : 'Book Now'}
                  </button>

                  <button
                    onClick={handleMessage}
                    style={{
                      width: '100%', padding: '11px', borderRadius: '10px',
                      border: '1px solid rgba(255,255,255,0.1)', background: 'transparent',
                      color: 'rgba(242,237,230,0.6)', fontSize: '13px', fontWeight: 500, cursor: 'pointer',
                      fontFamily: 'Space Grotesk, sans-serif',
                    }}
                  >
                    Send Message
                  </button>

                  <p style={{ fontSize: '10px', color: 'rgba(242,237,230,0.2)', textAlign: 'center', marginTop: '12px', lineHeight: 1.6, fontFamily: 'Space Grotesk, sans-serif' }}>
                    20% secures booking · 80% released after both confirm
                  </p>
              </>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function CreatorProfilePageWrapper() {
  return (
    <Suspense>
      <CreatorProfilePage />
    </Suspense>
  )
}
