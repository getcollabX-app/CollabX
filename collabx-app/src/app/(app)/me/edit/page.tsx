'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { qt, getTimeoutCount } from '@/lib/queryWithTimeout'

const CATEGORIES = [
  'Solo', 'Couples', 'Duo Shoots', 'Threesomes', 'Group', 'Editorial',
  'Lifestyle', 'Fitness/Gym', 'Swimwear', 'Lingerie', 'Boudoir', 'Nude/Tasteful',
  'Explicit/Adult', 'Fetish', 'BDSM', 'Bondage', 'Dominance', 'Submission',
  'Roleplay', 'Cosplay', 'POV Content', 'Girl-on-Girl', 'Guy-on-Guy',
  'Interracial', 'Outdoor/Public', 'Travel', 'Brand Deals', 'Studio Work', 'Custom/Request',
]

function sanitizeBio(text: string): string {
  return text
    .replace(/@\w+/g, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b\d[\d\s\-().]{7,}\d\b/g, '')
    .replace(/\b(instagram|onlyfans|twitter|snapchat|tiktok|patreon|fanvault|fansly|linktree|telegram|whatsapp|chaturbate)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function countWords(text: string): number {
  return text.trim() === '' ? 0 : text.trim().split(/\s+/).length
}

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} style={{ width: '42px', height: '24px', borderRadius: '12px', padding: 0, border: 'none', cursor: 'pointer', flexShrink: 0, background: on ? 'var(--teal)' : 'var(--border)', transition: 'background .2s', position: 'relative' }}>
      <div style={{ width: '18px', height: '18px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', transition: 'left .2s', left: on ? '21px' : '3px' }} />
    </button>
  )
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '12px 14px', borderRadius: '10px',
  background: 'var(--bg)', border: '1px solid var(--border)',
  fontSize: '15px', outline: 'none', color: 'var(--text)',
  fontFamily: 'Space Grotesk, sans-serif', boxSizing: 'border-box',
}

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: '10px', fontWeight: 500,
  color: 'var(--text-muted)', marginBottom: '6px',
  textTransform: 'uppercase', letterSpacing: '0.8px',
  fontFamily: 'Space Grotesk, sans-serif',
}

const sectionHead: React.CSSProperties = {
  fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)',
  fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase',
  letterSpacing: '0.8px', margin: '0 0 14px',
}

export default function EditInfoPage() {
  const router = useRouter()
  const { user, loading } = useAuth()

  const [displayName, setDisplayName] = useState('')
  const [bio, setBio] = useState('')
  const [phone, setPhone] = useState('')
  const [city, setCity] = useState('')
  const [stateRegion, setStateRegion] = useState('')
  const [heightFeet, setHeightFeet] = useState('')
  const [heightInches, setHeightInches] = useState('')
  const [categories, setCategories] = useState<string[]>([])
  const [cardShowAge, setCardShowAge] = useState(true)
  const [cardShowBio, setCardShowBio] = useState(true)
  const [cardShowHeight, setCardShowHeight] = useState(false)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const avatarFileRef = useRef<HTMLInputElement | null>(null)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState('')
  const [fetching, setFetching] = useState(true)

  useEffect(() => {
    if (!loading && !user) router.push('/discover')
  }, [user, loading, router])

  useEffect(() => {
    if (!user) return
    fetchData()
  }, [user])

  useEffect(() => {
    if (!user) return
    const onReturn = async () => { const t = getTimeoutCount(); await fetchData(true); if (getTimeoutCount() > t) window.location.reload() }
    window.addEventListener('cx-return', onReturn)
    return () => window.removeEventListener('cx-return', onReturn)
  }, [user])

  const fetchData = async (silent = false) => {
    if (!user) return
    if (!silent) setFetching(true)
    try {
      const [{ data: pd }, { data: ld }] = await Promise.all([
        qt(supabase.from('profiles').select('display_name, bio, phone, city, state, height_cm, card_show_age, card_show_bio, card_show_height, avatar_url').eq('id', user.id).single(), 6000, 'edit.profile'),
        qt(supabase.from('creator_listings').select('categories').eq('profile_id', user.id).maybeSingle(), 6000, 'edit.listing'),
      ])
      if (pd) {
        setDisplayName((pd as any).display_name ?? '')
        setBio((pd as any).bio ?? '')
        setPhone((pd as any).phone ?? '')
        setCity((pd as any).city ?? '')
        setStateRegion((pd as any).state ?? '')
        if ((pd as any).height_cm) {
          const cm = (pd as any).height_cm as number
          const tot = Math.round(cm / 2.54)
          setHeightFeet(String(Math.floor(tot / 12)))
          setHeightInches(String(tot % 12))
        }
        if ((pd as any).card_show_age != null) setCardShowAge((pd as any).card_show_age)
        if ((pd as any).card_show_bio != null) setCardShowBio((pd as any).card_show_bio)
        if ((pd as any).card_show_height != null) setCardShowHeight((pd as any).card_show_height)
        setAvatarUrl((pd as any).avatar_url ?? null)
      }
      if (ld && Array.isArray(ld.categories)) setCategories(ld.categories as string[])
    } catch {
    } finally {
      setFetching(false)
    }
  }

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2000)
  }

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !user) return
    setAvatarUploading(true)
    try {
      const ext = file.name.split('.').pop() ?? 'jpg'
      const path = `${user.id}/avatar.${ext}`
      const { error: upErr } = await supabase.storage.from('avatars').upload(path, file, { upsert: true })
      if (upErr) throw upErr
      const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path)
      const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`
      await supabase.from('profiles').update({ avatar_url: publicUrl } as any).eq('id', user.id)
      setAvatarUrl(publicUrl)
    } catch (err: any) {
      console.error('avatar upload error:', err)
      showToast('Upload failed')
    } finally {
      setAvatarUploading(false)
    }
  }

  const handleSave = async () => {
    if (!user) return
    setSaving(true)
    const cleanBio = sanitizeBio(bio)
    setBio(cleanBio)
    const ft = parseFloat(heightFeet) || 0
    const inc = parseFloat(heightInches) || 0
    const cm = ft > 0 || inc > 0 ? Math.round(ft * 30.48 + inc * 2.54) : null
    const loc = [city.trim(), stateRegion.trim()].filter(Boolean).join(', ')

    const [{ error: profileErr }, { error: listingErr }] = await Promise.all([
      supabase.from('profiles').update({
        display_name: displayName.trim() || null,
        bio: cleanBio || null,
        phone: phone.trim() || null,
        city: city.trim() || null,
        location: loc || null,
        height_cm: cm,
        card_show_age: cardShowAge,
        card_show_bio: cardShowBio,
        card_show_height: cardShowHeight,
      } as any).eq('id', user.id),
      categories.length > 0
        ? supabase.from('creator_listings').upsert({ profile_id: user.id, categories }, { onConflict: 'profile_id' })
        : Promise.resolve({ error: null }),
    ])

    setSaving(false)
    if (profileErr || listingErr) showToast('Something went wrong')
  }

  if (loading || fetching) return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: '24px', height: '24px', borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: 'var(--teal)', animation: 'spin 0.8s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  const wordCount = countWords(bio)
  const wordsLeft = 150 - wordCount

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)' }}>
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
        <button onClick={() => router.back()} style={{ position: 'absolute', left: '16px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', padding: '4px', display: 'flex', alignItems: 'center' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>Edit Information</span>
      </div>

      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '80px 16px 100px' }}>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '24px', paddingTop: '8px' }}>
          <div
            onClick={() => avatarFileRef.current?.click()}
            style={{ position: 'relative', width: '80px', height: '80px', borderRadius: '50%', cursor: 'pointer', overflow: 'visible', flexShrink: 0 }}
          >
            <div style={{ width: '80px', height: '80px', borderRadius: '50%', overflow: 'hidden', background: 'var(--card)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {avatarUrl
                ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.5"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
              }
              {avatarUploading && (
                <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <div style={{ width: '20px', height: '20px', borderRadius: '50%', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#fff', animation: 'spin 0.8s linear infinite' }} />
                </div>
              )}
            </div>
            <div style={{ position: 'absolute', bottom: 0, right: 0, width: '22px', height: '22px', borderRadius: '50%', background: 'var(--teal)', border: '2px solid var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M5 1v8M1 5h8" stroke="#fff" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
            </div>
          </div>
          <input ref={avatarFileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleAvatarFile} />
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '8px' }}>Tap to change photo</span>
        </div>

        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px', marginBottom: '12px' }}>
          <p style={sectionHead}>Basic Info</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={labelStyle}>Display Name</label>
              <input style={inputStyle} value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="Your name or alias" />
            </div>
            <div>
              <label style={labelStyle}>Bio</label>
              <textarea
                value={bio}
                onChange={e => { if (countWords(e.target.value) <= 150) setBio(e.target.value) }}
                onBlur={e => setBio(sanitizeBio(e.target.value))}
                rows={5}
                placeholder="Tell bookers about yourself…"
                style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 } as React.CSSProperties}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px' }}>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>Links and handles removed automatically</span>
                <span style={{ fontSize: '10px', color: wordsLeft < 20 ? 'var(--red)' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>{wordsLeft} words left</span>
              </div>
            </div>
            <div>
              <label style={labelStyle}>Phone</label>
              <input style={inputStyle} type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+1 (310) 555-0100" />
            </div>
          </div>
        </div>

        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px', marginBottom: '12px' }}>
          <p style={sectionHead}>Location</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '12px' }}>
            <div><label style={labelStyle}>City</label><input style={inputStyle} value={city} onChange={e => setCity(e.target.value)} placeholder="Los Angeles" /></div>
            <div><label style={labelStyle}>State / Region</label><input style={inputStyle} value={stateRegion} onChange={e => setStateRegion(e.target.value)} placeholder="CA" /></div>
          </div>
        </div>

        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px', marginBottom: '12px' }}>
          <p style={sectionHead}>Height</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div><label style={labelStyle}>Feet</label><input style={{ ...inputStyle, textAlign: 'center' }} type="number" value={heightFeet} onChange={e => setHeightFeet(e.target.value)} placeholder="5" min="0" max="8" /></div>
            <div><label style={labelStyle}>Inches</label><input style={{ ...inputStyle, textAlign: 'center' }} type="number" value={heightInches} onChange={e => setHeightInches(e.target.value)} placeholder="7" min="0" max="11" /></div>
          </div>
        </div>

        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px', marginBottom: '12px' }}>
          <p style={sectionHead}>Categories</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {CATEGORIES.map(cat => {
              const active = categories.includes(cat)
              return (
                <button key={cat} type="button" onClick={() => setCategories(p => p.includes(cat) ? p.filter(c => c !== cat) : [...p, cat])} style={{ padding: '7px 14px', borderRadius: '99px', fontSize: '12px', cursor: 'pointer', border: `1px solid ${active ? 'var(--teal)' : 'var(--border)'}`, background: active ? 'rgba(192,132,252,0.12)' : 'transparent', color: active ? 'var(--teal)' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', transition: 'all .12s' }}>{cat}</button>
              )
            })}
          </div>
        </div>

        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px', marginBottom: '20px' }}>
          <p style={sectionHead}>Profile Card Display</p>
          {[
            { label: 'Show my age', sub: 'Visible on your profile card', on: cardShowAge, toggle: () => setCardShowAge(p => !p) },
            { label: 'Show bio preview', sub: 'Visible on your profile card', on: cardShowBio, toggle: () => setCardShowBio(p => !p) },
            { label: 'Show my height', sub: 'Visible on your profile card', on: cardShowHeight, toggle: () => setCardShowHeight(p => !p) },
          ].map((item, i, arr) => (
            <div key={item.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: i < arr.length - 1 ? '1px solid var(--border)' : 'none' }}>
              <div>
                <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>{item.label}</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>{item.sub}</div>
              </div>
              <Toggle on={item.on} onToggle={item.toggle} />
            </div>
          ))}
        </div>

        <button onClick={handleSave} disabled={saving} style={{ width: '100%', padding: '15px', borderRadius: '12px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '15px', fontWeight: 500, cursor: saving ? 'not-allowed' : 'pointer', fontFamily: 'Space Grotesk, sans-serif', opacity: saving ? 0.6 : 1 }}>
          {saving ? 'Saving…' : 'Save Changes'}
        </button>
      </div>

      {toast && (
        <div style={{ position: 'fixed', bottom: 'calc(var(--bottom-nav-h) + 20px)', left: '50%', transform: 'translateX(-50%)', background: 'rgba(239,68,68,0.9)', color: '#fff', padding: '10px 20px', borderRadius: '99px', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif', zIndex: 999, whiteSpace: 'nowrap' }}>{toast}</div>
      )}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
