'use client'

/*
 * SQL — run in Supabase Dashboard → SQL Editor before deploying:
 *
 * ALTER TABLE profiles ADD COLUMN IF NOT EXISTS preview_content_urls jsonb DEFAULT '[]';
 * ALTER TABLE profiles ADD COLUMN IF NOT EXISTS exclusive_content_urls jsonb DEFAULT '[]';
 * ALTER TABLE profiles ADD COLUMN IF NOT EXISTS content_unlock_price numeric(10,2) DEFAULT 9.99;
 * ALTER TABLE profiles ADD COLUMN IF NOT EXISTS profile_completion integer DEFAULT 0;
 * ALTER TABLE creator_listings ADD COLUMN IF NOT EXISTS roster_price numeric(10,2);
 * ALTER TABLE creator_listings ADD COLUMN IF NOT EXISTS roster_perks text;
 */

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import RateBuilder, { Rate } from '@/components/RateBuilder'
import ImageUpload from '@/components/ImageUpload'

const CATEGORIES = ['Solo', 'Couples', 'Editorial', 'Lifestyle', 'Brand Deals', 'Duo Shoots', 'Travel', 'Adult', 'Custom']

function sanitizeBio(text: string): string {
  return text
    .replace(/@\w+/g, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b\d[\d\s\-().]{7,}\d\b/g, '')
    .replace(/\b(instagram|onlyfans|twitter|snapchat|tiktok|patreon|fanvault|fansly|linktree|telegram|whatsapp)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function calcCompletion(args: {
  displayName: string; avatarUrl: string; bio: string; location: string;
  categories: string[]; baseRate: string; rosterPrice: string; rosterPerks: string;
  previewUrls: string[]; exclusiveUrls: string[];
}): number {
  let pts = 0
  if (args.displayName.trim()) pts += 10
  if (args.avatarUrl) pts += 15
  if (args.bio.trim()) pts += 10
  if (args.location.trim()) pts += 5
  if (args.categories.length > 0) pts += 10
  if (parseFloat(args.baseRate) > 0) pts += 15
  if (args.rosterPrice.trim() || args.rosterPerks.trim()) pts += 10
  if (args.previewUrls.some(Boolean)) pts += 15
  if (args.exclusiveUrls.some(Boolean)) pts += 10
  return pts
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 13px', borderRadius: '9px',
  background: 'var(--card)', border: '1px solid var(--border)',
  fontSize: '13px', outline: 'none', color: 'var(--text)',
  fontFamily: 'Space Grotesk, sans-serif',
  boxSizing: 'border-box',
}

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: '10px', fontWeight: 500,
  color: 'var(--text-muted)', marginBottom: '5px',
  textTransform: 'uppercase', letterSpacing: '0.8px',
  fontFamily: 'Space Grotesk, sans-serif',
}

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      style={{
        width: '40px', height: '22px', borderRadius: '11px', padding: 0,
        border: 'none', cursor: 'pointer', flexShrink: 0,
        background: on ? 'var(--teal)' : 'var(--border)',
        transition: 'background .2s', position: 'relative',
      }}
    >
      <div style={{
        width: '16px', height: '16px', borderRadius: '50%',
        background: '#fff',
        position: 'absolute', top: '3px', transition: 'left .2s',
        left: on ? '21px' : '3px',
      }} />
    </button>
  )
}

function ContentSlot({
  url, onUpload, storagePath,
}: {
  url: string; onUpload: (url: string) => void; storagePath: string;
}) {
  const { user } = useAuth()
  const inputRef = useRef<HTMLInputElement>(null)
  const [loading, setLoading] = useState(false)

  const handleFile = async (file: File) => {
    if (!user || !file.type.startsWith('image/')) return
    setLoading(true)
    const path = `${user.id}/${storagePath}/${Date.now()}-${file.name}`
    const { error } = await supabase.storage.from('content').upload(path, file, { upsert: true })
    if (!error) {
      const { data } = supabase.storage.from('content').getPublicUrl(path)
      onUpload(data.publicUrl)
    }
    setLoading(false)
  }

  return (
    <div
      onClick={() => inputRef.current?.click()}
      style={{
        aspectRatio: '1', borderRadius: '10px', overflow: 'hidden',
        background: 'var(--bg)', border: `1px ${url ? 'solid' : 'dashed'} var(--border)`,
        cursor: 'pointer', position: 'relative',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        transition: 'border-color .15s',
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={e => { if (e.target.files?.[0]) handleFile(e.target.files[0]); e.target.value = '' }}
      />
      {url ? (
        <img src={url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : loading ? (
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none" style={{ animation: 'spin 1s linear infinite' }}>
          <circle cx="11" cy="11" r="9" stroke="var(--border)" strokeWidth="2"/>
          <path d="M11 2a9 9 0 0 1 9 9" stroke="var(--teal)" strokeWidth="2" strokeLinecap="round"/>
        </svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
          <path d="M9 3v12M3 9h12" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" opacity="0.6"/>
        </svg>
      )}
    </div>
  )
}

function Spinner() {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '20px' }}>
      <div style={{ position: 'relative', width: '120px', height: '120px' }}>
        <div style={{
          width: '120px', height: '120px', borderRadius: '28px', overflow: 'hidden',
          background: '#040404', position: 'relative',
          boxShadow: '0 0 48px rgba(168,85,247,0.2), 0 0 100px rgba(168,85,247,0.08)',
        }}>
          <img src="/fox-logo.png" alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', animation: 'foxGlow 3s ease-in-out infinite' }} />
          <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
            <div style={{
              position: 'absolute', top: '-20%', bottom: '-20%', width: '55%',
              background: 'linear-gradient(90deg, transparent 0%, rgba(168,85,247,0.22) 50%, transparent 100%)',
              animation: 'foxSweep 3s ease-in-out infinite', pointerEvents: 'none',
            }} />
          </div>
        </div>
        <div style={{
          position: 'absolute', left: '63%', top: '30%',
          width: '12px', height: '12px', marginLeft: '-6px', marginTop: '-6px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(200,130,255,0.85) 40%, transparent 100%)',
          animation: 'foxEyeSpark 3s ease-in-out infinite',
          pointerEvents: 'none', zIndex: 10,
        }} />
      </div>
      <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text-muted)', letterSpacing: '-0.2px' }}>
        Collab<span style={{ color: 'var(--teal)' }}>X</span>
      </span>
    </div>
  )
}

export default function CreatorSetupPage() {
  const { user, profile, loading } = useAuth()
  const router = useRouter()

  const [step, setStep]         = useState(0)
  const [checking, setChecking] = useState(true)
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState('')

  // Step 0 — Profile
  const [displayName, setDisplayName]   = useState('')
  const [bio, setBio]                   = useState('')
  const [location, setLocation]         = useState('')
  const [city, setCity]                 = useState('')
  const [avatarUrl, setAvatarUrl]       = useState('')
  const [availableNow, setAvailableNow] = useState(false)
  const [categories, setCategories]     = useState<string[]>([])

  // Step 1 — Rates
  const [baseRate, setBaseRate]       = useState('')
  const [rates, setRates]             = useState<Rate[]>([])
  const [rosterPrice, setRosterPrice] = useState('')
  const [rosterPerks, setRosterPerks] = useState('')

  // Step 2 — Content
  const [previewUrls, setPreviewUrls]     = useState<string[]>(Array(6).fill(''))
  const [exclusiveUrls, setExclusiveUrls] = useState<string[]>(Array(6).fill(''))
  const [unlockPrice, setUnlockPrice]     = useState('9.99')

  useEffect(() => {
    if (loading) return
    if (!user) { router.push('/signin'); return }
    checkDone()
  }, [user, loading])

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name ?? '')
      setAvatarUrl(profile.avatar_url ?? '')
      setBio(profile.bio ?? '')
      setLocation(profile.location ?? '')
      setCity(profile.city ?? '')
      if (profile.base_rate) setBaseRate(String(profile.base_rate))
      if (profile.rates) setRates(profile.rates)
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
      if (data?.setup_complete) { router.push('/discover'); return }
    } catch { /* not yet set up */ }
    setChecking(false)
  }

  const toggleCategory = (cat: string) =>
    setCategories(p => p.includes(cat) ? p.filter(c => c !== cat) : [...p, cat])

  const getCompletion = () => calcCompletion({
    displayName, avatarUrl, bio, location, categories,
    baseRate, rosterPrice, rosterPerks,
    previewUrls, exclusiveUrls,
  })

  const saveProfile = async (): Promise<boolean> => {
    if (!user) return false
    const { error: e } = await supabase.from('profiles').update({
      display_name:       displayName || null,
      bio:                bio || null,
      location:           location || null,
      city:               city || null,
      avatar_url:         avatarUrl || null,
      available_now:      availableNow,
      profile_completion: getCompletion(),
    }).eq('id', user.id)
    return !e
  }

  const saveRates = async (): Promise<boolean> => {
    if (!user) return false
    const br = parseFloat(baseRate) || null
    const [pRes, lRes] = await Promise.all([
      supabase.from('profiles').update({
        base_rate:          br,
        rates:              rates.length > 0 ? rates : null,
        profile_completion: getCompletion(),
      }).eq('id', user.id),
      supabase.from('creator_listings').upsert({
        profile_id:      user.id,
        categories,
        roster_price:    rosterPrice ? parseFloat(rosterPrice) : null,
        roster_perks:    rosterPerks || null,
        visible:         false,
        accept_bookings: false,
        setup_complete:  false,
      }, { onConflict: 'profile_id' }),
    ])
    return !pRes.error && !lRes.error
  }

  const saveContent = async (): Promise<boolean> => {
    if (!user) return false
    const { error: e } = await supabase.from('profiles').update({
      preview_content_urls:  previewUrls.filter(Boolean),
      exclusive_content_urls: exclusiveUrls.filter(Boolean),
      content_unlock_price:  parseFloat(unlockPrice) || 9.99,
      profile_completion:    getCompletion(),
    }).eq('id', user.id)
    return !e
  }

  const handleNext = async () => {
    setSaving(true)
    setError('')
    let ok = false
    if (step === 0)      ok = await saveProfile()
    else if (step === 1) ok = await saveRates()
    else if (step === 2) ok = await saveContent()
    if (ok) setStep(s => s + 1)
    else    setError('Failed to save. Please try again.')
    setSaving(false)
  }

  const handleBack = () => { if (step > 0) setStep(s => s - 1) }

  const goLive = async () => {
    if (!user) return
    setSaving(true)
    setError('')
    const ok = await saveContent()
    if (!ok) { setError('Save failed'); setSaving(false); return }
    const { error: e } = await supabase.from('creator_listings').upsert({
      profile_id:      user.id,
      categories,
      visible:         true,
      accept_bookings: true,
      setup_complete:  true,
    }, { onConflict: 'profile_id' })
    if (e) { setError(e.message); setSaving(false); return }
    setSaving(false)
    router.push('/discover')
  }

  const finishLater = async () => {
    if (!user) return
    setSaving(true)
    if (step >= 0) await saveProfile()
    if (step >= 1) await saveRates()
    if (step >= 2) await saveContent()
    setSaving(false)
    router.push('/discover')
  }

  if (loading || checking) return <Spinner />

  const completion    = getCompletion()
  const circumference = 2 * Math.PI * 54
  const dashOffset    = circumference * (1 - completion / 100)

  return (
    <div style={{
      minHeight: '100vh', background: 'var(--bg)',
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      padding: '36px 20px 100px',
    }}>
      <div style={{ width: '100%', maxWidth: '520px' }}>

        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '30px' }}>
          <span style={{
            fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
            fontSize: '26px', color: 'var(--text)',
          }}>
            Collab<span style={{ color: 'var(--teal)' }}>X</span>
          </span>
        </div>

        {/* Title (steps 0–2) */}
        {step < 3 && (
          <div style={{ textAlign: 'center', marginBottom: '26px' }}>
            <h1 style={{ fontSize: '28px', color: 'var(--text)', margin: 0, marginBottom: '7px' }}>
              Set up your creator page
            </h1>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
              You can always edit this later
            </p>
          </div>
        )}

        {/* Progress stepper (steps 0–2) */}
        {step < 3 && (
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'center', marginBottom: '28px' }}>
            {(['Profile', 'Rates', 'Content'] as const).map((label, i) => (
              <div key={label} style={{ display: 'flex', alignItems: 'center' }}>
                {i > 0 && (
                  <div style={{
                    width: '48px', height: '1px', marginTop: '14px',
                    background: i <= step ? 'var(--teal)' : 'var(--border)',
                    transition: 'background .3s',
                  }} />
                )}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px' }}>
                  <div style={{
                    width: '28px', height: '28px', borderRadius: '50%',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '11px', fontFamily: 'Space Grotesk, sans-serif',
                    background: i < step ? 'var(--teal)' : i === step ? 'var(--card)' : 'transparent',
                    border: i === step
                      ? '2px solid var(--teal)'
                      : i < step ? 'none' : '1px solid var(--border)',
                    color: i < step ? '#fff' : i === step ? 'var(--teal)' : 'var(--text-muted)',
                    transition: 'all .3s',
                  }}>
                    {i < step ? '✓' : i + 1}
                  </div>
                  <span style={{
                    fontSize: '10px', fontFamily: 'Space Grotesk, sans-serif',
                    fontWeight: i === step ? 500 : 400,
                    color: i <= step ? 'var(--text)' : 'var(--text-muted)',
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
          background: 'var(--card)', borderRadius: '16px',
          border: '1px solid var(--border)',
          padding: '32px',
          boxShadow: '0 4px 24px rgba(0,0,0,0.06)',
        }}>
          {error && (
            <div style={{
              background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
              borderRadius: '9px', padding: '10px 14px', marginBottom: '20px',
              fontSize: '13px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif',
            }}>
              {error}
            </div>
          )}

          {/* ── Step 0: Profile ── */}
          {step === 0 && (
            <div>
              <h2 style={{ fontSize: '22px', color: 'var(--text)', marginBottom: '22px' }}>
                Your profile
              </h2>

              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '22px' }}>
                <ImageUpload
                  shape="circle"
                  size="lg"
                  onUpload={url => setAvatarUrl(url)}
                  currentUrl={avatarUrl}
                  label="Profile photo"
                />
              </div>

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
                    onBlur={e => setBio(sanitizeBio(e.target.value))}
                    rows={4}
                    placeholder="Tell bookers about yourself, your style, and what you offer…"
                    style={{ ...inputStyle, resize: 'vertical' }}
                  />
                  <p style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px', fontFamily: 'Space Grotesk, sans-serif' }}>
                    Social handles and links are removed automatically
                  </p>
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

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', userSelect: 'none' }}>
                  <Toggle on={availableNow} onToggle={() => setAvailableNow(p => !p)} />
                  <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>
                    Available now
                  </span>
                </div>

                <div>
                  <label style={labelStyle}>Content Categories</label>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '10px', fontFamily: 'Space Grotesk, sans-serif' }}>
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
                            fontSize: '11px', fontWeight: 400, cursor: 'pointer',
                            transition: 'all .15s',
                            border: `1px solid ${active ? 'var(--teal)' : 'var(--border)'}`,
                            background: active ? 'rgba(13,148,136,0.1)' : 'transparent',
                            color: active ? 'var(--teal)' : 'var(--text-muted)',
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

          {/* ── Step 1: Rates ── */}
          {step === 1 && (
            <div>
              <h2 style={{ fontSize: '22px', color: 'var(--text)', marginBottom: '6px' }}>
                Your rates
              </h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '22px', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.55 }}>
                Set your prices. Add as many rate types as you offer.
              </p>

              <div style={{ marginBottom: '20px' }}>
                <label style={labelStyle}>Base Rate ($/session)</label>
                <div style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', zIndex: 1 }}>$</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={baseRate}
                    onChange={e => setBaseRate(e.target.value)}
                    placeholder="350"
                    min="0"
                    className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    style={{ ...inputStyle, paddingLeft: '24px' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '24px' }}>
                <label style={labelStyle}>Additional Rates</label>
                <RateBuilder rates={rates} onChange={setRates} />
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: '20px' }}>
                <h3 style={{ fontSize: '15px', color: 'var(--text)', marginBottom: '6px', fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300 }}>
                  Roster
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px', fontFamily: 'Space Grotesk, sans-serif' }}>
                  Fans can join your roster for exclusive access and messaging.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div>
                    <label style={labelStyle}>Monthly Price (leave blank for free)</label>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', zIndex: 1 }}>$</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        value={rosterPrice}
                        onChange={e => setRosterPrice(e.target.value)}
                        placeholder="9.99"
                        min="0"
                        className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        style={{ ...inputStyle, paddingLeft: '24px' }}
                      />
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>Roster Perks (one per line)</label>
                    <textarea
                      value={rosterPerks}
                      onChange={e => setRosterPerks(e.target.value)}
                      rows={3}
                      placeholder={'Exclusive content\nPriority messaging\nBehind-the-scenes'}
                      style={{ ...inputStyle, resize: 'vertical' }}
                    />
                  </div>
                </div>
              </div>

              <p style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '16px', fontFamily: 'Space Grotesk, sans-serif' }}>
                CollabX takes 8% on all bookings.
              </p>
            </div>
          )}

          {/* ── Step 2: Content ── */}
          {step === 2 && (
            <div>
              <h2 style={{ fontSize: '22px', color: 'var(--text)', marginBottom: '6px' }}>
                Content
              </h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '22px', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.55 }}>
                Upload preview and exclusive content for your fans.
              </p>

              <div style={{ marginBottom: '24px' }}>
                <label style={{ ...labelStyle, marginBottom: '4px' }}>Preview Content</label>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '10px', fontFamily: 'Space Grotesk, sans-serif' }}>
                  Visible to everyone — 6 slots
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                  {previewUrls.map((url, i) => (
                    <ContentSlot
                      key={i}
                      url={url}
                      storagePath="preview"
                      onUpload={newUrl => setPreviewUrls(p => { const n = [...p]; n[i] = newUrl; return n })}
                    />
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: '24px' }}>
                <label style={{ ...labelStyle, marginBottom: '4px' }}>Exclusive Content</label>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '10px', fontFamily: 'Space Grotesk, sans-serif' }}>
                  Unlocked by fans — 6 slots
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                  {exclusiveUrls.map((url, i) => (
                    <ContentSlot
                      key={i}
                      url={url}
                      storagePath="exclusive"
                      onUpload={newUrl => setExclusiveUrls(p => { const n = [...p]; n[i] = newUrl; return n })}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label style={labelStyle}>Content Unlock Price</label>
                <div style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', zIndex: 1 }}>$</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={unlockPrice}
                    onChange={e => setUnlockPrice(e.target.value)}
                    placeholder="9.99"
                    min="0"
                    className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    style={{ ...inputStyle, paddingLeft: '24px' }}
                  />
                </div>
                <p style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px', fontFamily: 'Space Grotesk, sans-serif' }}>
                  One-time price fans pay to unlock your exclusive content
                </p>
              </div>
            </div>
          )}

          {/* ── Step 3: Go Live ── */}
          {step === 3 && (
            <div style={{ textAlign: 'center', padding: '8px 0' }}>
              {/* Completion circle */}
              <div style={{ position: 'relative', width: '128px', height: '128px', margin: '0 auto 24px' }}>
                <svg width="128" height="128" viewBox="0 0 128 128" fill="none">
                  <circle cx="64" cy="64" r="54" stroke="var(--border)" strokeWidth="8"/>
                  <circle
                    cx="64" cy="64" r="54"
                    stroke="var(--teal)"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    transform="rotate(-90 64 64)"
                    style={{ transition: 'stroke-dashoffset 0.6s ease' }}
                  />
                </svg>
                <div style={{
                  position: 'absolute', inset: 0,
                  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                }}>
                  <span style={{ fontSize: '32px', fontWeight: 300, color: 'var(--text)', fontFamily: 'Georgia, serif', fontStyle: 'italic', lineHeight: 1 }}>
                    {completion}
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                    / 100
                  </span>
                </div>
              </div>

              <h1 style={{ fontSize: '26px', color: 'var(--text)', marginBottom: '8px' }}>
                {completion >= 80 ? 'Ready to go live' : 'Almost there'}
              </h1>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '24px', lineHeight: 1.55 }}>
                {completion >= 80
                  ? 'Your profile looks great. Hit Go Live to start receiving bookings.'
                  : 'Complete more of your profile to attract more bookings.'}
              </p>

              {/* Checklist */}
              <div style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '28px' }}>
                {[
                  { label: 'Display name',      done: !!displayName.trim(),                  pts: 10 },
                  { label: 'Profile photo',      done: !!avatarUrl,                           pts: 15 },
                  { label: 'Bio',                done: !!bio.trim(),                          pts: 10 },
                  { label: 'Location',           done: !!location.trim(),                     pts: 5  },
                  { label: 'Content categories', done: categories.length > 0,                 pts: 10 },
                  { label: 'Base rate',          done: parseFloat(baseRate) > 0,              pts: 15 },
                  { label: 'Roster setup',       done: !!(rosterPrice || rosterPerks.trim()), pts: 10 },
                  { label: 'Preview content',    done: previewUrls.some(Boolean),             pts: 15 },
                  { label: 'Exclusive content',  done: exclusiveUrls.some(Boolean),           pts: 10 },
                ].map(({ label, done, pts }) => (
                  <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{
                      width: '18px', height: '18px', borderRadius: '50%', flexShrink: 0,
                      background: done ? 'rgba(13,148,136,0.1)' : 'transparent',
                      border: `1px solid ${done ? 'var(--teal)' : 'var(--border)'}`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      transition: 'all .2s',
                    }}>
                      {done && <span style={{ fontSize: '9px', color: 'var(--teal)' }}>✓</span>}
                    </div>
                    <span style={{ flex: 1, fontSize: '13px', color: done ? 'var(--text)' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                      {label}
                    </span>
                    <span style={{ fontSize: '11px', color: done ? 'var(--teal)' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                      +{pts}
                    </span>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <button
                  onClick={goLive}
                  disabled={saving}
                  style={{
                    width: '100%', padding: '13px', borderRadius: '10px',
                    border: 'none', background: 'var(--teal)', color: '#fff',
                    fontSize: '14px', fontWeight: 500,
                    cursor: saving ? 'not-allowed' : 'pointer',
                    opacity: saving ? 0.6 : 1,
                    fontFamily: 'Space Grotesk, sans-serif',
                    transition: 'opacity .15s',
                  }}
                >
                  {saving ? 'Saving…' : 'Go Live →'}
                </button>
                <button
                  onClick={finishLater}
                  disabled={saving}
                  style={{
                    width: '100%', padding: '13px', borderRadius: '10px',
                    border: '1px solid var(--border)', background: 'transparent',
                    color: 'var(--text-muted)', fontSize: '14px', fontWeight: 400,
                    cursor: saving ? 'not-allowed' : 'pointer',
                    fontFamily: 'Space Grotesk, sans-serif',
                  }}
                >
                  Finish later
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Navigation buttons (steps 0–2) */}
        {step < 3 && (
          <div style={{ marginTop: '14px' }}>
            <div style={{ display: 'flex', gap: '10px', marginBottom: '14px' }}>
              {step > 0 && (
                <button
                  onClick={handleBack}
                  style={{
                    padding: '13px 20px', borderRadius: '10px',
                    border: '1px solid var(--border)',
                    background: 'transparent', color: 'var(--text-muted)',
                    fontSize: '14px', fontWeight: 400, cursor: 'pointer',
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
                  border: 'none', background: 'var(--teal)', color: '#fff',
                  fontSize: '14px', fontWeight: 500,
                  cursor: saving ? 'not-allowed' : 'pointer',
                  opacity: saving ? 0.6 : 1,
                  fontFamily: 'Space Grotesk, sans-serif',
                  transition: 'opacity .15s',
                }}
              >
                {saving ? 'Saving…' : 'Next →'}
              </button>
            </div>

            <div style={{ textAlign: 'center' }}>
              <button
                onClick={finishLater}
                disabled={saving}
                style={{
                  background: 'none', border: 'none',
                  color: 'var(--text-muted)', fontSize: '12px',
                  cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
                  textDecoration: 'underline', textUnderlineOffset: '3px',
                }}
              >
                Finish later
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
