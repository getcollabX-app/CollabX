'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import RateBuilder, { Rate } from '@/components/RateBuilder'
import ImageUpload from '@/components/ImageUpload'

const CATEGORIES = [
  'Solo', 'Couples', 'GG', 'GB', 'Group', 'BDSM & Dom',
  'Roleplay', 'Fetish & Kink', 'Outdoor', 'Lifestyle & GFE', 'Studio/Pro', 'Custom',
]

const STEPS = ['Profile', 'Rates', 'Done'] as const

// ── shared style tokens ──────────────────────────────────────────────────────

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

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      style={{
        width: '40px', height: '22px', borderRadius: '11px',
        border: 'none', cursor: 'pointer', flexShrink: 0,
        background: on ? '#FFFFFF' : 'rgba(255,255,255,0.12)',
        transition: 'background .2s', position: 'relative',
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

// ── main page ────────────────────────────────────────────────────────────────

export default function CreatorSetupPage() {
  const { user, profile, loading } = useAuth()
  const router = useRouter()

  const [step, setStep]         = useState(0)
  const [checking, setChecking] = useState(true)
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState('')

  // Step 1 — profile
  const [displayName, setDisplayName]   = useState('')
  const [bio, setBio]                   = useState('')
  const [location, setLocation]         = useState('')
  const [city, setCity]                 = useState('')
  const [avatarUrl, setAvatarUrl]       = useState('')
  const [travelWilling, setTravelWilling] = useState(false)
  const [categories, setCategories]     = useState<string[]>([])

  // Step 2 — rates
  const [rates, setRates] = useState<Rate[]>([])

  // ── guards ───────────────────────────────────────────────────────────────

  useEffect(() => {
    if (loading) return
    if (!user) { router.push('/signin'); return }
    checkDone()
  }, [user, loading])

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name ?? '')
      setAvatarUrl(profile.avatar_url ?? '')
    }
  }, [profile])

  const checkDone = async () => {
    if (!user) return
    try {
      const { data } = await supabase
        .from('creator_listings')
        .select('setup_complete')
        .eq('profile_id', user.id)
        .single()
      if (data?.setup_complete) { router.push('/browse'); return }
    } catch { /* column not yet migrated — let through */ }
    setChecking(false)
  }

  // ── navigation ───────────────────────────────────────────────────────────

  const toggleCategory = (cat: string) =>
    setCategories(p => p.includes(cat) ? p.filter(c => c !== cat) : [...p, cat])

  const handleNext = async () => {
    if (step === 0) { setStep(1); return }
    if (step === 1) { await saveAndAdvance() }
  }

  const handleBack = () => { if (step > 0) setStep(s => s - 1) }

  // ── save ─────────────────────────────────────────────────────────────────

  const saveAndAdvance = async () => {
    if (!user) return
    setSaving(true)
    setError('')

    const sessionRate = rates.find(r => r.unit === 'session')
    const baseRate    = sessionRate?.amount ?? (rates.length > 0 ? rates[0].amount : null)

    const { error: pErr } = await supabase
      .from('profiles')
      .update({
        display_name:   displayName  || null,
        bio:            bio          || null,
        location:       location     || null,
        city:           city         || null,
        avatar_url:     avatarUrl    || null,
        travel_willing: travelWilling,
        rates:          rates.length > 0 ? rates : null,
        base_rate:      baseRate,
      })
      .eq('id', user.id)

    if (pErr) { setError(pErr.message); setSaving(false); return }

    const { error: lErr } = await supabase
      .from('creator_listings')
      .upsert(
        {
          profile_id:      user.id,
          categories,
          visible:         true,
          accept_bookings: false,
          setup_complete:  true,
        },
        { onConflict: 'profile_id' },
      )

    if (lErr) { setError(lErr.message); setSaving(false); return }

    setSaving(false)
    setStep(2)
  }

  // ── derived display ──────────────────────────────────────────────────────

  const baseRateDisplay = (() => {
    const sr = rates.find(r => r.unit === 'session')
    if (sr) return `$${sr.amount}/session`
    if (rates.length > 0) return `$${rates[0].amount}${rates[0].label}`
    return null
  })()

  // ── loading gate ─────────────────────────────────────────────────────────

  if (loading || checking) return null

  // ── render ───────────────────────────────────────────────────────────────

  return (
    <div style={{
      minHeight: '100vh', background: '#0A0908',
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      padding: '36px 20px 100px',
    }}>
      <div style={{ width: '100%', maxWidth: '520px' }}>

        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '30px' }}>
          <span style={{
            fontFamily: 'Cormorant Garamond, serif', fontSize: '26px',
            fontWeight: 600, color: '#F2EDE6',
          }}>
            Collab<span style={{ color: '#FFFFFF' }}>X</span>
          </span>
        </div>

        {/* Title + subtitle (steps 0 & 1 only) */}
        {step < 2 && (
          <div style={{ textAlign: 'center', marginBottom: '26px' }}>
            <h1 style={{
              fontFamily: 'Cormorant Garamond, serif', fontSize: '30px',
              fontWeight: 600, color: '#F2EDE6', margin: 0, marginBottom: '7px',
            }}>
              Set up your creator page
            </h1>
            <p style={{
              fontSize: '13px', color: 'rgba(242,237,230,0.5)',
              fontFamily: 'Space Grotesk, sans-serif',
            }}>
              You can always edit this later
            </p>
          </div>
        )}

        {/* Progress indicator */}
        {step < 2 && (
          <div style={{
            display: 'flex', alignItems: 'flex-start',
            justifyContent: 'center', marginBottom: '28px',
          }}>
            {STEPS.map((label, i) => (
              <div key={label} style={{ display: 'flex', alignItems: 'center' }}>
                {i > 0 && (
                  <div style={{
                    width: '48px', height: '1px', marginTop: '14px',
                    background: i <= step
                      ? 'rgba(255,255,255,0.35)'
                      : 'rgba(255,255,255,0.08)',
                  }} />
                )}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px' }}>
                  <div style={{
                    width: '28px', height: '28px', borderRadius: '50%',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '11px', fontWeight: 700, fontFamily: 'Space Grotesk, sans-serif',
                    background: i < step
                      ? '#FFFFFF'
                      : i === step
                        ? 'rgba(255,255,255,0.12)'
                        : 'transparent',
                    border: i === step
                      ? '2px solid rgba(255,255,255,0.45)'
                      : i < step
                        ? 'none'
                        : '1px solid rgba(255,255,255,0.12)',
                    color: i < step
                      ? '#0A0908'
                      : i === step
                        ? '#FFFFFF'
                        : 'rgba(242,237,230,0.25)',
                  }}>
                    {i < step ? '✓' : i + 1}
                  </div>
                  <span style={{
                    fontSize: '10px', fontFamily: 'Space Grotesk, sans-serif',
                    fontWeight: i === step ? 600 : 400,
                    color: i <= step
                      ? 'rgba(242,237,230,0.7)'
                      : 'rgba(242,237,230,0.25)',
                  }}>
                    {label}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Card */}
        <div style={{
          background: '#111010', borderRadius: '16px',
          border: '1px solid rgba(255,255,255,0.07)',
          padding: '32px',
          boxShadow: '0 8px 48px rgba(0,0,0,0.45)',
        }}>
          {error && (
            <div style={{
              background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)',
              borderRadius: '9px', padding: '10px 14px', marginBottom: '20px',
              fontSize: '13px', color: '#F87171', fontFamily: 'Space Grotesk, sans-serif',
            }}>
              {error}
            </div>
          )}

          {/* ── Step 1: Profile ── */}
          {step === 0 && (
            <div>
              <h2 style={{
                fontFamily: 'Cormorant Garamond, serif', fontSize: '22px',
                fontWeight: 600, color: '#F2EDE6', marginBottom: '22px',
              }}>
                Your profile
              </h2>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>
                  <label style={labelStyle}>Display Name</label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={e => setDisplayName(e.target.value)}
                    placeholder="How you appear on CollabX"
                    style={inputStyle}
                  />
                </div>

                <div>
                  <label style={labelStyle}>Bio</label>
                  <textarea
                    value={bio}
                    onChange={e => setBio(e.target.value)}
                    rows={4}
                    placeholder="Tell bookers about yourself, your style, and what you offer…"
                    style={{ ...inputStyle, resize: 'vertical' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={labelStyle}>Location</label>
                    <input
                      type="text"
                      value={location}
                      onChange={e => setLocation(e.target.value)}
                      placeholder="e.g. Los Angeles, CA"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>City</label>
                    <input
                      type="text"
                      value={city}
                      onChange={e => setCity(e.target.value)}
                      placeholder="e.g. LA"
                      style={inputStyle}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <ImageUpload
                    shape="circle"
                    size="lg"
                    onUpload={url => setAvatarUrl(url)}
                    currentUrl={avatarUrl}
                    label="Profile photo"
                  />
                </div>

                <div
                  style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => setTravelWilling(p => !p)}
                >
                  <Toggle on={travelWilling} onToggle={() => setTravelWilling(p => !p)} />
                  <span style={{ fontSize: '13px', color: 'rgba(242,237,230,0.7)', fontFamily: 'Space Grotesk, sans-serif' }}>
                    Willing to travel for shoots
                  </span>
                </div>

                <div>
                  <label style={labelStyle}>Content Categories</label>
                  <p style={{ fontSize: '11px', color: 'rgba(242,237,230,0.45)', marginBottom: '10px', fontFamily: 'Space Grotesk, sans-serif' }}>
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
                            padding: '5px 13px', borderRadius: '20px',
                            fontSize: '11px', fontWeight: 500, cursor: 'pointer',
                            transition: 'all .15s',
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
            </div>
          )}

          {/* ── Step 2: Rates ── */}
          {step === 1 && (
            <div>
              <h2 style={{
                fontFamily: 'Cormorant Garamond, serif', fontSize: '22px',
                fontWeight: 600, color: '#F2EDE6', marginBottom: '6px',
              }}>
                Your rates
              </h2>
              <p style={{
                fontSize: '12px', color: 'rgba(242,237,230,0.5)',
                marginBottom: '22px', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.55,
              }}>
                Set your prices. Add as many rate types as you offer.
              </p>

              <RateBuilder rates={rates} onChange={setRates} />

              <p style={{
                fontSize: '10px', color: 'rgba(242,237,230,0.28)',
                marginTop: '16px', fontFamily: 'Space Grotesk, sans-serif',
              }}>
                Your /session rate appears on your profile card. CollabX takes 8% on all bookings.
              </p>
            </div>
          )}

          {/* ── Step 3: Done ── */}
          {step === 2 && (
            <div style={{ textAlign: 'center', padding: '8px 0' }}>
              {/* Checkmark */}
              <div style={{
                width: '72px', height: '72px', borderRadius: '50%',
                background: 'rgba(74,222,128,0.12)', border: '2px solid rgba(74,222,128,0.3)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 20px',
              }}>
                <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
                  <path d="M7 16l7 7 11-11" stroke="#4ADE80" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>

              <h1 style={{
                fontFamily: 'Cormorant Garamond, serif', fontSize: '32px',
                fontWeight: 600, color: '#F2EDE6', marginBottom: '8px',
              }}>
                Your page is live
              </h1>

              <p style={{
                fontSize: '14px', fontWeight: 600, color: 'rgba(242,237,230,0.85)',
                fontFamily: 'Space Grotesk, sans-serif', marginBottom: '4px',
              }}>
                {displayName || 'Creator'}
              </p>

              {baseRateDisplay && (
                <p style={{
                  fontSize: '13px', color: 'rgba(242,237,230,0.5)',
                  fontFamily: 'Space Grotesk, sans-serif', marginBottom: '0',
                }}>
                  {baseRateDisplay} · base rate
                </p>
              )}

              <div style={{ height: '1px', background: 'rgba(255,255,255,0.06)', margin: '28px 0' }} />

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <button
                  onClick={() => router.push(`/profile/${user?.id}`)}
                  style={{
                    width: '100%', padding: '13px', borderRadius: '10px',
                    border: 'none', background: '#FFFFFF', color: '#0A0908',
                    fontSize: '14px', fontWeight: 600, cursor: 'pointer',
                    fontFamily: 'Space Grotesk, sans-serif',
                  }}
                >
                  View my profile →
                </button>
                <button
                  onClick={() => router.push('/browse')}
                  style={{
                    width: '100%', padding: '13px', borderRadius: '10px',
                    border: '1px solid rgba(255,255,255,0.12)',
                    background: 'transparent', color: 'rgba(242,237,230,0.7)',
                    fontSize: '14px', fontWeight: 500, cursor: 'pointer',
                    fontFamily: 'Space Grotesk, sans-serif',
                  }}
                >
                  Go to browse
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Navigation buttons (not on Done step) */}
        {step < 2 && (
          <div style={{ marginTop: '14px' }}>
            <div style={{ display: 'flex', gap: '10px', marginBottom: '14px' }}>
              {step > 0 && (
                <button
                  onClick={handleBack}
                  style={{
                    padding: '13px 20px', borderRadius: '10px',
                    border: '1px solid rgba(255,255,255,0.1)',
                    background: 'transparent', color: 'rgba(242,237,230,0.65)',
                    fontSize: '14px', fontWeight: 500, cursor: 'pointer',
                    fontFamily: 'Space Grotesk, sans-serif',
                  }}
                >
                  ← Back
                </button>
              )}
              <button
                onClick={handleNext}
                disabled={saving}
                style={{
                  flex: 1, padding: '13px', borderRadius: '10px',
                  border: 'none', background: '#FFFFFF', color: '#0A0908',
                  fontSize: '14px', fontWeight: 600,
                  cursor: saving ? 'not-allowed' : 'pointer',
                  opacity: saving ? 0.6 : 1,
                  fontFamily: 'Space Grotesk, sans-serif',
                  transition: 'opacity .15s',
                }}
              >
                {saving ? 'Saving…' : step === 1 ? 'Save & finish' : 'Next →'}
              </button>
            </div>

            <div style={{ textAlign: 'center' }}>
              <button
                onClick={() => router.push('/browse')}
                style={{
                  background: 'none', border: 'none',
                  color: 'rgba(242,237,230,0.35)', fontSize: '12px',
                  cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
                  textDecoration: 'underline', textUnderlineOffset: '3px',
                }}
              >
                Skip for now
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
