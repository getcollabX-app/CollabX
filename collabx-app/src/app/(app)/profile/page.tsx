'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

const CATEGORIES = ['Solo','Couples','GG','GB','Group','BDSM & Dom','Roleplay','Fetish & Kink','Outdoor','Lifestyle & GFE','Studio/Pro','Custom']
const CITIES = ['LA','NYC','Miami','Atlanta','Vegas','Chicago','Austin','Seattle','Denver','DC','London','Manchester','Toronto','Sydney','Melbourne']

// Defined at module scope so React sees a stable component type across renders.
function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      style={{
        width: '44px', height: '24px', borderRadius: '12px', border: 'none', cursor: 'pointer',
        background: on ? '#FFFFFF' : 'rgba(255,255,255,0.1)', transition: 'background .2s',
        position: 'relative',
      }}
    >
      <div style={{
        width: '18px', height: '18px', borderRadius: '50%',
        background: on ? '#0A0908' : 'rgba(255,255,255,0.4)',
        position: 'absolute', top: '3px', transition: 'left .2s',
        left: on ? '23px' : '3px',
      }} />
    </button>
  )
}

export default function MyProfilePage() {
  const { user, profile, loading, refreshProfile } = useAuth()
  const router = useRouter()

  const [displayName, setDisplayName] = useState('')
  const [bio, setBio] = useState('')
  const [location, setLocation] = useState('')
  const [city, setCity] = useState('')
  const [baseRate, setBaseRate] = useState('')
  const [subscriptionPrice, setSubscriptionPrice] = useState('')
  const [dmRate, setDmRate] = useState('')
  const [videoCallRate, setVideoCallRate] = useState('')
  const [travelWilling, setTravelWilling] = useState(false)
  const [ofHandle, setOfHandle] = useState('')
  const [xHandle, setXHandle] = useState('')
  const [igHandle, setIgHandle] = useState('')
  const [selectedCategories, setSelectedCategories] = useState<string[]>([])
  const [visible, setVisible] = useState(true)
  const [acceptBookings, setAcceptBookings] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
    // Force fresh profile once auth resolves — runs when loading flips to false
    if (!loading && user) refreshProfile()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading])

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
    try {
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
    } catch {
      // No listing row yet — defaults stay in place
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

      const listingData = {
        categories: selectedCategories,
        visible,
        accept_bookings: acceptBookings,
      }

      if (existing) {
        await supabase.from('creator_listings').update(listingData).eq('profile_id', user.id)
      } else {
        await supabase.from('creator_listings').insert({ profile_id: user.id, ...listingData })
      }
    }

    await refreshProfile()
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
    setSaving(false)
  }

  const inputStyle = {
    width: '100%', padding: '11px 14px', borderRadius: '10px',
    background: '#181717', border: '1px solid rgba(255,255,255,0.08)',
    fontSize: '14px', outline: 'none', color: '#F2EDE6',
    fontFamily: 'Space Grotesk, sans-serif',
  }

  const labelStyle = {
    display: 'block', fontSize: '10px', fontWeight: 600,
    color: 'rgba(242,237,230,0.65)', marginBottom: '6px',
    textTransform: 'uppercase' as const, letterSpacing: '0.8px',
    fontFamily: 'Space Grotesk, sans-serif',
  }

  const sectionStyle = {
    background: '#111010', border: '1px solid rgba(255,255,255,0.06)',
    borderRadius: '12px', padding: '22px', marginBottom: '12px',
  }

  if (loading || !user) return <AuthLoadingScreen />

  // Profile row doesn't exist yet (e.g. seed user without a profiles row)
  if (!profile) return (
    <div style={{ minHeight: '100vh', background: '#0A0908', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '14px', color: 'rgba(242,237,230,0.5)', marginBottom: '16px' }}>
          Setting up your profile…
        </p>
        <button onClick={() => refreshProfile()} style={{ padding: '9px 20px', borderRadius: '9px', border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: 'rgba(242,237,230,0.65)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>
          Retry
        </button>
      </div>
    </div>
  )

  return (
    <div className="page-root" style={{ minHeight: '100vh', background: '#0A0908' }}>
      <div style={{ paddingBottom: '80px' }}>
        <div style={{ maxWidth: '680px', margin: '0 auto', padding: '28px 20px' }}>

          {/* Personalized greeting for fans */}
          {!isCreator && displayName && (
            <div style={{ marginBottom: '20px' }}>
              <p style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '32px', fontWeight: 600, color: '#F2EDE6', lineHeight: 1 }}>
                Welcome back,<br />
                <span style={{ color: 'rgba(255,255,255,0.75)', fontStyle: 'italic' }}>{displayName}.</span>
              </p>
            </div>
          )}

          {/* Creator management shortcut */}
          {isCreator && (
            <button
              onClick={() => router.push('/creator/profile')}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '14px 18px', borderRadius: '12px', marginBottom: '20px',
                border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)',
                cursor: 'pointer', transition: 'background .15s',
              }}
              onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.07)'}
              onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.04)'}
            >
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '2px' }}>
                  Manage Creator Profile
                </div>
                <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.5)', fontFamily: 'Space Grotesk, sans-serif' }}>
                  Rates, categories, social verification, private info
                </div>
              </div>
              <span style={{ fontSize: '18px', color: 'rgba(242,237,230,0.4)' }}>→</span>
            </button>
          )}

          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '28px', flexWrap: 'wrap', gap: '12px' }}>
            <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', fontWeight: 600, color: '#F2EDE6' }}>
              {isCreator ? 'Creator Profile' : 'Account'}
            </h1>
            <button
              onClick={handleSave}
              disabled={saving}
              style={{
                padding: '9px 22px', borderRadius: '10px', border: 'none', cursor: saving ? 'not-allowed' : 'pointer',
                background: saved ? '#4ADE80' : '#FFFFFF',
                color: saved ? '#fff' : '#0A0908',
                fontSize: '13px', fontWeight: 600, opacity: saving ? 0.6 : 1,
                transition: 'background .3s', fontFamily: 'Space Grotesk, sans-serif',
              }}
            >
              {saving ? 'Saving…' : saved ? '✓ Saved' : 'Save Changes'}
            </button>
          </div>

          {error && (
            <div style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)', borderRadius: '9px', padding: '10px 14px', marginBottom: '16px', fontSize: '13px', color: '#F87171', fontFamily: 'Space Grotesk, sans-serif' }}>
              {error}
            </div>
          )}

          {/* Basic info */}
          <div style={sectionStyle}>
            <h3 style={{ fontSize: '13px', fontWeight: 600, color: '#F2EDE6', marginBottom: '18px', fontFamily: 'Space Grotesk, sans-serif' }}>Basic Info</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
              <div>
                <label style={labelStyle}>Display Name</label>
                <input type="text" value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="Your name on CollabX" style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>City</label>
                <input type="text" value={city} onChange={e => setCity(e.target.value)} list="cities-list" placeholder="e.g. Los Angeles" style={inputStyle} />
                <datalist id="cities-list">{CITIES.map(c => <option key={c} value={c} />)}</datalist>
              </div>
            </div>
            <div style={{ marginBottom: '12px' }}>
              <label style={labelStyle}>Location</label>
              <input type="text" value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g. Los Angeles, CA" style={inputStyle} />
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={labelStyle}>Bio</label>
              <textarea
                value={bio}
                onChange={e => setBio(e.target.value)}
                rows={4}
                placeholder="Tell bookers about yourself, your style, and what you offer…"
                style={{ ...inputStyle, resize: 'vertical' as const }}
              />
            </div>
            <div
              onClick={() => setTravelWilling(p => !p)}
              style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', userSelect: 'none' }}
            >
              <Toggle on={travelWilling} onToggle={() => setTravelWilling(p => !p)} />
              <span style={{ fontSize: '13px', color: 'rgba(242,237,230,0.7)', fontFamily: 'Space Grotesk, sans-serif' }}>Willing to travel for shoots</span>
            </div>
          </div>

          {/* Social verification — creator only */}
          {isCreator && (
            <div style={sectionStyle}>
              <h3 style={{ fontSize: '13px', fontWeight: 600, color: '#F2EDE6', marginBottom: '6px', fontFamily: 'Space Grotesk, sans-serif' }}>Social Verification</h3>
              <p style={{ fontSize: '11px', color: 'rgba(242,237,230,0.5)', marginBottom: '16px', fontFamily: 'Space Grotesk, sans-serif' }}>
                URLs used for identity verification only — never shown as clickable links to fans.
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={labelStyle}>OnlyFans URL</label>
                  <input type="url" value={ofHandle} onChange={e => setOfHandle(e.target.value)} placeholder="onlyfans.com/you" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>X / Twitter URL</label>
                  <input type="url" value={xHandle} onChange={e => setXHandle(e.target.value)} placeholder="x.com/you" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Instagram URL</label>
                  <input type="url" value={igHandle} onChange={e => setIgHandle(e.target.value)} placeholder="instagram.com/you" style={inputStyle} />
                </div>
              </div>
              <p style={{ fontSize: '10px', color: 'rgba(242,237,230,0.2)', marginTop: '10px', fontFamily: 'Space Grotesk, sans-serif' }}>
                Linking 2+ socials unlocks the &quot;Socials Verified&quot; badge. CollabX review unlocks &quot;CollabX Verified&quot;.
              </p>
            </div>
          )}

          {/* Creator rates */}
          {isCreator && (
            <div style={sectionStyle}>
              <h3 style={{ fontSize: '13px', fontWeight: 600, color: '#F2EDE6', marginBottom: '18px', fontFamily: 'Space Grotesk, sans-serif' }}>Rates</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label style={labelStyle}>Session Rate ($/session)</label>
                  <input type="number" value={baseRate} onChange={e => setBaseRate(e.target.value)} placeholder="e.g. 500" style={inputStyle} min="0" />
                </div>
                <div>
                  <label style={labelStyle}>Vault Price ($/month)</label>
                  <input type="number" value={subscriptionPrice} onChange={e => setSubscriptionPrice(e.target.value)} placeholder="e.g. 19" style={inputStyle} min="5" />
                </div>
                <div>
                  <label style={labelStyle}>Paid DM Rate ($/message) · min $5</label>
                  <input type="number" value={dmRate} onChange={e => setDmRate(e.target.value)} placeholder="e.g. 10" style={inputStyle} min="5" />
                </div>
                <div>
                  <label style={labelStyle}>Video Call Rate ($/min) · min $5</label>
                  <input type="number" value={videoCallRate} onChange={e => setVideoCallRate(e.target.value)} placeholder="e.g. 5" style={inputStyle} min="5" />
                </div>
              </div>
              <p style={{ fontSize: '10px', color: 'rgba(242,237,230,0.45)', fontFamily: 'Space Grotesk, sans-serif' }}>CollabX takes 8% on all transactions.</p>
            </div>
          )}

          {/* Categories */}
          {isCreator && (
            <div style={sectionStyle}>
              <h3 style={{ fontSize: '13px', fontWeight: 600, color: '#F2EDE6', marginBottom: '6px', fontFamily: 'Space Grotesk, sans-serif' }}>Content Categories</h3>
              <p style={{ fontSize: '11px', color: 'rgba(242,237,230,0.5)', marginBottom: '14px', fontFamily: 'Space Grotesk, sans-serif' }}>Select all that apply</p>
              <div style={{ display: 'flex', flexWrap: 'wrap' as const, gap: '6px' }}>
                {CATEGORIES.map(cat => {
                  const active = selectedCategories.includes(cat)
                  return (
                    <button
                      key={cat}
                      onClick={() => toggleCategory(cat)}
                      style={{
                        padding: '5px 13px', borderRadius: '20px', fontSize: '11px', fontWeight: 500,
                        cursor: 'pointer', transition: 'all .15s',
                        border: `1px solid ${active ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.07)'}`,
                        background: active ? 'rgba(255,255,255,0.1)' : 'transparent',
                        color: active ? '#FFFFFF' : 'rgba(242,237,230,0.65)',
                        fontFamily: 'Space Grotesk, sans-serif',
                      }}
                    >
                      {cat}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Listing settings */}
          {isCreator && (
            <div style={sectionStyle}>
              <h3 style={{ fontSize: '13px', fontWeight: 600, color: '#F2EDE6', marginBottom: '18px', fontFamily: 'Space Grotesk, sans-serif' }}>Listing Settings</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {[
                  { label: 'Profile Visible', sub: 'Show in browse results', on: visible, toggle: () => setVisible(p => !p) },
                  { label: 'Available Now', sub: 'Appear in the Available Now tab', on: acceptBookings, toggle: () => setAcceptBookings(p => !p) },
                ].map(({ label, sub, on, toggle }) => (
                  <div key={label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 500, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }}>{label}</div>
                      <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.55)', fontFamily: 'Space Grotesk, sans-serif' }}>{sub}</div>
                    </div>
                    <Toggle on={on} onToggle={toggle} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Account info */}
          <div style={sectionStyle}>
            <h3 style={{ fontSize: '13px', fontWeight: 600, color: '#F2EDE6', marginBottom: '16px', fontFamily: 'Space Grotesk, sans-serif' }}>Account</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {[
                { label: 'Email', value: user?.email },
                { label: 'Account Type', value: profile?.user_type?.replace('_', ' ') },
                { label: 'Member Since', value: profile?.created_at ? new Date(profile.created_at).toLocaleDateString() : '—' },
              ].map(({ label, value }) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>
                  <span style={{ color: 'rgba(242,237,230,0.65)' }}>{label}</span>
                  <span style={{ color: 'rgba(242,237,230,0.75)', textTransform: 'capitalize' }}>{value ?? '—'}</span>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '10px', marginTop: '20px', flexWrap: 'wrap' }}>
              <button
                onClick={async () => {
                  await supabase.auth.signOut()
                  if (typeof window !== 'undefined') {
                    Object.keys(localStorage)
                      .filter(k => k.startsWith('collabx'))
                      .forEach(k => localStorage.removeItem(k))
                  }
                  router.push('/')
                }}
                style={{
                  padding: '9px 18px', borderRadius: '9px',
                  border: '1px solid rgba(248,113,113,0.2)', background: 'rgba(248,113,113,0.06)',
                  color: '#F87171', fontSize: '12px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
                }}
              >
                Sign Out
              </button>
              <button
                onClick={() => { setShowDeleteModal(true); setDeleteConfirmText(''); setDeleteError('') }}
                style={{
                  padding: '9px 18px', borderRadius: '9px',
                  border: '1px solid rgba(255,255,255,0.07)', background: 'transparent',
                  color: 'rgba(242,237,230,0.5)', fontSize: '12px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
                }}
              >
                Delete Account
              </button>
            </div>
          </div>

          {/* Delete account modal */}
          {showDeleteModal && (
            <div style={{
              position: 'fixed', inset: 0, zIndex: 1000,
              background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px',
            }}>
              <div style={{
                width: '100%', maxWidth: '420px',
                background: '#111010', borderRadius: '16px',
                border: '1px solid rgba(248,113,113,0.2)',
                padding: '28px',
                boxShadow: '0 8px 48px rgba(0,0,0,0.6)',
              }}>
                <h3 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '22px', fontWeight: 600, color: '#F2EDE6', marginBottom: '8px' }}>
                  Delete your account?
                </h3>
                <p style={{ fontSize: '13px', color: 'rgba(242,237,230,0.45)', marginBottom: '20px', lineHeight: 1.65, fontFamily: 'Space Grotesk, sans-serif' }}>
                  This permanently deletes your account, profile, and all data. This cannot be undone.
                </p>

                {deleteError && (
                  <div style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)', borderRadius: '8px', padding: '9px 12px', marginBottom: '14px', fontSize: '13px', color: '#F87171', fontFamily: 'Space Grotesk, sans-serif' }}>
                    {deleteError}
                  </div>
                )}

                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'rgba(242,237,230,0.65)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>
                  Type DELETE to confirm
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={e => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  style={{
                    width: '100%', padding: '11px 14px', borderRadius: '10px',
                    background: '#181717', border: '1px solid rgba(255,255,255,0.08)',
                    fontSize: '14px', outline: 'none', color: '#F2EDE6',
                    fontFamily: 'Space Grotesk, sans-serif', marginBottom: '16px',
                  }}
                />

                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    onClick={() => setShowDeleteModal(false)}
                    style={{
                      flex: 1, padding: '11px', borderRadius: '10px',
                      border: '1px solid rgba(255,255,255,0.08)', background: 'transparent',
                      color: 'rgba(242,237,230,0.5)', fontSize: '13px', cursor: 'pointer',
                      fontFamily: 'Space Grotesk, sans-serif',
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    disabled={deleteConfirmText !== 'DELETE' || deleteLoading}
                    onClick={async () => {
                      if (deleteConfirmText !== 'DELETE') return
                      setDeleteLoading(true)
                      setDeleteError('')
                      try {
                        const { data: { session } } = await supabase.auth.getSession()
                        const res = await fetch('/api/account/delete', {
                          method: 'DELETE',
                          headers: { Authorization: `Bearer ${session?.access_token}` },
                        })
                        if (!res.ok) {
                          const { error } = await res.json()
                          setDeleteError(error ?? 'Something went wrong')
                          setDeleteLoading(false)
                          return
                        }
                        await supabase.auth.signOut()
                        router.push('/')
                      } catch {
                        setDeleteError('Network error. Please try again.')
                        setDeleteLoading(false)
                      }
                    }}
                    style={{
                      flex: 1, padding: '11px', borderRadius: '10px', border: 'none',
                      background: deleteConfirmText === 'DELETE' ? '#F87171' : 'rgba(248,113,113,0.15)',
                      color: deleteConfirmText === 'DELETE' ? '#fff' : 'rgba(248,113,113,0.35)',
                      fontSize: '13px', fontWeight: 600,
                      cursor: deleteConfirmText === 'DELETE' && !deleteLoading ? 'pointer' : 'not-allowed',
                      opacity: deleteLoading ? 0.6 : 1,
                      transition: 'all .15s', fontFamily: 'Space Grotesk, sans-serif',
                    }}
                  >
                    {deleteLoading ? 'Deleting…' : 'Delete Account'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Bottom save */}
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              width: '100%', padding: '13px', borderRadius: '10px', border: 'none',
              background: saved ? '#4ADE80' : '#FFFFFF',
              color: saved ? '#fff' : '#0A0908',
              fontSize: '14px', fontWeight: 600,
              cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.6 : 1,
              transition: 'background .3s', fontFamily: 'Space Grotesk, sans-serif',
            }}
          >
            {saving ? 'Saving…' : saved ? '✓ Saved' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  )
}
