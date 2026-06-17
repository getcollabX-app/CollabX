'use client'

/*
 * SQL — run in Supabase Dashboard → SQL Editor before deploying:
 *
 * ALTER TABLE profiles ADD COLUMN IF NOT EXISTS preview_content_urls jsonb DEFAULT '[]';
 * ALTER TABLE profiles ADD COLUMN IF NOT EXISTS exclusive_content_urls jsonb DEFAULT '[]';
 * ALTER TABLE profiles ADD COLUMN IF NOT EXISTS content_unlock_price numeric(10,2) DEFAULT 9.99;
 * ALTER TABLE profiles ADD COLUMN IF NOT EXISTS profile_completion integer DEFAULT 0;
 * ALTER TABLE profiles ADD COLUMN IF NOT EXISTS discovery_card_urls jsonb DEFAULT '[]';
 * ALTER TABLE creator_listings ADD COLUMN IF NOT EXISTS roster_price numeric(10,2);
 * ALTER TABLE creator_listings ADD COLUMN IF NOT EXISTS roster_perks text;
 * ALTER TABLE creator_listings ADD COLUMN IF NOT EXISTS who_can_book text[];
 */

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import RateBuilder, { Rate } from '@/components/RateBuilder'
import ImageUpload from '@/components/ImageUpload'
import { QRCodeSVG } from 'qrcode.react'

// ── constants ────────────────────────────────────────────────────────────────

const STEP_PROGRESS = [0, 15, 30, 50, 65, 80, 100]
const STEP_COPY = [
  '',
  "Let's build your identity",
  'Make a great first impression',
  'Show off your best work',
  "Tell bookers what you're open to",
  'Almost there — set your prices',
  'Last step',
]
const CATEGORIES = ['Solo', 'Couples', 'Editorial', 'Lifestyle', 'Brand Deals', 'Duo Shoots', 'Travel', 'Adult', 'Custom']
const WHO_OPTIONS = ['Anyone', 'Roster members only', 'Studios', 'Verified profiles only']

// ── helpers ──────────────────────────────────────────────────────────────────

function sanitizeBio(text: string): string {
  return text
    .replace(/@\w+/g, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b\d[\d\s\-().]{7,}\d\b/g, '')
    .replace(/\b(instagram|onlyfans|twitter|snapchat|tiktok|patreon|fanvault|fansly|linktree|telegram|whatsapp)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

async function getGifDurationMs(file: File): Promise<number> {
  const buf = await file.arrayBuffer()
  const b = new Uint8Array(buf)
  let i = 6
  const packed = b[10]
  if ((packed >> 7) & 1) i += 3 * (2 ** ((packed & 0x7) + 1))
  let total = 0
  while (i < b.length) {
    if (b[i] === 0x3B) break
    if (b[i] === 0x21 && b[i + 1] === 0xF9) {
      total += (b[i + 4] | (b[i + 5] << 8)) * 10
      i += 8; continue
    }
    if (b[i] === 0x21) {
      i += 2
      while (b[i]) i += b[i] + 1
      i++; continue
    }
    if (b[i] === 0x2C) {
      i += 10
      const lp = b[i - 1]
      if ((lp >> 7) & 1) i += 3 * (2 ** ((lp & 0x7) + 1))
      i++
      while (b[i]) i += b[i] + 1
      i++; continue
    }
    i++
  }
  return total
}

// ── upload helpers ────────────────────────────────────────────────────────────

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']

function validateFile(file: File): string | null {
  if (file.size > 10 * 1024 * 1024) return 'Max 10MB per image'
  if (!ALLOWED_TYPES.includes(file.type)) return 'JPG, PNG, GIF or WebP only'
  return null
}

async function uploadWithRetry(bucket: string, path: string, file: File, retries = 3): Promise<string> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .upload(path, file, { upsert: true, contentType: file.type })
    if (!error && data) {
      const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(data.path)
      return urlData.publicUrl
    }
    if (attempt < retries) {
      await new Promise(r => setTimeout(r, 1000 * attempt))
    } else {
      throw new Error(error?.message ?? 'Upload failed')
    }
  }
  throw new Error('Upload failed after retries')
}

async function uploadWithTimeout(bucket: string, path: string, file: File): Promise<string> {
  const timeoutPromise = new Promise<string>((_, reject) =>
    setTimeout(() => reject(new Error('Upload timed out')), 30000)
  )
  return Promise.race([uploadWithRetry(bucket, path, file), timeoutPromise])
}

type SlotStatus = 'idle' | 'uploading' | 'done' | 'error'

// ── shared styles ─────────────────────────────────────────────────────────────

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 13px', borderRadius: '9px',
  background: 'var(--card)', border: '1px solid var(--border)',
  fontSize: '13px', outline: 'none', color: 'var(--text)',
  fontFamily: 'Space Grotesk, sans-serif', boxSizing: 'border-box',
}
const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: '10px', fontWeight: 500,
  color: 'var(--text-muted)', marginBottom: '5px',
  textTransform: 'uppercase', letterSpacing: '0.8px',
  fontFamily: 'Space Grotesk, sans-serif',
}
const sectionTitle: React.CSSProperties = {
  fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
  fontSize: '22px', color: 'var(--text)', marginBottom: '6px',
}
const sectionSub: React.CSSProperties = {
  fontSize: '12px', color: 'var(--text-muted)', marginBottom: '22px',
  fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.55,
}

// ── sub-components ────────────────────────────────────────────────────────────

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} style={{
      width: '40px', height: '22px', borderRadius: '11px', padding: 0,
      border: 'none', cursor: 'pointer', flexShrink: 0,
      background: on ? 'var(--teal)' : 'var(--border)',
      transition: 'background .2s', position: 'relative',
    }}>
      <div style={{
        width: '16px', height: '16px', borderRadius: '50%', background: '#fff',
        position: 'absolute', top: '3px', transition: 'left .2s',
        left: on ? '21px' : '3px',
      }} />
    </button>
  )
}

function Spinner() {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '20px' }}>
      <div style={{ position: 'relative', width: '120px', height: '120px' }}>
        <div style={{ width: '120px', height: '120px', borderRadius: '28px', overflow: 'hidden', background: '#040404', position: 'relative', boxShadow: '0 0 48px rgba(168,85,247,0.2)' }}>
          <img src="/fox-logo.png" alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', animation: 'foxGlow 3s ease-in-out infinite' }} />
          <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
            <div style={{ position: 'absolute', top: '-20%', bottom: '-20%', width: '55%', background: 'linear-gradient(90deg, transparent 0%, rgba(168,85,247,0.22) 50%, transparent 100%)', animation: 'foxSweep 3s ease-in-out infinite' }} />
          </div>
        </div>
        <div style={{ position: 'absolute', left: '63%', top: '30%', width: '12px', height: '12px', marginLeft: '-6px', marginTop: '-6px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(200,130,255,0.85) 40%, transparent 100%)', animation: 'foxEyeSpark 3s ease-in-out infinite', zIndex: 10 }} />
      </div>
      <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text-muted)' }}>
        Collab<span style={{ color: 'var(--teal)' }}>X</span>
      </span>
    </div>
  )
}

function CardSlot({ url, onUpload, uid }: { url: string; onUpload: (u: string) => void; uid: string }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState<SlotStatus>('idle')
  const [err, setErr] = useState('')
  const lastFileRef = useRef<File | null>(null)

  const attemptUpload = async (file: File) => {
    const validErr = validateFile(file)
    if (validErr) { setErr(validErr); return }
    if (file.type === 'image/gif') {
      const ms = await getGifDurationMs(file)
      if (ms > 2000) { setErr('GIF must be under 2 seconds'); return }
    }
    lastFileRef.current = file
    setStatus('uploading')
    setErr('')
    try {
      const path = `${uid}/cards/${Date.now()}-${file.name}`
      const publicUrl = await uploadWithTimeout('content', path, file)
      onUpload(publicUrl)
      setStatus('done')
    } catch (e: any) {
      setErr(e.message ?? 'Upload failed')
      setStatus('error')
    }
  }

  const retry = () => { if (lastFileRef.current) attemptUpload(lastFileRef.current) }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <div
        onClick={() => status === 'error' ? retry() : status !== 'uploading' ? inputRef.current?.click() : undefined}
        style={{
          aspectRatio: '3/4', borderRadius: '10px', overflow: 'hidden',
          background: status === 'error' ? 'rgba(239,68,68,0.06)' : 'var(--bg)',
          border: `1px ${status === 'error' ? 'solid' : url || status === 'done' ? 'solid' : 'dashed'} ${status === 'error' ? 'var(--red)' : 'var(--border)'}`,
          cursor: status === 'uploading' ? 'wait' : 'pointer',
          position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <input ref={inputRef} type="file" accept="image/*" style={{ display: 'none' }}
          onChange={e => { if (e.target.files?.[0]) attemptUpload(e.target.files[0]); e.target.value = '' }} />
        {url && status !== 'uploading' && status !== 'error' && (
          <img src={url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        )}
        {status === 'uploading' && (
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" style={{ animation: 'spin 1s linear infinite' }}>
            <circle cx="11" cy="11" r="9" stroke="var(--border)" strokeWidth="2"/>
            <path d="M11 2a9 9 0 0 1 9 9" stroke="var(--teal)" strokeWidth="2" strokeLinecap="round"/>
          </svg>
        )}
        {status === 'error' && (
          <div style={{ textAlign: 'center', padding: '8px' }}>
            <div style={{ fontSize: '20px', color: 'var(--red)', marginBottom: '4px' }}>↺</div>
            <div style={{ fontSize: '10px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.3 }}>
              Failed — tap to retry
            </div>
          </div>
        )}
        {!url && status === 'idle' && (
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <path d="M9 3v12M3 9h12" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" opacity="0.6"/>
          </svg>
        )}
      </div>
      {err && <span style={{ fontSize: '10px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif' }}>{err}</span>}
    </div>
  )
}

function ContentSlot({ url, onUpload, uid, path }: { url: string; onUpload: (u: string) => void; uid: string; path: string }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState<SlotStatus>('idle')
  const [err, setErr] = useState('')
  const lastFileRef = useRef<File | null>(null)

  const attemptUpload = async (file: File) => {
    const validErr = validateFile(file)
    if (validErr) { setErr(validErr); return }
    lastFileRef.current = file
    setStatus('uploading')
    setErr('')
    try {
      const sp = `${uid}/${path}/${Date.now()}-${file.name}`
      const publicUrl = await uploadWithTimeout('content', sp, file)
      onUpload(publicUrl)
      setStatus('done')
    } catch (e: any) {
      setErr(e.message ?? 'Upload failed')
      setStatus('error')
    }
  }

  const retry = () => { if (lastFileRef.current) attemptUpload(lastFileRef.current) }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <div
        onClick={() => status === 'error' ? retry() : status !== 'uploading' ? inputRef.current?.click() : undefined}
        style={{
          aspectRatio: '1', borderRadius: '10px', overflow: 'hidden',
          background: status === 'error' ? 'rgba(239,68,68,0.06)' : 'var(--bg)',
          border: `1px ${status === 'error' ? 'solid' : url || status === 'done' ? 'solid' : 'dashed'} ${status === 'error' ? 'var(--red)' : 'var(--border)'}`,
          cursor: status === 'uploading' ? 'wait' : 'pointer',
          position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <input ref={inputRef} type="file" accept="image/*" style={{ display: 'none' }}
          onChange={e => { if (e.target.files?.[0]) attemptUpload(e.target.files[0]); e.target.value = '' }} />
        {url && status !== 'uploading' && status !== 'error' && (
          <img src={url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        )}
        {status === 'uploading' && (
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" style={{ animation: 'spin 1s linear infinite' }}>
            <circle cx="11" cy="11" r="9" stroke="var(--border)" strokeWidth="2"/>
            <path d="M11 2a9 9 0 0 1 9 9" stroke="var(--teal)" strokeWidth="2" strokeLinecap="round"/>
          </svg>
        )}
        {status === 'error' && (
          <div style={{ textAlign: 'center', padding: '6px' }}>
            <div style={{ fontSize: '18px', color: 'var(--red)', marginBottom: '2px' }}>↺</div>
            <div style={{ fontSize: '9px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.3 }}>
              Failed
            </div>
          </div>
        )}
        {!url && status === 'idle' && (
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <path d="M9 3v12M3 9h12" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" opacity="0.6"/>
          </svg>
        )}
      </div>
      {err && <span style={{ fontSize: '10px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif' }}>{err}</span>}
    </div>
  )
}

// ── PWA device detection ──────────────────────────────────────────────────────

type DeviceKind = 'ios-safari' | 'ios-chrome' | 'android-chrome' | 'desktop'

function detectDevice(): DeviceKind {
  if (typeof navigator === 'undefined') return 'desktop'
  const ua = navigator.userAgent
  const isIOS = /iphone|ipad|ipod/i.test(ua)
  if (isIOS && /CriOS/i.test(ua)) return 'ios-chrome'
  if (isIOS) return 'ios-safari'
  if (/android/i.test(ua) && /chrome/i.test(ua)) return 'android-chrome'
  return 'desktop'
}

// ── main component ────────────────────────────────────────────────────────────

export default function CreatorSetupPage() {
  const { user, loading } = useAuth()
  const router = useRouter()

  const [step, setStep]         = useState(0)
  const [checking, setChecking] = useState(true)
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState('')

  // step 1 — identity
  const [displayName,   setDisplayName]   = useState('')
  const [bio,           setBio]           = useState('')
  const [location,      setLocation]      = useState('')
  const [city,          setCity]          = useState('')
  const [avatarUrl,     setAvatarUrl]     = useState('')
  const [categories,    setCategories]    = useState<string[]>([])
  const [phone,         setPhone]         = useState('')
  const [contactPref,   setContactPref]   = useState<'inapp' | 'phone'>('inapp')

  // step 2 — cards
  const [cardUrls, setCardUrls] = useState<string[]>(Array(6).fill(''))

  // step 3 — content
  const [previewUrls, setPreviewUrls]     = useState<string[]>(Array(6).fill(''))
  const [exclusiveUrls, setExclusiveUrls] = useState<string[]>(Array(6).fill(''))
  const [unlockPrice, setUnlockPrice]     = useState('9.99')

  // step 4 — bookings
  const [acceptBookings, setAcceptBookings] = useState(true)
  const [whoCanBook, setWhoCanBook]         = useState<string[]>(['Anyone'])
  const [availableNow, setAvailableNow]     = useState(false)

  // step 5 — rates
  const [baseRate, setBaseRate]       = useState('')
  const [rates, setRates]             = useState<Rate[]>([])
  const [rosterPrice, setRosterPrice] = useState('')
  const [rosterPerks, setRosterPerks] = useState('')

  // step 6 — PWA
  const [device, setDevice] = useState<DeviceKind>('desktop')
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null)
  const [installed, setInstalled] = useState(false)
  const [iosSheetOpen, setIosSheetOpen] = useState(false)

  useEffect(() => {
    if (loading) return
    if (!user) { router.push('/signin'); return }
    loadAndResume()
  }, [user, loading])

  useEffect(() => {
    setDevice(detectDevice())
    const onPrompt = (e: Event) => { e.preventDefault(); setDeferredPrompt(e) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    if (window.matchMedia('(display-mode: standalone)').matches) setInstalled(true)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  const loadAndResume = async () => {
    if (!user) return
    try {
      const [{ data: pd }, { data: ld }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).single(),
        supabase.from('creator_listings').select('*').eq('profile_id', user.id).single(),
      ])
      if (ld?.setup_complete) { router.push('/discover'); return }
      if (pd) {
        setDisplayName(pd.display_name ?? '')
        setBio(pd.bio ?? '')
        setLocation(pd.location ?? '')
        setCity(pd.city ?? '')
        setAvatarUrl(pd.avatar_url ?? '')
        if ((pd as any).phone) setPhone((pd as any).phone as string)
        if ((pd as any).contact_preference) setContactPref((pd as any).contact_preference as 'inapp' | 'phone')
        if (Array.isArray(pd.discovery_card_urls) && pd.discovery_card_urls.length) {
          const arr = [...pd.discovery_card_urls as string[]]
          while (arr.length < 6) arr.push('')
          setCardUrls(arr)
        }
        if (Array.isArray(pd.preview_content_urls) && pd.preview_content_urls.length) {
          const arr = [...pd.preview_content_urls as string[]]
          while (arr.length < 6) arr.push('')
          setPreviewUrls(arr)
        }
        if (Array.isArray(pd.exclusive_content_urls) && pd.exclusive_content_urls.length) {
          const arr = [...pd.exclusive_content_urls as string[]]
          while (arr.length < 6) arr.push('')
          setExclusiveUrls(arr)
        }
        if (pd.content_unlock_price) setUnlockPrice(String(pd.content_unlock_price))
        if (pd.available_now != null) setAvailableNow(pd.available_now as boolean)
        if (pd.base_rate) setBaseRate(String(pd.base_rate))
        if (pd.rates) setRates(pd.rates as Rate[])
      }
      if (ld) {
        if (Array.isArray(ld.categories) && ld.categories.length) setCategories(ld.categories as string[])
        if (ld.accept_bookings != null) setAcceptBookings(ld.accept_bookings as boolean)
        if (Array.isArray(ld.who_can_book) && ld.who_can_book.length) setWhoCanBook(ld.who_can_book as string[])
        if (ld.roster_price) setRosterPrice(String(ld.roster_price))
        if (ld.roster_perks) setRosterPerks(ld.roster_perks as string)
      }
      // Determine resume step
      let s = 0
      if (!pd?.display_name) s = 0
      else if (!pd.bio && !pd.location) s = 1
      else if (!(Array.isArray(pd.discovery_card_urls) && pd.discovery_card_urls.length)) s = 2
      else if (!(Array.isArray(pd.preview_content_urls) && pd.preview_content_urls.length) && !(Array.isArray(pd.exclusive_content_urls) && pd.exclusive_content_urls.length)) s = 3
      else if (ld?.accept_bookings === null || ld?.accept_bookings === undefined) s = 4
      else if (ld?.accept_bookings === true && !pd?.base_rate) s = 5
      else s = 6
      setStep(s)
    } catch { /* first visit — stay at step 0 */ }
    setChecking(false)
  }

  const toggleCategory = (cat: string) =>
    setCategories(p => p.includes(cat) ? p.filter(c => c !== cat) : [...p, cat])

  const toggleWho = (opt: string) =>
    setWhoCanBook(p => p.includes(opt) ? p.filter(o => o !== opt) : [...p, opt])

  // ── step navigation ────────────────────────────────────────────────────────

  const canNext = (): boolean => {
    if (saving) return false
    if (step === 1) return !!displayName.trim() && !!phone.trim()
    if (step === 5) return !!baseRate && parseFloat(baseRate) > 0
    return true
  }

  const nextStep = () => {
    const n = step + 1
    // skip rates if bookings off
    if (n === 5 && !acceptBookings) setStep(6)
    else setStep(n)
  }

  const prevStep = () => {
    const n = step - 1
    // skip rates going back if bookings off
    if (n === 5 && !acceptBookings) setStep(4)
    else setStep(n)
  }

  // ── per-step saves ────────────────────────────────────────────────────────

  const saveIdentity = async (): Promise<string | null> => {
    if (!user) return 'Not signed in'
    const { error: e } = await supabase.from('profiles').update({
      display_name: displayName.trim() || null,
      bio: bio || null,
      location: location || null,
      city: city || null,
      avatar_url: avatarUrl || null,
      phone: phone.trim() || null,
      contact_preference: contactPref,
    }).eq('id', user.id)
    if (e) { console.error('saveIdentity:', e); return e.message }
    return null
  }

  const saveCards = async (): Promise<string | null> => {
    if (!user) return 'Not signed in'
    const { error: e } = await supabase.from('profiles').update({
      discovery_card_urls: cardUrls.filter(Boolean),
    }).eq('id', user.id)
    if (e) { console.error('saveCards:', e); return e.message }
    return null
  }

  const saveContent = async (): Promise<string | null> => {
    if (!user) return 'Not signed in'
    const { error: e } = await supabase.from('profiles').update({
      preview_content_urls: previewUrls.filter(Boolean),
      exclusive_content_urls: exclusiveUrls.filter(Boolean),
      content_unlock_price: parseFloat(unlockPrice) || 9.99,
    }).eq('id', user.id)
    if (e) { console.error('saveContent:', e); return e.message }
    return null
  }

  const saveBookings = async (): Promise<string | null> => {
    if (!user) return 'Not signed in'
    const [pRes, lRes] = await Promise.all([
      supabase.from('profiles').update({ available_now: availableNow }).eq('id', user.id),
      supabase.from('creator_listings').upsert({
        profile_id: user.id,
        categories,
        accept_bookings: acceptBookings,
        who_can_book: whoCanBook,
        visible: false,
        setup_complete: false,
      }, { onConflict: 'profile_id' }),
    ])
    const e = pRes.error ?? lRes.error
    if (e) { console.error('saveBookings:', e); return e.message }
    return null
  }

  const saveRates = async (): Promise<string | null> => {
    if (!user) return 'Not signed in'
    const [pRes, lRes] = await Promise.all([
      supabase.from('profiles').update({
        base_rate: parseFloat(baseRate) || null,
        rates: rates.length > 0 ? rates : null,
      }).eq('id', user.id),
      supabase.from('creator_listings').upsert({
        profile_id: user.id,
        roster_price: rosterPrice ? parseFloat(rosterPrice) : null,
        roster_perks: rosterPerks || null,
      }, { onConflict: 'profile_id' }),
    ])
    const e = pRes.error ?? lRes.error
    if (e) { console.error('saveRates:', e); return e.message }
    return null
  }

  const handleNext = async () => {
    setSaving(true)
    setError('')
    let err: string | null = null
    if (step === 1) err = await saveIdentity()
    else if (step === 2) err = await saveCards()
    else if (step === 3) err = await saveContent()
    else if (step === 4) err = await saveBookings()
    else if (step === 5) err = await saveRates()
    if (!err) nextStep()
    else setError(err)
    setSaving(false)
  }

  const goLive = async () => {
    if (!user) return
    setSaving(true)
    setError('')
    const { error: e } = await supabase.from('creator_listings').upsert({
      profile_id: user.id,
      visible: true,
      accept_bookings: acceptBookings,
      setup_complete: true,
    }, { onConflict: 'profile_id' })
    await supabase.from('profiles').update({ profile_completion: 100 }).eq('id', user.id)
    if (e) { setError(e.message); setSaving(false); return }
    setSaving(false)
    router.push('/discover')
  }

  const finishLater = async () => {
    if (!user) return
    setSaving(true)
    if (step >= 1) await saveIdentity()
    if (step >= 2) await saveCards()
    if (step >= 3) await saveContent()
    if (step >= 4) await saveBookings()
    if (step >= 5) await saveRates()
    setSaving(false)
    router.push('/discover')
  }

  const handleInstall = async () => {
    if (device === 'ios-safari' || device === 'ios-chrome') {
      setIosSheetOpen(true)
      return
    }
    if (deferredPrompt) {
      deferredPrompt.prompt()
      const { outcome } = await deferredPrompt.userChoice
      if (outcome === 'accepted') setInstalled(true)
      setDeferredPrompt(null)
    }
  }

  if (loading || checking) return <Spinner />

  const progress = STEP_PROGRESS[step] ?? 0
  const showBar = step > 0

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>

      {/* ── Fixed progress bar ────────────────────────────────────── */}
      {showBar && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, zIndex: 200,
          background: 'var(--bg)', borderBottom: '1px solid var(--border)',
          padding: '10px 20px 0',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '6px' }}>
            <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '15px', color: 'var(--text)' }}>
              Collab<span style={{ color: 'var(--teal)' }}>X</span>
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
              {STEP_COPY[step]}
            </span>
          </div>
          <div style={{ height: '4px', background: 'var(--border)', borderRadius: '2px', overflow: 'hidden', marginBottom: '-1px' }}>
            <div style={{
              height: '100%', background: 'var(--teal)', borderRadius: '2px',
              width: `${progress}%`, transition: 'width 0.6s ease',
            }} />
          </div>
        </div>
      )}

      {/* ── Scrollable content ────────────────────────────────────── */}
      <div style={{
        paddingTop: showBar ? '56px' : 0,
        paddingBottom: step > 0 && step < 6 ? '96px' : 0,
        minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center',
      }}>
        <div style={{ width: '100%', maxWidth: '520px', padding: '24px 20px' }}>

          {error && (
            <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '9px', padding: '10px 14px', marginBottom: '20px', fontSize: '13px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif' }}>
              {error}
            </div>
          )}

          {/* ── Step 0: Welcome ── */}
          {step === 0 && (
            <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '40px 0' }}>
              <div style={{ width: '80px', height: '80px', borderRadius: '20px', overflow: 'hidden', background: '#040404', marginBottom: '28px', boxShadow: '0 0 40px rgba(168,85,247,0.18)' }}>
                <img src="/fox-logo.png" alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', animation: 'foxGlow 3s ease-in-out infinite' }} />
              </div>
              <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '32px', color: 'var(--text)', marginBottom: '12px', lineHeight: 1.25 }}>
                Set up your<br />creator profile
              </h1>
              <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.65, maxWidth: '320px', marginBottom: '40px' }}>
                It takes about 3 minutes. You can always come back and edit everything later.
              </p>
              <button
                onClick={() => setStep(1)}
                style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '99px', padding: '14px 40px', fontSize: '15px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
              >
                Let&apos;s go →
              </button>
              <button
                onClick={() => router.push('/discover')}
                style={{ marginTop: '16px', background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '12px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', textDecoration: 'underline', textUnderlineOffset: '3px' }}
              >
                Skip for now
              </button>
            </div>
          )}

          {/* ── Step 1: Identity ── */}
          {step === 1 && (
            <div>
              <h2 style={sectionTitle}>Your identity</h2>
              <p style={sectionSub}>This is how you appear to fans and bookers.</p>

              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '24px' }}>
                <ImageUpload shape="circle" size="lg" onUpload={setAvatarUrl} currentUrl={avatarUrl} label="Profile photo" />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>
                  <label style={labelStyle}>Display Name *</label>
                  <input type="text" value={displayName} onChange={e => setDisplayName(e.target.value)}
                    placeholder="How you appear on CollabX" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Bio</label>
                  <textarea value={bio} onChange={e => setBio(e.target.value)}
                    onBlur={e => setBio(sanitizeBio(e.target.value))}
                    rows={4} placeholder="Tell bookers about yourself, your style, and what you offer…"
                    style={{ ...inputStyle, resize: 'vertical' }} />
                  <p style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px', fontFamily: 'Space Grotesk, sans-serif' }}>
                    Social handles and links are removed automatically
                  </p>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={labelStyle}>Location</label>
                    <input type="text" value={location} onChange={e => setLocation(e.target.value)}
                      placeholder="e.g. Los Angeles, CA" style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>City</label>
                    <input type="text" value={city} onChange={e => setCity(e.target.value)}
                      placeholder="e.g. LA" style={inputStyle} />
                  </div>
                </div>
                <div>
                  <label style={labelStyle}>Phone Number *</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="e.g. +1 (310) 555-0100"
                    style={inputStyle}
                  />
                  <p style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px', fontFamily: 'Space Grotesk, sans-serif' }}>
                    Used for booking coordination. Not shown publicly.
                  </p>
                </div>
                <div>
                  <label style={labelStyle}>Bookers contact you via</label>
                  <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                    {[
                      { value: 'inapp', label: 'In-app messages (recommended)' },
                      { value: 'phone', label: 'Phone' },
                    ].map(opt => {
                      const active = contactPref === opt.value
                      return (
                        <button key={opt.value} type="button" onClick={() => setContactPref(opt.value as 'inapp' | 'phone')} style={{
                          padding: '7px 14px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer', transition: 'all .15s',
                          border: `1px solid ${active ? 'var(--teal)' : 'var(--border)'}`,
                          background: active ? 'rgba(13,148,136,0.1)' : 'transparent',
                          color: active ? 'var(--teal)' : 'var(--text-muted)',
                          fontFamily: 'Space Grotesk, sans-serif',
                        }}>{opt.label}</button>
                      )
                    })}
                  </div>
                  {contactPref === 'phone' && (
                    <p style={{ fontSize: '11px', color: '#f59e0b', fontFamily: 'Space Grotesk, sans-serif', marginTop: '8px', lineHeight: 1.5, background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: '8px', padding: '8px 10px' }}>
                      Phone contact is coming soon. In-app messaging will be used in the meantime.
                    </p>
                  )}
                </div>
                <div>
                  <label style={labelStyle}>Content Categories</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                    {CATEGORIES.map(cat => {
                      const active = categories.includes(cat)
                      return (
                        <button key={cat} type="button" onClick={() => toggleCategory(cat)} style={{
                          padding: '5px 13px', borderRadius: '20px', fontSize: '11px', cursor: 'pointer', transition: 'all .15s',
                          border: `1px solid ${active ? 'var(--teal)' : 'var(--border)'}`,
                          background: active ? 'rgba(13,148,136,0.1)' : 'transparent',
                          color: active ? 'var(--teal)' : 'var(--text-muted)',
                          fontFamily: 'Space Grotesk, sans-serif',
                        }}>{cat}</button>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── Step 2: Discovery Cards ── */}
          {step === 2 && (
            <div>
              <h2 style={sectionTitle}>Discovery cards</h2>
              <p style={sectionSub}>These 6 images are what fans swipe through on the discover feed. Use photos or short GIFs (under 2 seconds). Portrait ratio recommended.</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                {cardUrls.map((url, i) => (
                  <CardSlot key={i} url={url} uid={user!.id}
                    onUpload={u => setCardUrls(p => { const n = [...p]; n[i] = u; return n })} />
                ))}
              </div>
              <div style={{ textAlign: 'center', marginTop: '20px' }}>
                <button onClick={() => setStep(step + 1)} style={{
                  background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '12px',
                  cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
                  textDecoration: 'underline', textUnderlineOffset: '3px',
                }}>
                  Skip this step →
                </button>
              </div>
            </div>
          )}

          {/* ── Step 3: Content ── */}
          {step === 3 && (
            <div>
              <h2 style={sectionTitle}>Content</h2>
              <p style={sectionSub}>Preview content is visible to everyone. Exclusive content is unlocked by fans for a one-time fee.</p>

              <div style={{ marginBottom: '28px' }}>
                <label style={{ ...labelStyle, marginBottom: '4px' }}>Preview Content</label>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '10px', fontFamily: 'Space Grotesk, sans-serif' }}>Visible to everyone — 6 slots</p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                  {previewUrls.map((url, i) => (
                    <ContentSlot key={i} url={url} uid={user!.id} path="preview"
                      onUpload={u => setPreviewUrls(p => { const n = [...p]; n[i] = u; return n })} />
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: '24px' }}>
                <label style={{ ...labelStyle, marginBottom: '4px' }}>Exclusive Content (Vault)</label>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '10px', fontFamily: 'Space Grotesk, sans-serif' }}>Fans pay once to unlock — 6 slots</p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                  {exclusiveUrls.map((url, i) => (
                    <ContentSlot key={i} url={url} uid={user!.id} path="exclusive"
                      onUpload={u => setExclusiveUrls(p => { const n = [...p]; n[i] = u; return n })} />
                  ))}
                </div>
              </div>

              <div>
                <label style={labelStyle}>Vault Unlock Price</label>
                <div style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', zIndex: 1 }}>$</span>
                  <input type="number" inputMode="decimal" value={unlockPrice}
                    onChange={e => setUnlockPrice(e.target.value)} placeholder="9.99" min="0"
                    className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    style={{ ...inputStyle, paddingLeft: '24px' }} />
                </div>
                <p style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px', fontFamily: 'Space Grotesk, sans-serif' }}>One-time price fans pay to unlock your vault</p>
              </div>
              <div style={{ textAlign: 'center', marginTop: '20px' }}>
                <button onClick={() => setStep(step + 1)} style={{
                  background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '12px',
                  cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
                  textDecoration: 'underline', textUnderlineOffset: '3px',
                }}>
                  Skip this step →
                </button>
              </div>
            </div>
          )}

          {/* ── Step 4: What Are You Open To ── */}
          {step === 4 && (
            <div>
              <h2 style={sectionTitle}>What are you open to?</h2>
              <p style={sectionSub}>Control who can send you booking requests.</p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <div style={{ padding: '16px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, marginBottom: '3px' }}>Accept bookings</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>Fans can send you booking requests</div>
                    </div>
                    <Toggle on={acceptBookings} onToggle={() => setAcceptBookings(p => !p)} />
                  </div>
                </div>

                {acceptBookings && (
                  <div>
                    <label style={labelStyle}>Who can book me</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '6px' }}>
                      {WHO_OPTIONS.map(opt => {
                        const active = whoCanBook.includes(opt)
                        return (
                          <button key={opt} type="button" onClick={() => toggleWho(opt)} style={{
                            padding: '7px 15px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer', transition: 'all .15s',
                            border: `1px solid ${active ? 'var(--teal)' : 'var(--border)'}`,
                            background: active ? 'rgba(13,148,136,0.1)' : 'transparent',
                            color: active ? 'var(--teal)' : 'var(--text-muted)',
                            fontFamily: 'Space Grotesk, sans-serif',
                          }}>{opt}</button>
                        )
                      })}
                    </div>
                  </div>
                )}

                <div style={{ padding: '16px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, marginBottom: '3px' }}>Available now</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>Show a green dot on your profile</div>
                    </div>
                    <Toggle on={availableNow} onToggle={() => setAvailableNow(p => !p)} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── Step 5: Rates ── */}
          {step === 5 && (
            <div>
              <h2 style={sectionTitle}>Set your rates</h2>
              <p style={sectionSub}>Your base rate is shown on your profile. Add more rates for different shoot types.</p>

              <div style={{ marginBottom: '20px' }}>
                <label style={labelStyle}>Base Rate ($/session) *</label>
                <div style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', zIndex: 1 }}>$</span>
                  <input type="number" inputMode="numeric" value={baseRate}
                    onChange={e => setBaseRate(e.target.value)} placeholder="350" min="0"
                    className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    style={{ ...inputStyle, paddingLeft: '24px' }} />
                </div>
              </div>

              <div style={{ marginBottom: '24px' }}>
                <label style={labelStyle}>Additional Rates</label>
                <RateBuilder rates={rates} onChange={setRates} />
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: '20px' }}>
                <h3 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '16px', color: 'var(--text)', marginBottom: '6px' }}>Roster</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px', fontFamily: 'Space Grotesk, sans-serif' }}>Fans join your roster for exclusive access and priority messaging.</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div>
                    <label style={labelStyle}>Monthly Price (leave blank for free)</label>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', zIndex: 1 }}>$</span>
                      <input type="number" inputMode="decimal" value={rosterPrice}
                        onChange={e => setRosterPrice(e.target.value)} placeholder="9.99" min="0"
                        className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        style={{ ...inputStyle, paddingLeft: '24px' }} />
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>Roster Perks (one per line)</label>
                    <textarea value={rosterPerks} onChange={e => setRosterPerks(e.target.value)}
                      rows={3} placeholder={'Exclusive content\nPriority messaging\nBehind-the-scenes'}
                      style={{ ...inputStyle, resize: 'vertical' }} />
                  </div>
                </div>
              </div>
              <p style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '16px', fontFamily: 'Space Grotesk, sans-serif' }}>CollabX takes 8% on all bookings.</p>
            </div>
          )}

          {/* ── Step 6: Get the App + Go Live ── */}
          {step === 6 && (
            <div>
              <h2 style={sectionTitle}>Get the app</h2>
              <p style={sectionSub}>Add CollabX to your home screen for the best experience — instant notifications, faster load times, full-screen mode.</p>

              {/* Device-aware install guide */}
              <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '20px', marginBottom: '28px' }}>
                {installed ? (
                  <div style={{ textAlign: 'center', padding: '12px 0' }}>
                    <div style={{ fontSize: '28px', marginBottom: '8px' }}>✓</div>
                    <p style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>CollabX is installed on your device</p>
                  </div>
                ) : device === 'ios-safari' ? (
                  <div>
                    <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '16px' }}>Add to Home Screen on iPhone</p>
                    {[
                      { n: 1, title: 'Tap the Share button', sub: 'at the bottom of Safari' },
                      { n: 2, title: 'Tap "Add to Home Screen"', sub: 'scroll down in the share menu' },
                      { n: 3, title: 'Tap "Add"', sub: 'CollabX appears on your home screen' },
                    ].map(s => (
                      <div key={s.n} style={{ display: 'flex', gap: '12px', marginBottom: '14px' }}>
                        <div style={{ width: '26px', height: '26px', borderRadius: '50%', background: 'var(--teal)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 500, flexShrink: 0, fontFamily: 'Space Grotesk, sans-serif' }}>{s.n}</div>
                        <div>
                          <div style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>{s.title}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>{s.sub}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : device === 'ios-chrome' ? (
                  <div>
                    <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '10px' }}>Open in Safari to install</p>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.55 }}>
                      Chrome on iPhone doesn&apos;t support home screen installation. Copy the URL and paste it in Safari, then use Share → Add to Home Screen.
                    </p>
                  </div>
                ) : device === 'android-chrome' ? (
                  <div>
                    {deferredPrompt ? (
                      <div style={{ textAlign: 'center' }}>
                        <p style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '16px' }}>Install CollabX on your Android device for the best experience.</p>
                        <button onClick={handleInstall} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 28px', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>
                          Install App
                        </button>
                      </div>
                    ) : (
                      <div>
                        <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '16px' }}>Add to Home Screen on Android</p>
                        {[
                          { n: 1, title: 'Tap the menu (⋮)', sub: 'top right of Chrome' },
                          { n: 2, title: 'Tap "Add to Home screen"', sub: 'or "Install app"' },
                          { n: 3, title: 'Tap "Add"', sub: 'CollabX appears on your home screen' },
                        ].map(s => (
                          <div key={s.n} style={{ display: 'flex', gap: '12px', marginBottom: '14px' }}>
                            <div style={{ width: '26px', height: '26px', borderRadius: '50%', background: 'var(--teal)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 500, flexShrink: 0, fontFamily: 'Space Grotesk, sans-serif' }}>{s.n}</div>
                            <div>
                              <div style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>{s.title}</div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>{s.sub}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  /* desktop */
                  <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start' }}>
                    <div style={{ flexShrink: 0, background: '#fff', padding: '10px', borderRadius: '10px' }}>
                      <QRCodeSVG value="https://collabxapp.com/creator/setup" size={100} />
                    </div>
                    <div>
                      <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '6px' }}>Scan to install on your phone</p>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.55 }}>
                        Scan this QR code with your phone&apos;s camera to open CollabX in your mobile browser, then install it to your home screen.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Go Live */}
              <div style={{ textAlign: 'center' }}>
                <h3 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)', marginBottom: '8px' }}>Ready to go live?</h3>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '24px', lineHeight: 1.55 }}>
                  Your profile will go live so fans can discover and book you.
                </p>
                <button onClick={goLive} disabled={saving} style={{
                  width: '100%', padding: '14px', borderRadius: '12px', border: 'none',
                  background: 'var(--teal)', color: '#fff', fontSize: '15px', fontWeight: 500,
                  cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.6 : 1,
                  fontFamily: 'Space Grotesk, sans-serif', marginBottom: '12px',
                }}>
                  {saving ? 'Going live…' : 'Go Live →'}
                </button>
                <button onClick={finishLater} disabled={saving} style={{
                  width: '100%', padding: '13px', borderRadius: '12px',
                  border: '1px solid var(--border)', background: 'transparent',
                  color: 'var(--text-muted)', fontSize: '14px', cursor: 'pointer',
                  fontFamily: 'Space Grotesk, sans-serif',
                }}>
                  Finish later
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Fixed bottom nav (steps 1–5) ─────────────────────────── */}
      {step > 0 && step < 6 && (
        <div style={{
          position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 200,
          background: 'var(--bg)', borderTop: '1px solid var(--border)',
          padding: '12px 20px',
          paddingBottom: 'calc(12px + env(safe-area-inset-bottom))',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
        }}>
          <button onClick={prevStep} style={{
            background: 'none', border: 'none', color: 'var(--text-muted)',
            fontSize: '14px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
            padding: '10px 0',
          }}>
            ← Back
          </button>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
            <button onClick={() => finishLater()} style={{
              background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '11px',
              cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', textDecoration: 'underline', textUnderlineOffset: '3px',
            }}>
              Finish later
            </button>
          </div>
          <button
            onClick={handleNext}
            disabled={!canNext()}
            style={{
              background: 'var(--teal)', color: '#fff', border: 'none',
              borderRadius: '99px', padding: '11px 28px', fontSize: '14px', fontWeight: 500,
              cursor: canNext() ? 'pointer' : 'not-allowed',
              opacity: canNext() ? 1 : 0.45,
              fontFamily: 'Space Grotesk, sans-serif', transition: 'opacity .15s',
              minWidth: '100px',
            }}
          >
            {saving ? 'Saving…' : 'Next →'}
          </button>
        </div>
      )}

      {/* iOS step-by-step sheet (triggered from step 6 on ios-safari) */}
      {iosSheetOpen && (
        <div onClick={() => setIosSheetOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'flex-end' }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', background: 'var(--card)', borderRadius: '20px 20px 0 0', padding: '24px 24px 40px', animation: 'slideUp 0.3s ease' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
              <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)' }}>Add to Home Screen</span>
              <button onClick={() => setIosSheetOpen(false)} style={{ background: 'none', border: 'none', fontSize: '22px', color: 'var(--text-muted)', cursor: 'pointer', padding: 0, lineHeight: 1 }}>×</button>
            </div>
            {[
              { n: 1, title: 'Tap the Share button', sub: 'at the bottom of Safari' },
              { n: 2, title: 'Tap "Add to Home Screen"', sub: 'scroll down in the share menu' },
              { n: 3, title: 'Tap "Add"', sub: 'CollabX appears on your home screen' },
            ].map(s => (
              <div key={s.n} style={{ display: 'flex', gap: '14px', marginBottom: '20px' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'var(--teal)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '14px', fontWeight: 500, flexShrink: 0, fontFamily: 'Space Grotesk, sans-serif' }}>{s.n}</div>
                <div>
                  <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, marginBottom: '4px' }}>{s.title}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>{s.sub}</div>
                </div>
              </div>
            ))}
            <button onClick={() => setIosSheetOpen(false)} style={{ width: '100%', padding: '13px', borderRadius: '12px', border: 'none', background: 'var(--teal)', color: '#fff', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer' }}>
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
