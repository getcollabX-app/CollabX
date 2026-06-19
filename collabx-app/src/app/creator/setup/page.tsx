'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

// ── types ─────────────────────────────────────────────────────────────────────

type SlotStatus = 'idle' | 'uploading' | 'done' | 'error'
type BookingAudience = 'all' | 'studios' | 'fans' | 'creators' | 'none' | ''

// ── constants ─────────────────────────────────────────────────────────────────

const TOTAL_SCREENS = 16

const CATEGORIES = [
  'Solo', 'Couples', 'Duo Shoots', 'Threesomes', 'Group', 'Editorial',
  'Lifestyle', 'Fitness/Gym', 'Swimwear', 'Lingerie', 'Boudoir', 'Nude/Tasteful',
  'Explicit/Adult', 'Fetish', 'BDSM', 'Bondage', 'Dominance', 'Submission',
  'Roleplay', 'Cosplay', 'POV Content', 'Girl-on-Girl', 'Guy-on-Guy',
  'Interracial', 'Outdoor/Public', 'Travel', 'Brand Deals', 'Studio Work', 'Custom/Request',
]

const BOOKING_OPTIONS: { value: BookingAudience; label: string; sub: string }[] = [
  { value: 'all',     label: 'Everyone',             sub: 'Fans, creators and studios' },
  { value: 'studios', label: 'Professional Studios',  sub: 'Studio accounts only' },
  { value: 'fans',    label: 'Fans',                  sub: 'Individual fans only' },
  { value: 'creators',label: 'Other Creators',        sub: 'Creator-to-creator only' },
  { value: 'none',    label: 'No Bookings',           sub: 'Not accepting bookings right now' },
]

const RATE_TYPES = ['/hour', '/day', '/session']

const ADDITIONAL_PLATFORMS = [
  'Fansly', 'Chaturbate', 'ManyVids', 'AVN Stars', 'FanCentro',
  'Clips4Sale', 'NaughtyAmerica', 'Pornhub (Model)', 'Adult Work', 'CamSoda', 'Other',
]

const CONFETTI_ITEMS = Array.from({ length: 24 }, (_, i) => ({
  id: i,
  left: `${(i * 17 + 7) % 100}%`,
  delay: `${((i * 83) % 200) / 100}s`,
  duration: `${1.5 + ((i * 37) % 15) / 10}s`,
  size: `${4 + (i % 3) * 2}px`,
  color: ['#C084FC', '#9B5CF6', '#ffffff', '#6B21A8'][i % 4],
  drift: `${((i * 29) % 60) - 30}px`,
}))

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

async function logUploadAttempt(userId: string, file: File) {
  try {
    await supabase.from('upload_attempts').insert({
      user_id: userId,
      file_size_bytes: file.size,
      file_name: file.name,
    } as any)
  } catch { /* non-critical */ }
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

const primaryBtn = (disabled: boolean): React.CSSProperties => ({
  width: '100%', padding: '15px', borderRadius: '12px', border: 'none',
  background: 'var(--teal)', color: '#fff', fontSize: '15px', fontWeight: 500,
  cursor: disabled ? 'not-allowed' : 'pointer',
  fontFamily: 'Space Grotesk, sans-serif',
  opacity: disabled ? 0.45 : 1, transition: 'opacity .15s',
})

const skipBtnStyle: React.CSSProperties = {
  background: 'none', border: 'none', color: 'var(--text-muted)',
  fontSize: '12px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
  flexShrink: 0, marginLeft: '12px', paddingTop: '6px',
}

// ── ProgressBar ───────────────────────────────────────────────────────────────

function ProgressBar({ step }: { step: number }) {
  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 600, display: 'flex', gap: '3px' }}>
      {Array.from({ length: TOTAL_SCREENS }, (_, i) => (
        <div key={i} style={{
          flex: 1, height: '4px',
          background: (i < step - 1 || step === TOTAL_SCREENS) ? 'var(--teal)' : 'var(--border)',
          transition: 'background 0.4s ease',
        }} />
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

function InlineCrop({ file, onConfirm, onCancel }: { file: File; onConfirm: (blob: Blob) => void; onCancel: () => void }) {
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
      setFitScale(fs); setUserScale(1); setOffsetX(0); setOffsetY(0); setReady(true)
    }
    img.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])

  const clampOffset = useCallback((ox: number, oy: number, us: number, fs: number) => {
    if (!imgRef.current) return { ox, oy }
    const total = fs * us
    const hw = (imgRef.current.naturalWidth * total - CONTAINER) / 2
    const hh = (imgRef.current.naturalHeight * total - CONTAINER) / 2
    return { ox: Math.max(-hw, Math.min(hw, ox)), oy: Math.max(-hh, Math.min(hh, oy)) }
  }, [])

  const onPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragStart.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragStart.current) return
    const { ox, oy } = clampOffset(dragStart.current.ox + e.clientX - dragStart.current.x, dragStart.current.oy + e.clientY - dragStart.current.y, userScale, fitScale)
    setOffsetX(ox); setOffsetY(oy)
  }
  const onPointerUp = () => { dragStart.current = null }
  const getTouchDist = (e: React.TouchEvent) => Math.hypot(e.touches[1].clientX - e.touches[0].clientX, e.touches[1].clientY - e.touches[0].clientY)
  const onTouchStart = (e: React.TouchEvent) => { if (e.touches.length === 2) pinchStart.current = { dist: getTouchDist(e), scale: userScale } }
  const onTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStart.current) {
      e.preventDefault()
      const ns = Math.max(0.5, Math.min(4, pinchStart.current.scale * (getTouchDist(e) / pinchStart.current.dist)))
      const { ox, oy } = clampOffset(offsetX, offsetY, ns, fitScale)
      setUserScale(ns); setOffsetX(ox); setOffsetY(oy)
    }
  }
  const handleConfirm = () => {
    const img = imgRef.current
    if (!img || !canvasRef.current) return
    const canvas = canvasRef.current
    canvas.width = OUTPUT; canvas.height = OUTPUT
    const ctx = canvas.getContext('2d')!
    ctx.beginPath(); ctx.arc(OUTPUT / 2, OUTPUT / 2, OUTPUT / 2, 0, Math.PI * 2); ctx.clip()
    const total = fitScale * userScale, ratio = OUTPUT / CONTAINER
    const cx = (CONTAINER / 2 + offsetX) * ratio, cy = (CONTAINER / 2 + offsetY) * ratio
    const dw = img.naturalWidth * total * ratio, dh = img.naturalHeight * total * ratio
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh)
    canvas.toBlob(b => { if (b) onConfirm(b) }, 'image/jpeg', 0.92)
  }

  if (!ready) return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '240px' }}><SpinnerIcon /></div>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
      <div style={{ width: `${CONTAINER}px`, height: `${CONTAINER}px`, borderRadius: '50%', overflow: 'hidden', border: '2px solid var(--teal)', cursor: 'grab', position: 'relative', touchAction: 'none' }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerLeave={onPointerUp}
        onTouchStart={onTouchStart} onTouchMove={onTouchMove}>
        {objectUrl && <img src={objectUrl} alt="" draggable={false} style={{
          position: 'absolute',
          width: `${(imgRef.current?.naturalWidth ?? 0) * fitScale * userScale}px`,
          height: `${(imgRef.current?.naturalHeight ?? 0) * fitScale * userScale}px`,
          left: `${CONTAINER / 2 - (imgRef.current?.naturalWidth ?? 0) * fitScale * userScale / 2 + offsetX}px`,
          top: `${CONTAINER / 2 - (imgRef.current?.naturalHeight ?? 0) * fitScale * userScale / 2 + offsetY}px`,
          userSelect: 'none', pointerEvents: 'none',
        }} />}
      </div>
      <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textAlign: 'center' }}>Drag to reposition · Pinch to zoom</p>
      <canvas ref={canvasRef} style={{ display: 'none' }} />
      <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
        <button type="button" onClick={onCancel} style={{ flex: 1, padding: '12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '14px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Cancel</button>
        <button type="button" onClick={handleConfirm} style={{ flex: 2, padding: '12px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Use this photo</button>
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
    <div style={{ position: 'fixed', inset: 0, zIndex: 800, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
      <div style={{ background: 'var(--card)', borderRadius: '16px', padding: '28px 24px', width: '100%', maxWidth: '340px', border: '1px solid var(--border)' }}>
        <h3 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '10px' }}>You&apos;re {age}</h3>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6, marginBottom: '24px' }}>Make sure this is correct — you can&apos;t change your birthday later.</p>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button onClick={onCancel} style={{ flex: 1, padding: '12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '14px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Cancel</button>
          <button onClick={onConfirm} style={{ flex: 2, padding: '12px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Confirm</button>
        </div>
      </div>
    </div>
  )
}

// ── MediaSlot — per-slot component for screens 9/11/12 ───────────────────────

function MediaSlot({
  url, status, error, gifWarn, accept, onFile, onRetry, aspect,
}: {
  url: string; status: SlotStatus; error: string; gifWarn?: boolean
  accept: string; onFile: (f: File) => void; onRetry: () => void; aspect?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const isVideo = url && (url.includes('.mp4') || url.includes('.mov') || url.includes('.webm') || url.includes('video'))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
      <div
        onClick={() => status === 'error' ? onRetry() : status !== 'uploading' ? inputRef.current?.click() : undefined}
        style={{
          aspectRatio: aspect ?? '3/4', borderRadius: '10px', overflow: 'hidden',
          background: status === 'error' ? 'rgba(239,68,68,0.06)' : 'var(--bg)',
          border: `1px ${status === 'error' ? 'solid' : (url || status === 'done') ? 'solid' : 'dashed'} ${status === 'error' ? 'var(--red)' : 'var(--border)'}`,
          cursor: status === 'uploading' ? 'wait' : 'pointer',
          position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <input ref={inputRef} type="file" accept={accept} style={{ display: 'none' }}
          onChange={e => { if (e.target.files?.[0]) onFile(e.target.files[0]); e.target.value = '' }} />
        {url && status !== 'uploading' && status !== 'error' && !isVideo && (
          <img src={url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        )}
        {url && status !== 'uploading' && status !== 'error' && isVideo && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--card)' }}>
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none"><circle cx="14" cy="14" r="13" fill="rgba(192,132,252,0.2)" /><path d="M11 9l10 5-10 5V9z" fill="var(--teal)" /></svg>
          </div>
        )}
        {status === 'uploading' && <SpinnerIcon size={22} />}
        {status === 'error' && (
          <div style={{ textAlign: 'center', padding: '8px' }}>
            <div style={{ fontSize: '20px', color: 'var(--red)', marginBottom: '4px' }}>↺</div>
            <div style={{ fontSize: '10px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.3 }}>Tap to retry</div>
          </div>
        )}
        {!url && status === 'idle' && (
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <path d="M9 3v12M3 9h12" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
          </svg>
        )}
      </div>
      {error && <span style={{ fontSize: '10px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif' }}>{error}</span>}
      {gifWarn && !error && <span style={{ fontSize: '10px', color: '#f59e0b', fontFamily: 'Space Grotesk, sans-serif' }}>Keep GIFs under 2s</span>}
    </div>
  )
}

// ── VideoPreviewPanel ─────────────────────────────────────────────────────────

function VideoPreviewPanel({ objUrl, onUse, onCancel }: { objUrl: string; onUse: () => void; onCancel: () => void }) {
  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', overflow: 'hidden', marginBottom: '20px' }}>
      <video src={objUrl} controls autoPlay muted playsInline style={{ width: '100%', maxHeight: '320px', display: 'block', background: '#000' }} />
      <div style={{ display: 'flex', gap: '10px', padding: '14px' }}>
        <button onClick={onCancel} style={{ flex: 1, padding: '11px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '14px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Choose different</button>
        <button onClick={onUse} style={{ flex: 2, padding: '11px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Use this video</button>
      </div>
    </div>
  )
}

// ── RateEntry helpers ─────────────────────────────────────────────────────────

type RateEntry = { type: string; amount: string }

function RateEntryRow({ entry, usedTypes, onChange, onRemove }: {
  entry: RateEntry
  usedTypes: string[]
  onChange: (e: RateEntry) => void
  onRemove: () => void
}) {
  const available = RATE_TYPES.filter(t => t === entry.type || !usedTypes.includes(t))
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '10px' }}>
      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', flex: 1 }}>
        {available.map(rt => (
          <button key={rt} type="button" onClick={() => onChange({ ...entry, type: rt })} style={{ padding: '5px 12px', borderRadius: '99px', fontSize: '12px', cursor: 'pointer', border: `1px solid ${entry.type === rt ? 'var(--teal)' : 'var(--border)'}`, background: entry.type === rt ? 'rgba(192,132,252,0.12)' : 'transparent', color: entry.type === rt ? 'var(--teal)' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>{rt}</button>
        ))}
      </div>
      <div style={{ position: 'relative', width: '88px', flexShrink: 0 }}>
        <span style={{ position: 'absolute', left: '9px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '14px', pointerEvents: 'none' }}>$</span>
        <input type="number" inputMode="decimal" value={entry.amount} onChange={e => onChange({ ...entry, amount: e.target.value })} placeholder="350" min="0" style={{ width: '100%', padding: '8px 8px 8px 22px', borderRadius: '8px', background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '13px', outline: 'none', fontFamily: 'Space Grotesk, sans-serif', boxSizing: 'border-box' }} />
      </div>
      <button type="button" onClick={onRemove} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '18px', cursor: 'pointer', padding: '0 2px', lineHeight: 1, flexShrink: 0 }}>×</button>
    </div>
  )
}

function RateEntriesList({ rates, onChange, label }: {
  rates: RateEntry[]
  onChange: (r: RateEntry[]) => void
  label: string
}) {
  const usedTypes = rates.map(r => r.type).filter(Boolean)
  return (
    <div>
      <label style={{ display: 'block', fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>{label}</label>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '10px' }}>
        {rates.map((entry, i) => (
          <RateEntryRow
            key={i}
            entry={entry}
            usedTypes={usedTypes.filter((_, j) => j !== i)}
            onChange={updated => onChange(rates.map((r, j) => j === i ? updated : r))}
            onRemove={() => onChange(rates.filter((_, j) => j !== i))}
          />
        ))}
      </div>
      {rates.length < 3 && (
        <button type="button" onClick={() => onChange([...rates, { type: '', amount: '' }])} style={{ padding: '7px 16px', borderRadius: '99px', fontSize: '12px', cursor: 'pointer', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>+ Add rate</button>
      )}
    </div>
  )
}

// ── main component ────────────────────────────────────────────────────────────

export default function SetupPage() {
  const { user, profile, loading: authLoading } = useAuth()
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

  // Screen 9 — discovery cards
  const [cardUrls, setCardUrls] = useState<string[]>(Array(6).fill(''))
  const [cardStatuses, setCardStatuses] = useState<SlotStatus[]>(Array(6).fill('idle'))
  const [cardErrors, setCardErrors] = useState<string[]>(Array(6).fill(''))
  const [cardGifWarn, setCardGifWarn] = useState<boolean[]>(Array(6).fill(false))
  const cardRetryFiles = useRef<(File | null)[]>(Array(6).fill(null))

  // Screen 10 — height
  const [heightFeet, setHeightFeet] = useState('')
  const [heightInches, setHeightInches] = useState('')
  const [cardShowHeight, setCardShowHeight] = useState(false)

  // Screen 11 — preview content
  const [previewUrls, setPreviewUrls] = useState<string[]>(Array(5).fill(''))
  const [previewStatuses, setPreviewStatuses] = useState<SlotStatus[]>(Array(5).fill('idle'))
  const [previewErrors, setPreviewErrors] = useState<string[]>(Array(5).fill(''))
  const previewRetryFiles = useRef<(File | null)[]>(Array(5).fill(null))
  const [previewPending, setPreviewPending] = useState<{ file: File; slot: number; objUrl: string } | null>(null)

  // Screen 12 — vault
  const [vaultUrls, setVaultUrls] = useState<string[]>(Array(6).fill(''))
  const [vaultStatuses, setVaultStatuses] = useState<SlotStatus[]>(Array(6).fill('idle'))
  const [vaultErrors, setVaultErrors] = useState<string[]>(Array(6).fill(''))
  const vaultRetryFiles = useRef<(File | null)[]>(Array(6).fill(null))
  const [vaultPending, setVaultPending] = useState<{ file: File; slot: number; objUrl: string } | null>(null)
  const [vaultPrice, setVaultPrice] = useState('')

  // Screen 13 — booking
  const [bookingAudience, setBookingAudience] = useState<BookingAudience>('')

  // Screen 14 — rates
  const [studioRateType, setStudioRateType] = useState<'discuss' | 'fixed'>('discuss')
  const [studioRate, setStudioRate] = useState('')
  const [fanRates, setFanRates] = useState<RateEntry[]>([])
  const [creatorRates, setCreatorRates] = useState<RateEntry[]>([])
  const [applyRateToAll, setApplyRateToAll] = useState(false)
  const [unifiedRates, setUnifiedRates] = useState<RateEntry[]>([])
  const [ratesRosterOnly, setRatesRosterOnly] = useState(false)

  // Screen 15 — verification
  const videoRef = useRef<HTMLVideoElement>(null)
  const captureCanvasRef = useRef<HTMLCanvasElement>(null)
  const cameraStreamRef = useRef<MediaStream | null>(null)
  const [cameraActive, setCameraActive] = useState(false)
  const [capturedDataUrl, setCapturedDataUrl] = useState('')
  const [selfieUploaded, setSelfieUploaded] = useState(false)
  const [selfieUrl, setSelfieUrl] = useState('')
  const [selfieStatus, setSelfieStatus] = useState<SlotStatus>('idle')
  const [cameraError, setCameraError] = useState('')
  const [xHandle, setXHandle] = useState('')
  const [onlyfansHandle, setOnlyfansHandle] = useState('')
  const [additionalHandles, setAdditionalHandles] = useState<{platform: string; isOther: boolean; siteName: string; handle: string}[]>([])
  const [dropdownOpen, setDropdownOpen] = useState<number | null>(null)
  const [dropdownSearch, setDropdownSearch] = useState('')
  const [verificationSubmitting, setVerificationSubmitting] = useState(false)

  // ── camera lifecycle ────────────────────────────────────────────────────────

  const stopCamera = useCallback(() => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach(t => t.stop())
      cameraStreamRef.current = null
    }
    setCameraActive(false)
  }, [])

  const startCamera = useCallback(async () => {
    try {
      setCameraError('')
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } })
      cameraStreamRef.current = stream
      if (videoRef.current) videoRef.current.srcObject = stream
      setCameraActive(true)
    } catch {
      setCameraError('Camera access is needed for verification. Please allow camera access in your browser settings.')
    }
  }, [])

  useEffect(() => {
    if (step === 15 && !capturedDataUrl) startCamera()
    return () => { if (step === 15) stopCamera() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  // ── init ────────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (authLoading) return
    if (!user) { router.push('/signin'); return }
    loadAndResume()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, authLoading])

  useEffect(() => {
    if (step === 3 && nameInputRef.current) setTimeout(() => nameInputRef.current?.focus(), 80)
  }, [step])

  const loadAndResume = async () => {
    if (!user) return
    try {
      const [{ data: pd }, { data: ld }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).single(),
        supabase.from('creator_listings').select('*').eq('profile_id', user.id).maybeSingle(),
      ])
      if (ld?.setup_complete) { router.push('/discover'); return }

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
        if ((pd as any).height_cm) {
          const cm = (pd as any).height_cm as number
          const tot = Math.round(cm / 2.54)
          setHeightFeet(String(Math.floor(tot / 12))); setHeightInches(String(tot % 12))
        }
        if ((pd as any).card_show_height != null) setCardShowHeight((pd as any).card_show_height)
        if (Array.isArray(pd.discovery_card_urls) && pd.discovery_card_urls.length) {
          const arr = [...pd.discovery_card_urls as string[]]; while (arr.length < 6) arr.push('')
          setCardUrls(arr); setCardStatuses(arr.map(u => u ? 'done' : 'idle'))
        }
        if (Array.isArray(pd.preview_content_urls) && pd.preview_content_urls.length) {
          const arr = [...pd.preview_content_urls as string[]]; while (arr.length < 5) arr.push('')
          setPreviewUrls(arr); setPreviewStatuses(arr.map(u => u ? 'done' : 'idle'))
        }
        if (Array.isArray(pd.exclusive_content_urls) && pd.exclusive_content_urls.length) {
          const arr = [...pd.exclusive_content_urls as string[]]; while (arr.length < 6) arr.push('')
          setVaultUrls(arr); setVaultStatuses(arr.map(u => u ? 'done' : 'idle'))
          setVaultErrors(Array(arr.length).fill(''))
        }
        if ((pd as any).content_unlock_price) setVaultPrice(String((pd as any).content_unlock_price))
        if ((pd as any).verification_selfie_url) { setSelfieUrl((pd as any).verification_selfie_url); setSelfieUploaded(true); setSelfieStatus('done') }
      }
      if (ld) {
        if (Array.isArray(ld.categories) && ld.categories.length) setCategories(ld.categories as string[])
        if (ld.booking_audience) setBookingAudience(ld.booking_audience as BookingAudience)
        if (ld.studio_rate_type) setStudioRateType(ld.studio_rate_type as 'discuss' | 'fixed')
        if ((ld as any).apply_rate_to_all != null) setApplyRateToAll((ld as any).apply_rate_to_all as boolean)
        if ((ld as any).rates_roster_only != null) setRatesRosterOnly((ld as any).rates_roster_only)
        if ((ld as any).apply_rate_to_all) {
          if (Array.isArray((ld as any).fan_rates)) setUnifiedRates((ld as any).fan_rates)
        } else {
          if (Array.isArray((ld as any).fan_rates)) setFanRates((ld as any).fan_rates)
          if (Array.isArray((ld as any).creator_rates)) setCreatorRates((ld as any).creator_rates)
        }
      }

      // Resume waterfall
      let start = 1
      if (pd?.avatar_url) start = 3
      if (pd?.display_name) start = 4
      if ((pd as any)?.date_of_birth) start = 5
      if ((pd as any)?.phone) start = 6
      if (pd?.bio && (pd.bio as string).length > 0) start = 7
      if (pd?.city) start = 8
      if (ld && Array.isArray(ld.categories) && ld.categories.length > 0) start = 9
      if (pd?.discovery_card_urls && Array.isArray(pd.discovery_card_urls) && (pd.discovery_card_urls as string[]).filter(Boolean).length > 0) start = 10
      if (pd?.preview_content_urls && Array.isArray(pd.preview_content_urls) && (pd.preview_content_urls as string[]).filter(Boolean).length > 0) start = 11
      if (pd?.exclusive_content_urls && Array.isArray(pd.exclusive_content_urls) && (pd.exclusive_content_urls as string[]).filter(Boolean).length > 0) start = 12
      if (ld?.booking_audience) start = 13
      if ((ld as any)?.fan_rates?.length > 0 || (ld as any)?.creator_rates?.length > 0 || ld?.studio_rate_type === 'fixed') start = 14
      if ((pd as any)?.verification_selfie_url) start = 15

      const saved = (pd as any)?.setup_step
      if (saved && saved > start) start = saved
      if (start > TOTAL_SCREENS) start = TOTAL_SCREENS
      setStep(start)
    } catch { /* first visit */ }
    setInitializing(false)
  }

  // ── advanceTo ───────────────────────────────────────────────────────────────

  const advanceTo = async (nextStep: number, saveOp?: () => Promise<string | null>) => {
    setSaving(true); setError('')
    if (saveOp) {
      const err = await saveOp()
      if (err) { setError(err); setSaving(false); return }
    }
    await supabase.from('profiles').update({ setup_step: nextStep } as any).eq('id', user!.id)
    setStep(nextStep); setSaving(false); window.scrollTo(0, 0)
  }

  // ── save functions ──────────────────────────────────────────────────────────

  const savePhoto = async (): Promise<string | null> => null

  const saveName = async (): Promise<string | null> => {
    const { error: e } = await supabase.from('profiles').update({ display_name: displayName.trim() }).eq('id', user!.id)
    return e?.message ?? null
  }

  const saveDob = async (): Promise<string | null> => {
    const dobStr = `${dobYear}-${dobMonth.padStart(2, '0')}-${dobDay.padStart(2, '0')}`
    const { error: e } = await supabase.from('profiles').update({ date_of_birth: dobStr, card_show_age: cardShowAge } as any).eq('id', user!.id)
    return e?.message ?? null
  }

  const savePhone = async (): Promise<string | null> => {
    const { error: e } = await supabase.from('profiles').update({ phone: phone.trim() || null } as any).eq('id', user!.id)
    return e?.message ?? null
  }

  const saveBio = async (): Promise<string | null> => {
    const cleaned = sanitizeBio(bio); setBio(cleaned)
    const { error: e } = await supabase.from('profiles').update({ bio: cleaned, card_show_bio: cardShowBio } as any).eq('id', user!.id)
    return e?.message ?? null
  }

  const saveLocation = async (): Promise<string | null> => {
    const loc = [city.trim(), stateRegion.trim()].filter(Boolean).join(', ')
    const { error: e } = await supabase.from('profiles').update({ city: city.trim() || null, location: loc || null } as any).eq('id', user!.id)
    return e?.message ?? null
  }

  const saveCategories = async (): Promise<string | null> => {
    const { error: e } = await supabase.from('creator_listings').upsert({ profile_id: user!.id, categories, visible: false, setup_complete: false }, { onConflict: 'profile_id' })
    return e?.message ?? null
  }

  const saveHeight = async (): Promise<string | null> => {
    const ft = parseFloat(heightFeet) || 0, inc = parseFloat(heightInches) || 0
    const cm = ft > 0 || inc > 0 ? Math.round(ft * 30.48 + inc * 2.54) : null
    const { error: e } = await supabase.from('profiles').update({ height_cm: cm, card_show_height: cardShowHeight } as any).eq('id', user!.id)
    return e?.message ?? null
  }

  const saveVaultPrice = async (): Promise<string | null> => {
    const price = parseFloat(vaultPrice)
    if (price > 0) {
      const { error: e } = await supabase.from('profiles').update({ content_unlock_price: price } as any).eq('id', user!.id)
      return e?.message ?? null
    }
    return null
  }

  const saveBookingAudience = async (): Promise<string | null> => {
    const { error: e } = await supabase.from('creator_listings').upsert({
      profile_id: user!.id,
      booking_audience: bookingAudience,
      accept_bookings: bookingAudience !== 'none',
      visible: false,
      setup_complete: false,
    }, { onConflict: 'profile_id' })
    return e?.message ?? null
  }

  const saveRates = async (): Promise<string | null> => {
    const payload: Record<string, unknown> = {
      profile_id: user!.id,
      studio_rate_type: studioRateType,
      apply_rate_to_all: applyRateToAll,
      rates_roster_only: ratesRosterOnly,
    }
    if (applyRateToAll) {
      const valid = unifiedRates.filter(r => r.type && r.amount)
      payload.fan_rates = valid
      payload.creator_rates = valid
    } else {
      if (bookingAudience === 'all' || bookingAudience === 'fans') payload.fan_rates = fanRates.filter(r => r.type && r.amount)
      if (bookingAudience === 'all' || bookingAudience === 'creators') payload.creator_rates = creatorRates.filter(r => r.type && r.amount)
      if (bookingAudience === 'all' || bookingAudience === 'studios') payload.studio_rate_type = studioRateType
      if (studioRateType === 'fixed') payload.studio_rate = parseFloat(studioRate) || null
    }
    const { error: e } = await supabase.from('creator_listings').upsert(payload, { onConflict: 'profile_id' })
    return e?.message ?? null
  }

  // ── birthday ────────────────────────────────────────────────────────────────

  const computeAge = (y: string, m: string, d: string): number | null => {
    const yr = parseInt(y, 10), mo = parseInt(m, 10) - 1, dy = parseInt(d, 10)
    if (isNaN(yr) || isNaN(mo) || isNaN(dy) || mo < 0 || mo > 11 || dy < 1 || dy > 31 || yr < 1900) return null
    const dob = new Date(yr, mo, dy); if (isNaN(dob.getTime())) return null
    const today = new Date(); let age = today.getFullYear() - yr
    if (today.getMonth() < mo || (today.getMonth() === mo && today.getDate() < dy)) age--
    return age
  }
  const dobValid = () => { const a = computeAge(dobYear, dobMonth, dobDay); return a !== null && a >= 18 }
  const handleDobNext = () => {
    const age = computeAge(dobYear, dobMonth, dobDay)
    if (age === null) { setError('Please enter a valid date.'); return }
    if (age < 18) { setError('You must be 18 or older to use CollabX.'); return }
    setError(''); setCalculatedAge(age); setShowAgeModal(true)
  }
  const confirmDob = () => { setShowAgeModal(false); setDobConfirmed(true); advanceTo(5, saveDob) }

  // ── photo upload ────────────────────────────────────────────────────────────

  const uploadCroppedBlob = async (blob: Blob) => {
    if (!user) return
    setCropFile(null); setPhotoStatus('uploading')
    try {
      const file = new File([blob], 'avatar.jpg', { type: 'image/jpeg' })
      const url = await uploadWithTimeout('avatars', `${user.id}/avatar_${Date.now()}.jpg`, file, 60000)
      await supabase.from('profiles').update({ avatar_url: url }).eq('id', user.id)
      setAvatarUrl(url); setPhotoStatus('done')
    } catch (e: any) { setPhotoStatus('error'); setError(e.message ?? 'Upload failed') }
  }
  const handlePhotoFile = (file: File) => {
    const err = validateFile(file); if (err) { setError(err); return }
    setError(''); setCropFile(file)
  }

  // ── card slot upload ────────────────────────────────────────────────────────

  const uploadCardFile = async (i: number, file: File) => {
    const err = validateFile(file)
    if (err) {
      setCardErrors(p => { const n = [...p]; n[i] = err; return n })
      return
    }
    cardRetryFiles.current[i] = file
    const isGif = file.type === 'image/gif'
    setCardGifWarn(p => { const n = [...p]; n[i] = isGif; return n })
    setCardErrors(p => { const n = [...p]; n[i] = ''; return n })
    setCardStatuses(p => { const n = [...p]; n[i] = 'uploading'; return n })
    try {
      const url = await uploadWithTimeout('content', `${user!.id}/cards/${Date.now()}-${file.name}`, file, 120000)
      setCardUrls(prev => {
        const next = [...prev]; next[i] = url
        supabase.from('profiles').update({ discovery_card_urls: next.filter(Boolean) } as any).eq('id', user!.id)
        return next
      })
      setCardStatuses(p => { const n = [...p]; n[i] = 'done'; return n })
    } catch (e: any) {
      setCardErrors(p => { const n = [...p]; n[i] = e.message ?? 'Upload failed'; return n })
      setCardStatuses(p => { const n = [...p]; n[i] = 'error'; return n })
    }
  }

  // ── preview/vault upload ────────────────────────────────────────────────────

  const handlePreviewFile = (i: number, file: File) => {
    const err = validateFileMedia(file)
    if (err) {
      if (ALLOWED_VIDEO_TYPES.includes(file.type) && file.size > 500 * 1024 * 1024) {
        logUploadAttempt(user!.id, file)
      }
      setPreviewErrors(p => { const n = [...p]; n[i] = err; return n }); return
    }
    if (ALLOWED_VIDEO_TYPES.includes(file.type)) {
      const objUrl = URL.createObjectURL(file)
      setPreviewPending({ file, slot: i, objUrl }); return
    }
    uploadPreviewFile(i, file)
  }

  const uploadPreviewFile = async (i: number, file: File) => {
    previewRetryFiles.current[i] = file
    setPreviewErrors(p => { const n = [...p]; n[i] = ''; return n })
    setPreviewStatuses(p => { const n = [...p]; n[i] = 'uploading'; return n })
    try {
      const url = await uploadWithTimeout('content', `${user!.id}/preview/${Date.now()}-${file.name}`, file, 300000)
      setPreviewUrls(prev => {
        const next = [...prev]; next[i] = url
        supabase.from('profiles').update({ preview_content_urls: next.filter(Boolean) } as any).eq('id', user!.id)
        return next
      })
      setPreviewStatuses(p => { const n = [...p]; n[i] = 'done'; return n })
    } catch (e: any) {
      setPreviewErrors(p => { const n = [...p]; n[i] = e.message ?? 'Upload failed'; return n })
      setPreviewStatuses(p => { const n = [...p]; n[i] = 'error'; return n })
    }
  }

  const confirmPreviewVideo = () => {
    if (!previewPending) return
    const { file, slot, objUrl } = previewPending
    setPreviewPending(null)
    URL.revokeObjectURL(objUrl)
    uploadPreviewFile(slot, file)
  }

  const handleVaultFile = (i: number, file: File) => {
    const err = validateFileMedia(file)
    if (err) {
      if (ALLOWED_VIDEO_TYPES.includes(file.type) && file.size > 500 * 1024 * 1024) {
        logUploadAttempt(user!.id, file)
      }
      setVaultErrors(p => { const n = [...p]; n[i] = err; return n }); return
    }
    if (ALLOWED_VIDEO_TYPES.includes(file.type)) {
      const objUrl = URL.createObjectURL(file)
      setVaultPending({ file, slot: i, objUrl }); return
    }
    uploadVaultFile(i, file)
  }

  const uploadVaultFile = async (i: number, file: File) => {
    if (vaultRetryFiles.current.length <= i) vaultRetryFiles.current.push(...Array(i - vaultRetryFiles.current.length + 1).fill(null))
    vaultRetryFiles.current[i] = file
    setVaultErrors(p => { const n = [...p]; n[i] = ''; return n })
    setVaultStatuses(p => { const n = [...p]; n[i] = 'uploading'; return n })
    try {
      const url = await uploadWithTimeout('content', `${user!.id}/vault/${Date.now()}-${file.name}`, file, 300000)
      setVaultUrls(prev => {
        const next = [...prev]; next[i] = url
        // grow if no empty slot left
        if (!next.includes('')) { next.push('', '', ''); }
        supabase.from('profiles').update({ exclusive_content_urls: next.filter(Boolean) } as any).eq('id', user!.id)
        return next
      })
      setVaultStatuses(prev => {
        const next = [...prev]; next[i] = 'done'
        if (!vaultUrls.filter((_, idx) => idx !== i).includes('')) next.push('idle', 'idle', 'idle')
        return next
      })
      setVaultErrors(prev => {
        const next = [...prev]
        if (!vaultUrls.filter((_, idx) => idx !== i).includes('')) next.push('', '', '')
        return next
      })
    } catch (e: any) {
      setVaultErrors(p => { const n = [...p]; n[i] = e.message ?? 'Upload failed'; return n })
      setVaultStatuses(p => { const n = [...p]; n[i] = 'error'; return n })
    }
  }

  const confirmVaultVideo = () => {
    if (!vaultPending) return
    const { file, slot, objUrl } = vaultPending
    setVaultPending(null)
    URL.revokeObjectURL(objUrl)
    uploadVaultFile(slot, file)
  }

  // ── camera / selfie ─────────────────────────────────────────────────────────

  const takePhoto = () => {
    if (!videoRef.current || !captureCanvasRef.current) return
    const video = videoRef.current, canvas = captureCanvasRef.current
    canvas.width = 200; canvas.height = 200
    const ctx = canvas.getContext('2d')!
    const size = Math.min(video.videoWidth, video.videoHeight)
    const sx = (video.videoWidth - size) / 2, sy = (video.videoHeight - size) / 2
    ctx.drawImage(video, sx, sy, size, size, 0, 0, 200, 200)
    setCapturedDataUrl(canvas.toDataURL('image/jpeg', 0.85))
    stopCamera()
  }

  const retakePhoto = () => {
    setCapturedDataUrl(''); setSelfieUploaded(false); setSelfieUrl(''); setSelfieStatus('idle')
    startCamera()
  }

  const uploadSelfie = async () => {
    if (!captureCanvasRef.current) return
    setSelfieStatus('uploading')
    try {
      const blob = await new Promise<Blob>((resolve, reject) =>
        captureCanvasRef.current!.toBlob(b => b ? resolve(b) : reject(new Error('No blob')), 'image/jpeg', 0.85)
      )
      const file = new File([blob], `selfie-${Date.now()}.jpg`, { type: 'image/jpeg' })
      const url = await uploadWithRetry('content', `${user!.id}/verification/selfie-${Date.now()}.jpg`, file)
      await supabase.from('profiles').update({ verification_selfie_url: url, verification_status: 'pending' } as any).eq('id', user!.id)
      setSelfieUrl(url); setSelfieUploaded(true); setSelfieStatus('done')
    } catch (e: any) {
      setSelfieStatus('error'); setError(e.message ?? 'Failed to upload selfie')
    }
  }

  const submitVerification = async () => {
    if (!selfieUploaded) return
    setVerificationSubmitting(true)
    try {
      const cleanHandles = additionalHandles
        .filter(h => h.platform && h.handle.trim())
        .map(h => h.isOther
          ? { platform: 'Other', site_name: h.siteName.trim(), handle: h.handle.trim() }
          : { platform: h.platform, handle: h.handle.trim() }
        )
      await supabase.from('verifications').insert({
        profile_id: user!.id,
        selfie_url: selfieUrl,
        x_handle: xHandle.trim() || null,
        onlyfans_handle: onlyfansHandle.trim() || null,
        additional_handles: cleanHandles.length > 0 ? cleanHandles : null,
      } as any)
      await supabase.from('profiles').update({ verification_status: 'pending' } as any).eq('id', user!.id)
      stopCamera()
      await supabase.from('profiles').update({ setup_step: 16 } as any).eq('id', user!.id)
      setStep(16); window.scrollTo(0, 0)
    } catch (e: any) {
      setError(e.message ?? 'Failed to submit verification')
    }
    setVerificationSubmitting(false)
  }

  // ── go live ─────────────────────────────────────────────────────────────────

  const goLive = async () => {
    setSaving(true); setError('')
    try {
      await supabase.from('creator_listings').upsert({ profile_id: user!.id, visible: true, setup_complete: true }, { onConflict: 'profile_id' })
      await supabase.from('profiles').update({ setup_step: 16 } as any).eq('id', user!.id)
      fetch('/api/notify/welcome', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user!.email, displayName: profile?.display_name ?? displayName }),
      }).catch(() => {})
      router.push('/discover')
    } catch (e: any) {
      setError(e.message ?? 'Something went wrong'); setSaving(false)
    }
  }

  // ── back ────────────────────────────────────────────────────────────────────

  const goBack = () => {
    setError('')
    if (step === 15) stopCamera()
    let prev = step - 1
    if (prev === 14 && bookingAudience === 'none') prev = 13
    setStep(Math.max(1, prev)); window.scrollTo(0, 0)
  }

  // ── render guard ────────────────────────────────────────────────────────────

  if (authLoading || initializing) return <AuthLoadingScreen />

  const wordCount = countWords(bio)
  const wordsLeft = 150 - wordCount
  const vaultPriceValid = parseFloat(vaultPrice) >= 1

  return (
    <>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes foxGlow { 0%,100%{opacity:1;} 50%{opacity:0.85;} }
        @keyframes logoGlow {
          0% { box-shadow: 0 0 20px rgba(155,92,246,0.2), 0 0 60px rgba(155,92,246,0.1); }
          100% { box-shadow: 0 0 40px rgba(155,92,246,0.6), 0 0 100px rgba(155,92,246,0.3); }
        }
        ${CONFETTI_ITEMS.map(c => `
          @keyframes confetti${c.id} {
            0% { top: -10px; transform: translateX(0) rotate(0deg); opacity: 1; }
            100% { top: 110vh; transform: translateX(${c.drift}) rotate(360deg); opacity: 0; }
          }
        `).join('')}
      `}</style>

      {/* Confetti — screen 16 only */}
      {step === 16 && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 490, pointerEvents: 'none', overflow: 'hidden' }}>
          {CONFETTI_ITEMS.map(c => (
            <div key={c.id} style={{
              position: 'absolute', left: c.left, top: '-10px',
              width: c.size, height: c.size, borderRadius: '2px', background: c.color,
              animation: `confetti${c.id} ${c.duration} ${c.delay} ease-in infinite`,
            }} />
          ))}
        </div>
      )}

      {/* Full-screen wizard */}
      <div style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'var(--bg)', overflowY: 'auto', overflowX: 'hidden' }}>
        {step > 1 && <ProgressBar step={step} />}

        {/* Top chrome */}
        {step > 1 && (
          <div style={{ position: 'fixed', top: '4px', left: 0, right: 0, zIndex: 610, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 16px', pointerEvents: 'none' }}>
            <button onClick={goBack} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '8px', color: 'var(--text-muted)', fontSize: '22px', lineHeight: 1, pointerEvents: 'all' }} aria-label="Back">‹</button>
            <div />
          </div>
        )}

        {/* Content */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minHeight: '100%', padding: step > 1 ? '70px 0 100px' : '0' }}>
          <div style={{ width: '100%', maxWidth: '480px', padding: '0 22px' }}>

            {error && (
              <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: '10px', padding: '10px 14px', marginBottom: '20px', fontSize: '13px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif' }}>
                {error}
              </div>
            )}

            {/* ── Screen 1: Welcome ── */}
            {step === 1 && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', minHeight: '100dvh', padding: '40px 0' }}>
                <div style={{ width: '80px', height: '80px', borderRadius: '20px', overflow: 'hidden', background: '#040404', marginBottom: '32px', boxShadow: '0 0 40px rgba(168,85,247,0.2)' }}>
                  <img src="/fox-logo.png" alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', animation: 'foxGlow 3s ease-in-out infinite' }} />
                </div>
                <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '30px', color: 'var(--text)', marginBottom: '14px', lineHeight: 1.25 }}>Let&apos;s build your profile</h1>
                <p style={{ fontSize: '15px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.65, maxWidth: '300px', marginBottom: '44px' }}>CollabX connects you with bookers, studios and fans. This takes about 5 minutes.</p>
                <button onClick={() => { setError(''); setStep(2); window.scrollTo(0, 0) }} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '99px', padding: '15px 48px', fontSize: '16px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', width: '100%', maxWidth: '280px' }}>Get Started →</button>
              </div>
            )}

            {/* ── Screen 2: Profile Photo ── */}
            {step === 2 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '28px' }}>
                  <div><h2 style={headingStyle}>Add your best photo</h2><p style={{ ...subStyle, marginBottom: 0 }}>Your profile photo is the first thing bookers see.</p></div>
                  <button onClick={() => advanceTo(3)} style={skipBtnStyle}>Skip</button>
                </div>
                {cropFile ? (
                  <InlineCrop file={cropFile} onConfirm={uploadCroppedBlob} onCancel={() => setCropFile(null)} />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
                    <div onClick={() => photoStatus !== 'uploading' && photoInputRef.current?.click()} style={{ width: '160px', height: '160px', borderRadius: '50%', border: `2px ${avatarUrl ? 'solid' : 'dashed'} ${photoStatus === 'error' ? 'var(--red)' : 'var(--teal)'}`, overflow: 'hidden', cursor: photoStatus === 'uploading' ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--card)', position: 'relative', flexShrink: 0 }}>
                      {avatarUrl && photoStatus !== 'uploading' ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : photoStatus === 'uploading' ? <SpinnerIcon size={28} /> : <svg width="28" height="28" viewBox="0 0 28 28" fill="none"><path d="M14 6v16M6 14h16" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" /></svg>}
                      {avatarUrl && photoStatus === 'done' && <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(0,0,0,0.5)', padding: '6px 0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><span style={{ fontSize: '11px', color: '#fff', fontFamily: 'Space Grotesk, sans-serif' }}>Tap to change</span></div>}
                    </div>
                    <input ref={photoInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { if (e.target.files?.[0]) handlePhotoFile(e.target.files[0]); e.target.value = '' }} />
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textAlign: 'center' }}>JPG, PNG or WebP · Max 10MB</p>
                  </div>
                )}
                {!cropFile && <button onClick={() => advanceTo(3, savePhoto)} disabled={saving || photoStatus === 'uploading'} style={{ width: '100%', padding: '15px', borderRadius: '12px', border: avatarUrl ? 'none' : '1px solid var(--border)', background: avatarUrl ? 'var(--teal)' : 'var(--card)', color: avatarUrl ? '#fff' : 'var(--text-muted)', fontSize: '15px', fontWeight: 500, cursor: saving || photoStatus === 'uploading' ? 'not-allowed' : 'pointer', fontFamily: 'Space Grotesk, sans-serif', marginTop: '28px', opacity: saving || photoStatus === 'uploading' ? 0.6 : 1 }}>{saving ? 'Saving…' : avatarUrl ? 'Next →' : 'Skip for now →'}</button>}
              </div>
            )}

            {/* ── Screen 3: Name ── */}
            {step === 3 && (
              <div>
                <h2 style={headingStyle}>What should bookers call you?</h2>
                <p style={subStyle}>This is your public display name on CollabX.</p>
                <input ref={nameInputRef} type="text" value={displayName} onChange={e => setDisplayName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && displayName.trim().length >= 2) advanceTo(4, saveName) }} placeholder="Your name or alias" style={{ ...inputStyle, fontSize: '18px', padding: '14px 16px' }} autoComplete="off" />
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '8px' }}>This is how you appear on your profile card and in search.</p>
                <button onClick={() => advanceTo(4, saveName)} disabled={displayName.trim().length < 2 || saving} style={{ ...primaryBtn(displayName.trim().length < 2 || saving), marginTop: '28px' }}>{saving ? 'Saving…' : 'Next →'}</button>
              </div>
            )}

            {/* ── Screen 4: Birthday ── */}
            {step === 4 && (
              <div>
                <h2 style={headingStyle}>When&apos;s your birthday?</h2>
                <p style={subStyle}>You must be 18+ to create a profile. This isn&apos;t shown publicly unless you choose.</p>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.4fr', gap: '10px', marginBottom: '20px' }}>
                  <div><label style={labelStyle}>Month</label><input type="number" inputMode="numeric" value={dobMonth} onChange={e => { setDobMonth(e.target.value); setDobConfirmed(false); setError('') }} placeholder="MM" min="1" max="12" style={{ ...inputStyle, textAlign: 'center' }} /></div>
                  <div><label style={labelStyle}>Day</label><input type="number" inputMode="numeric" value={dobDay} onChange={e => { setDobDay(e.target.value); setDobConfirmed(false); setError('') }} placeholder="DD" min="1" max="31" style={{ ...inputStyle, textAlign: 'center' }} /></div>
                  <div><label style={labelStyle}>Year</label><input type="number" inputMode="numeric" value={dobYear} onChange={e => { setDobYear(e.target.value); setDobConfirmed(false); setError('') }} placeholder="YYYY" min="1900" max={new Date().getFullYear()} style={{ ...inputStyle, textAlign: 'center' }} /></div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px', marginBottom: '28px' }}>
                  <div><div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Show my age on my profile</div><div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>Visible on your profile card</div></div>
                  <Toggle on={cardShowAge} onToggle={() => setCardShowAge(p => !p)} />
                </div>
                <button onClick={handleDobNext} disabled={!dobValid() || saving} style={primaryBtn(!dobValid() || saving)}>{saving ? 'Saving…' : 'Next →'}</button>
                {showAgeModal && <AgeConfirmModal age={calculatedAge} onConfirm={confirmDob} onCancel={() => setShowAgeModal(false)} />}
              </div>
            )}

            {/* ── Screen 5: Phone ── */}
            {step === 5 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '28px' }}>
                  <h2 style={{ ...headingStyle, marginBottom: 0 }}>What&apos;s your number?</h2>
                  <button onClick={() => advanceTo(6)} style={skipBtnStyle}>Skip</button>
                </div>
                <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') advanceTo(6, savePhone) }} placeholder="+1 (310) 555-0100" style={{ ...inputStyle, fontSize: '18px', padding: '14px 16px' }} autoFocus />
                <button onClick={() => advanceTo(6, savePhone)} disabled={saving} style={{ ...primaryBtn(saving), marginTop: '28px' }}>{saving ? 'Saving…' : 'Next →'}</button>
              </div>
            )}

            {/* ── Screen 6: Bio ── */}
            {step === 6 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <h2 style={{ ...headingStyle, marginBottom: 0 }}>Describe yourself</h2>
                  <button onClick={() => advanceTo(7)} style={skipBtnStyle}>Skip</button>
                </div>
                <p style={subStyle}>Tell bookers about your style, what you offer, and what makes you unique.</p>
                <textarea value={bio} onChange={e => { if (countWords(e.target.value) <= 150) setBio(e.target.value) }} onBlur={e => setBio(sanitizeBio(e.target.value))} placeholder="I'm a model based in LA specializing in editorial and lifestyle shoots…" rows={6} style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', marginBottom: '20px' }}>
                  <p style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>Handles and links are removed automatically</p>
                  <p style={{ fontSize: '10px', color: wordsLeft < 20 ? 'var(--red)' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>{wordsLeft} words left</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px', marginBottom: '28px' }}>
                  <div><div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Show bio preview on my profile</div><div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>Visible on your profile card</div></div>
                  <Toggle on={cardShowBio} onToggle={() => setCardShowBio(p => !p)} />
                </div>
                <button onClick={() => advanceTo(7, saveBio)} disabled={saving} style={primaryBtn(saving)}>{saving ? 'Saving…' : 'Next →'}</button>
              </div>
            )}

            {/* ── Screen 7: Location ── */}
            {step === 7 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <h2 style={{ ...headingStyle, marginBottom: 0 }}>Where are you based?</h2>
                  <button onClick={() => advanceTo(8)} style={skipBtnStyle}>Skip</button>
                </div>
                <p style={subStyle}>Helps bookers and studios find you locally.</p>
                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '12px', marginBottom: '28px' }}>
                  <div><label style={labelStyle}>City</label><input type="text" value={city} onChange={e => setCity(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') advanceTo(8, saveLocation) }} placeholder="Los Angeles" style={inputStyle} autoFocus /></div>
                  <div><label style={labelStyle}>State / Region</label><input type="text" value={stateRegion} onChange={e => setStateRegion(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') advanceTo(8, saveLocation) }} placeholder="CA" style={inputStyle} /></div>
                </div>
                <button onClick={() => advanceTo(8, saveLocation)} disabled={saving} style={primaryBtn(saving)}>{saving ? 'Saving…' : 'Next →'}</button>
              </div>
            )}

            {/* ── Screen 8: Categories ── */}
            {step === 8 && (
              <div>
                <h2 style={headingStyle}>What are you open to?</h2>
                <p style={subStyle}>Select everything that applies. You can change this later.</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '32px' }}>
                  {CATEGORIES.map(cat => {
                    const active = categories.includes(cat)
                    return (
                      <button key={cat} type="button" onClick={() => setCategories(p => p.includes(cat) ? p.filter(c => c !== cat) : [...p, cat])} style={{ padding: '8px 16px', borderRadius: '99px', fontSize: '13px', cursor: 'pointer', transition: 'all .15s', border: `1px solid ${active ? 'var(--teal)' : 'var(--border)'}`, background: active ? 'rgba(192,132,252,0.12)' : 'transparent', color: active ? 'var(--teal)' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>{cat}</button>
                    )
                  })}
                </div>
                <button onClick={() => advanceTo(9, saveCategories)} disabled={categories.length === 0 || saving} style={primaryBtn(categories.length === 0 || saving)}>{saving ? 'Saving…' : `Next → ${categories.length > 0 ? `(${categories.length} selected)` : ''}`}</button>
              </div>
            )}

            {/* ── Screen 9: Discovery Cards ── */}
            {step === 9 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <div><h2 style={{ ...headingStyle, marginBottom: '6px' }}>Add your swipe photos</h2><p style={{ ...subStyle, marginBottom: 0 }}>These appear on the Discover deck. Photos and short GIFs only.</p></div>
                  <button onClick={() => advanceTo(10)} style={skipBtnStyle}>Skip</button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginTop: '24px', marginBottom: '28px' }}>
                  {cardUrls.map((url, i) => (
                    <MediaSlot
                      key={i} url={url} status={cardStatuses[i]} error={cardErrors[i]} gifWarn={cardGifWarn[i]}
                      accept="image/*" aspect="3/4"
                      onFile={f => uploadCardFile(i, f)}
                      onRetry={() => { if (cardRetryFiles.current[i]) uploadCardFile(i, cardRetryFiles.current[i]!) }}
                    />
                  ))}
                </div>
                <button onClick={() => advanceTo(10)} disabled={saving} style={primaryBtn(saving)}>{saving ? 'Saving…' : 'Next →'}</button>
              </div>
            )}

            {/* ── Screen 10: About You (height) ── */}
            {step === 10 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <h2 style={{ ...headingStyle, marginBottom: 0 }}>A little more about you</h2>
                  <button onClick={() => advanceTo(11)} style={skipBtnStyle}>Skip</button>
                </div>
                <p style={subStyle}>Optional — helps bookers find the right fit.</p>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '20px' }}>
                  <div>
                    <label style={labelStyle}>Feet</label>
                    <input type="number" inputMode="numeric" value={heightFeet} onChange={e => setHeightFeet(e.target.value)} placeholder="5" min="0" max="8" style={{ ...inputStyle, textAlign: 'center' }} />
                  </div>
                  <div>
                    <label style={labelStyle}>Inches</label>
                    <input type="number" inputMode="numeric" value={heightInches} onChange={e => setHeightInches(e.target.value)} placeholder="7" min="0" max="11" style={{ ...inputStyle, textAlign: 'center' }} />
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px', marginBottom: '28px' }}>
                  <div><div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Show my height on my profile</div><div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>Visible on your profile card</div></div>
                  <Toggle on={cardShowHeight} onToggle={() => setCardShowHeight(p => !p)} />
                </div>
                <button onClick={() => advanceTo(11, saveHeight)} disabled={saving} style={primaryBtn(saving)}>{saving ? 'Saving…' : 'Next →'}</button>
              </div>
            )}

            {/* ── Screen 11: Preview Content ── */}
            {step === 11 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <div><h2 style={{ ...headingStyle, marginBottom: '6px' }}>Add your preview content</h2><p style={{ ...subStyle, marginBottom: 0 }}>Visible to everyone on your profile. Images up to 10MB, videos up to 500MB.</p></div>
                  <button onClick={() => advanceTo(12)} style={skipBtnStyle}>Skip</button>
                </div>
                {previewPending && (
                  <VideoPreviewPanel
                    objUrl={previewPending.objUrl}
                    onUse={confirmPreviewVideo}
                    onCancel={() => { URL.revokeObjectURL(previewPending.objUrl); setPreviewPending(null) }}
                  />
                )}
                {!previewPending && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginTop: '24px', marginBottom: '28px' }}>
                    {previewUrls.map((url, i) => (
                      <MediaSlot
                        key={i} url={url} status={previewStatuses[i]} error={previewErrors[i]}
                        accept="image/*,video/mp4,video/quicktime,video/webm" aspect="1"
                        onFile={f => handlePreviewFile(i, f)}
                        onRetry={() => { if (previewRetryFiles.current[i]) uploadPreviewFile(i, previewRetryFiles.current[i]!) }}
                      />
                    ))}
                  </div>
                )}
                {!previewPending && <button onClick={() => advanceTo(12)} disabled={saving} style={primaryBtn(saving)}>{saving ? 'Saving…' : 'Next →'}</button>}
              </div>
            )}

            {/* ── Screen 12: Vault ── */}
            {step === 12 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <div><h2 style={{ ...headingStyle, marginBottom: '6px' }}>Add your exclusive content</h2><p style={{ ...subStyle, marginBottom: 0 }}>Fans pay once to unlock. Images up to 10MB, videos up to 500MB.</p></div>
                  <button onClick={() => advanceTo(13, saveVaultPrice)} style={skipBtnStyle}>Skip</button>
                </div>
                <div style={{ marginTop: '24px', marginBottom: '20px' }}>
                  <label style={labelStyle}>Unlock Price</label>
                  <div style={{ position: 'relative' }}>
                    <span style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '15px', zIndex: 1 }}>$</span>
                    <input type="number" inputMode="decimal" value={vaultPrice} onChange={e => setVaultPrice(e.target.value)} placeholder="9.99" min="1" style={{ ...inputStyle, paddingLeft: '26px' }} />
                  </div>
                  {!vaultPriceValid && <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '6px' }}>Set a price to start uploading</p>}
                </div>
                {vaultPending && (
                  <VideoPreviewPanel
                    objUrl={vaultPending.objUrl}
                    onUse={confirmVaultVideo}
                    onCancel={() => { URL.revokeObjectURL(vaultPending.objUrl); setVaultPending(null) }}
                  />
                )}
                {!vaultPending && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '28px', opacity: vaultPriceValid ? 1 : 0.4, pointerEvents: vaultPriceValid ? 'auto' : 'none' }}>
                    {vaultUrls.map((url, i) => (
                      <MediaSlot
                        key={i} url={url} status={vaultStatuses[i]} error={vaultErrors[i] ?? ''}
                        accept="image/*,video/mp4,video/quicktime,video/webm" aspect="1"
                        onFile={f => handleVaultFile(i, f)}
                        onRetry={() => { if (vaultRetryFiles.current[i]) uploadVaultFile(i, vaultRetryFiles.current[i]!) }}
                      />
                    ))}
                  </div>
                )}
                {!vaultPending && <button onClick={() => advanceTo(13, saveVaultPrice)} disabled={saving} style={primaryBtn(saving)}>{saving ? 'Saving…' : 'Next →'}</button>}
              </div>
            )}

            {/* ── Screen 13: Booking Preferences ── */}
            {step === 13 && (
              <div>
                <h2 style={headingStyle}>Who can book you?</h2>
                <p style={subStyle}>You can change this anytime from your profile.</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '32px' }}>
                  {BOOKING_OPTIONS.map(opt => {
                    const active = bookingAudience === opt.value
                    return (
                      <button key={opt.value} type="button" onClick={() => setBookingAudience(opt.value)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 18px', borderRadius: '12px', border: `1px solid ${active ? 'var(--teal)' : 'var(--border)'}`, background: active ? 'rgba(192,132,252,0.08)' : 'var(--card)', cursor: 'pointer', textAlign: 'left', transition: 'all .15s' }}>
                        <div>
                          <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>{opt.label}</div>
                          <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>{opt.sub}</div>
                        </div>
                        <div style={{ width: '18px', height: '18px', borderRadius: '50%', border: `2px solid ${active ? 'var(--teal)' : 'var(--border)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginLeft: '12px' }}>
                          {active && <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--teal)' }} />}
                        </div>
                      </button>
                    )
                  })}
                </div>
                <button
                  onClick={async () => {
                    setSaving(true); setError('')
                    const err = await saveBookingAudience()
                    if (err) { setError(err); setSaving(false); return }
                    const next = bookingAudience === 'none' ? 15 : 14
                    await supabase.from('profiles').update({ setup_step: next } as any).eq('id', user!.id)
                    setStep(next); setSaving(false); window.scrollTo(0, 0)
                  }}
                  disabled={!bookingAudience || saving}
                  style={primaryBtn(!bookingAudience || saving)}
                >
                  {saving ? 'Saving…' : 'Next →'}
                </button>
              </div>
            )}

            {/* ── Screen 14: Rates ── */}
            {step === 14 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <h2 style={{ ...headingStyle, marginBottom: 0 }}>Set your rates</h2>
                  <button onClick={() => advanceTo(15)} style={skipBtnStyle}>Skip</button>
                </div>
                <p style={subStyle}>Help bookers know what to expect.</p>

                {/* Apply to all checkbox */}
                <label style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '24px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={applyRateToAll} onChange={e => setApplyRateToAll(e.target.checked)} style={{ width: '16px', height: '16px', accentColor: 'var(--teal)' }} />
                  <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Apply same rate to all</span>
                </label>

                {applyRateToAll ? (
                  <div style={{ marginBottom: '20px' }}>
                    <RateEntriesList rates={unifiedRates} onChange={r => setUnifiedRates(r)} label="All audiences" />
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', marginBottom: '20px' }}>
                    {/* Studios */}
                    {(bookingAudience === 'all' || bookingAudience === 'studios') && (
                      <div>
                        <label style={{ ...labelStyle, marginBottom: '12px' }}>Studios</label>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px', marginBottom: studioRateType === 'fixed' ? '10px' : 0 }}>
                          <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Prefer to discuss rates?</span>
                          <Toggle on={studioRateType === 'discuss'} onToggle={() => setStudioRateType(p => p === 'discuss' ? 'fixed' : 'discuss')} />
                        </div>
                        {studioRateType === 'discuss' && <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '6px' }}>Your profile will display &ldquo;Reach out to discuss&rdquo;</p>}
                        {studioRateType === 'fixed' && (
                          <div style={{ position: 'relative' }}>
                            <span style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '15px', zIndex: 1 }}>$</span>
                            <input type="number" inputMode="decimal" value={studioRate} onChange={e => setStudioRate(e.target.value)} placeholder="500" min="0" style={{ ...inputStyle, paddingLeft: '26px' }} />
                          </div>
                        )}
                      </div>
                    )}
                    {/* Fans */}
                    {(bookingAudience === 'all' || bookingAudience === 'fans') && (
                      <RateEntriesList rates={fanRates} onChange={r => setFanRates(r)} label="Fans" />
                    )}
                    {/* Other Creators */}
                    {(bookingAudience === 'all' || bookingAudience === 'creators') && (
                      <RateEntriesList rates={creatorRates} onChange={r => setCreatorRates(r)} label="Other Creators" />
                    )}
                  </div>
                )}

                {/* Roster only toggle */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px', marginBottom: '28px', marginTop: '8px' }}>
                  <div>
                    <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Only show rates to my Roster</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>Roster members are fans who added you on Discover</div>
                  </div>
                  <Toggle on={ratesRosterOnly} onToggle={() => setRatesRosterOnly(p => !p)} />
                </div>
                <button onClick={() => advanceTo(15, saveRates)} disabled={saving} style={primaryBtn(saving)}>{saving ? 'Saving…' : 'Next →'}</button>
              </div>
            )}

            {/* ── Screen 15: Verification ── */}
            {step === 15 && (
              <div>
                <h2 style={headingStyle}>Let people know it&apos;s really you</h2>
                <p style={subStyle}>Get a gold checkmark on your profile.</p>

                {/* Camera selfie */}
                <div style={{ marginBottom: '28px' }}>
                  <label style={labelStyle}>Selfie verification</label>
                  {cameraError && (
                    <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: '10px', padding: '12px', marginBottom: '12px', fontSize: '13px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif' }}>
                      {cameraError}
                      <button onClick={startCamera} style={{ display: 'block', marginTop: '8px', background: 'none', border: 'none', color: 'var(--teal)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', padding: 0 }}>Try again</button>
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
                    {!capturedDataUrl ? (
                      <>
                        <div style={{ width: '200px', height: '200px', borderRadius: '50%', overflow: 'hidden', border: '2px solid var(--teal)', background: 'var(--card)', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <video ref={videoRef} autoPlay muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', display: cameraActive ? 'block' : 'none' }} />
                          {!cameraActive && !cameraError && <SpinnerIcon size={28} />}
                        </div>
                        {cameraActive && (
                          <button onClick={takePhoto} style={{ padding: '12px 28px', borderRadius: '99px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Take Photo</button>
                        )}
                      </>
                    ) : (
                      <>
                        <div style={{ width: '200px', height: '200px', borderRadius: '50%', overflow: 'hidden', border: '2px solid var(--teal)' }}>
                          <img src={capturedDataUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        </div>
                        <canvas ref={captureCanvasRef} width={200} height={200} style={{ display: 'none' }} />
                        {selfieStatus === 'idle' && (
                          <div style={{ display: 'flex', gap: '10px' }}>
                            <button onClick={retakePhoto} style={{ padding: '11px 20px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Retake</button>
                            <button onClick={uploadSelfie} style={{ padding: '11px 24px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '13px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Looks good</button>
                          </div>
                        )}
                        {selfieStatus === 'uploading' && <SpinnerIcon size={24} />}
                        {selfieStatus === 'done' && <span style={{ fontSize: '13px', color: 'var(--teal)', fontFamily: 'Space Grotesk, sans-serif' }}>✓ Selfie uploaded</span>}
                        {selfieStatus === 'error' && <button onClick={uploadSelfie} style={{ background: 'none', border: 'none', color: 'var(--red)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Upload failed — tap to retry</button>}
                      </>
                    )}
                  </div>
                  {!capturedDataUrl && <canvas ref={captureCanvasRef} width={200} height={200} style={{ display: 'none' }} />}
                </div>

                {/* Platform handles */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '28px' }}>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '4px' }}>Optional — add your social handles to help us verify you faster.</p>
                  <div><label style={labelStyle}>X / Twitter username</label><input type="text" value={xHandle} onChange={e => setXHandle(e.target.value)} placeholder="@handle" style={inputStyle} /></div>
                  <div><label style={labelStyle}>OnlyFans username</label><input type="text" value={onlyfansHandle} onChange={e => setOnlyfansHandle(e.target.value)} placeholder="username" style={inputStyle} /></div>

                  {additionalHandles.map((h, i) => (
                    <div key={i} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px', padding: '14px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: h.platform ? '12px' : 0 }}>
                        <div style={{ position: 'relative', flex: 1 }}>
                          <input
                            type="text"
                            value={dropdownOpen === i ? dropdownSearch : (h.platform || '')}
                            placeholder="Select platform"
                            onChange={e => { if (dropdownOpen === i) setDropdownSearch(e.target.value) }}
                            onFocus={() => { setDropdownOpen(i); setDropdownSearch('') }}
                            onBlur={() => setTimeout(() => { setDropdownOpen(null); setDropdownSearch('') }, 160)}
                            readOnly={dropdownOpen !== i}
                            style={{ ...inputStyle, fontSize: '13px', paddingRight: '28px', cursor: 'pointer' }}
                          />
                          <span style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none', fontSize: '10px' }}>▾</span>
                          {dropdownOpen === i && (
                            <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '10px', zIndex: 200, maxHeight: '200px', overflowY: 'auto' }}>
                              {ADDITIONAL_PLATFORMS.filter(p => p.toLowerCase().includes(dropdownSearch.toLowerCase())).map(p => (
                                <button key={p} type="button" onMouseDown={() => {
                                  const isOther = p === 'Other'
                                  setAdditionalHandles(prev => prev.map((item, j) => j === i ? { ...item, platform: p, isOther } : item))
                                  setDropdownOpen(null); setDropdownSearch('')
                                }} style={{ display: 'block', width: '100%', padding: '10px 14px', background: 'none', border: 'none', color: 'var(--text)', fontSize: '13px', cursor: 'pointer', textAlign: 'left', fontFamily: 'Space Grotesk, sans-serif' }}>
                                  {p}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <button type="button" onClick={() => { setAdditionalHandles(prev => prev.filter((_, j) => j !== i)); if (dropdownOpen === i) setDropdownOpen(null) }} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer', padding: '0 2px', lineHeight: 1, flexShrink: 0 }}>×</button>
                      </div>
                      {h.platform && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                          {h.isOther && (
                            <div>
                              <label style={labelStyle}>Site name</label>
                              <input type="text" value={h.siteName} onChange={e => setAdditionalHandles(prev => prev.map((item, j) => j === i ? { ...item, siteName: e.target.value } : item))} placeholder="e.g. MyFanSite" style={{ ...inputStyle, fontSize: '13px' }} />
                            </div>
                          )}
                          <div>
                            <label style={labelStyle}>{h.isOther ? 'Your handle / URL' : `${h.platform} username`}</label>
                            <input type="text" value={h.handle} onChange={e => setAdditionalHandles(prev => prev.map((item, j) => j === i ? { ...item, handle: e.target.value } : item))} placeholder="username" style={{ ...inputStyle, fontSize: '13px' }} />
                          </div>
                        </div>
                      )}
                    </div>
                  ))}

                  {additionalHandles.length < 4 && (
                    <button type="button" onClick={() => setAdditionalHandles(prev => [...prev, { platform: '', isOther: false, siteName: '', handle: '' }])} style={{ padding: '11px 16px', borderRadius: '10px', border: '1px dashed var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', textAlign: 'left' }}>+ Add another platform</button>
                  )}
                </div>

                <button onClick={submitVerification} disabled={!selfieUploaded || verificationSubmitting} style={primaryBtn(!selfieUploaded || verificationSubmitting)}>
                  {verificationSubmitting ? 'Submitting…' : 'Submit for Verification'}
                </button>
                <button onClick={() => { stopCamera(); advanceTo(16) }} style={{ width: '100%', marginTop: '12px', background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', textDecoration: 'underline', textUnderlineOffset: '3px', padding: '8px 0' }}>
                  Skip for now — you can verify later from your Me tab
                </button>
              </div>
            )}

            {/* ── Screen 16: Go Live ── */}
            {step === 16 && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', paddingTop: '20px', paddingBottom: '40px' }}>
                <div style={{ width: '100px', height: '100px', borderRadius: '24px', overflow: 'hidden', background: '#040404', marginBottom: '32px', animation: 'logoGlow 2s ease-in-out infinite alternate' }}>
                  <img src="/fox-logo.png" alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
                <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '28px', color: 'var(--text)', marginBottom: '12px', lineHeight: 1.25 }}>
                  You&apos;re live on CollabX
                </h1>
                <p style={{ fontSize: '15px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.65, marginBottom: '16px' }}>
                  Bookers can now discover and book you.
                </p>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.7, maxWidth: '320px', marginBottom: '40px' }}>
                  Head to your Me tab and turn on <strong style={{ color: 'var(--text)' }}>Available Now</strong> if you&apos;re open to immediate bookings. The green dot means you&apos;re active right now — that&apos;s different from being live.
                </p>
                <button onClick={goLive} disabled={saving} style={{ ...primaryBtn(saving), maxWidth: '320px' }}>
                  {saving ? 'Going live…' : 'Start Discovering →'}
                </button>
              </div>
            )}

          </div>
        </div>
      </div>
    </>
  )
}
