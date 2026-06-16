'use client'

import { useEffect, useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { startCheckout } from '@/lib/checkout'

const BOOST_PACKAGES = [
  { label: '5 credits', price: '$25', amountCents: 2500, quantity: 5 },
  { label: '12 credits', price: '$50', amountCents: 5000, quantity: 12 },
  { label: '30 credits', price: '$100', amountCents: 10000, quantity: 30 },
] as const

const BOOST_DURATIONS = [
  { hours: 1, cost: 1 },
  { hours: 3, cost: 2 },
  { hours: 24, cost: 5 },
]

function DashboardContent() {
  const { user, profile, loading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [bookings, setBookings] = useState<any[]>([])
  const [conversations, setConversations] = useState<any[]>([])
  const [loadingData, setLoadingData] = useState(true)
  const [available, setAvailable] = useState(false)
  const [togglingAvail, setTogglingAvail] = useState(false)

  // Boost state
  const [boostCredits, setBoostCredits] = useState(0)
  const [isBoosted, setIsBoosted] = useState(false)
  const [boostExpiresAt, setBoostExpiresAt] = useState<string | null>(null)
  const [boosting, setBoosting] = useState(false)
  const [buyingCredits, setBuyingCredits] = useState(false)
  const [selectedDuration, setSelectedDuration] = useState<{ hours: number; cost: number } | null>(null)
  const [boostSuccess, setBoostSuccess] = useState<string | null>(null)
  const [boostError, setBoostError] = useState<string | null>(null)
  const [availableNow, setAvailableNow] = useState(false)
  const [bookingSuccess, setBookingSuccess] = useState<string | null>(null)
  const [savingAcceptBookings, setSavingAcceptBookings] = useState(false)
  const [savingAvailNow, setSavingAvailNow] = useState(false)

  const paymentStatus = searchParams.get('payment')

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
    if (!loading && user && profile && !isCreator && profile.user_type !== 'studio' && profile.user_type !== 'brand') {
      router.push('/profile')
    }
  }, [user, loading, profile])

  useEffect(() => {
    if (user && isCreator) {
      fetchData()
      fetchAvailability()
    }
  }, [user, isCreator])

  const fetchData = async () => {
    if (!user) return
    const [{ data: bookingData }, { data: convData }] = await Promise.all([
      supabase.from('bookings').select('*').or(`booker_id.eq.${user.id},creator_id.eq.${user.id}`).order('created_at', { ascending: false }).limit(5),
      supabase.from('conversations').select('*').or(`participant_1.eq.${user.id},participant_2.eq.${user.id}`)
    ])
    if (bookingData) setBookings(bookingData)
    if (convData) setConversations(convData)
    setLoadingData(false)
  }

  const fetchAvailability = async () => {
    if (!user) return
    const [{ data: listingData }, { data: profileData }] = await Promise.all([
      supabase.from('creator_listings')
        .select('accept_bookings, is_boosted, boost_expires_at')
        .eq('profile_id', user.id)
        .single(),
      supabase.from('profiles')
        .select('boost_credits, available_now')
        .eq('id', user.id)
        .single(),
    ])
    if (listingData) {
      setAvailable(listingData.accept_bookings ?? false)
      setIsBoosted(listingData.is_boosted ?? false)
      setBoostExpiresAt(listingData.boost_expires_at ?? null)
    }
    if (profileData) {
      setBoostCredits((profileData as any).boost_credits ?? 0)
      setAvailableNow((profileData as any).available_now ?? false)
    }
  }

  const toggleAcceptBookings = async () => {
    if (!user || savingAcceptBookings) return
    setSavingAcceptBookings(true)
    const next = !available
    setAvailable(next)
    const timeout = setTimeout(() => {
      setSavingAcceptBookings(false)
      setAvailable(!next)
    }, 8000)
    const { error } = await supabase.from('creator_listings').update({ accept_bookings: next }).eq('profile_id', user.id)
    clearTimeout(timeout)
    if (error) setAvailable(!next)
    else { setBookingSuccess('Booking settings updated'); setTimeout(() => setBookingSuccess(null), 3000) }
    setSavingAcceptBookings(false)
  }

  const toggleAvailableNow = async () => {
    if (!user || savingAvailNow) return
    setSavingAvailNow(true)
    const next = !availableNow
    setAvailableNow(next)
    const timeout = setTimeout(() => {
      setSavingAvailNow(false)
      setAvailableNow(!next)
    }, 8000)
    const { error } = await supabase.from('profiles').update({ available_now: next }).eq('id', user.id)
    clearTimeout(timeout)
    if (error) setAvailableNow(!next)
    else { setBookingSuccess('Booking settings updated'); setTimeout(() => setBookingSuccess(null), 3000) }
    setSavingAvailNow(false)
  }

  const activateBoost = async () => {
    if (!selectedDuration || !user || boosting || boostCredits < selectedDuration.cost) return
    setBoosting(true)
    setBoostError(null)
    setBoostSuccess(null)
    const timeout = setTimeout(() => {
      setBoosting(false)
      setBoostError('Request timed out. Please try again.')
    }, 8000)
    try {
      const { error: e1 } = await supabase
        .from('profiles')
        .update({ boost_credits: boostCredits - selectedDuration.cost })
        .eq('id', user.id)
      if (e1) throw e1
      const expiresAt = new Date(Date.now() + selectedDuration.hours * 3600000).toISOString()
      const { error: e2 } = await supabase
        .from('creator_listings')
        .update({ is_boosted: true, boost_expires_at: expiresAt })
        .eq('profile_id', user.id)
      if (e2) throw e2
      clearTimeout(timeout)
      setIsBoosted(true)
      setBoostExpiresAt(expiresAt)
      setBoostCredits(c => c - selectedDuration.cost)
      setBoostSuccess('🚀 Boost activated! You\'ll appear at the top of Discover.')
    } catch {
      clearTimeout(timeout)
      setBoostError('Something went wrong. Please try again.')
    } finally {
      setBoosting(false)
    }
  }

  const handleBuyCredits = async (amountCents: number, quantity: number, label: string) => {
    if (!user || buyingCredits) return
    setBuyingCredits(true)
    try {
      await startCheckout({
        type: 'boost_credits',
        referenceId: user.id,
        amountCents,
        quantity,
        description: `CollabX Boost — ${label}`,
        returnPath: '/dashboard',
        userId: user.id,
      })
    } catch (e) {
      console.error('Boost checkout error:', e)
      setBuyingCredits(false)
    }
  }

  const boostActive = isBoosted && !!boostExpiresAt && new Date(boostExpiresAt) > new Date()
  const boostTimeLeft = boostExpiresAt ? (() => {
    const ms = new Date(boostExpiresAt).getTime() - Date.now()
    if (ms <= 0) return null
    const h = Math.floor(ms / 3600000)
    const m = Math.floor((ms % 3600000) / 60000)
    return h > 0 ? `${h}h ${m}m` : `${m}m`
  })() : null

  const toggleAvailability = async () => {
    if (!user || togglingAvail) return
    setTogglingAvail(true)
    const next = !available
    setAvailable(next)
    await supabase
      .from('creator_listings')
      .update({ accept_bookings: next })
      .eq('profile_id', user.id)
    setTogglingAvail(false)
  }

  const totalEarned = bookings.filter(b => b.creator_id === user?.id && (b.status === 'completed' || b.status === 'confirmed')).reduce((sum, b) => sum + (b.released_amount ?? 0), 0)
  const inEscrow = bookings.filter(b => b.status === 'confirmed' && b.creator_id === user?.id).reduce((sum, b) => sum + (b.escrow_held ?? 0), 0)
  const pending = bookings.filter(b => b.status === 'pending').length
  const confirmed = bookings.filter(b => b.status === 'confirmed').length
  const completed = bookings.filter(b => b.status === 'completed').length

  const statusColors: Record<string, string> = {
    pending: '#FBBF24', confirmed: '#4ADE80', completed: 'rgba(255,255,255,0.65)',
    cancelled: 'rgba(242,237,230,0.5)', disputed: '#F87171',
  }

  if (loading || !profile) return (
    <div style={{ minHeight: '100vh', background: '#0A0908', paddingBottom: '80px' }}>
      <div style={{ maxWidth: '960px', margin: '0 auto', padding: '28px 20px' }}>
        <div className="skeleton" style={{ height: '32px', width: '200px', marginBottom: '8px', borderRadius: '8px' }} />
        <div className="skeleton" style={{ height: '14px', width: '120px', marginBottom: '28px', borderRadius: '6px' }} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: '2px', marginBottom: '24px' }}>
          {[...Array(6)].map((_,i) => <div key={i} className="skeleton" style={{ height: '80px', borderRadius: '4px' }} />)}
        </div>
        <div className="skeleton" style={{ height: '200px', borderRadius: '12px' }} />
      </div>
    </div>
  )

  return (
    <div className="page-root" style={{ minHeight: '100vh', background: '#0A0908' }}>
      <div style={{ paddingBottom: '80px' }}>
        <div style={{ maxWidth: '960px', margin: '0 auto', padding: '28px 20px' }}>

          {/* Payment status banner */}
          {paymentStatus === 'success' && (
            <div style={{
              background: 'rgba(74,222,128,0.08)', border: '1px solid rgba(74,222,128,0.25)',
              borderRadius: '10px', padding: '12px 16px', marginBottom: '20px',
              fontSize: '13px', color: '#4ADE80', fontFamily: 'Space Grotesk, sans-serif',
              display: 'flex', alignItems: 'center', gap: '8px',
            }}>
              ✓ Payment successful — your boost credits have been added.
            </div>
          )}
          {paymentStatus === 'cancelled' && (
            <div style={{
              background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)',
              borderRadius: '10px', padding: '12px 16px', marginBottom: '20px',
              fontSize: '13px', color: '#FBBF24', fontFamily: 'Space Grotesk, sans-serif',
            }}>
              Payment cancelled. Your boost credits were not charged.
            </div>
          )}

          {/* Header */}
          <div style={{ marginBottom: '28px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
            <div>
              <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '30px', fontWeight: 600, color: '#F2EDE6', marginBottom: '4px' }}>
                {profile?.display_name ?? 'Dashboard'}
              </h1>
              <p style={{ fontSize: '12px', color: 'rgba(242,237,230,0.55)', fontFamily: 'Space Grotesk, sans-serif' }}>
                Creator Dashboard
              </p>
            </div>

            {/* Availability toggle */}
            <div
              onClick={toggleAvailability}
              style={{
                display: 'flex', alignItems: 'center', gap: '12px',
                padding: '12px 18px', borderRadius: '12px', cursor: 'pointer',
                border: `1px solid ${available ? 'rgba(74,222,128,0.3)' : 'rgba(255,255,255,0.08)'}`,
                background: available ? 'rgba(74,222,128,0.06)' : '#111010',
                transition: 'all .2s', userSelect: 'none',
                opacity: togglingAvail ? 0.6 : 1,
              }}
            >
              <div style={{
                width: '8px', height: '8px', borderRadius: '50%',
                background: available ? '#4ADE80' : 'rgba(255,255,255,0.2)',
                boxShadow: available ? '0 0 8px rgba(74,222,128,0.7)' : 'none',
                transition: 'all .3s',
              }} />
              <span style={{ fontSize: '13px', fontWeight: 600, color: available ? '#4ADE80' : 'rgba(242,237,230,0.5)', fontFamily: 'Space Grotesk, sans-serif' }}>
                {available ? 'Available Now' : 'Not Available'}
              </span>
            </div>
          </div>

          {/* Stats */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '2px', marginBottom: '24px' }}>
            {[
              { label: 'Total Earned', value: `$${totalEarned}`, color: '#4ADE80' },
              { label: 'In Escrow', value: `$${inEscrow}`, color: '#FBBF24' },
              { label: 'Pending', value: pending, color: '#FBBF24' },
              { label: 'Confirmed', value: confirmed, color: '#4ADE80' },
              { label: 'Completed', value: completed, color: 'rgba(255,255,255,0.65)' },
              { label: 'Messages', value: conversations.length, color: '#9B6FE8' },
            ].map(({ label, value, color }) => (
              <div key={label} style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.06)', padding: '20px 18px' }}>
                <div style={{ fontSize: '26px', fontWeight: 700, color, marginBottom: '4px', fontFamily: 'Space Grotesk, sans-serif' }}>{value}</div>
                <div style={{ fontSize: '10px', color: 'rgba(242,237,230,0.5)', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>{label}</div>
              </div>
            ))}
          </div>

          {/* Quick links */}
          <div style={{ display: 'flex', gap: '8px', marginBottom: '24px', flexWrap: 'wrap' }}>
            {[
              { label: 'Discover', href: '/discover' },
              { label: 'Messages', href: '/messages' },
              { label: 'Bookings', href: '/bookings' },
              { label: 'My Profile', href: '/profile' },
            ].map(({ label, href }) => (
              <button key={href} onClick={() => router.push(href)} style={{
                padding: '8px 16px', borderRadius: '9px', border: '1px solid rgba(255,255,255,0.08)',
                background: 'transparent', color: 'rgba(242,237,230,0.6)', fontSize: '12px',
                cursor: 'pointer', fontWeight: 500, fontFamily: 'Space Grotesk, sans-serif',
              }}>
                {label}
              </button>
            ))}
          </div>

          {/* Booking Settings */}
          <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '12px', padding: '20px', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 500, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '16px' }}>
              Booking Settings
            </h3>

            {bookingSuccess && (
              <div style={{ background: 'rgba(74,222,128,0.08)', border: '1px solid rgba(74,222,128,0.2)', borderRadius: '9px', padding: '10px 14px', marginBottom: '14px', fontSize: '12px', color: '#4ADE80', fontFamily: 'Space Grotesk, sans-serif' }}>
                {bookingSuccess}
              </div>
            )}

            {/* Accept bookings toggle */}
            <div
              onClick={toggleAcceptBookings}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid rgba(255,255,255,0.06)', cursor: savingAcceptBookings ? 'not-allowed' : 'pointer', opacity: savingAcceptBookings ? 0.6 : 1, userSelect: 'none' }}
            >
              <div>
                <div style={{ fontSize: '13px', fontWeight: 500, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }}>Accept bookings</div>
                <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.45)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>Allow brands to book sessions with you</div>
              </div>
              <div style={{ width: '40px', height: '22px', borderRadius: '11px', background: available ? 'var(--teal)' : 'rgba(255,255,255,0.12)', position: 'relative', flexShrink: 0, transition: 'background .2s' }}>
                <div style={{ position: 'absolute', top: '3px', left: available ? '21px' : '3px', width: '16px', height: '16px', borderRadius: '50%', background: '#fff', transition: 'left .2s' }} />
              </div>
            </div>

            {/* Available now toggle */}
            <div
              onClick={toggleAvailableNow}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', cursor: savingAvailNow ? 'not-allowed' : 'pointer', opacity: savingAvailNow ? 0.6 : 1, userSelect: 'none' }}
            >
              <div>
                <div style={{ fontSize: '13px', fontWeight: 500, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }}>Available now</div>
                <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.45)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>Show a green dot on your profile and in Discover</div>
              </div>
              <div style={{ width: '40px', height: '22px', borderRadius: '11px', background: availableNow ? 'var(--teal)' : 'rgba(255,255,255,0.12)', position: 'relative', flexShrink: 0, transition: 'background .2s' }}>
                <div style={{ position: 'absolute', top: '3px', left: availableNow ? '21px' : '3px', width: '16px', height: '16px', borderRadius: '50%', background: '#fff', transition: 'left .2s' }} />
              </div>
            </div>
          </div>

          {/* Boost */}
          <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '12px', padding: '20px', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 500, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '16px' }}>
              ⚡ Boost Your Profile
            </h3>

            {boostActive ? (
              <div style={{ background: 'var(--teal)', borderRadius: '12px', padding: '14px', marginBottom: '16px' }}>
                <div style={{ fontSize: '14px', fontWeight: 500, color: '#fff', fontFamily: 'Space Grotesk, sans-serif' }}>⚡ Boost active</div>
                <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.8)', marginTop: '4px', fontFamily: 'Space Grotesk, sans-serif' }}>Expires in {boostTimeLeft}</div>
              </div>
            ) : (
              <>
                <p style={{ fontSize: '12px', color: 'rgba(242,237,230,0.55)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '16px' }}>
                  {boostCredits} boost credit{boostCredits !== 1 ? 's' : ''} available
                </p>

                {boostCredits === 0 ? (
                  <div style={{ marginBottom: '16px' }}>
                    <p style={{ fontSize: '12px', color: 'rgba(242,237,230,0.45)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '10px' }}>
                      Buy credits to boost your profile
                    </p>
                    <button onClick={() => router.push('/credits')} style={{
                      padding: '10px 20px', borderRadius: '9px',
                      border: '1px solid rgba(245,158,11,0.3)', background: 'rgba(245,158,11,0.08)',
                      color: '#F59E0B', fontFamily: 'Space Grotesk, sans-serif',
                      fontWeight: 500, fontSize: '13px', cursor: 'pointer',
                    }}>
                      Buy Credits →
                    </button>
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '14px' }}>
                      {BOOST_DURATIONS.map(d => {
                        const isSelected = selectedDuration?.hours === d.hours
                        const canAfford = boostCredits >= d.cost
                        return (
                          <div
                            key={d.hours}
                            onClick={() => canAfford && setSelectedDuration(d)}
                            style={{
                              background: isSelected ? 'rgba(13,148,136,0.12)' : '#181717',
                              border: `1px solid ${isSelected ? 'var(--teal)' : 'rgba(255,255,255,0.08)'}`,
                              borderRadius: '12px', padding: '12px', textAlign: 'center',
                              cursor: canAfford ? 'pointer' : 'not-allowed',
                              opacity: canAfford ? 1 : 0.4,
                              transition: 'border-color .15s, background .15s',
                            }}
                          >
                            <div style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '24px', fontWeight: 300, color: '#F2EDE6' }}>{d.hours}</div>
                            <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.5)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>{d.hours === 1 ? 'hour' : 'hours'}</div>
                            <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.35)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '4px' }}>{d.cost} {d.cost === 1 ? 'credit' : 'credits'}</div>
                          </div>
                        )
                      })}
                    </div>

                    {boostSuccess && (
                      <div style={{ background: 'rgba(74,222,128,0.08)', border: '1px solid rgba(74,222,128,0.2)', borderRadius: '9px', padding: '10px 14px', marginBottom: '12px', fontSize: '12px', color: '#4ADE80', fontFamily: 'Space Grotesk, sans-serif' }}>
                        {boostSuccess}
                      </div>
                    )}
                    {boostError && (
                      <div style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)', borderRadius: '9px', padding: '10px 14px', marginBottom: '12px', fontSize: '12px', color: '#F87171', fontFamily: 'Space Grotesk, sans-serif' }}>
                        {boostError}
                      </div>
                    )}

                    <button
                      onClick={activateBoost}
                      disabled={!selectedDuration || boosting || (!!selectedDuration && boostCredits < selectedDuration.cost)}
                      style={{
                        width: '100%', padding: '12px', borderRadius: '10px', border: 'none',
                        background: selectedDuration && !boosting ? 'var(--teal)' : 'rgba(255,255,255,0.06)',
                        color: selectedDuration && !boosting ? '#fff' : 'rgba(242,237,230,0.3)',
                        fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px',
                        cursor: selectedDuration && !boosting ? 'pointer' : 'not-allowed',
                        transition: 'background .15s', marginBottom: '14px',
                      }}
                    >
                      {boosting ? 'Activating…' : 'Activate Boost'}
                    </button>
                  </>
                )}
              </>
            )}

            <p style={{ fontSize: '11px', color: 'rgba(242,237,230,0.4)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6, marginBottom: '16px' }}>
              Boosts place you at the top of Discover for the selected duration. Consistent bookings through CollabX also increase your visibility permanently.
            </p>

            {/* Buy more credits */}
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '14px' }}>
              <div style={{ fontSize: '11px', fontWeight: 500, color: 'rgba(242,237,230,0.45)', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '10px' }}>
                Buy more credits
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {BOOST_PACKAGES.map(({ label, price, amountCents, quantity }) => (
                  <button
                    key={label}
                    onClick={() => handleBuyCredits(amountCents, quantity, label)}
                    disabled={buyingCredits}
                    style={{
                      padding: '8px 16px', borderRadius: '9px',
                      border: '1px solid rgba(255,255,255,0.1)',
                      background: 'transparent', cursor: buyingCredits ? 'not-allowed' : 'pointer',
                      fontFamily: 'Space Grotesk, sans-serif',
                      opacity: buyingCredits ? 0.5 : 1,
                      transition: 'opacity .15s',
                    }}
                  >
                    <div style={{ fontSize: '12px', fontWeight: 500, color: '#F2EDE6', marginBottom: '1px' }}>{label}</div>
                    <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.45)' }}>{price}</div>
                  </button>
                ))}
              </div>
              {buyingCredits && (
                <p style={{ fontSize: '11px', color: 'rgba(242,237,230,0.45)', marginTop: '10px', fontFamily: 'Space Grotesk, sans-serif' }}>
                  Redirecting to payment…
                </p>
              )}
            </div>
          </div>

          {/* Recent bookings */}
          <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '12px', overflow: 'hidden', marginBottom: '16px' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }}>Recent Bookings</h3>
              <button onClick={() => router.push('/bookings')} style={{ fontSize: '11px', color: 'rgba(255,255,255,0.4)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>
                View all →
              </button>
            </div>
            {loadingData ? (
              <div style={{ padding: '32px', textAlign: 'center', color: 'rgba(242,237,230,0.45)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>Loading…</div>
            ) : bookings.length === 0 ? (
              <div style={{ padding: '48px', textAlign: 'center' }}>
                <p style={{ fontSize: '13px', color: 'rgba(242,237,230,0.55)', fontFamily: 'Space Grotesk, sans-serif' }}>No bookings yet</p>
              </div>
            ) : (
              bookings.map(b => (
                <div
                  key={b.id}
                  onClick={() => router.push('/bookings')}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '14px 20px', borderBottom: '1px solid rgba(255,255,255,0.04)',
                    cursor: 'pointer', transition: 'background .1s',
                  }}
                  onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#181717'}
                  onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
                >
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 500, color: '#F2EDE6', marginBottom: '2px', fontFamily: 'Space Grotesk, sans-serif' }}>{b.content_type}</div>
                    <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.5)', fontFamily: 'Space Grotesk, sans-serif' }}>{new Date(b.shoot_date).toLocaleDateString()}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 700, color: 'rgba(242,237,230,0.8)', fontFamily: 'Space Grotesk, sans-serif' }}>${b.total_amount}</span>
                    <span style={{
                      padding: '3px 9px', borderRadius: '20px', fontSize: '10px', fontWeight: 600,
                      background: `${statusColors[b.status] ?? 'rgba(255,255,255,0.1)'}18`,
                      color: statusColors[b.status] ?? 'rgba(242,237,230,0.65)',
                      fontFamily: 'Space Grotesk, sans-serif',
                    }}>
                      {b.status.charAt(0).toUpperCase() + b.status.slice(1)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Escrow info */}
          <div style={{ background: 'rgba(74,222,128,0.04)', border: '1px solid rgba(74,222,128,0.12)', borderRadius: '12px', padding: '20px' }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: '#4ADE80', marginBottom: '12px', fontFamily: 'Space Grotesk, sans-serif' }}>How payouts work</div>
            {[
              '20% released immediately when you accept a booking',
              '80% held until both parties confirm the shoot happened',
              'Payouts processed within ~1 hour of dual confirmation',
              'Disputes reviewed by CollabX within 24 hours',
            ].map((item, i) => (
              <div key={i} style={{ display: 'flex', gap: '10px', marginBottom: '6px', fontSize: '12px', color: 'rgba(242,237,230,0.65)', fontFamily: 'Space Grotesk, sans-serif' }}>
                <span style={{ color: '#4ADE80', flexShrink: 0 }}>✓</span>{item}
              </div>
            ))}
          </div>

        </div>
      </div>
    </div>
  )
}

export default function DashboardPage() {
  return (
    <Suspense>
      <DashboardContent />
    </Suspense>
  )
}
