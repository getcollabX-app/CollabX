'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

// ── types ─────────────────────────────────────────────────────────────────────

type SlotStatus = 'idle' | 'uploading' | 'done' | 'error'

// ── constants ─────────────────────────────────────────────────────────────────

const TOTAL_SCREENS = 16

const CATEGORIES = [
  'Solo', 'Couples', 'Duo Shoots', 'Threesomes', 'Group', 'Editorial',
  'Lifestyle', 'Fitness/Gym', 'Swimwear', 'Lingerie', 'Boudoir', 'Nude/Tasteful',
  'Explicit/Adult', 'Fetish', 'BDSM', 'Bondage', 'Dominance', 'Submission',
  'Roleplay', 'Cosplay', 'POV Content', 'Girl-on-Girl', 'Guy-on-Guy',
  'Interracial', 'Outdoor/Public', 'Travel', 'Brand Deals', 'Studio Work', 'Custom/Request',
]

// ── helpers ───────────────────────────────────────────────────────────────────

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm']

function validateFile(file: File): string | null {
  if (file.size > 10 * 1024 * 1024) return 'Max 10MB per image'
  if (!ALLOWED_TYPES.includes(file.type)) return 'JPG, PNG, GIF or WebP only'
  return null
}

function validateFileMedia(file: File): string | null {
  const isVideo = ALLOWED_VIDEO_TYPES.includes(file.type)
  if (isVideo && file.size > 500 * 1024 * 1024) return 'Max 500MB per video'
  if (!isVideo && file.size > 10 * 1024 * 1024) return 'Max 10MB per image'
  if (!ALLOWED_TYPES.includes(file.type) && !ALLOWED_VIDEO_TYPES.includes(file.type)) return 'JPG, PNG, GIF, WebP, MP4, MOV or WebM only'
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
    if (attempt < retries) await new Promise(r => setTimeout(r, 1000 * attempt))
    else throw new Error(error?.message ?? 'Upload failed')
  }
  throw new Error('Upload failed after retries')
}

async function uploadWithTimeout(bucket: string, path: string, file: File, timeoutMs = 30000): Promise<string> {
  return Promise.race([
    uploadWithRetry(bucket, path, file),
    new Promise<string>((_, reject) => setTimeout(() => reject(new Error('Upload timed out')), timeoutMs)),
  ])
}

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

// ── styles ────────────────────────────────────────────────────────────────────

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '12px 14px', borderRadius: '10px',
  background: 'var(--card)', border: '1px solid var(--border)',
  fontSize: '15px', outline: 'none', color: 'var(--text)',
  fontFamily: 'Space Grotesk, sans-serif', boxSizing: 'border-box',
  transition: 'border-color .15s',
}

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: '10px', fontWeight: 500,
  color: 'var(--text-muted)', marginBottom: '6px',
  textTransform: 'uppercase', letterSpacing: '0.8px',
  fontFamily: 'Space Grotesk, sans-serif',
}

const headingStyle: React.CSSProperties = {
  fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
  fontSize: '26px', color: 'var(--text)', marginBottom: '10px', lineHeight: 1.25,
}

const subStyle: React.CSSProperties = {
  fontSize: '14px', color: 'var(--text-muted)',
  fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6, marginBottom: '28px',
}

// ── ProgressBar ───────────────────────────────────────────────────────────────

function ProgressBar({ step }: { step: number }) {
  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 600,
      display: 'flex', gap: '3px', padding: '0',
    }}>
      {Array.from({ length: TOTAL_SCREENS }, (_, i) => (
        <div
          key={i}
          style={{
            flex: 1, height: '4px',
            background: (i < step - 1 || step === TOTAL_SCREENS) ? 'var(--teal)' : 'var(--border)',
            transition: 'background 0.4s ease',
          }}
        />
      ))}
    </div>
  )
}

// ── Toggle ────────────────────────────────────────────────────────────────────

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} style={{
      width: '42px', height: '24px', borderRadius: '12px', padding: 0,
      border: 'none', cursor: 'pointer', flexShrink: 0,
      background: on ? 'var(--teal)' : 'var(--border)',
      transition: 'background .2s', position: 'relative',
    }}>
      <div style={{
        width: '18px', height: '18px', borderRadius: '50%', background: '#fff',
        position: 'absolute', top: '3px', transition: 'left .2s',
        left: on ? '21px' : '3px',
      }} />
    </button>
  )
}

// ── InlineCrop ────────────────────────────────────────────────────────────────

function InlineCrop({ file, onConfirm, onCancel }: {
  file: File
  onConfirm: (blob: Blob) => void
  onCancel: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)
  const [objectUrl, setObjectUrl] = useState('')
  const [offsetX, setOffsetX] = useState(0)
  const [offsetY, setOffsetY] = useState(0)
  const [userScale, setUserScale] = useState(1)
  const [fitScale, setFitScale] = useState(1)
  const [ready, setReady] = useState(false)
  const dragStart = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  const pinchStart = useRef<{ dist: number; scale: number } | null>(null)

  const CONTAINER = 160
  const OUTPUT = 400

  useEffect(() => {
    const url = URL.createObjectURL(file)
    setObjectUrl(url)
    const img = new Image()
    img.onload = () => {
      imgRef.current = img
      const fs = Math.max(CONTAINER / img.naturalWidth, CONTAINER / img.naturalHeight)
      setFitScale(fs)
      setUserScale(1)
      setOffsetX(0)
      setOffsetY(0)
      setReady(true)
    }
    img.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])

  const clampOffset = useCallback((ox: number, oy: number, us: number, fs: number) => {
    if (!imgRef.current) return { ox, oy }
    const total = fs * us
    const hw = (imgRef.current.naturalWidth * total - CONTAINER) / 2
    const hh = (imgRef.current.naturalHeight * total - CONTAINER) / 2
    return {
      ox: Math.max(-hw, Math.min(hw, ox)),
      oy: Math.max(-hh, Math.min(hh, oy)),
    }
  }, [])

  const onPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragStart.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragStart.current) return
    const dx = e.clientX - dragStart.current.x
    const dy = e.clientY - dragStart.current.y
    const { ox, oy } = clampOffset(dragStart.current.ox + dx, dragStart.current.oy + dy, userScale, fitScale)
    setOffsetX(ox)
    setOffsetY(oy)
  }
  const onPointerUp = () => { dragStart.current = null }

  const getTouchDist = (e: React.TouchEvent) => {
    const [a, b] = [e.touches[0], e.touches[1]]
    return Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY)
  }
  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinchStart.current = { dist: getTouchDist(e), scale: userScale }
    }
  }
  const onTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStart.current) {
      e.preventDefault()
      const newScale = Math.max(0.5, Math.min(4, pinchStart.current.scale * (getTouchDist(e) / pinchStart.current.dist)))
      const { ox, oy } = clampOffset(offsetX, offsetY, newScale, fitScale)
      setUserScale(newScale)
      setOffsetX(ox)
      setOffsetY(oy)
    }
  }

  const handleConfirm = () => {
    const img = imgRef.current
    if (!img || !canvasRef.current) return
    const canvas = canvasRef.current
    canvas.width = OUTPUT
    canvas.height = OUTPUT
    const ctx = canvas.getContext('2d')!
    ctx.beginPath()
    ctx.arc(OUTPUT / 2, OUTPUT / 2, OUTPUT / 2, 0, Math.PI * 2)
    ctx.clip()
    const total = fitScale * userScale
    const ratio = OUTPUT / CONTAINER
    const cx = (CONTAINER / 2 + offsetX) * ratio
    const cy = (CONTAINER / 2 + offsetY) * ratio
    const dw = img.naturalWidth * total * ratio
    const dh = img.naturalHeight * total * ratio
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh)
    canvas.toBlob(b => { if (b) onConfirm(b) }, 'image/jpeg', 0.92)
  }

  if (!ready) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '240px' }}>
      <SpinnerIcon />
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
      <div
        style={{
          width: `${CONTAINER}px`, height: `${CONTAINER}px`,
          borderRadius: '50%', overflow: 'hidden',
          border: '2px solid var(--teal)', cursor: 'grab', flexShrink: 0,
          position: 'relative', touchAction: 'none',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
      >
        {objectUrl && (
          <img
            src={objectUrl}
            alt=""
            draggable={false}
            style={{
              position: 'absolute',
              width: `${(imgRef.current?.naturalWidth ?? 0) * fitScale * userScale}px`,
              height: `${(imgRef.current?.naturalHeight ?? 0) * fitScale * userScale}px`,
              left: `${CONTAINER / 2 - (imgRef.current?.naturalWidth ?? 0) * fitScale * userScale / 2 + offsetX}px`,
              top: `${CONTAINER / 2 - (imgRef.current?.naturalHeight ?? 0) * fitScale * userScale / 2 + offsetY}px`,
              userSelect: 'none', pointerEvents: 'none',
            }}
          />
        )}
      </div>
      <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textAlign: 'center' }}>
        Drag to reposition · Pinch to zoom
      </p>
      <canvas ref={canvasRef} style={{ display: 'none' }} />
      <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
        <button type="button" onClick={onCancel} style={{
          flex: 1, padding: '12px', borderRadius: '10px', border: '1px solid var(--border)',
          background: 'transparent', color: 'var(--text-muted)', fontSize: '14px',
          cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
        }}>Cancel</button>
        <button type="button" onClick={handleConfirm} style={{
          flex: 2, padding: '12px', borderRadius: '10px', border: 'none',
          background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500,
          cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
        }}>Use this photo</button>
      </div>
    </div>
  )
}

// ── SpinnerIcon ───────────────────────────────────────────────────────────────

function SpinnerIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" fill="none" style={{ animation: 'spin 1s linear infinite' }}>
      <circle cx="11" cy="11" r="9" stroke="var(--border)" strokeWidth="2" />
      <path d="M11 2a9 9 0 0 1 9 9" stroke="var(--teal)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

// ── AgeConfirmModal ───────────────────────────────────────────────────────────

function AgeConfirmModal({ age, onConfirm, onCancel }: { age: number; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 800, background: 'rgba(0,0,0,0.6)',
      backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '20px',
    }}>
      <div style={{
        background: 'var(--card)', borderRadius: '16px', padding: '28px 24px',
        width: '100%', maxWidth: '340px', border: '1px solid var(--border)',
      }}>
        <h3 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '10px' }}>
          You&apos;re {age}
        </h3>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6, marginBottom: '24px' }}>
          Make sure this is correct — you can&apos;t change your birthday later.
        </p>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button onClick={onCancel} style={{
            flex: 1, padding: '12px', borderRadius: '10px', border: '1px solid var(--border)',
            background: 'transparent', color: 'var(--text-muted)', fontSize: '14px',
            cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
          }}>Cancel</button>
          <button onClick={onConfirm} style={{
            flex: 2, padding: '12px', borderRadius: '10px', border: 'none',
            background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500,
            cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
          }}>Confirm</button>
        </div>
      </div>
    </div>
  )
}

// ── main component ────────────────────────────────────────────────────────────

export default function SetupPage() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()

  const [initializing, setInitializing] = useState(true)
  const [step, setStep] = useState(1)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // Screen 2 — photo
  const [avatarUrl, setAvatarUrl] = useState('')
  const [cropFile, setCropFile] = useState<File | null>(null)
  const [photoStatus, setPhotoStatus] = useState<SlotStatus>('idle')
  const photoInputRef = useRef<HTMLInputElement>(null)

  // Screen 3 — name
  const [displayName, setDisplayName] = useState('')
  const nameInputRef = useRef<HTMLInputElement>(null)

  // Screen 4 — birthday
  const [dobMonth, setDobMonth] = useState('')
  const [dobDay, setDobDay] = useState('')
  const [dobYear, setDobYear] = useState('')
  const [dobConfirmed, setDobConfirmed] = useState(false)
  const [showAgeModal, setShowAgeModal] = useState(false)
  const [calculatedAge, setCalculatedAge] = useState(0)
  const [cardShowAge, setCardShowAge] = useState(true)

  // Screen 5 — phone
  const [phone, setPhone] = useState('')

  // Screen 6 — bio
  const [bio, setBio] = useState('')
  const [cardShowBio, setCardShowBio] = useState(true)

  // Screen 7 — location
  const [city, setCity] = useState('')
  const [stateRegion, setStateRegion] = useState('')

  // Screen 8 — categories
  const [categories, setCategories] = useState<string[]>([])

  // ── init ────────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (authLoading) return
    if (!user) { router.push('/signin'); return }
    loadAndResume()
  }, [user, authLoading])

  useEffect(() => {
    if (step === 3 && nameInputRef.current) {
      setTimeout(() => nameInputRef.current?.focus(), 80)
    }
  }, [step])

  const loadAndResume = async () => {
    if (!user) return
    try {
      const [{ data: pd }, { data: ld }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).single(),
        supabase.from('creator_listings').select('*').eq('profile_id', user.id).maybeSingle(),
      ])

      // If already setup-complete, go to discover
      if (ld?.setup_complete) { router.push('/discover'); return }

      // Pre-fill state
      if (pd) {
        if (pd.avatar_url) setAvatarUrl(pd.avatar_url)
        if (pd.display_name) setDisplayName(pd.display_name)
        if ((pd as any).date_of_birth) {
          const [y, m, d] = ((pd as any).date_of_birth as string).split('-')
          setDobYear(y); setDobMonth(m); setDobDay(d); setDobConfirmed(true)
        }
        if ((pd as any).card_show_age != null) setCardShowAge((pd as any).card_show_age)
        if ((pd as any).phone) setPhone((pd as any).phone)
        if (pd.bio) setBio(pd.bio)
        if ((pd as any).card_show_bio != null) setCardShowBio((pd as any).card_show_bio)
        if (pd.city) setCity(pd.city)
        if ((pd as any).state) setStateRegion((pd as any).state)
      }
      if (ld && Array.isArray(ld.categories) && ld.categories.length) {
        setCategories(ld.categories as string[])
      }

      // Resume waterfall
      let startStep = 1
      if (pd?.avatar_url) startStep = 3
      if (pd?.display_name) startStep = 4
      if ((pd as any)?.date_of_birth) startStep = 5
      if ((pd as any)?.phone) startStep = 6
      if (pd?.bio && (pd.bio as string).length > 0) startStep = 7
      if (pd?.city) startStep = 8
      if (ld && Array.isArray(ld.categories) && ld.categories.length > 0) startStep = 9

      // Use saved step if further along
      const savedStep = (pd as any)?.setup_step
      if (savedStep && savedStep > startStep) startStep = savedStep
      if (startStep > TOTAL_SCREENS) startStep = TOTAL_SCREENS

      setStep(startStep)
    } catch {
      // first visit — stay at step 1
    }
    setInitializing(false)
  }

  // ── save helpers ────────────────────────────────────────────────────────────

  const advanceTo = async (nextStep: number, saveOp?: () => Promise<string | null>) => {
    setSaving(true)
    setError('')
    if (saveOp) {
      const err = await saveOp()
      if (err) { setError(err); setSaving(false); return }
    }
    // Always save setup_step
    await supabase.from('profiles').update({ setup_step: nextStep } as any).eq('id', user!.id)
    setStep(nextStep)
    setSaving(false)
    window.scrollTo(0, 0)
  }

  const savePhoto = async (): Promise<string | null> => {
    // avatarUrl already set by the crop+upload flow; just return null
    return null
  }

  const saveName = async (): Promise<string | null> => {
    const { error: e } = await supabase.from('profiles').update({ display_name: displayName.trim() }).eq('id', user!.id)
    return e?.message ?? null
  }

  const saveDob = async (): Promise<string | null> => {
    const dobStr = `${dobYear}-${dobMonth.padStart(2, '0')}-${dobDay.padStart(2, '0')}`
    const { error: e } = await supabase.from('profiles').update({
      date_of_birth: dobStr,
      card_show_age: cardShowAge,
    } as any).eq('id', user!.id)
    return e?.message ?? null
  }

  const savePhone = async (): Promise<string | null> => {
    const { error: e } = await supabase.from('profiles').update({ phone: phone.trim() || null } as any).eq('id', user!.id)
    return e?.message ?? null
  }

  const saveBio = async (): Promise<string | null> => {
    const cleaned = sanitizeBio(bio)
    setBio(cleaned)
    const { error: e } = await supabase.from('profiles').update({ bio: cleaned, card_show_bio: cardShowBio } as any).eq('id', user!.id)
    return e?.message ?? null
  }

  const saveLocation = async (): Promise<string | null> => {
    const loc = [city.trim(), stateRegion.trim()].filter(Boolean).join(', ')
    const { error: e } = await supabase.from('profiles').update({
      city: city.trim() || null,
      location: loc || null,
    } as any).eq('id', user!.id)
    return e?.message ?? null
  }

  const saveCategories = async (): Promise<string | null> => {
    const { error: e } = await supabase.from('creator_listings').upsert({
      profile_id: user!.id,
      categories,
      visible: false,
      setup_complete: false,
    }, { onConflict: 'profile_id' })
    return e?.message ?? null
  }

  // ── birthday logic ──────────────────────────────────────────────────────────

  const computeAge = (y: string, m: string, d: string): number | null => {
    const yr = parseInt(y, 10), mo = parseInt(m, 10) - 1, dy = parseInt(d, 10)
    if (isNaN(yr) || isNaN(mo) || isNaN(dy)) return null
    if (mo < 0 || mo > 11 || dy < 1 || dy > 31 || yr < 1900) return null
    const dob = new Date(yr, mo, dy)
    if (isNaN(dob.getTime())) return null
    const today = new Date()
    let age = today.getFullYear() - yr
    if (today.getMonth() < mo || (today.getMonth() === mo && today.getDate() < dy)) age--
    return age
  }

  const handleDobNext = () => {
    const age = computeAge(dobYear, dobMonth, dobDay)
    if (age === null) { setError('Please enter a valid date.'); return }
    if (age < 18) { setError('You must be 18 or older to use CollabX.'); return }
    setError('')
    setCalculatedAge(age)
    setShowAgeModal(true)
  }

  const confirmDob = () => {
    setShowAgeModal(false)
    setDobConfirmed(true)
    advanceTo(5, saveDob)
  }

  const dobValid = () => {
    const age = computeAge(dobYear, dobMonth, dobDay)
    return age !== null && age >= 18
  }

  // ── photo upload (after crop) ───────────────────────────────────────────────

  const uploadCroppedBlob = async (blob: Blob) => {
    if (!user) return
    setCropFile(null)
    setPhotoStatus('uploading')
    try {
      const path = `${user.id}/avatar_${Date.now()}.jpg`
      const file = new File([blob], 'avatar.jpg', { type: 'image/jpeg' })
      const url = await uploadWithTimeout('avatars', path, file, 60000)
      await supabase.from('profiles').update({ avatar_url: url }).eq('id', user.id)
      setAvatarUrl(url)
      setPhotoStatus('done')
    } catch (e: any) {
      setPhotoStatus('error')
      setError(e.message ?? 'Upload failed')
    }
  }

  const handlePhotoFile = (file: File) => {
    const err = validateFile(file)
    if (err) { setError(err); return }
    setError('')
    setCropFile(file)
  }

  // ── back ────────────────────────────────────────────────────────────────────

  const goBack = () => {
    setError('')
    setStep(s => Math.max(1, s - 1))
    window.scrollTo(0, 0)
  }

  // ── render guard ────────────────────────────────────────────────────────────

  if (authLoading || initializing) return <AuthLoadingScreen />

  const showBack = step > 1
  const wordCount = countWords(bio)
  const wordsLeft = 150 - wordCount

  return (
    <>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes foxGlow { 0%,100%{opacity:1;} 50%{opacity:0.85;} }
        @keyframes foxSweep { 0%{left:-60%;} 100%{left:110%;} }
      `}</style>

      {/* Full-screen wizard container — breaks out of main-content constraint */}
      <div style={{
        position: 'fixed', inset: 0, zIndex: 500,
        background: 'var(--bg)', overflowY: 'auto', overflowX: 'hidden',
      }}>
        {/* Progress bar */}
        {step > 1 && <ProgressBar step={step} />}

        {/* Top chrome: back + skip */}
        {step > 1 && (
          <div style={{
            position: 'fixed', top: '4px', left: 0, right: 0, zIndex: 610,
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '10px 16px',
            pointerEvents: 'none',
          }}>
            {showBack ? (
              <button
                onClick={goBack}
                style={{
                  background: 'none', border: 'none', cursor: 'pointer', padding: '8px',
                  color: 'var(--text-muted)', fontSize: '20px', lineHeight: 1,
                  pointerEvents: 'all',
                }}
                aria-label="Back"
              >
                ‹
              </button>
            ) : <div />}
            {/* Skip slot — individual screens inject via portal or we handle inline */}
            <div id="skip-slot" style={{ pointerEvents: 'all' }} />
          </div>
        )}

        {/* Page content */}
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          minHeight: '100%', padding: step > 1 ? '70px 0 100px' : '0',
        }}>
          <div style={{ width: '100%', maxWidth: '480px', padding: '0 22px' }}>

            {/* Error banner */}
            {error && (
              <div style={{
                background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)',
                borderRadius: '10px', padding: '10px 14px', marginBottom: '20px',
                fontSize: '13px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif',
              }}>
                {error}
              </div>
            )}

            {/* ── Screen 1: Welcome ───────────────────────────────────────── */}
            {step === 1 && (
              <div style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                justifyContent: 'center', textAlign: 'center',
                minHeight: '100dvh', padding: '40px 0',
              }}>
                <div style={{
                  width: '80px', height: '80px', borderRadius: '20px', overflow: 'hidden',
                  background: '#040404', marginBottom: '32px',
                  boxShadow: '0 0 40px rgba(168,85,247,0.2)',
                }}>
                  <img
                    src="/fox-logo.png" alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'cover', animation: 'foxGlow 3s ease-in-out infinite' }}
                  />
                </div>
                <h1 style={{
                  fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
                  fontSize: '30px', color: 'var(--text)', marginBottom: '14px', lineHeight: 1.25,
                }}>
                  Let&apos;s build your profile
                </h1>
                <p style={{
                  fontSize: '15px', color: 'var(--text-muted)',
                  fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.65,
                  maxWidth: '300px', marginBottom: '44px',
                }}>
                  CollabX connects you with bookers, studios and fans. This takes about 5 minutes.
                </p>
                <button
                  onClick={() => { setError(''); setStep(2); window.scrollTo(0, 0) }}
                  style={{
                    background: 'var(--teal)', color: '#fff', border: 'none',
                    borderRadius: '99px', padding: '15px 48px', fontSize: '16px', fontWeight: 500,
                    cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
                    width: '100%', maxWidth: '280px',
                  }}
                >
                  Get Started →
                </button>
              </div>
            )}

            {/* ── Screen 2: Profile Photo ─────────────────────────────────── */}
            {step === 2 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '28px' }}>
                  <div>
                    <h2 style={headingStyle}>Add your best photo</h2>
                    <p style={{ ...subStyle, marginBottom: 0 }}>Your profile photo is the first thing bookers see.</p>
                  </div>
                  <button
                    onClick={() => advanceTo(3)}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '12px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', flexShrink: 0, marginLeft: '12px' }}
                  >
                    Skip
                  </button>
                </div>

                {cropFile ? (
                  <InlineCrop
                    file={cropFile}
                    onConfirm={uploadCroppedBlob}
                    onCancel={() => setCropFile(null)}
                  />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
                    <div
                      onClick={() => photoStatus !== 'uploading' && photoInputRef.current?.click()}
                      style={{
                        width: '160px', height: '160px', borderRadius: '50%',
                        border: `2px ${avatarUrl ? 'solid' : 'dashed'} ${photoStatus === 'error' ? 'var(--red)' : 'var(--teal)'}`,
                        overflow: 'hidden', cursor: photoStatus === 'uploading' ? 'wait' : 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        background: 'var(--card)', position: 'relative', flexShrink: 0,
                      }}
                    >
                      {avatarUrl && photoStatus !== 'uploading' ? (
                        <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : photoStatus === 'uploading' ? (
                        <SpinnerIcon size={28} />
                      ) : photoStatus === 'done' ? (
                        <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
                          <circle cx="16" cy="16" r="15" stroke="var(--teal)" strokeWidth="1.5" />
                          <path d="M10 16l4 4 8-8" stroke="var(--teal)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      ) : (
                        <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
                          <path d="M14 6v16M6 14h16" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
                        </svg>
                      )}
                      {avatarUrl && photoStatus === 'done' && (
                        <div style={{
                          position: 'absolute', bottom: 0, left: 0, right: 0,
                          background: 'rgba(0,0,0,0.5)', padding: '6px 0',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          <span style={{ fontSize: '11px', color: '#fff', fontFamily: 'Space Grotesk, sans-serif' }}>Tap to change</span>
                        </div>
                      )}
                    </div>
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={e => { if (e.target.files?.[0]) handlePhotoFile(e.target.files[0]); e.target.value = '' }}
                    />
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textAlign: 'center' }}>
                      JPG, PNG or WebP · Max 10MB
                    </p>
                  </div>
                )}

                {!cropFile && (
                  <button
                    onClick={() => advanceTo(3, savePhoto)}
                    disabled={saving || photoStatus === 'uploading'}
                    style={{
                      width: '100%', padding: '15px', borderRadius: '12px',
                      border: avatarUrl ? 'none' : '1px solid var(--border)',
                      background: avatarUrl ? 'var(--teal)' : 'var(--card)',
                      color: avatarUrl ? '#fff' : 'var(--text-muted)',
                      fontSize: '15px', fontWeight: 500, cursor: saving || photoStatus === 'uploading' ? 'not-allowed' : 'pointer',
                      fontFamily: 'Space Grotesk, sans-serif', marginTop: '28px',
                      opacity: saving || photoStatus === 'uploading' ? 0.6 : 1,
                    }}
                  >
                    {saving ? 'Saving…' : avatarUrl ? 'Next →' : 'Skip for now →'}
                  </button>
                )}
              </div>
            )}

            {/* ── Screen 3: Your Name ─────────────────────────────────────── */}
            {step === 3 && (
              <div>
                <h2 style={headingStyle}>What should bookers call you?</h2>
                <p style={subStyle}>This is your public display name on CollabX.</p>
                <input
                  ref={nameInputRef}
                  type="text"
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && displayName.trim().length >= 2) advanceTo(4, saveName) }}
                  placeholder="Your name or alias"
                  style={{ ...inputStyle, fontSize: '18px', padding: '14px 16px' }}
                  autoComplete="off"
                />
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '8px' }}>
                  This is how you appear on your profile card and in search.
                </p>
                <button
                  onClick={() => advanceTo(4, saveName)}
                  disabled={displayName.trim().length < 2 || saving}
                  style={{
                    width: '100%', padding: '15px', borderRadius: '12px', border: 'none',
                    background: 'var(--teal)', color: '#fff', fontSize: '15px', fontWeight: 500,
                    cursor: displayName.trim().length < 2 || saving ? 'not-allowed' : 'pointer',
                    fontFamily: 'Space Grotesk, sans-serif', marginTop: '28px',
                    opacity: displayName.trim().length < 2 || saving ? 0.45 : 1,
                    transition: 'opacity .15s',
                  }}
                >
                  {saving ? 'Saving…' : 'Next →'}
                </button>
              </div>
            )}

            {/* ── Screen 4: Birthday ──────────────────────────────────────── */}
            {step === 4 && (
              <div>
                <h2 style={headingStyle}>When&apos;s your birthday?</h2>
                <p style={subStyle}>You must be 18+ to create a profile. This isn&apos;t shown publicly unless you choose.</p>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.4fr', gap: '10px', marginBottom: '20px' }}>
                  <div>
                    <label style={labelStyle}>Month</label>
                    <input
                      type="number" inputMode="numeric" value={dobMonth}
                      onChange={e => { setDobMonth(e.target.value); setDobConfirmed(false); setError('') }}
                      placeholder="MM" min="1" max="12"
                      style={{ ...inputStyle, textAlign: 'center' }}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Day</label>
                    <input
                      type="number" inputMode="numeric" value={dobDay}
                      onChange={e => { setDobDay(e.target.value); setDobConfirmed(false); setError('') }}
                      placeholder="DD" min="1" max="31"
                      style={{ ...inputStyle, textAlign: 'center' }}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Year</label>
                    <input
                      type="number" inputMode="numeric" value={dobYear}
                      onChange={e => { setDobYear(e.target.value); setDobConfirmed(false); setError('') }}
                      placeholder="YYYY" min="1900" max={new Date().getFullYear()}
                      style={{ ...inputStyle, textAlign: 'center' }}
                    />
                  </div>
                </div>

                <div style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '14px 16px', background: 'var(--card)',
                  border: '1px solid var(--border)', borderRadius: '12px', marginBottom: '28px',
                }}>
                  <div>
                    <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Show my age on my profile</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>Visible on your profile card</div>
                  </div>
                  <Toggle on={cardShowAge} onToggle={() => setCardShowAge(p => !p)} />
                </div>

                <button
                  onClick={handleDobNext}
                  disabled={!dobValid() || saving}
                  style={{
                    width: '100%', padding: '15px', borderRadius: '12px', border: 'none',
                    background: 'var(--teal)', color: '#fff', fontSize: '15px', fontWeight: 500,
                    cursor: !dobValid() || saving ? 'not-allowed' : 'pointer',
                    fontFamily: 'Space Grotesk, sans-serif',
                    opacity: !dobValid() || saving ? 0.45 : 1, transition: 'opacity .15s',
                  }}
                >
                  {saving ? 'Saving…' : 'Next →'}
                </button>

                {showAgeModal && (
                  <AgeConfirmModal
                    age={calculatedAge}
                    onConfirm={confirmDob}
                    onCancel={() => setShowAgeModal(false)}
                  />
                )}
              </div>
            )}

            {/* ── Screen 5: Phone ─────────────────────────────────────────── */}
            {step === 5 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '28px' }}>
                  <div>
                    <h2 style={{ ...headingStyle, marginBottom: '0' }}>What&apos;s your number?</h2>
                  </div>
                  <button
                    onClick={() => advanceTo(6)}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '12px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', flexShrink: 0, marginLeft: '12px', paddingTop: '6px' }}
                  >
                    Skip
                  </button>
                </div>
                <input
                  type="tel"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') advanceTo(6, savePhone) }}
                  placeholder="+1 (310) 555-0100"
                  style={{ ...inputStyle, fontSize: '18px', padding: '14px 16px' }}
                  autoFocus
                />
                <button
                  onClick={() => advanceTo(6, savePhone)}
                  disabled={saving}
                  style={{
                    width: '100%', padding: '15px', borderRadius: '12px', border: 'none',
                    background: 'var(--teal)', color: '#fff', fontSize: '15px', fontWeight: 500,
                    cursor: saving ? 'not-allowed' : 'pointer',
                    fontFamily: 'Space Grotesk, sans-serif', marginTop: '28px',
                    opacity: saving ? 0.6 : 1,
                  }}
                >
                  {saving ? 'Saving…' : 'Next →'}
                </button>
              </div>
            )}

            {/* ── Screen 6: Bio ───────────────────────────────────────────── */}
            {step === 6 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <h2 style={{ ...headingStyle, marginBottom: 0 }}>Describe yourself</h2>
                  <button
                    onClick={() => advanceTo(7)}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '12px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', flexShrink: 0, marginLeft: '12px', paddingTop: '6px' }}
                  >
                    Skip
                  </button>
                </div>
                <p style={{ ...subStyle }}>Tell bookers about your style, what you offer, and what makes you unique.</p>
                <textarea
                  value={bio}
                  onChange={e => {
                    const val = e.target.value
                    if (countWords(val) <= 150) setBio(val)
                  }}
                  onBlur={e => setBio(sanitizeBio(e.target.value))}
                  placeholder="I'm a model based in LA specializing in editorial and lifestyle shoots…"
                  rows={6}
                  style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', marginBottom: '20px' }}>
                  <p style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                    Handles and links are removed automatically
                  </p>
                  <p style={{ fontSize: '10px', color: wordsLeft < 20 ? 'var(--red)' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                    {wordsLeft} words left
                  </p>
                </div>

                <div style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '14px 16px', background: 'var(--card)',
                  border: '1px solid var(--border)', borderRadius: '12px', marginBottom: '28px',
                }}>
                  <div>
                    <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Show bio preview on my profile</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>Visible on your profile card</div>
                  </div>
                  <Toggle on={cardShowBio} onToggle={() => setCardShowBio(p => !p)} />
                </div>

                <button
                  onClick={() => advanceTo(7, saveBio)}
                  disabled={saving}
                  style={{
                    width: '100%', padding: '15px', borderRadius: '12px', border: 'none',
                    background: 'var(--teal)', color: '#fff', fontSize: '15px', fontWeight: 500,
                    cursor: saving ? 'not-allowed' : 'pointer',
                    fontFamily: 'Space Grotesk, sans-serif',
                    opacity: saving ? 0.6 : 1,
                  }}
                >
                  {saving ? 'Saving…' : 'Next →'}
                </button>
              </div>
            )}

            {/* ── Screen 7: Location ──────────────────────────────────────── */}
            {step === 7 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <h2 style={{ ...headingStyle, marginBottom: 0 }}>Where are you based?</h2>
                  <button
                    onClick={() => advanceTo(8)}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '12px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', flexShrink: 0, marginLeft: '12px', paddingTop: '6px' }}
                  >
                    Skip
                  </button>
                </div>
                <p style={{ ...subStyle }}>Helps bookers and studios find you locally.</p>
                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '12px', marginBottom: '28px' }}>
                  <div>
                    <label style={labelStyle}>City</label>
                    <input
                      type="text" value={city}
                      onChange={e => setCity(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') advanceTo(8, saveLocation) }}
                      placeholder="Los Angeles"
                      style={inputStyle}
                      autoFocus
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>State / Region</label>
                    <input
                      type="text" value={stateRegion}
                      onChange={e => setStateRegion(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') advanceTo(8, saveLocation) }}
                      placeholder="CA"
                      style={inputStyle}
                    />
                  </div>
                </div>
                <button
                  onClick={() => advanceTo(8, saveLocation)}
                  disabled={saving}
                  style={{
                    width: '100%', padding: '15px', borderRadius: '12px', border: 'none',
                    background: 'var(--teal)', color: '#fff', fontSize: '15px', fontWeight: 500,
                    cursor: saving ? 'not-allowed' : 'pointer',
                    fontFamily: 'Space Grotesk, sans-serif',
                    opacity: saving ? 0.6 : 1,
                  }}
                >
                  {saving ? 'Saving…' : 'Next →'}
                </button>
              </div>
            )}

            {/* ── Screen 8: Categories ────────────────────────────────────── */}
            {step === 8 && (
              <div>
                <h2 style={headingStyle}>What are you open to?</h2>
                <p style={subStyle}>Select everything that applies. You can change this later.</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '32px' }}>
                  {CATEGORIES.map(cat => {
                    const active = categories.includes(cat)
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategories(p => p.includes(cat) ? p.filter(c => c !== cat) : [...p, cat])}
                        style={{
                          padding: '8px 16px', borderRadius: '99px', fontSize: '13px',
                          cursor: 'pointer', transition: 'all .15s',
                          border: `1px solid ${active ? 'var(--teal)' : 'var(--border)'}`,
                          background: active ? 'rgba(192,132,252,0.12)' : 'transparent',
                          color: active ? 'var(--teal)' : 'var(--text-muted)',
                          fontFamily: 'Space Grotesk, sans-serif',
                        }}
                      >
                        {cat}
                      </button>
                    )
                  })}
                </div>
                <button
                  onClick={() => advanceTo(9, saveCategories)}
                  disabled={categories.length === 0 || saving}
                  style={{
                    width: '100%', padding: '15px', borderRadius: '12px', border: 'none',
                    background: 'var(--teal)', color: '#fff', fontSize: '15px', fontWeight: 500,
                    cursor: categories.length === 0 || saving ? 'not-allowed' : 'pointer',
                    fontFamily: 'Space Grotesk, sans-serif',
                    opacity: categories.length === 0 || saving ? 0.45 : 1, transition: 'opacity .15s',
                  }}
                >
                  {saving ? 'Saving…' : `Next → ${categories.length > 0 ? `(${categories.length} selected)` : ''}`}
                </button>
              </div>
            )}

            {/* ── Screens 9-16: placeholder ───────────────────────────────── */}
            {step >= 9 && step <= 16 && (
              <div style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                justifyContent: 'center', minHeight: '60vh', textAlign: 'center', gap: '12px',
              }}>
                <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)' }}>
                  Screen {step}
                </p>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                  Coming soon
                </p>
                {step < 16 && (
                  <button
                    onClick={() => setStep(s => s + 1)}
                    style={{
                      marginTop: '20px', padding: '12px 28px', borderRadius: '99px', border: 'none',
                      background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500,
                      cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
                    }}
                  >
                    Next →
                  </button>
                )}
              </div>
            )}

          </div>
        </div>
      </div>
    </>
  )
}
