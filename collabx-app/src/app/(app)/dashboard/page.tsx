'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

export default function DashboardPage() {
  const { user, profile, loading } = useAuth()
  const router = useRouter()
  const [bookings, setBookings] = useState<any[]>([])
  const [conversations, setConversations] = useState<any[]>([])
  const [loadingData, setLoadingData] = useState(true)
  const [available, setAvailable] = useState(false)
  const [togglingAvail, setTogglingAvail] = useState(false)

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
    // Fans don't have a dashboard — send them to their profile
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
    const { data } = await supabase
      .from('creator_listings')
      .select('accept_bookings')
      .eq('profile_id', user.id)
      .single()
    if (data) setAvailable(data.accept_bookings ?? false)
  }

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
              { label: 'Browse', href: '/browse' },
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
