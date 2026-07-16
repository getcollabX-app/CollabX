'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import RateBuilder, { Rate } from '@/components/RateBuilder'
import ImageUpload from '@/components/ImageUpload'

function sanitizeBio(text: string): string {
  return text
    .replace(/@[\w.]+/g, '')
    .replace(/\+?[\d\s\-().]{7,}/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/www\.\S+/g, '')
    .replace(/\b(onlyfans|instagram|twitter|snapchat|telegram|whatsapp|ig|of)\b[\s:./\w]*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

const CATEGORIES = [
  'Solo', 'Couples', 'GG', 'GB', 'Group', 'BDSM & Dom',
  'Roleplay', 'Fetish & Kink', 'Outdoor', 'Lifestyle & GFE', 'Studio/Pro', 'Custom',
]

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      style={{
        width: '40px', height: '22px', borderRadius: '11px', border: 'none', cursor: 'pointer',
        background: on ? '#FFFFFF' : 'rgba(255,255,255,0.12)', transition: 'background .2s',
        position: 'relative', flexShrink: 0,
      }}
    >
      <div style={{
        width: '16px', height: '16px', borderRadius: '50%',
        background: on ? '#0A0908' : 'rgba(255,255,255,0.45)',
        position: 'absolute', top: '3px', transition: 'left .2s',
        left: on ? '21px' : '3px',
      }} />
    </button>
  )
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 13px', borderRadius: '9px',
  background: '#181717', border: '1px solid rgba(255,255,255,0.08)',
  fontSize: '13px', outline: 'none', color: '#F2EDE6',
  fontFamily: 'Space Grotesk, sans-serif',
  boxSizing: 'border-box',
}

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: '10px', fontWeight: 600,
  color: 'rgba(242,237,230,0.6)', marginBottom: '5px',
  textTransform: 'uppercase', letterSpacing: '0.8px',
  fontFamily: 'Space Grotesk, sans-serif',
}

const sectionStyle: React.CSSProperties = {
  background: '#111010', border: '1px solid rgba(255,255,255,0.06)',
  borderRadius: '12px', padding: '22px', marginBottom: '10px',
}

export default function CreatorProfileManagementPage() {
  const { user, profile, loading, refreshProfile } = useAuth()
  const router = useRouter()

  // Rates
  const [rates, setRates] = useState<Rate[]>([])

  // Public info
  const [displayName, setDisplayName]     = useState('')
  const [bio, setBio]                     = useState('')
  const [location, setLocation]           = useState('')
  const [city, setCity]                   = useState('')
  const [avatarUrl, setAvatarUrl]         = useState('')
  const [categories, setCategories]       = useState<string[]>([])
  const [travelWilling, setTravelWilling] = useState(false)

  // Private info (studios & agencies) — shown but not yet persisted
  const [legalName, setLegalName]         = useState('')
  const [phone, setPhone]                 = useState('')
  const [privateNotes, setPrivateNotes]   = useState('')

  // Social verification
  const [ofHandle, setOfHandle]   = useState('')
  const [xHandle, setXHandle]     = useState('')
  const [igHandle, setIgHandle]   = useState('')

  const [saving, setSaving] = useState(false)
  const [saved, setSaved]   = useState(false)
  const [error, setError]   = useState('')

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
    if (!loading && user && profile && !isCreator) router.push('/profile')
  }, [user, loading, profile, isCreator])

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name ?? '')
      setBio(sanitizeBio(profile.bio ?? ''))
      setLocation(profile.location ?? '')
      setCity(profile.city ?? '')
      setAvatarUrl(profile.avatar_url ?? '')
      setTravelWilling(profile.travel_willing ?? false)
      setOfHandle(profile.of_handle ?? '')
      setXHandle(profile.x_handle ?? '')
      setIgHandle(profile.ig_handle ?? '')

      // Load saved rates; fall back to legacy base_rate as a /session entry
      const saved = (profile as any).rates
      if (Array.isArray(saved) && saved.length > 0) {
        setRates(saved)
      } else if (profile.base_rate) {
        setRates([{ amount: profile.base_rate, unit: 'session', label: '/session' }])
      }
    }
  }, [profile])

  useEffect(() => {
    if (user && isCreator) fetchListing()
  }, [user, isCreator])

  const fetchListing = async () => {
    if (!user) return
    const { data } = await supabase
      .from('creator_listings').select('*').eq('profile_id', user.id).single()
    if (data) setCategories(data.categories ?? [])
  }

  const toggleCategory = (cat: string) =>
    setCategories(prev => prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat])

  const handleSave = async () => {
    if (!user) return
    setSaving(true)
    setError('')

    const sessionRate = rates.find(r => r.unit === 'session')
    const baseRate    = sessionRate?.amount ?? (rates.length > 0 ? rates[0].amount : null)

    const { error: profileErr } = await supabase
      .from('profiles')
      .update({
        display_name:   displayName   || null,
        bio:            sanitizeBio(bio) || null,
        location:       location      || null,
        city:           city          || null,
        avatar_url:     avatarUrl     || null,
        travel_willing: travelWilling,
        of_handle:      ofHandle      || null,
        x_handle:       xHandle       || null,
        ig_handle:      igHandle      || null,
        rates:          rates.length > 0 ? rates : null,
        base_rate:      baseRate,
      })
      .eq('id', user.id)

    if (profileErr) { setError(profileErr.message); setSaving(false); return }

    await supabase.from('creator_listings').upsert(
      { profile_id: user.id, categories, visible: true },
      { onConflict: 'profile_id' },
    )

    await refreshProfile()
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
    setSaving(false)
  }

  if (loading || !profile) return null

  const previewBg = 'linear-gradient(135deg,#1A1A2E,#2D1B2E)'

  // Rate shown on profile card
  const cardRate = (() => {
    const sr = rates.find(r => r.unit === 'session')
    if (sr) return `$${sr.amount}/session`
    if (rates.length > 0) return `$${rates[0].amount}${rates[0].label}`
    return null
  })()

  return (
    <div className="page-root" style={{ minHeight: '100vh', background: '#0A0908', paddingBottom: 'calc(var(--bottom-nav-h) + 20px)' }}>
      <div style={{ maxWidth: '760px', margin: '0 auto', padding: '24px 20px' }}>

        {/* Back */}
        <button
          onClick={() => router.push('/profile')}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '6px',
            color: 'rgba(242,237,230,0.55)', fontSize: '13px',
            background: 'none', border: 'none', cursor: 'pointer',
            marginBottom: '22px', padding: 0, fontFamily: 'Space Grotesk, sans-serif',
          }}
        >
          ← Back to Account
        </button>

        {/* Header */}
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          marginBottom: '24px', flexWrap: 'wrap', gap: '12px',
        }}>
          <div>
            <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', fontWeight: 600, color: '#F2EDE6' }}>
              Creator Profile
            </h1>
            <p style={{ fontSize: '12px', color: 'rgba(242,237,230,0.5)', fontFamily: 'Space Grotesk, sans-serif' }}>
              Manage what fans and studios see
            </p>
          </div>
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              padding: '9px 22px', borderRadius: '10px', border: 'none',
              cursor: saving ? 'not-allowed' : 'pointer',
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
          <div style={{
            background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)',
            borderRadius: '9px', padding: '10px 14px', marginBottom: '14px',
            fontSize: '13px', color: '#F87171', fontFamily: 'Space Grotesk, sans-serif',
          }}>
            {error}
          </div>
        )}

        {/* ── Profile Preview ───────────────────────────────────────────────── */}
        <div style={sectionStyle}>
          <h3 style={{
            fontSize: '12px', fontWeight: 600, color: 'rgba(242,237,230,0.5)',
            marginBottom: '16px', textTransform: 'uppercase', letterSpacing: '0.8px',
            fontFamily: 'Space Grotesk, sans-serif',
          }}>
            Profile Preview
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div style={{
              width: '72px', height: '72px', borderRadius: '50%', flexShrink: 0,
              background: avatarUrl ? 'transparent' : previewBg,
              border: '2px solid rgba(255,255,255,0.1)',
              overflow: 'hidden',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              {avatarUrl
                ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', fontWeight: 600, color: 'rgba(255,255,255,0.2)' }}>
                    {(displayName || profile.display_name || '?')[0]?.toUpperCase()}
                  </span>
              }
            </div>
            <div>
              <div style={{
                fontSize: '18px', fontWeight: 600, color: '#F2EDE6',
                fontFamily: 'Cormorant Garamond, serif', marginBottom: '3px',
              }}>
                {displayName || profile.display_name || 'Your Name'}
                {profile.user_type === 'verified_creator' && (
                  <span style={{
                    marginLeft: '8px', fontSize: '10px', fontWeight: 700, color: '#FFFFFF',
                    background: 'rgba(255,255,255,0.1)', padding: '2px 8px', borderRadius: '20px',
                    border: '1px solid rgba(255,255,255,0.15)', fontFamily: 'Space Grotesk, sans-serif',
                  }}>
                    Verified
                  </span>
                )}
              </div>
              <div style={{ fontSize: '12px', color: 'rgba(242,237,230,0.6)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '5px' }}>
                {location || city || 'Location not set'}
                {travelWilling && ' · Travels'}
              </div>
              {cardRate && (
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'rgba(242,237,230,0.8)', fontFamily: 'Space Grotesk, sans-serif' }}>
                  {cardRate}
                </div>
              )}
              {categories.length > 0 && (
                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '6px' }}>
                  {categories.slice(0, 3).map(c => (
                    <span key={c} style={{
                      padding: '2px 8px', borderRadius: '20px', fontSize: '10px',
                      background: 'rgba(255,255,255,0.06)', color: 'rgba(242,237,230,0.6)',
                      border: '1px solid rgba(255,255,255,0.07)', fontFamily: 'Space Grotesk, sans-serif',
                    }}>{c}</span>
                  ))}
                  {categories.length > 3 && (
                    <span style={{ fontSize: '10px', color: 'rgba(242,237,230,0.4)', fontFamily: 'Space Grotesk, sans-serif', padding: '2px 4px' }}>
                      +{categories.length - 3} more
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── Rates ────────────────────────────────────────────────────────── */}
        <div style={sectionStyle}>
          <h3 style={{ fontSize: '13px', fontWeight: 600, color: '#F2EDE6', marginBottom: '6px', fontFamily: 'Space Grotesk, sans-serif' }}>
            Rates
          </h3>
          <p style={{ fontSize: '11px', color: 'rgba(242,237,230,0.5)', marginBottom: '18px', fontFamily: 'Space Grotesk, sans-serif' }}>
            Add each rate type you offer. Your /session rate shows on your profile card.
          </p>

          <RateBuilder rates={rates} onChange={setRates} />

          <p style={{ fontSize: '10px', color: 'rgba(242,237,230,0.3)', marginTop: '14px', fontFamily: 'Space Grotesk, sans-serif' }}>
            CollabX takes 8% on all bookings.
          </p>
        </div>

        {/* ── Public Info ──────────────────────────────────────────────────── */}
        <div style={sectionStyle}>
          <h3 style={{ fontSize: '13px', fontWeight: 600, color: '#F2EDE6', marginBottom: '18px', fontFamily: 'Space Grotesk, sans-serif' }}>
            Public Info
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
            <div>
              <label style={labelStyle}>Display Name</label>
              <input type="text" value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="Your name on CollabX" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>City</label>
              <input type="text" value={city} onChange={e => setCity(e.target.value)} placeholder="e.g. LA" style={inputStyle} />
            </div>
          </div>

          <div style={{ marginBottom: '12px' }}>
            <label style={labelStyle}>Location</label>
            <input type="text" value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g. Los Angeles, CA" style={inputStyle} />
          </div>

          <div style={{ marginBottom: '12px', display: 'flex', justifyContent: 'center' }}>
            <ImageUpload
              shape="circle"
              size="lg"
              onUpload={url => setAvatarUrl(url)}
              currentUrl={avatarUrl}
              label="Profile photo"
            />
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label style={labelStyle}>Bio</label>
            <textarea
              value={bio}
              onChange={e => setBio(e.target.value)}
              rows={4}
              placeholder="Tell bookers about yourself, your style, and what you offer…"
              style={{ ...inputStyle, resize: 'vertical' }}
            />
            <p style={{ fontSize: '10px', color: 'rgba(242,237,230,0.3)', marginTop: '5px', fontFamily: 'Space Grotesk, sans-serif' }}>
              External links, handles, and contact info are removed automatically
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', userSelect: 'none', marginBottom: '18px' }}>
            <Toggle on={travelWilling} onToggle={() => setTravelWilling(p => !p)} />
            <span style={{ fontSize: '13px', color: 'rgba(242,237,230,0.7)', fontFamily: 'Space Grotesk, sans-serif' }}>
              Willing to travel for shoots
            </span>
          </div>

          <div>
            <label style={labelStyle}>Content Categories</label>
            <p style={{ fontSize: '11px', color: 'rgba(242,237,230,0.5)', marginBottom: '10px', fontFamily: 'Space Grotesk, sans-serif' }}>
              Select all that apply
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {CATEGORIES.map(cat => {
                const active = categories.includes(cat)
                return (
                  <button
                    key={cat}
                    type="button"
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
        </div>

        {/* ── Private Info (Studios & Agencies Only) ────────────────────────── */}
        <div style={{ ...sectionStyle, border: '1px solid rgba(155,111,232,0.15)', background: 'rgba(155,111,232,0.03)' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '6px', flexWrap: 'wrap', gap: '8px' }}>
            <h3 style={{ fontSize: '13px', fontWeight: 600, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }}>Private Info</h3>
            <span style={{
              fontSize: '10px', fontWeight: 600, color: '#9B6FE8',
              background: 'rgba(155,111,232,0.1)', border: '1px solid rgba(155,111,232,0.2)',
              borderRadius: '20px', padding: '3px 10px', fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '0.3px',
            }}>
              Visible to Studios &amp; Agencies Only
            </span>
          </div>
          <p style={{ fontSize: '11px', color: 'rgba(242,237,230,0.5)', marginBottom: '16px', fontFamily: 'Space Grotesk, sans-serif' }}>
            This information is only shared with verified studio and brand accounts. Never shown to fans.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
            <div>
              <label style={labelStyle}>Legal Name</label>
              <input type="text" value={legalName} onChange={e => setLegalName(e.target.value)} placeholder="Your legal full name" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Phone</label>
              <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+1 (555) 000-0000" style={inputStyle} />
            </div>
          </div>

          <div style={{ marginBottom: '4px' }}>
            <label style={labelStyle}>Contact Email</label>
            <input
              type="email"
              value={user?.email ?? ''}
              readOnly
              style={{ ...inputStyle, opacity: 0.6, cursor: 'not-allowed' }}
            />
            <p style={{ fontSize: '10px', color: 'rgba(242,237,230,0.3)', marginTop: '4px', fontFamily: 'Space Grotesk, sans-serif' }}>
              Tied to your account email
            </p>
          </div>

          <div style={{ marginTop: '12px' }}>
            <label style={labelStyle}>Additional Notes</label>
            <textarea
              value={privateNotes}
              onChange={e => setPrivateNotes(e.target.value)}
              rows={3}
              placeholder="Any additional information for studios (agent contact, special requirements, etc.)"
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </div>
        </div>

        {/* ── Social Verification ───────────────────────────────────────────── */}
        <div style={sectionStyle}>
          <h3 style={{ fontSize: '13px', fontWeight: 600, color: '#F2EDE6', marginBottom: '4px', fontFamily: 'Space Grotesk, sans-serif' }}>
            Social Verification
          </h3>
          <p style={{ fontSize: '11px', color: 'rgba(242,237,230,0.5)', marginBottom: '16px', fontFamily: 'Space Grotesk, sans-serif' }}>
            Used for identity verification only — never shown to fans as clickable links.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
            {([
              { label: 'OnlyFans username',    value: ofHandle,  set: setOfHandle },
              { label: 'X / Twitter username', value: xHandle,   set: setXHandle },
              { label: 'Instagram username',   value: igHandle,  set: setIgHandle },
            ] as const).map(({ label, value, set }) => (
              <div key={label}>
                <label style={labelStyle}>{label}</label>
                <div style={{ position: 'relative' }}>
                  <span style={{
                    position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)',
                    fontSize: '13px', color: 'rgba(242,237,230,0.35)',
                    fontFamily: 'Space Grotesk, sans-serif', pointerEvents: 'none', userSelect: 'none',
                  }}>@</span>
                  <input
                    type="text"
                    value={value}
                    onChange={e => set(e.target.value.replace(/^@+/, ''))}
                    placeholder="yourhandle"
                    style={{ ...inputStyle, paddingLeft: '26px' }}
                  />
                </div>
              </div>
            ))}
          </div>

          <p style={{ fontSize: '10px', color: 'rgba(242,237,230,0.2)', marginTop: '12px', fontFamily: 'Space Grotesk, sans-serif' }}>
            Linking 2+ socials unlocks the &quot;Socials Verified&quot; badge. CollabX review unlocks &quot;CollabX Verified&quot;.
          </p>
        </div>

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
            marginTop: '4px',
          }}
        >
          {saving ? 'Saving…' : saved ? '✓ Saved' : 'Save Changes'}
        </button>
      </div>
    </div>
  )
}
