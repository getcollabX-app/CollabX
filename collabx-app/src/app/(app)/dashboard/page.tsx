'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import Navbar from '@/components/layout/Navbar'

export default function DashboardPage() {
  const { user, profile, loading } = useAuth()
  const router = useRouter()
  const [bookings, setBookings] = useState<any[]>([])
  const [conversations, setConversations] = useState<any[]>([])
  const [loadingData, setLoadingData] = useState(true)

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (user) fetchData()
  }, [user])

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

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'
  const totalEarned = bookings.filter(b => b.creator_id === user?.id && (b.status === 'completed' || b.status === 'confirmed')).reduce((sum, b) => sum + (b.released_amount ?? 0), 0)
  const inEscrow = bookings.filter(b => b.status === 'confirmed' && b.creator_id === user?.id).reduce((sum, b) => sum + (b.escrow_held ?? 0), 0)
  const totalSpent = bookings.filter(b => b.booker_id === user?.id).reduce((sum, b) => sum + (b.total_amount ?? 0), 0)
  const pending = bookings.filter(b => b.status === 'pending').length
  const confirmed = bookings.filter(b => b.status === 'confirmed').length
  const completed = bookings.filter(b => b.status === 'completed').length

  const statusColors: Record<string, string> = {
    pending: '#E8A838', confirmed: '#4D9E78', completed: '#B8895A', cancelled: '#857D73', disputed: '#E05555',
  }

  const creatorStats = [
    { label: 'Total Earned', value: `$${totalEarned}`, color: '#4D9E78', icon: '💰' },
    { label: 'In Escrow', value: `$${inEscrow}`, color: '#E8A838', icon: '🔒' },
    { label: 'Pending Requests', value: pending, color: '#E8A838', icon: '📬' },
    { label: 'Confirmed Shoots', value: confirmed, color: '#4D9E78', icon: '📅' },
    { label: 'Completed', value: completed, color: '#B8895A', icon: '✅' },
    { label: 'Messages', value: conversations.length, color: '#9B6FE8', icon: '💬' },
  ]

  const bookerStats = [
    { label: 'Total Spent', value: `$${totalSpent}`, color: '#B8895A', icon: '💳' },
    { label: 'Pending', value: pending, color: '#E8A838', icon: '⏳' },
    { label: 'Confirmed', value: confirmed, color: '#4D9E78', icon: '📅' },
    { label: 'Completed', value: completed, color: '#B8895A', icon: '✅' },
    { label: 'Messages', value: conversations.length, color: '#9B6FE8', icon: '💬' },
  ]

  const stats = isCreator ? creatorStats : bookerStats

  if (loading) return <div style={{ minHeight: '100vh', background: '#0A0908' }}><Navbar /></div>

  return (
    <div style={{ minHeight: '100vh', background: '#0A0908' }}>
      <Navbar />
      <div style={{ paddingTop: '58px' }}>
        <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '24px 20px' }}>

          <div style={{ marginBottom: '24px' }}>
            <div style={{ fontSize: '11px', color: '#524C44', marginBottom: '8px' }}>
              <span style={{ color: '#857D73' }}>Home</span>{' › '}
              <span style={{ color: '#C0B8AE', fontWeight: 500 }}>Dashboard</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' as const, gap: '12px' }}>
              <div>
                <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', fontWeight: 600, color: '#F2EDE6', marginBottom: '3px' }}>
                  Welcome back, {profile?.display_name ?? 'there'}
                </h1>
                <p style={{ fontSize: '12px', color: '#857D73' }}>
                  {isCreator ? 'Creator Dashboard' : 'Booker Dashboard'} · <span style={{ color: '#4D9E78' }}>● All systems live</span>
                </p>
              </div>
              <button onClick={() => router.push('/profile')} style={{ padding: '8px 16px', borderRadius: '9px', border: '1px solid #2A2318', background: 'transparent', color: '#857D73', fontSize: '12px', cursor: 'pointer' }}>
                Edit Profile →
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '20px' }}>
            {stats.map(({ label, value, color, icon }) => (
              <div key={label} style={{ background: '#161210', border: '1px solid #2A2318', borderRadius: '12px', padding: '16px' }}>
                <div style={{ fontSize: '20px', marginBottom: '8px' }}>{icon}</div>
                <div style={{ fontSize: '22px', fontWeight: 700, color, marginBottom: '3px' }}>{value}</div>
                <div style={{ fontSize: '11px', color: '#524C44', textTransform: 'uppercase' as const, letterSpacing: '0.4px' }}>{label}</div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', flexWrap: 'wrap' as const }}>
            {[
              { label: '🔍 Browse Creators', href: '/browse' },
              { label: '💬 Messages', href: '/messages' },
              { label: '📅 All Bookings', href: '/bookings' },
              { label: '👤 My Profile', href: '/profile' },
            ].map(({ label, href }) => (
              <button key={href} onClick={() => router.push(href)} style={{ padding: '8px 16px', borderRadius: '9px', border: '1px solid #2A2318', background: '#161210', color: '#C0B8AE', fontSize: '12px', cursor: 'pointer', fontWeight: 500 }}>
                {label}
              </button>
            ))}
          </div>

          <div style={{ background: '#161210', border: '1px solid #2A2318', borderRadius: '13px', overflow: 'hidden', marginBottom: '14px' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid #2A2318', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6' }}>Recent Bookings</h3>
              <button onClick={() => router.push('/bookings')} style={{ fontSize: '11px', color: '#B8895A', background: 'none', border: 'none', cursor: 'pointer' }}>View all →</button>
            </div>
            {loadingData ? (
              <div style={{ padding: '30px', textAlign: 'center', color: '#524C44', fontSize: '13px' }}>Loading...</div>
            ) : bookings.length === 0 ? (
              <div style={{ padding: '40px', textAlign: 'center' as const, color: '#524C44' }}>
                <div style={{ fontSize: '32px', marginBottom: '10px', opacity: 0.4 }}>📅</div>
                <p style={{ fontSize: '13px', color: '#857D73' }}>No bookings yet</p>
                <button onClick={() => router.push('/browse')} style={{ marginTop: '12px', padding: '8px 18px', borderRadius: '9px', border: 'none', background: 'linear-gradient(135deg,#9A6E3F,#B8895A)', color: '#fff', fontSize: '12px', cursor: 'pointer' }}>
                  Browse Creators
                </button>
              </div>
            ) : (
              <div>
                {bookings.map(b => (
                  <div key={b.id} onClick={() => router.push('/bookings')}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', borderBottom: '1px solid #2A2318', cursor: 'pointer' }}
                    onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#1E1915'}
                    onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
                  >
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 500, color: '#F2EDE6', marginBottom: '2px' }}>{b.content_type}</div>
                      <div style={{ fontSize: '11px', color: '#524C44' }}>{new Date(b.shoot_date).toLocaleDateString()}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <span style={{ fontSize: '13px', fontWeight: 700, color: '#B8895A' }}>${b.total_amount}</span>
                      <span style={{ padding: '2px 8px', borderRadius: '20px', fontSize: '10px', fontWeight: 600, background: `${statusColors[b.status]}18`, color: statusColors[b.status] }}>
                        {b.status.charAt(0).toUpperCase() + b.status.slice(1)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isCreator && (
            <div style={{ background: 'rgba(77,158,120,0.06)', border: '1px solid rgba(77,158,120,0.18)', borderRadius: '13px', padding: '18px' }}>
              <h3 style={{ fontSize: '13px', fontWeight: 600, color: '#4D9E78', marginBottom: '10px' }}>💰 How Escrow Works</h3>
              <div style={{ display: 'flex', flexDirection: 'column' as const, gap: '6px' }}>
                {[
                  '20% released immediately when booking is confirmed',
                  '80% held in escrow until both parties confirm shoot completion',
                  'Funds released within ~1 hour of dual confirmation',
                  'Disputes reviewed by CollabX team within 24 hours',
                ].map((item, i) => (
                  <div key={i} style={{ fontSize: '12px', color: '#857D73', display: 'flex', gap: '8px' }}>
                    <span style={{ color: '#4D9E78', flexShrink: 0 }}>✓</span>{item}
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}