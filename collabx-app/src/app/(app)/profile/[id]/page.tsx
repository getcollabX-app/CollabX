'use client'

import { useEffect, useState, Suspense } from 'react'
import { useRouter, useParams, useSearchParams } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { startCheckout } from '@/lib/checkout'
import { MediaViewer, ViewerItem, isVideoUrl } from '@/components/MediaViewer'

function CreatorProfilePage() {
  const { user, profile: viewerProfile, loading } = useAuth()
  const router = useRouter()
  const params = useParams()
  const searchParams = useSearchParams()
  const id = params.id as string

  const [creator, setCreator] = useState<any>(null)
  const [listing, setListing] = useState<any>(null)
  const [loadingProfile, setLoadingProfile] = useState(true)
  const [bidAmount, setBidAmount] = useState('')
  const [shootDate, setShootDate] = useState('')
  const [shootTime, setShootTime] = useState('')
  const [bookCity, setBookCity] = useState('')
  const [bookPhone, setBookPhone] = useState('')
  const [bookRateId, setBookRateId] = useState('')
  const [contentType, setContentType] = useState('Solo')
  const [notes, setNotes] = useState('')
  const [fetchError, setFetchError] = useState(false)
  const [bookingLoading, setBookingLoading] = useState(false)
  const [bookingError, setBookingError] = useState('')
  const [bookingSuccess, setBookingSuccess] = useState(false)
  const [activeTab, setActiveTab] = useState<'public' | 'vault'>('public')
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [subLoading, setSubLoading] = useState(false)
  const [viewer, setViewer] = useState<{ items: ViewerItem[]; initialIndex: number } | null>(null)
  const [inRoster, setInRoster] = useState<boolean | null>(null)

  useEffect(() => {
    if (id) fetchCreator()
  }, [id])

  useEffect(() => {
    if (searchParams.get('payment') === 'success') {
      setIsSubscribed(true)
      setActiveTab('vault')
    }
  }, [searchParams])

  useEffect(() => {
    if (user && id) checkSubscription()
  }, [user, id])

  useEffect(() => {
    if (!user || !id || !listing) return
    if (!(listing as any).rates_roster_only) { setInRoster(true); return }
    checkRoster()
  }, [user, id, listing])

  useEffect(() => {
    const handlePopState = () => { if (!document.referrer) router.replace('/discover') }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [router])

  const fetchCreator = async () => {
    try {
      const [{ data: profileData, error: pErr }, { data: listingData }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', id).single(),
        supabase.from('creator_listings').select('*').eq('profile_id', id).single(),
      ])
      // PGRST116 = no rows — treat as not found, not a fetch error
      if (pErr && pErr.code !== 'PGRST116') { setFetchError(true); setLoadingProfile(false); return }
      if (profileData) {
        setCreator(profileData)
        setBidAmount(profileData.base_rate?.toString() ?? '')
      }
      if (listingData) setListing(listingData)
    } catch {
      setFetchError(true)
    } finally {
      setLoadingProfile(false)
    }
  }

  const checkSubscription = async () => {
    const { data: access } = await supabase
      .from('content_access')
      .select('user_id')
      .eq('creator_id', id)
      .eq('user_id', user!.id)
      .maybeSingle()
    if (access) { setIsSubscribed(true); return }

    const { data: sub } = await supabase
      .from('subscriptions')
      .select('id')
      .eq('creator_id', id)
      .eq('subscriber_id', user!.id)
      .eq('active', true)
      .maybeSingle()
    if (sub) setIsSubscribed(true)
  }

  const checkRoster = async () => {
    if (!user) return
    const { data } = await supabase
      .from('roster')
      .select('id')
      .eq('fan_id', user.id)
      .eq('creator_id', id)
      .in('status', ['trial', 'subscribed'])
      .maybeSingle()
    setInRoster(!!data)
  }

  const handleBooking = async () => {
    if (!user) { router.push(`/signin?redirect=/profile/${id}`); return }
    if (!creator) return
    if (!shootDate) { setBookingError('Please select a shoot date'); return }

    const selectedRate = bookRateId && creator.rates
      ? (creator.rates as Array<{ amount: number; label: string }>).find(r => r.label === bookRateId) ?? null
      : null
    const total = selectedRate?.amount ?? (parseInt(bidAmount, 10) || creator.base_rate || 350)

    setBookingLoading(true)
    setBookingError('')

    const timeout = setTimeout(() => {
      setBookingLoading(false)
      setBookingError('Request timed out. Please try again.')
    }, 8000)

    const { data: booking, error: bookingErr } = await supabase.from('bookings').insert({
      booker_id: user.id,
      creator_id: creator.id,
      shoot_date: shootDate,
      time_of_day: shootTime || null,
      content_type: contentType,
      notes: notes || null,
      total_amount: total,
      escrow_held: Math.round(total * 0.8),
      released_amount: 0,
      bid_amount: total,
      status: 'pending',
      booker_phone: bookPhone || null,
      booker_city: bookCity || null,
      selected_rate_id: bookRateId || null,
    }).select().single()

    clearTimeout(timeout)

    if (bookingErr || !booking) {
      setBookingError(bookingErr?.message ?? 'Failed to create booking')
      setBookingLoading(false)
      return
    }

    fetch('/api/notify/booking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'created', creatorId: creator.id }),
    }).catch(() => {})

    setBookingSuccess(true)
    setBookingLoading(false)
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

  if (fetchError) return (
    <div style={{ background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center' }}>
      <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Something went wrong</p>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif' }}>Check your connection and try again</p>
      <button onClick={() => { setFetchError(false); fetchCreator() }} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontSize: '13px', cursor: 'pointer', marginBottom: '12px', fontFamily: 'Space Grotesk, sans-serif' }}>Retry</button>
      <button onClick={() => router.push('/discover')} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>← Back to Discover</button>
    </div>
  )

  if (!creator) return (
    <div className="page-root" style={{ background: 'var(--bg)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '80vh' }}>
        <div style={{ textAlign: 'center' }}>
          <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>
            This profile is no longer available
          </p>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '20px', fontFamily: 'Space Grotesk, sans-serif' }}>
            The creator may have removed their profile
          </p>
          <button
            onClick={() => router.push('/discover')}
            style={{
              padding: '9px 20px', borderRadius: '9px',
              border: '1px solid var(--border)', background: 'transparent',
              color: 'var(--text-muted)', cursor: 'pointer', fontSize: '13px',
              fontFamily: 'Space Grotesk, sans-serif',
            }}
          >
            ← Back to Discover
          </button>
        </div>
      </div>
    </div>
  )

  const isVerified = creator.user_type === 'verified_creator'

  const previewItems: ViewerItem[] = Array.isArray(creator.preview_content_urls)
    ? (creator.preview_content_urls as string[]).filter(Boolean).map((url: string) => ({ url }))
    : []
  const vaultItems: ViewerItem[] = Array.isArray(creator.exclusive_content_urls)
    ? (creator.exclusive_content_urls as string[]).filter(Boolean).map((url: string) => ({ url }))
    : []

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '9px 12px', borderRadius: '9px',
    background: 'var(--bg)', border: '1px solid var(--border)',
    color: 'var(--text)', fontSize: '13px', outline: 'none',
    fontFamily: 'Space Grotesk, sans-serif', boxSizing: 'border-box',
  }

  const labelStyle: React.CSSProperties = {
    display: 'block', fontSize: '11px', fontWeight: 500,
    color: 'var(--text-muted)', marginBottom: '5px',
    textTransform: 'uppercase', letterSpacing: '0.1em',
    fontFamily: 'Space Grotesk, sans-serif',
  }

  const rateDisplay = (() => {
    if (!user || !listing) return null
    const viewerType = (viewerProfile as any)?.user_type ?? 'user'
    if ((listing as any).rates_roster_only && inRoster === false) {
      return (
        <div style={{ marginBottom: '14px', padding: '10px 12px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '10px', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textAlign: 'center' }}>
          Add to Roster to see rates
        </div>
      )
    }
    if ((listing as any).rates_roster_only && inRoster !== true) return null
    const fanRatesData: {type: string; amount: string}[] = Array.isArray((listing as any).fan_rates) ? (listing as any).fan_rates : []
    const creatorRatesData: {type: string; amount: string}[] = Array.isArray((listing as any).creator_rates) ? (listing as any).creator_rates : []
    if (viewerType === 'studio' || viewerType === 'brand') {
      if ((listing as any).studio_rate_type === 'discuss' || !(listing as any).studio_rate) {
        return (
          <div style={{ marginBottom: '14px', padding: '10px 12px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '10px', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textAlign: 'center' }}>
            Rates by discussion
          </div>
        )
      }
      return (
        <div style={{ marginBottom: '14px' }}>
          <label style={labelStyle}>Studio Rate</label>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 12px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--bg)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>
            <span style={{ color: 'var(--text-muted)' }}>Per session</span>
            <span style={{ color: 'var(--text)', fontWeight: 500 }}>${(listing as any).studio_rate}</span>
          </div>
        </div>
      )
    }
    const rates = (viewerType === 'creator' || viewerType === 'verified_creator') ? creatorRatesData : fanRatesData
    if (rates.length === 0) return null
    return (
      <div style={{ marginBottom: '14px' }}>
        <label style={labelStyle}>Rates</label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {rates.map((rate, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 12px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--bg)' }}>
              <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>{rate.type}</span>
              <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>${Number(rate.amount).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </div>
    )
  })()

  return (
    <div className="page-root" style={{ background: 'var(--bg)' }}>
      <style>{`
        @media (max-width: 640px) {
          .profile-body-grid { grid-template-columns: 1fr !important; }
          .profile-booking-card { position: static !important; }
        }
      `}</style>
      <div style={{ paddingBottom: '80px' }}>
        <div style={{ maxWidth: '960px', margin: '0 auto', padding: '24px 20px' }}>

          <button
            onClick={() => router.back()}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              color: 'var(--text-muted)', fontSize: '13px', background: 'none',
              border: 'none', cursor: 'pointer', marginBottom: '16px', padding: 0,
              fontFamily: 'Space Grotesk, sans-serif',
            }}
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

          {/* Profile header — centered */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', marginBottom: '32px', gap: '6px' }}>
            <div style={{ position: 'relative', marginBottom: '4px' }}>
              <div style={{
                width: '72px', height: '72px', borderRadius: '50%',
                background: creator.avatar_url ? 'transparent' : 'var(--teal)',
                overflow: 'hidden',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                {creator.avatar_url ? (
                  <img
                    src={creator.avatar_url}
                    alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <span style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '26px', fontWeight: 500, color: '#fff' }}>
                    {creator.display_name?.[0]?.toUpperCase() ?? '?'}
                  </span>
                )}
              </div>
              {listing?.accept_bookings && (
                <span style={{
                  position: 'absolute', bottom: '2px', right: '2px',
                  width: '8px', height: '8px', borderRadius: '50%',
                  background: 'var(--green)', border: '2px solid var(--bg)',
                }} />
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h1 style={{
                fontFamily: 'Georgia, serif', fontSize: '22px',
                fontWeight: 400, fontStyle: 'italic', color: 'var(--text)', margin: 0,
              }}>
                {creator.display_name}
              </h1>
              {isVerified && (
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: '4px',
                  background: 'rgba(13,148,136,0.08)', border: '1px solid rgba(13,148,136,0.2)',
                  borderRadius: '20px', padding: '2px 8px',
                }}>
                  <span style={{ fontSize: '10px', fontWeight: 500, color: 'var(--teal)', fontFamily: 'Space Grotesk, sans-serif' }}>
                    ✓ Verified
                  </span>
                </span>
              )}
            </div>

            {(creator.location ?? creator.city) && (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                {creator.location ?? creator.city}
                {creator.travel_willing && ' · Travels'}
              </div>
            )}

            {listing?.rating && (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                ★ {listing.rating}
              </div>
            )}
          </div>

          {/* Body */}
          <div
            className="profile-body-grid"
            style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: '20px', alignItems: 'start' }}
          >
            <div>
              {/* About */}
              {creator.bio && (
                <div style={{
                  background: 'var(--card)', border: '1px solid var(--border)',
                  borderRadius: '12px', padding: '20px', marginBottom: '12px',
                }}>
                  <h3 style={{
                    fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)',
                    textTransform: 'uppercase', letterSpacing: '0.1em',
                    fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 10px',
                  }}>About</h3>
                  <p style={{ fontSize: '14px', color: 'var(--text)', lineHeight: 1.75, fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
                    {creator.bio}
                  </p>
                </div>
              )}

              {/* Categories */}
              {listing?.categories?.length > 0 && (
                <div style={{
                  background: 'var(--card)', border: '1px solid var(--border)',
                  borderRadius: '12px', padding: '20px', marginBottom: '12px',
                }}>
                  <h3 style={{
                    fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)',
                    textTransform: 'uppercase', letterSpacing: '0.1em',
                    fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 12px',
                  }}>Categories</h3>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {listing.categories.map((cat: string) => (
                      <span key={cat} style={{
                        padding: '4px 12px', borderRadius: '20px', fontSize: '11px', fontWeight: 500,
                        background: 'var(--bg)', color: 'var(--text-muted)',
                        border: '1px solid var(--border)', fontFamily: 'Space Grotesk, sans-serif',
                      }}>{cat}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* Content tabs */}
              <div style={{
                background: 'var(--card)', border: '1px solid var(--border)',
                borderRadius: '12px', overflow: 'hidden',
              }}>
                <div style={{ display: 'flex', borderBottom: '1px solid var(--border)' }}>
                  {(['public', 'vault'] as const).map(tab => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      style={{
                        flex: 1, padding: '12px', fontSize: '12px', fontWeight: 500,
                        border: 'none', cursor: 'pointer', transition: 'all .15s',
                        background: 'transparent',
                        color: activeTab === tab ? 'var(--text)' : 'var(--text-muted)',
                        fontFamily: 'Space Grotesk, sans-serif',
                        borderBottom: activeTab === tab ? '2px solid var(--teal)' : '2px solid transparent',
                      }}
                    >
                      {tab === 'public' ? 'Public' : '🔒 The Vault'}
                    </button>
                  ))}
                </div>

                <div style={{ padding: '16px' }}>
                  {activeTab === 'public' && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '6px' }}>
                      {previewItems.length > 0 ? previewItems.map((item, i) => {
                        const isVid = isVideoUrl(item.url)
                        return (
                          <div key={i} onClick={() => setViewer({ items: previewItems, initialIndex: i })} style={{ aspectRatio: '1', borderRadius: '8px', overflow: 'hidden', cursor: 'pointer', position: 'relative', background: 'var(--bg)', border: '1px solid var(--border)' }}>
                            {isVid ? (
                              <video src={item.url} style={{ width: '100%', height: '100%', objectFit: 'cover' }} preload="metadata" muted playsInline />
                            ) : (
                              <img src={item.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            )}
                          </div>
                        )
                      }) : Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} style={{ aspectRatio: '1', borderRadius: '8px', background: 'var(--bg)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ opacity: 0.2, color: 'var(--text)' as string }}>
                            <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/><path d="m21 15-5-5L5 21"/>
                          </svg>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeTab === 'vault' && (
                    isSubscribed ? (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '6px' }}>
                        {vaultItems.length > 0 ? vaultItems.map((item, i) => {
                          const isVid = isVideoUrl(item.url)
                          return (
                            <div key={i} onClick={() => setViewer({ items: vaultItems, initialIndex: i })} style={{ aspectRatio: '1', borderRadius: '8px', overflow: 'hidden', cursor: 'pointer', position: 'relative', background: 'var(--bg)', border: '1px solid var(--border)' }}>
                              {isVid ? (
                                <video src={item.url} style={{ width: '100%', height: '100%', objectFit: 'cover' }} preload="metadata" muted playsInline />
                              ) : (
                                <img src={item.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              )}
                            </div>
                          )
                        }) : Array.from({ length: 6 }).map((_, i) => (
                          <div key={i} style={{ aspectRatio: '1', borderRadius: '8px', background: 'var(--bg)', border: '1px solid var(--border)' }} />
                        ))}
                      </div>
                    ) : (
                      <div style={{ position: 'relative', minHeight: '200px' }}>
                        <div style={{
                          display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '6px',
                          filter: 'blur(4px)', opacity: 0.4, pointerEvents: 'none',
                        }}>
                          {Array.from({ length: 6 }).map((_, i) => (
                            <div key={i} style={{ aspectRatio: '1', borderRadius: '8px', background: 'var(--bg)', border: '1px solid var(--border)' }} />
                          ))}
                        </div>
                        <div style={{
                          position: 'absolute', inset: 0,
                          display: 'flex', flexDirection: 'column',
                          alignItems: 'center', justifyContent: 'center', gap: '14px',
                        }}>
                          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ color: 'var(--text-muted)' as string }}>
                            <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                          </svg>
                          {!user ? (
                            <div style={{ textAlign: 'center', padding: '0 12px' }}>
                              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '12px', lineHeight: 1.5 }}>
                                Join CollabX to unlock this creator&apos;s vault
                              </p>
                              <button onClick={() => router.push('/signup')} style={{ padding: '9px 22px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '13px', fontWeight: 500, fontFamily: 'Space Grotesk, sans-serif', cursor: 'pointer' }}>
                                Join Free
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={handleSubscribe}
                              disabled={subLoading}
                              style={{
                                padding: '10px 24px', borderRadius: '10px', border: 'none',
                                background: 'var(--teal)', color: '#fff',
                                fontSize: '13px', fontWeight: 500,
                                fontFamily: 'Space Grotesk, sans-serif',
                                cursor: subLoading ? 'not-allowed' : 'pointer',
                                opacity: subLoading ? 0.6 : 1,
                              }}
                            >
                              {subLoading ? 'Redirecting…' : `Unlock · $${creator.subscription_price ?? '19.99'}/mo`}
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  )}
                </div>
              </div>
            </div>

            {/* Booking card */}
            <div
              className="profile-booking-card"
              style={{
                background: 'var(--card)', border: '1px solid var(--border)',
                borderRadius: '14px', padding: '22px', position: 'sticky', top: '20px',
              }}
            >
              {!user ? (
                <div style={{ textAlign: 'center' }}>
                  <img src="/fox-logo.png" width="48" height="48" style={{ objectFit: 'contain', marginBottom: '12px' }} alt="" />
                  <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', color: 'var(--text)', marginBottom: '6px' }}>
                    Book {creator.display_name ?? 'this creator'}
                  </p>
                  <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '20px', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.5 }}>
                    Join CollabX to book sessions, message creators and more.
                  </p>
                  <button onClick={() => router.push('/signup')} style={{ width: '100%', background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '12px', padding: '13px', fontSize: '14px', cursor: 'pointer', marginBottom: '8px', fontFamily: 'Space Grotesk, sans-serif' }}>
                    Join Free
                  </button>
                  <button onClick={() => router.push('/signin')} style={{ width: '100%', background: 'transparent', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: '12px', padding: '13px', fontSize: '14px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>
                    Sign In
                  </button>
                </div>
              ) : bookingSuccess ? (
                <div style={{ textAlign: 'center', padding: '8px 0' }}>
                  <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'rgba(34,197,94,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                    <span style={{ fontSize: '20px' }}>✓</span>
                  </div>
                  <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '17px', color: 'var(--text)', marginBottom: '6px' }}>Request sent!</p>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.5, marginBottom: '18px' }}>
                    {creator.display_name ?? 'The creator'} will review your request and respond shortly.
                  </p>
                  <button onClick={() => setBookingSuccess(false)} style={{ width: '100%', padding: '12px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>
                    Edit request
                  </button>
                </div>
              ) : (
              <>
              {rateDisplay}

              {bookingError && (
                <div style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)', borderRadius: '8px', padding: '9px 12px', marginBottom: '12px', fontSize: '12px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif' }}>
                  {bookingError}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div>
                    <label style={labelStyle}>Shoot Date *</label>
                    <input type="date" value={shootDate} onChange={e => setShootDate(e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Time</label>
                    <input type="time" value={shootTime} onChange={e => setShootTime(e.target.value)} style={inputStyle} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div>
                    <label style={labelStyle}>City</label>
                    <input type="text" value={bookCity} onChange={e => setBookCity(e.target.value)} placeholder="City" style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Phone</label>
                    <input type="tel" value={bookPhone} onChange={e => setBookPhone(e.target.value)} placeholder="+1 555 0100" style={inputStyle} />
                  </div>
                </div>
                <div>
                  <label style={labelStyle}>Content Type</label>
                  <select value={contentType} onChange={e => setContentType(e.target.value)} style={{ ...inputStyle, appearance: 'none' as const }}>
                    {['Solo','Couples','GG','GB','Group','BDSM & Dom','Roleplay','Fetish & Kink','Outdoor','Lifestyle & GFE','Studio/Pro','Custom'].map(c => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Notes</label>
                  <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Tell the creator what you have in mind…" style={{ ...inputStyle, resize: 'none' as const }} />
                </div>
              </div>

              <button
                onClick={handleBooking}
                disabled={bookingLoading || !shootDate}
                style={{
                  width: '100%', padding: '14px', borderRadius: '12px', border: 'none',
                  background: bookingLoading || !shootDate ? 'var(--border)' : 'var(--teal)',
                  color: bookingLoading || !shootDate ? 'var(--text-muted)' : '#fff',
                  fontSize: '14px', fontWeight: 500,
                  cursor: bookingLoading || !shootDate ? 'not-allowed' : 'pointer',
                  marginBottom: '8px', fontFamily: 'Space Grotesk, sans-serif',
                }}
              >
                {bookingLoading ? 'Sending…' : 'Send Booking Request'}
              </button>

              <button onClick={handleMessage} style={{ width: '100%', padding: '14px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--text)', fontSize: '13px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>
                Send Message
              </button>
              </>
              )}
            </div>
          </div>
        </div>
      </div>
    {viewer && <MediaViewer items={viewer.items} initialIndex={viewer.initialIndex} onClose={() => setViewer(null)} />}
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
