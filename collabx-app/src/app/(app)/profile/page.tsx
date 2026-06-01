'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import Navbar from '@/components/layout/Navbar'

const CATEGORIES = ['Solo','Couples','GG','GB','Group','BDSM & Dom','Roleplay','Fetish & Kink','Outdoor','Lifestyle & GFE','Studio/Pro','Custom']

export default function MyProfilePage() {
  const { user, profile, loading, refreshProfile } = useAuth()
  const router = useRouter()

  const [displayName, setDisplayName] = useState('')
  const [bio, setBio] = useState('')
  const [location, setLocation] = useState('')
  const [city, setCity] = useState('')
  const [baseRate, setBaseRate] = useState('')
  const [subscriptionPrice, setSubscriptionPrice] = useState('')
  const [travelWilling, setTravelWilling] = useState(false)
  const [ofHandle, setOfHandle] = useState('')
  const [xHandle, setXHandle] = useState('')
  const [selectedCategories, setSelectedCategories] = useState<string[]>([])
  const [visible, setVisible] = useState(true)
  const [acceptBookings, setAcceptBookings] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name ?? '')
      setBio(profile.bio ?? '')
      setLocation(profile.location ?? '')
      setCity(profile.city ?? '')
      setBaseRate(profile.base_rate?.toString() ?? '')
      setSubscriptionPrice(profile.subscription_price?.toString() ?? '')
      setTravelWilling(profile.travel_willing ?? false)
      setOfHandle(profile.of_handle ?? '')
      setXHandle(profile.x_handle ?? '')
    }
  }, [profile])

  useEffect(() => {
    if (user && isCreator) fetchListing()
  }, [user, isCreator])

  const fetchListing = async () => {
    if (!user) return
    const { data } = await supabase
      .from('creator_listings')
      .select('*')
      .eq('profile_id', user.id)
      .single()
    if (data) {
      setSelectedCategories(data.categories ?? [])
      setVisible(data.visible ?? true)
      setAcceptBookings(data.accept_bookings ?? true)
    }
  }

  const toggleCategory = (cat: string) => {
    setSelectedCategories(prev =>
      prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]
    )
  }

  const handleSave = async () => {
    if (!user) return
    setSaving(true)
    setError('')

    const { error: profileError } = await supabase
      .from('profiles')
      .update({
        display_name: displayName,
        bio: bio || null,
        location: location || null,
        city: city || null,
        base_rate: baseRate ? parseInt(baseRate) : null,
        subscription_price: subscriptionPrice ? parseInt(subscriptionPrice) : null,
        travel_willing: travelWilling,
        of_handle: ofHandle || null,
        x_handle: xHandle || null,
      })
      .eq('id', user.id)

    if (profileError) {
      setError(profileError.message)
      setSaving(false)
      return
    }

    if (isCreator) {
      const { data: existing } = await supabase
        .from('creator_listings')
        .select('id')
        .eq('profile_id', user.id)
        .single()

      if (existing) {
        await supabase
          .from('creator_listings')
          .update({ categories: selectedCategories, visible, accept_bookings: acceptBookings })
          .eq('profile_id', user.id)
      } else {
        await supabase
          .from('creator_listings')
          .insert({ profile_id: user.id, categories: selectedCategories, visible, accept_bookings: acceptBookings })
      }
    }

    await refreshProfile()
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
    setSaving(false)
  }

  const inputStyle = {
    width: '100%', padding: '10px 14px', borderRadius: '10px',
    background: '#1E1915', border: '1.5px solid #2A2318',
    fontSize: '14px', outline: 'none', color: '#F2EDE6',
  }

  const labelStyle = {
    display: 'block', fontSize: '11px', fontWeight: 600,
    color: '#857D73', marginBottom: '6px',
    textTransform: 'uppercase' as const, letterSpacing: '0.4px',
  }

  if (loading) return <div style={{ minHeight: '100vh', background: '#0A0908' }}><Navbar /></div>

  return (
    <div style={{ minHeight: '100vh', background: '#0A0908' }}>
      <Navbar />
      <div style={{ paddingTop: '58px' }}>
        <div style={{ maxWidth: '720px', margin: '0 auto', padding: '24px 20px' }}>

          {/* Header */}
          <div style={{ marginBottom: '24px' }}>
            <div style={{ fontSize: '11px', color: '#524C44', marginBottom: '8px' }}>
              <span style={{ color: '#857D73', cursor: 'pointer' }} onClick={() => router.push('/dashboard')}>Dashboard</span>
              {' › '}
              <span style={{ color: '#C0B8AE', fontWeight: 500 }}>My Profile</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' as const, gap: '12px' }}>
              <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', fontWeight: 600, color: '#F2EDE6' }}>
                My Profile
              </h1>
              <button
                onClick={handleSave}
                disabled={saving}
                style={{
                  padding: '9px 22px', borderRadius: '10px', border: 'none', cursor: saving ? 'not-allowed' : 'pointer',
                  background: saved ? '#4D9E78' : 'linear-gradient(135deg,#9A6E3F,#B8895A)',
                  color: '#fff', fontSize: '13px', fontWeight: 600, opacity: saving ? 0.7 : 1,
                  transition: 'background .3s',
                }}
              >
                {saving ? 'Saving...' : saved ? '✓ Saved!' : 'Save Changes'}
              </button>
            </div>
          </div>

          {error && (
            <div style={{ background: 'rgba(224,85,85,0.08)', border: '1px solid rgba(224,85,85,0.2)', borderRadius: '9px', padding: '10px 14px', marginBottom: '16px', fontSize: '13px', color: '#E05555' }}>
              {error}
            </div>
          )}

          {/* Basic Info */}
          <div style={{ background: '#161210', border: '1px solid #2A2318', borderRadius: '13px', padding: '20px', marginBottom: '14px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '16px' }}>Basic Info</h3>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
              <div>
                <label style={labelStyle}>Display Name</label>
                <input type="text" value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="Your name on CollabX" style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>City</label>
                <input type="text" value={city} onChange={e => setCity(e.target.value)} placeholder="e.g. Los Angeles" style={inputStyle} />
              </div>
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label style={labelStyle}>Location (full)</label>
              <input type="text" value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g. Los Angeles, CA" style={inputStyle} />
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label style={labelStyle}>Bio</label>
              <textarea
                value={bio}
                onChange={e => setBio(e.target.value)}
                rows={4}
                placeholder="Tell bookers about yourself, your style, and what you offer..."
                style={{ ...inputStyle, resize: 'vertical' as const }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <input
                type="checkbox"
                id="travel"
                checked={travelWilling}
                onChange={e => setTravelWilling(e.target.checked)}
                style={{ width: '16px', height: '16px', accentColor: '#B8895A' }}
              />
              <label htmlFor="travel" style={{ fontSize: '13px', color: '#C0B8AE', cursor: 'pointer' }}>
                ✈️ I'm willing to travel for shoots
              </label>
            </div>
          </div>

          {/* Social Links */}
          <div style={{ background: '#161210', border: '1px solid #2A2318', borderRadius: '13px', padding: '20px', marginBottom: '14px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '16px' }}>Social Links</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div>
                <label style={labelStyle}>OnlyFans Handle</label>
                <input type="text" value={ofHandle} onChange={e => setOfHandle(e.target.value)} placeholder="yourhandle" style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>X / Twitter Handle</label>
                <input type="text" value={xHandle} onChange={e => setXHandle(e.target.value)} placeholder="@yourhandle" style={inputStyle} />
              </div>
            </div>
          </div>

          {/* Creator-only sections */}
          {isCreator && (
            <>
              {/* Rates */}
              <div style={{ background: '#161210', border: '1px solid #2A2318', borderRadius: '13px', padding: '20px', marginBottom: '14px' }}>
                <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '16px' }}>Rates</h3>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div>
                    <label style={labelStyle}>Base Session Rate ($)</label>
                    <input type="number" value={baseRate} onChange={e => setBaseRate(e.target.value)} placeholder="e.g. 500" style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Private Catalogue Price ($/mo)</label>
                    <input type="number" value={subscriptionPrice} onChange={e => setSubscriptionPrice(e.target.value)} placeholder="e.g. 19" style={inputStyle} />
                  </div>
                </div>
              </div>

              {/* Categories */}
              <div style={{ background: '#161210', border: '1px solid #2A2318', borderRadius: '13px', padding: '20px', marginBottom: '14px' }}>
                <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '6px' }}>Content Categories</h3>
                <p style={{ fontSize: '12px', color: '#857D73', marginBottom: '14px' }}>Select all that apply to your work</p>
                <div style={{ display: 'flex', flexWrap: 'wrap' as const, gap: '7px' }}>
                  {CATEGORIES.map(cat => (
                    <button
                      key={cat}
                      onClick={() => toggleCategory(cat)}
                      style={{
                        padding: '5px 13px', borderRadius: '20px', fontSize: '11px', fontWeight: 500,
                        cursor: 'pointer', transition: 'all .2s',
                        border: `1.5px solid ${selectedCategories.includes(cat) ? '#B8895A' : '#2A2318'}`,
                        background: selectedCategories.includes(cat) ? 'rgba(184,137,90,0.1)' : '#1E1915',
                        color: selectedCategories.includes(cat) ? '#B8895A' : '#857D73',
                      }}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Listing settings */}
              <div style={{ background: '#161210', border: '1px solid #2A2318', borderRadius: '13px', padding: '20px', marginBottom: '14px' }}>
                <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '16px' }}>Listing Settings</h3>
                <div style={{ display: 'flex', flexDirection: 'column' as const, gap: '14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 500, color: '#F2EDE6' }}>Profile Visible</div>
                      <div style={{ fontSize: '11px', color: '#857D73' }}>Show your profile in browse results</div>
                    </div>
                    <button
                      onClick={() => setVisible(p => !p)}
                      style={{
                        width: '44px', height: '24px', borderRadius: '12px', border: 'none', cursor: 'pointer',
                        background: visible ? '#4D9E78' : '#2A2318', transition: 'background .2s', position: 'relative' as const,
                      }}
                    >
                      <div style={{
                        width: '18px', height: '18px', borderRadius: '50%', background: '#fff',
                        position: 'absolute' as const, top: '3px', transition: 'left .2s',
                        left: visible ? '23px' : '3px',
                      }} />
                    </button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 500, color: '#F2EDE6' }}>Accept Bookings</div>
                      <div style={{ fontSize: '11px', color: '#857D73' }}>Allow users to send booking requests</div>
                    </div>
                    <button
                      onClick={() => setAcceptBookings(p => !p)}
                      style={{
                        width: '44px', height: '24px', borderRadius: '12px', border: 'none', cursor: 'pointer',
                        background: acceptBookings ? '#4D9E78' : '#2A2318', transition: 'background .2s', position: 'relative' as const,
                      }}
                    >
                      <div style={{
                        width: '18px', height: '18px', borderRadius: '50%', background: '#fff',
                        position: 'absolute' as const, top: '3px', transition: 'left .2s',
                        left: acceptBookings ? '23px' : '3px',
                      }} />
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Account info */}
          <div style={{ background: '#161210', border: '1px solid #2A2318', borderRadius: '13px', padding: '20px', marginBottom: '14px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '14px' }}>Account</h3>
            <div style={{ display: 'flex', flexDirection: 'column' as const, gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span style={{ color: '#857D73' }}>Email</span>
                <span style={{ color: '#C0B8AE' }}>{user?.email}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span style={{ color: '#857D73' }}>Account Type</span>
                <span style={{ color: '#B8895A', fontWeight: 600, textTransform: 'capitalize' as const }}>{profile?.user_type?.replace('_', ' ') ?? '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span style={{ color: '#857D73' }}>Member Since</span>
                <span style={{ color: '#C0B8AE' }}>{profile?.created_at ? new Date(profile.created_at).toLocaleDateString() : '—'}</span>
              </div>
            </div>
          </div>

          {/* Save button bottom */}
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              width: '100%', padding: '13px', borderRadius: '10px', border: 'none',
              background: saved ? '#4D9E78' : 'linear-gradient(135deg,#9A6E3F,#B8895A)',
              color: '#fff', fontSize: '14px', fontWeight: 600,
              cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1,
              transition: 'background .3s',
            }}
          >
            {saving ? 'Saving...' : saved ? '✓ Saved!' : 'Save Changes'}
          </button>

        </div>
      </div>
    </div>
  )
}