'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { authenticatedPost } from '@/lib/authenticatedApi'

// ── types ─────────────────────────────────────────────────────────────────────

type SlotStatus = 'idle' | 'uploading' | 'done' | 'error'

// ── constants ─────────────────────────────────────────────────────────────────

const TOTAL_SCREENS = 13

// Shown next to a handle input once the user has typed something and moved on —
// acknowledges the input was captured, not a real existence check against the platform.
function InputCheck() {
  return (
    <span style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', width: '18px', height: '18px', borderRadius: '50%', background: 'var(--green)', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
    </span>
  )
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_ITEMS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']
const DAY_ITEMS = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'))
const _CY = new Date().getFullYear()
const YEAR_ITEMS = Array.from({ length: _CY - 18 - 1924 + 1 }, (_, i) => String(_CY - 18 - i))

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

const COUNTRY_CODES = [
  { code: '+1', flag: '🇺🇸', name: 'US / Canada' },
  { code: '+44', flag: '🇬🇧', name: 'UK' },
  { code: '+61', flag: '🇦🇺', name: 'Australia' },
  { code: '+33', flag: '🇫🇷', name: 'France' },
  { code: '+49', flag: '🇩🇪', name: 'Germany' },
  { code: '+81', flag: '🇯🇵', name: 'Japan' },
  { code: '+86', flag: '🇨🇳', name: 'China' },
  { code: '+91', flag: '🇮🇳', name: 'India' },
  { code: '+52', flag: '🇲🇽', name: 'Mexico' },
  { code: '+55', flag: '🇧🇷', name: 'Brazil' },
  { code: '+27', flag: '🇿🇦', name: 'South Africa' },
  { code: '+234', flag: '🇳🇬', name: 'Nigeria' },
  { code: '+254', flag: '🇰🇪', name: 'Kenya' },
  { code: '+971', flag: '🇦🇪', name: 'UAE' },
  { code: '+65', flag: '🇸🇬', name: 'Singapore' },
  { code: '+64', flag: '🇳🇿', name: 'New Zealand' },
  { code: '+353', flag: '🇮🇪', name: 'Ireland' },
  { code: '+34', flag: '🇪🇸', name: 'Spain' },
  { code: '+39', flag: '🇮🇹', name: 'Italy' },
  { code: '+31', flag: '🇳🇱', name: 'Netherlands' },
]

const US_CITIES: { city: string; state: string }[] = [
  { city: 'New York', state: 'NY' }, { city: 'Los Angeles', state: 'CA' }, { city: 'Chicago', state: 'IL' },
  { city: 'Houston', state: 'TX' }, { city: 'Phoenix', state: 'AZ' }, { city: 'Philadelphia', state: 'PA' },
  { city: 'San Antonio', state: 'TX' }, { city: 'San Diego', state: 'CA' }, { city: 'Dallas', state: 'TX' },
  { city: 'San Jose', state: 'CA' }, { city: 'Austin', state: 'TX' }, { city: 'Jacksonville', state: 'FL' },
  { city: 'Fort Worth', state: 'TX' }, { city: 'Columbus', state: 'OH' }, { city: 'Charlotte', state: 'NC' },
  { city: 'Indianapolis', state: 'IN' }, { city: 'San Francisco', state: 'CA' }, { city: 'Seattle', state: 'WA' },
  { city: 'Denver', state: 'CO' }, { city: 'Washington', state: 'DC' }, { city: 'Nashville', state: 'TN' },
  { city: 'Oklahoma City', state: 'OK' }, { city: 'El Paso', state: 'TX' }, { city: 'Las Vegas', state: 'NV' },
  { city: 'Louisville', state: 'KY' }, { city: 'Memphis', state: 'TN' }, { city: 'Portland', state: 'OR' },
  { city: 'Baltimore', state: 'MD' }, { city: 'Milwaukee', state: 'WI' }, { city: 'Albuquerque', state: 'NM' },
  { city: 'Tucson', state: 'AZ' }, { city: 'Fresno', state: 'CA' }, { city: 'Sacramento', state: 'CA' },
  { city: 'Kansas City', state: 'MO' }, { city: 'Mesa', state: 'AZ' }, { city: 'Atlanta', state: 'GA' },
  { city: 'Omaha', state: 'NE' }, { city: 'Colorado Springs', state: 'CO' }, { city: 'Raleigh', state: 'NC' },
  { city: 'Long Beach', state: 'CA' }, { city: 'Virginia Beach', state: 'VA' }, { city: 'Minneapolis', state: 'MN' },
  { city: 'Tampa', state: 'FL' }, { city: 'New Orleans', state: 'LA' }, { city: 'Arlington', state: 'TX' },
  { city: 'Bakersfield', state: 'CA' }, { city: 'Honolulu', state: 'HI' }, { city: 'Anaheim', state: 'CA' },
  { city: 'Aurora', state: 'CO' }, { city: 'Santa Ana', state: 'CA' }, { city: 'Corpus Christi', state: 'TX' },
  { city: 'Riverside', state: 'CA' }, { city: 'Lexington', state: 'KY' }, { city: 'St. Louis', state: 'MO' },
  { city: 'Pittsburgh', state: 'PA' }, { city: 'Stockton', state: 'CA' }, { city: 'St. Paul', state: 'MN' },
  { city: 'Cincinnati', state: 'OH' }, { city: 'Irvine', state: 'CA' }, { city: 'Greensboro', state: 'NC' },
  { city: 'Toledo', state: 'OH' }, { city: 'Newark', state: 'NJ' }, { city: 'Plano', state: 'TX' },
  { city: 'Henderson', state: 'NV' }, { city: 'Orlando', state: 'FL' }, { city: 'Jersey City', state: 'NJ' },
  { city: 'St. Petersburg', state: 'FL' }, { city: 'Chandler', state: 'AZ' }, { city: 'Laredo', state: 'TX' },
  { city: 'Madison', state: 'WI' }, { city: 'Durham', state: 'NC' }, { city: 'Lubbock', state: 'TX' },
  { city: 'Scottsdale', state: 'AZ' }, { city: 'Garland', state: 'TX' }, { city: 'Glendale', state: 'AZ' },
  { city: 'Reno', state: 'NV' }, { city: 'Baton Rouge', state: 'LA' }, { city: 'Chesapeake', state: 'VA' },
  { city: 'Norfolk', state: 'VA' }, { city: 'Irving', state: 'TX' }, { city: 'Fremont', state: 'CA' },
  { city: 'Richmond', state: 'VA' }, { city: 'Boise', state: 'ID' }, { city: 'San Bernardino', state: 'CA' },
  { city: 'Birmingham', state: 'AL' }, { city: 'Rochester', state: 'NY' }, { city: 'Spokane', state: 'WA' },
  { city: 'Des Moines', state: 'IA' }, { city: 'Montgomery', state: 'AL' }, { city: 'Modesto', state: 'CA' },
  { city: 'Fayetteville', state: 'NC' }, { city: 'Tacoma', state: 'WA' }, { city: 'Shreveport', state: 'LA' },
  { city: 'Akron', state: 'OH' }, { city: 'Aurora', state: 'IL' }, { city: 'Yonkers', state: 'NY' },
  { city: 'Little Rock', state: 'AR' }, { city: 'Columbus', state: 'GA' }, { city: 'Huntington Beach', state: 'CA' },
  { city: 'Glendale', state: 'CA' }, { city: 'Salt Lake City', state: 'UT' }, { city: 'Amarillo', state: 'TX' },
  { city: 'Huntsville', state: 'AL' }, { city: 'Worcester', state: 'MA' }, { city: 'Knoxville', state: 'TN' },
  { city: 'Oxnard', state: 'CA' }, { city: 'Providence', state: 'RI' }, { city: 'Oceanside', state: 'CA' },
  { city: 'Moreno Valley', state: 'CA' }, { city: 'Tempe', state: 'AZ' }, { city: 'Brownsville', state: 'TX' },
  { city: 'Santa Clarita', state: 'CA' }, { city: 'Garden Grove', state: 'CA' }, { city: 'Tallahassee', state: 'FL' },
  { city: 'Overland Park', state: 'KS' }, { city: 'Eugene', state: 'OR' }, { city: 'Fort Lauderdale', state: 'FL' },
  { city: 'Chattanooga', state: 'TN' }, { city: 'Fontana', state: 'CA' }, { city: 'Rancho Cucamonga', state: 'CA' },
  { city: 'Syracuse', state: 'NY' }, { city: 'Ontario', state: 'CA' }, { city: 'Vancouver', state: 'WA' },
  { city: 'Cape Coral', state: 'FL' }, { city: 'Sioux Falls', state: 'SD' }, { city: 'Springfield', state: 'MO' },
  { city: 'Peoria', state: 'IL' }, { city: 'Springfield', state: 'IL' }, { city: 'Elk Grove', state: 'CA' },
  { city: 'Pembroke Pines', state: 'FL' }, { city: 'Salem', state: 'OR' }, { city: 'Fort Collins', state: 'CO' },
  { city: 'Lancaster', state: 'CA' }, { city: 'Corona', state: 'CA' }, { city: 'Palmdale', state: 'CA' },
  { city: 'Sunnyvale', state: 'CA' }, { city: 'Pomona', state: 'CA' }, { city: 'Escondido', state: 'CA' },
  { city: 'Kansas City', state: 'KS' }, { city: 'Torrance', state: 'CA' }, { city: 'Paterson', state: 'NJ' },
  { city: 'Pasadena', state: 'CA' }, { city: 'Hayward', state: 'CA' }, { city: 'Bridgeport', state: 'CT' },
  { city: 'Killeen', state: 'TX' }, { city: 'McAllen', state: 'TX' }, { city: 'Savannah', state: 'GA' },
  { city: 'Jackson', state: 'MS' }, { city: 'Macon', state: 'GA' }, { city: 'Salinas', state: 'CA' },
  { city: 'Clarksville', state: 'TN' }, { city: 'Hollywood', state: 'FL' }, { city: 'Pasadena', state: 'TX' },
  { city: 'Mesquite', state: 'TX' }, { city: 'Lakewood', state: 'CO' }, { city: 'Visalia', state: 'CA' },
  { city: 'Bellevue', state: 'WA' }, { city: 'Gainesville', state: 'FL' }, { city: 'Miramar', state: 'FL' },
  { city: 'Roseville', state: 'CA' }, { city: 'Surprise', state: 'AZ' }, { city: 'Thornton', state: 'CO' },
  { city: 'Waco', state: 'TX' }, { city: 'Fullerton', state: 'CA' }, { city: 'Cedar Rapids', state: 'IA' },
  { city: 'Cary', state: 'NC' }, { city: 'Warren', state: 'MI' }, { city: 'Sterling Heights', state: 'MI' },
  { city: 'West Valley City', state: 'UT' }, { city: 'Columbia', state: 'SC' }, { city: 'New Haven', state: 'CT' },
  { city: 'Olathe', state: 'KS' }, { city: 'Hartford', state: 'CT' }, { city: 'Victorville', state: 'CA' },
  { city: 'Denton', state: 'TX' }, { city: 'Topeka', state: 'KS' }, { city: 'Murfreesboro', state: 'TN' },
  { city: 'Fargo', state: 'ND' }, { city: 'Erie', state: 'PA' }, { city: 'McKinney', state: 'TX' },
  { city: 'Boulder', state: 'CO' }, { city: 'Miami', state: 'FL' }, { city: 'Miami Beach', state: 'FL' },
  { city: 'Hialeah', state: 'FL' }, { city: 'West Palm Beach', state: 'FL' }, { city: 'Pompano Beach', state: 'FL' },
  { city: 'Coral Springs', state: 'FL' }, { city: 'Ann Arbor', state: 'MI' }, { city: 'Grand Rapids', state: 'MI' },
  { city: 'Lansing', state: 'MI' }, { city: 'Lincoln', state: 'NE' }, { city: 'Tulsa', state: 'OK' },
  { city: 'Anchorage', state: 'AK' }, { city: 'Santa Barbara', state: 'CA' }, { city: 'Santa Monica', state: 'CA' },
  { city: 'Hollywood', state: 'CA' }, { city: 'Burbank', state: 'CA' }, { city: 'Culver City', state: 'CA' },
  { city: 'West Hollywood', state: 'CA' }, { city: 'Compton', state: 'CA' }, { city: 'Inglewood', state: 'CA' },
  { city: 'Manhattan Beach', state: 'CA' }, { city: 'Redondo Beach', state: 'CA' }, { city: 'Venice', state: 'CA' },
  { city: 'Brooklyn', state: 'NY' }, { city: 'Queens', state: 'NY' }, { city: 'Bronx', state: 'NY' },
  { city: 'Staten Island', state: 'NY' }, { city: 'Buffalo', state: 'NY' }, { city: 'Albany', state: 'NY' },
  { city: 'Tempe', state: 'AZ' }, { city: 'Gilbert', state: 'AZ' }, { city: 'Peoria', state: 'AZ' },
  { city: 'Scottsdale', state: 'AZ' }, { city: 'Flagstaff', state: 'AZ' }, { city: 'Sedona', state: 'AZ' },
]

function formatPhone(digits: string): string {
  const d = digits.replace(/\D/g, '').slice(0, 10)
  if (d.length <= 3) return d
  if (d.length <= 6) return `(${d.slice(0, 3)})-${d.slice(3)}`
  return `(${d.slice(0, 3)})-${d.slice(3, 6)}-${d.slice(6, 10)}`
}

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
    if (attempt < retries) await new Promise(r => setTimeout(r, Math.pow(3, attempt - 1) * 1000))
    else throw new Error(error?.message ?? 'Upload failed')
  }
  throw new Error('Upload failed after retries')
}

async function uploadWithTimeout(bucket: string, path: string, file: File, timeoutMs = 60000): Promise<string> {
  return Promise.race([
    uploadWithRetry(bucket, path, file),
    new Promise<string>((_, reject) => setTimeout(() => reject(new Error('Upload timed out')), timeoutMs)),
  ])
}

async function uploadPrivateWithRetry(path: string, file: File, retries = 3): Promise<string> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const { data, error } = await supabase.storage
      .from('private-content')
      .upload(path, file, { upsert: true, contentType: file.type })
    if (!error && data) return data.path
    if (attempt === retries) throw error
    await new Promise(resolve => setTimeout(resolve, attempt * 1000))
  }
  throw new Error('Upload failed after retries')
}

async function compressImage(file: File, maxWidthPx = 1200, quality = 0.8): Promise<File> {
  return new Promise((resolve) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, maxWidthPx / Math.max(img.naturalWidth, img.naturalHeight))
      const w = Math.round(img.naturalWidth * scale)
      const h = Math.round(img.naturalHeight * scale)
      const canvas = document.createElement('canvas')
      canvas.width = w; canvas.height = h
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, w, h)
      canvas.toBlob(blob => {
        if (!blob) { resolve(file); return }
        resolve(new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' }))
      }, 'image/jpeg', quality)
    }
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file) }
    img.src = url
  })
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
  fontFamily: 'Inter, sans-serif', boxSizing: 'border-box',
  transition: 'border-color .15s',
}

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: '10px', fontWeight: 500,
  color: 'var(--text-muted)', marginBottom: '6px',
  textTransform: 'uppercase', letterSpacing: '0.8px',
  fontFamily: 'Inter, sans-serif',
}

const headingStyle: React.CSSProperties = {
  fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
  fontSize: '26px', color: 'var(--text)', marginBottom: '10px', lineHeight: 1.25,
}

const subStyle: React.CSSProperties = {
  fontSize: '14px', color: 'var(--text-muted)',
  fontFamily: 'Inter, sans-serif', lineHeight: 1.6, marginBottom: '28px',
}

const primaryBtn = (disabled: boolean): React.CSSProperties => ({
  width: '100%', padding: '15px', borderRadius: '12px', border: 'none',
  background: 'var(--teal)', color: '#fff', fontSize: '15px', fontWeight: 500,
  cursor: disabled ? 'not-allowed' : 'pointer',
  fontFamily: 'Inter, sans-serif',
  opacity: disabled ? 0.45 : 1, transition: 'opacity .15s',
})

const skipBtnStyle: React.CSSProperties = {
  background: 'none', border: 'none', color: 'var(--text-muted)',
  fontSize: '12px', cursor: 'pointer', fontFamily: 'Inter, sans-serif',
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
      <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textAlign: 'center' }}>Drag to reposition · Pinch to zoom</p>
      <canvas ref={canvasRef} style={{ display: 'none' }} />
      <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
        <button type="button" onClick={onCancel} style={{ flex: 1, padding: '12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '14px', cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>Cancel</button>
        <button type="button" onClick={handleConfirm} style={{ flex: 2, padding: '12px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>Use this photo</button>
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
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.6, marginBottom: '24px' }}>Make sure this is correct — you can&apos;t change your birthday later.</p>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button onClick={onCancel} style={{ flex: 1, padding: '12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '14px', cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>Cancel</button>
          <button onClick={onConfirm} style={{ flex: 2, padding: '12px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>Confirm</button>
        </div>
      </div>
    </div>
  )
}

// ── DrumPicker ────────────────────────────────────────────────────────────────

function DrumPicker({ items, labels, value, onChange }: {
  items: string[]
  labels?: string[]
  value: string
  onChange: (val: string) => void
}) {
  const ITEM_H = 36
  const selIdx = Math.max(0, items.indexOf(value))
  const [dragging, setDragging] = useState(false)
  const [rawOffset, setRawOffset] = useState(0)
  const startYRef = useRef(0)
  const startIdxRef = useRef(0)

  const clampIdx = (n: number) => Math.max(0, Math.min(items.length - 1, n))

  const onStart = (y: number) => {
    startYRef.current = y
    startIdxRef.current = selIdx
    setRawOffset(0)
    setDragging(true)
  }
  const onMove = (y: number) => {
    if (!dragging) return
    setRawOffset(y - startYRef.current)
  }
  const onEnd = (y: number) => {
    if (!dragging) return
    setDragging(false)
    const steps = -Math.round((y - startYRef.current) / ITEM_H)
    onChange(items[clampIdx(startIdxRef.current + steps)])
    setRawOffset(0)
  }

  const ty = (2 - selIdx) * ITEM_H + rawOffset
  const liveIdx = selIdx - rawOffset / ITEM_H

  return (
    <div
      style={{ height: `${ITEM_H * 5}px`, overflow: 'hidden', position: 'relative', userSelect: 'none', touchAction: 'none', cursor: 'grab' }}
      onTouchStart={e => onStart(e.touches[0].clientY)}
      onTouchMove={e => { e.preventDefault(); onMove(e.touches[0].clientY) }}
      onTouchEnd={e => onEnd(e.changedTouches[0].clientY)}
      onMouseDown={e => { e.preventDefault(); onStart(e.clientY) }}
      onMouseMove={e => { if (dragging) onMove(e.clientY) }}
      onMouseUp={e => onEnd(e.clientY)}
      onMouseLeave={e => { if (dragging) onEnd(e.clientY) }}
    >
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: `${ITEM_H * 2}px`, background: 'linear-gradient(to bottom, var(--bg), transparent)', zIndex: 2, pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: `${ITEM_H * 2}px`, background: 'linear-gradient(to top, var(--bg), transparent)', zIndex: 2, pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', top: `${ITEM_H * 2}px`, left: 0, right: 0, height: `${ITEM_H}px`, borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)', zIndex: 1, pointerEvents: 'none' }} />
      <div style={{ transform: `translateY(${ty}px)`, transition: dragging ? 'none' : 'transform 0.2s ease' }}>
        {items.map((item, i) => {
          const dist = Math.abs(i - liveIdx)
          let fSize = 13, op = 0.3, col = 'var(--text-muted)'
          if (dist < 0.5) { fSize = 20; op = 1; col = 'var(--text)' }
          else if (dist < 1.5) { fSize = 16; op = 0.6 }
          return (
            <div key={item} style={{ height: `${ITEM_H}px`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: fSize, color: col, opacity: op, fontFamily: 'Inter, sans-serif', transition: dragging ? 'none' : 'font-size 0.15s, opacity 0.15s' }}>
              {labels ? labels[i] : item}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── MediaSlot — per-slot component for screen 9 ──────────────────────────────

function MediaSlot({
  url, status, error, gifWarn, accept, onFile, onRetry, aspect, onClick: onClickProp, onInputRef,
}: {
  url: string; status: SlotStatus; error: string; gifWarn?: boolean
  accept: string; onFile: (f: File) => void; onRetry: () => void; aspect?: string
  onClick?: () => void; onInputRef?: (el: HTMLInputElement | null) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const isVideo = url && (url.includes('.mp4') || url.includes('.mov') || url.includes('.webm') || url.includes('video'))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
      <div
        onClick={() => {
          if (status === 'error') { onRetry(); return }
          if (status === 'uploading') return
          if (onClickProp) { onClickProp(); return }
          inputRef.current?.click()
        }}
        style={{
          aspectRatio: aspect ?? '3/4', borderRadius: '10px', overflow: 'hidden',
          background: status === 'error' ? 'rgba(239,68,68,0.06)' : 'var(--bg)',
          border: `1px ${status === 'error' ? 'solid' : (url || status === 'done') ? 'solid' : 'dashed'} ${status === 'error' ? 'var(--red)' : 'var(--border)'}`,
          cursor: status === 'uploading' ? 'wait' : 'pointer',
          position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <input ref={el => { (inputRef as React.MutableRefObject<HTMLInputElement | null>).current = el; if (onInputRef) onInputRef(el) }} type="file" accept={accept} style={{ display: 'none' }}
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
            <div style={{ fontSize: '10px', color: 'var(--red)', fontFamily: 'Inter, sans-serif', lineHeight: 1.3 }}>Tap to retry</div>
          </div>
        )}
        {!url && status === 'idle' && (
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <path d="M9 3v12M3 9h12" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
          </svg>
        )}
      </div>
      {error && <span style={{ fontSize: '10px', color: 'var(--red)', fontFamily: 'Inter, sans-serif' }}>{error}</span>}
      {gifWarn && !error && <span style={{ fontSize: '10px', color: '#f59e0b', fontFamily: 'Inter, sans-serif' }}>Keep GIFs under 2s</span>}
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
  const [dobMonth, setDobMonth] = useState('01')
  const [dobDay, setDobDay] = useState('01')
  const [dobYear, setDobYear] = useState(String(new Date().getFullYear() - 25))
  const [dobConfirmed, setDobConfirmed] = useState(false)
  const [showAgeModal, setShowAgeModal] = useState(false)
  const [calculatedAge, setCalculatedAge] = useState(0)
  const [cardShowAge, setCardShowAge] = useState(true)

  // Screen 5 — gender
  const [gender, setGender] = useState('')

  // Screen 6 — collab pref
  const [interestedIn, setInterestedIn] = useState<string[]>([])

  // Screen 7 — phone
  const [countryCode, setCountryCode] = useState('+1')
  const [phoneDigits, setPhoneDigits] = useState('')
  const [phoneDropdownOpen, setPhoneDropdownOpen] = useState(false)

  // Screen 6 — bio
  const [bio, setBio] = useState('')
  const [cardShowBio, setCardShowBio] = useState(true)

  // Screen 7 — location
  const [city, setCity] = useState('')
  const [stateRegion, setStateRegion] = useState('')
  const [showCityDropdown, setShowCityDropdown] = useState(false)

  // Screen 8 — discovery cards
  const [cardUrls, setCardUrls] = useState<string[]>(Array(6).fill(''))
  const [cardStatuses, setCardStatuses] = useState<SlotStatus[]>(Array(6).fill('idle'))
  const [cardErrors, setCardErrors] = useState<string[]>(Array(6).fill(''))
  const [cardGifWarn, setCardGifWarn] = useState<boolean[]>(Array(6).fill(false))
  const cardRetryFiles = useRef<(File | null)[]>(Array(6).fill(null))
  const cardMultiRef = useRef<HTMLInputElement | null>(null)
  const cardSlotRefs = useRef<(HTMLInputElement | null)[]>(Array(6).fill(null))
  const cardUrlsRef = useRef<string[]>(Array(6).fill(''))

  // Screen 9 — height
  const [heightFeet, setHeightFeet] = useState('')
  const [heightInches, setHeightInches] = useState('')
  const [cardShowHeight, setCardShowHeight] = useState(false)

  // Location popup
  const [showLocationPopup, setShowLocationPopup] = useState(false)
  const [locationLoading, setLocationLoading] = useState(false)

  // Screen 13 — verification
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
  const [xHandleTouched, setXHandleTouched] = useState(false)
  const [onlyfansHandleTouched, setOnlyfansHandleTouched] = useState(false)
  const [additionalHandles, setAdditionalHandles] = useState<{platform: string; isOther: boolean; siteName: string; handle: string; touched: boolean}[]>([])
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
    if (step === 13 && !capturedDataUrl) startCamera()
    return () => { if (step === 13) stopCamera() }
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
        supabase.rpc('get_my_profile'),
        supabase.from('creator_listings').select('*').eq('profile_id', user.id).maybeSingle(),
      ])
      if (ld?.setup_complete) { router.push('/discover'); return }

      if (pd) {
        if (pd.avatar_url) setAvatarUrl(pd.avatar_url)
        if (pd.display_name) setDisplayName(pd.display_name)
        if ((pd as any)?.date_of_birth) {
          const [y, m, d] = ((pd as any).date_of_birth as string).split('-')
          setDobYear(y); setDobMonth(m); setDobDay(d); setDobConfirmed(true)
        }
        if ((pd as any).card_show_age != null) setCardShowAge((pd as any).card_show_age)
        if ((pd as any)?.phone) {
          const raw = ((pd as any).phone as string).trim()
          const matched = COUNTRY_CODES.find(c => raw.startsWith(c.code))
          if (matched) {
            setCountryCode(matched.code)
            setPhoneDigits(raw.slice(matched.code.length).replace(/\D/g, '').slice(0, 10))
          } else {
            setPhoneDigits(raw.replace(/\D/g, '').slice(0, 10))
          }
        }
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
        if ((pd as any).gender) setGender((pd as any).gender)
        if (Array.isArray((pd as any).interested_in)) setInterestedIn((pd as any).interested_in)
        if (Array.isArray(pd.discovery_card_urls) && pd.discovery_card_urls.length) {
          const arr = [...pd.discovery_card_urls as string[]]; while (arr.length < 6) arr.push('')
          setCardUrls(arr); setCardStatuses(arr.map(u => u ? 'done' : 'idle'))
        }
        if ((pd as any)?.verification_selfie_url) { setSelfieUrl((pd as any).verification_selfie_url); setSelfieUploaded(true); setSelfieStatus('done') }
      }

      // Resume waterfall
      let start = 1
      if (pd?.display_name) start = 4
      if ((pd as any)?.date_of_birth) start = 5
      if ((pd as any)?.gender) start = 6
      if (Array.isArray((pd as any)?.interested_in) && (pd as any).interested_in.length > 0) start = 7
      if ((pd as any)?.phone) start = 8
      if (pd?.bio && (pd.bio as string).length > 0) start = 9
      if (pd?.city) start = 10
      if (pd?.discovery_card_urls && Array.isArray(pd.discovery_card_urls) && (pd.discovery_card_urls as string[]).filter(Boolean).length > 0) start = 11
      if ((pd as any)?.verification_selfie_url) start = 13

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
    const fullPhone = phoneDigits ? `${countryCode}${phoneDigits}` : null
    const { error: e } = await supabase.from('profiles').update({ phone: fullPhone } as any).eq('id', user!.id)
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

  const saveHeight = async (): Promise<string | null> => {
    const ft = parseFloat(heightFeet) || 0, inc = parseFloat(heightInches) || 0
    const cm = ft > 0 || inc > 0 ? Math.round(ft * 30.48 + inc * 2.54) : null
    const { error: e } = await supabase.from('profiles').update({ height_cm: cm, card_show_height: cardShowHeight } as any).eq('id', user!.id)
    return e?.message ?? null
  }

  const saveGender = async (): Promise<string | null> => {
    const { error: e } = await (supabase as any).from('profiles').update({ gender }).eq('id', user!.id)
    return e?.message ?? null
  }

  const saveInterestedIn = async (): Promise<string | null> => {
    const { error: e } = await (supabase as any).from('profiles').update({ interested_in: interestedIn }).eq('id', user!.id)
    return e?.message ?? null
  }

  const handleEnableLocation = () => {
    setLocationLoading(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await (supabase as any).from('profiles').update({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        }).eq('id', user!.id)
        setLocationLoading(false)
        setShowLocationPopup(false)
        goLive()
      },
      async () => {
        try {
          const q = [city.trim(), stateRegion.trim()].filter(Boolean).join(', ')
          if (q) {
            const resp = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q + ', USA')}&format=json&limit=1`)
            const data = await resp.json()
            if (data?.[0]?.lat && data?.[0]?.lon) {
              await (supabase as any).from('profiles').update({
                latitude: parseFloat(data[0].lat),
                longitude: parseFloat(data[0].lon),
              }).eq('id', user!.id)
            }
          }
        } catch { /* non-critical */ }
        setLocationLoading(false)
        setShowLocationPopup(false)
        goLive()
      },
    )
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

  useEffect(() => { cardUrlsRef.current = cardUrls }, [cardUrls])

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
      const toUpload = !isGif ? await compressImage(file, 1200, 0.82) : file
      const url = await uploadWithTimeout('content', `${user!.id}/cards/${Date.now()}-${toUpload.name}`, toUpload, 60000)
      const newCardUrls = [...cardUrlsRef.current]
      newCardUrls[i] = url
      cardUrlsRef.current = newCardUrls
      setCardUrls(newCardUrls)
      const { error: saveErr } = await supabase
        .from('profiles')
        .update({ discovery_card_urls: newCardUrls.filter(Boolean) } as any)
        .eq('id', user!.id)
      if (saveErr) console.error('Failed to save discovery card:', saveErr)
      setCardStatuses(p => { const n = [...p]; n[i] = 'done'; return n })
    } catch (e: any) {
      setCardErrors(p => { const n = [...p]; n[i] = e.message ?? 'Upload failed'; return n })
      setCardStatuses(p => { const n = [...p]; n[i] = 'error'; return n })
    }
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
      const path = await uploadPrivateWithRetry(`${user!.id}/verification/selfie-${Date.now()}.jpg`, file)
      await supabase.from('profiles').update({ verification_selfie_url: path } as any).eq('id', user!.id)
      setSelfieUrl(path); setSelfieUploaded(true); setSelfieStatus('done')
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
      stopCamera()
      await supabase.from('profiles').update({ setup_step: 14 } as any).eq('id', user!.id)
      setStep(14); window.scrollTo(0, 0)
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
      await supabase.from('profiles').update({ setup_step: 14 } as any).eq('id', user!.id)
      authenticatedPost('/api/notify/welcome', {}).catch(() => {})
      router.push('/discover')
    } catch (e: any) {
      setError(e.message ?? 'Something went wrong'); setSaving(false)
    }
  }

  // ── back ────────────────────────────────────────────────────────────────────

  const goBack = () => {
    setError('')
    if (step === 13) stopCamera()
    const prev = step - 1
    setStep(Math.max(1, prev)); window.scrollTo(0, 0)
  }

  // ── render guard ────────────────────────────────────────────────────────────

  if (authLoading || initializing) return <AuthLoadingScreen />

  const wordCount = countWords(bio)
  const wordsLeft = 150 - wordCount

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

      {/* Confetti — screen 14 only */}
      {step === 14 && (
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
              <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: '10px', padding: '10px 14px', marginBottom: '20px', fontSize: '13px', color: 'var(--red)', fontFamily: 'Inter, sans-serif' }}>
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
                <p style={{ fontSize: '15px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.65, maxWidth: '300px', marginBottom: '44px' }}>CollabX connects you with bookers, studios and fans. This takes about 5 minutes.</p>
                <button onClick={() => { setError(''); setStep(2); window.scrollTo(0, 0) }} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '99px', padding: '15px 48px', fontSize: '16px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Inter, sans-serif', width: '100%', maxWidth: '280px' }}>Get Started →</button>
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
                      {avatarUrl && photoStatus === 'done' && <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(0,0,0,0.5)', padding: '6px 0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><span style={{ fontSize: '11px', color: '#fff', fontFamily: 'Inter, sans-serif' }}>Tap to change</span></div>}
                    </div>
                    <input ref={photoInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { if (e.target.files?.[0]) handlePhotoFile(e.target.files[0]); e.target.value = '' }} />
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textAlign: 'center' }}>JPG, PNG or WebP · Max 10MB</p>
                  </div>
                )}
                {!cropFile && <button onClick={() => advanceTo(3, savePhoto)} disabled={saving || photoStatus === 'uploading'} style={{ width: '100%', padding: '15px', borderRadius: '12px', border: avatarUrl ? 'none' : '1px solid var(--border)', background: avatarUrl ? 'var(--teal)' : 'var(--card)', color: avatarUrl ? '#fff' : 'var(--text-muted)', fontSize: '15px', fontWeight: 500, cursor: saving || photoStatus === 'uploading' ? 'not-allowed' : 'pointer', fontFamily: 'Inter, sans-serif', marginTop: '28px', opacity: saving || photoStatus === 'uploading' ? 0.6 : 1 }}>{saving ? 'Saving…' : avatarUrl ? 'Next →' : 'Skip for now →'}</button>}
              </div>
            )}

            {/* ── Screen 3: Name ── */}
            {step === 3 && (
              <div>
                <h2 style={headingStyle}>What should bookers call you?</h2>
                <p style={subStyle}>This is your public display name on CollabX.</p>
                <input ref={nameInputRef} type="text" value={displayName} onChange={e => setDisplayName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && displayName.trim().length >= 2) advanceTo(4, saveName) }} placeholder="Your name or alias" style={{ ...inputStyle, fontSize: '18px', padding: '14px 16px' }} autoComplete="off" />
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginTop: '8px' }}>This is how you appear on your profile card and in search.</p>
                <button onClick={() => advanceTo(4, saveName)} disabled={displayName.trim().length < 2 || saving} style={{ ...primaryBtn(displayName.trim().length < 2 || saving), marginTop: '28px' }}>{saving ? 'Saving…' : 'Next →'}</button>
              </div>
            )}

            {/* ── Screen 4: Birthday ── */}
            {step === 4 && (
              <div>
                <h2 style={headingStyle}>When&apos;s your birthday?</h2>
                <p style={subStyle}>You must be 18+ to create a profile. This isn&apos;t shown publicly unless you choose.</p>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.4fr', gap: '10px', marginBottom: '20px' }}>
                  <div>
                    <label style={{ ...labelStyle, textAlign: 'center', display: 'block' }}>Month</label>
                    <DrumPicker items={MONTH_ITEMS} labels={MONTH_LABELS} value={dobMonth} onChange={v => { setDobMonth(v); setDobConfirmed(false); setError('') }} />
                  </div>
                  <div>
                    <label style={{ ...labelStyle, textAlign: 'center', display: 'block' }}>Day</label>
                    <DrumPicker items={DAY_ITEMS} value={dobDay} onChange={v => { setDobDay(v); setDobConfirmed(false); setError('') }} />
                  </div>
                  <div>
                    <label style={{ ...labelStyle, textAlign: 'center', display: 'block' }}>Year</label>
                    <DrumPicker items={YEAR_ITEMS} value={dobYear} onChange={v => { setDobYear(v); setDobConfirmed(false); setError('') }} />
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px', marginBottom: '28px' }}>
                  <div><div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>Show my age on my profile</div><div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginTop: '2px' }}>Visible on your profile card</div></div>
                  <Toggle on={cardShowAge} onToggle={() => setCardShowAge(p => !p)} />
                </div>
                <button onClick={handleDobNext} disabled={!dobValid() || saving} style={primaryBtn(!dobValid() || saving)}>{saving ? 'Saving…' : 'Next →'}</button>
                {showAgeModal && <AgeConfirmModal age={calculatedAge} onConfirm={confirmDob} onCancel={() => setShowAgeModal(false)} />}
              </div>
            )}

            {/* ── Screen 5: Gender ── */}
            {step === 5 && (
              <div>
                <h2 style={headingStyle}>How do you identify?</h2>
                <p style={subStyle}>Helps bookers and fans find the right match for their needs.</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '28px' }}>
                  {(['Male', 'Female', 'Non-binary', 'Prefer not to say'] as const).map(opt => {
                    const val = opt.toLowerCase().replace(/ /g, '_')
                    return (
                      <button key={opt} type="button" onClick={() => setGender(val)} style={{
                        width: '100%', padding: '14px 16px', borderRadius: '12px',
                        border: `1px solid ${gender === val ? 'var(--teal)' : 'var(--border)'}`,
                        background: gender === val ? 'rgba(13,148,136,0.08)' : 'transparent',
                        color: 'var(--text)', fontSize: '15px', cursor: 'pointer',
                        fontFamily: 'Inter, sans-serif', textAlign: 'left',
                        transition: 'border-color .15s, background .15s',
                      }}>{opt}</button>
                    )
                  })}
                </div>
                <button onClick={() => advanceTo(6, saveGender)} disabled={!gender || saving} style={primaryBtn(!gender || saving)}>
                  {saving ? 'Saving…' : 'Next →'}
                </button>
              </div>
            )}

            {/* ── Screen 6: Collab Pref ── */}
            {step === 6 && (
              <div>
                <h2 style={headingStyle}>Who are you open to collaborating with?</h2>
                <p style={subStyle}>Select all that apply. You can change this anytime.</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '28px' }}>
                  {([{ label: 'Men', val: 'men' }, { label: 'Women', val: 'women' }, { label: 'Everyone', val: 'everyone' }] as const).map(({ label, val }) => {
                    const isSelected = val === 'everyone'
                      ? interestedIn.length === 2 && interestedIn.includes('men') && interestedIn.includes('women')
                      : interestedIn.includes(val)
                    return (
                      <button key={val} type="button" onClick={() => {
                        if (val === 'everyone') {
                          setInterestedIn(['men', 'women'])
                        } else {
                          setInterestedIn(prev => prev.includes(val) ? prev.filter(v => v !== val) : [...prev, val])
                        }
                      }} style={{
                        width: '100%', padding: '14px 16px', borderRadius: '12px',
                        border: `1px solid ${isSelected ? 'var(--teal)' : 'var(--border)'}`,
                        background: isSelected ? 'rgba(13,148,136,0.08)' : 'transparent',
                        color: 'var(--text)', fontSize: '15px', cursor: 'pointer',
                        fontFamily: 'Inter, sans-serif', textAlign: 'left',
                        transition: 'border-color .15s, background .15s',
                      }}>{label}</button>
                    )
                  })}
                </div>
                <button onClick={() => advanceTo(7, saveInterestedIn)} disabled={interestedIn.length === 0 || saving} style={primaryBtn(interestedIn.length === 0 || saving)}>
                  {saving ? 'Saving…' : 'Next →'}
                </button>
              </div>
            )}

            {/* ── Screen 7: Phone ── */}
            {step === 7 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '28px' }}>
                  <h2 style={{ ...headingStyle, marginBottom: 0 }}>What&apos;s your number?</h2>
                  <button onClick={() => advanceTo(8)} style={skipBtnStyle}>Skip</button>
                </div>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '28px' }}>
                  {/* Country code picker */}
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => setPhoneDropdownOpen(p => !p)}
                      style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '14px 10px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', fontSize: '15px', color: 'var(--text)', cursor: 'pointer', fontFamily: 'Inter, sans-serif', whiteSpace: 'nowrap', boxSizing: 'border-box' }}
                    >
                      <span>{COUNTRY_CODES.find(c => c.code === countryCode)?.flag ?? '🇺🇸'}</span>
                      <span style={{ fontSize: '13px' }}>{countryCode}</span>
                      <span style={{ fontSize: '9px', color: 'var(--text-muted)' }}>▾</span>
                    </button>
                    {phoneDropdownOpen && (
                      <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '10px', zIndex: 300, maxHeight: '220px', overflowY: 'auto', minWidth: '200px' }}>
                        {COUNTRY_CODES.map(c => (
                          <button
                            key={c.code}
                            type="button"
                            onClick={() => { setCountryCode(c.code); setPhoneDropdownOpen(false) }}
                            style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '10px 14px', background: c.code === countryCode ? 'rgba(192,132,252,0.1)' : 'none', border: 'none', color: 'var(--text)', fontSize: '13px', cursor: 'pointer', textAlign: 'left', fontFamily: 'Inter, sans-serif' }}
                          >
                            <span>{c.flag}</span>
                            <span>{c.code}</span>
                            <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>{c.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {/* Phone number input */}
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={formatPhone(phoneDigits)}
                    onChange={e => setPhoneDigits(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    onKeyDown={e => { if (e.key === 'Enter') advanceTo(8, savePhone) }}
                    placeholder="(555)-555-5555"
                    style={{ ...inputStyle, fontSize: '18px', padding: '14px 16px', flex: 1 }}
                    autoFocus
                  />
                </div>
                <button onClick={() => advanceTo(8, savePhone)} disabled={saving || (phoneDigits.length > 0 && phoneDigits.length < 10)} style={primaryBtn(saving || (phoneDigits.length > 0 && phoneDigits.length < 10))}>{saving ? 'Saving…' : 'Next →'}</button>
              </div>
            )}

            {/* ── Screen 8: Bio ── */}
            {step === 8 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <h2 style={{ ...headingStyle, marginBottom: 0 }}>Describe yourself</h2>
                  <button onClick={() => advanceTo(9)} style={skipBtnStyle}>Skip</button>
                </div>
                <p style={subStyle}>Tell bookers about your style, what you offer, and what makes you unique.</p>
                <textarea value={bio} onChange={e => { if (countWords(e.target.value) <= 150) setBio(e.target.value) }} onBlur={e => setBio(sanitizeBio(e.target.value))} placeholder="I'm a model based in LA specializing in editorial and lifestyle shoots…" rows={6} style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', marginBottom: '20px' }}>
                  <p style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>Handles and links are removed automatically</p>
                  <p style={{ fontSize: '10px', color: wordsLeft < 20 ? 'var(--red)' : 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>{wordsLeft} words left</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px', marginBottom: '28px' }}>
                  <div><div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>Show bio preview on my profile</div><div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginTop: '2px' }}>Visible on your profile card</div></div>
                  <Toggle on={cardShowBio} onToggle={() => setCardShowBio(p => !p)} />
                </div>
                <button onClick={() => advanceTo(9, saveBio)} disabled={saving} style={primaryBtn(saving)}>{saving ? 'Saving…' : 'Next →'}</button>
              </div>
            )}

            {/* ── Screen 9: Location ── */}
            {step === 9 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <h2 style={{ ...headingStyle, marginBottom: 0 }}>Where are you based?</h2>
                  <button onClick={() => advanceTo(10)} style={skipBtnStyle}>Skip</button>
                </div>
                <p style={subStyle}>Helps bookers and studios find you locally.</p>
                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '12px', marginBottom: '28px' }}>
                  <div style={{ position: 'relative' }}>
                    <label style={labelStyle}>City</label>
                    <input
                      type="text"
                      value={city}
                      onChange={e => { setCity(e.target.value); setShowCityDropdown(true) }}
                      onKeyDown={e => { if (e.key === 'Enter') { setShowCityDropdown(false); advanceTo(10, saveLocation) } if (e.key === 'Escape') setShowCityDropdown(false) }}
                      onBlur={() => setTimeout(() => setShowCityDropdown(false), 160)}
                      onFocus={() => { if (city.length >= 2) setShowCityDropdown(true) }}
                      placeholder="Los Angeles"
                      style={inputStyle}
                      autoFocus
                    />
                    {showCityDropdown && city.length >= 2 && (() => {
                      const q = city.toLowerCase()
                      const matches = US_CITIES.filter(c => c.city.toLowerCase().startsWith(q) || c.city.toLowerCase().includes(q)).slice(0, 6)
                      return matches.length > 0 ? (
                        <div style={{ position: 'absolute', top: 'calc(100% + 2px)', left: 0, right: 0, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '10px', zIndex: 200, overflow: 'hidden' }}>
                          {matches.map((m, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onMouseDown={() => { setCity(m.city); setStateRegion(m.state); setShowCityDropdown(false) }}
                              style={{ display: 'block', width: '100%', padding: '10px 14px', background: 'none', border: 'none', color: 'var(--text)', fontSize: '14px', cursor: 'pointer', textAlign: 'left', fontFamily: 'Inter, sans-serif' }}
                            >
                              {m.city}, <span style={{ color: 'var(--text-muted)' }}>{m.state}</span>
                            </button>
                          ))}
                        </div>
                      ) : null
                    })()}
                  </div>
                  <div><label style={labelStyle}>State / Region</label><input type="text" value={stateRegion} onChange={e => setStateRegion(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') advanceTo(10, saveLocation) }} placeholder="CA" style={inputStyle} /></div>
                </div>
                <button onClick={() => advanceTo(10, saveLocation)} disabled={saving || (city.trim().length > 0 && city.trim().length < 2)} style={primaryBtn(saving || (city.trim().length > 0 && city.trim().length < 2))}>{saving ? 'Saving…' : 'Next →'}</button>
              </div>
            )}

            {/* ── Screen 10: Discovery Cards ── */}
            {step === 10 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <div><h2 style={{ ...headingStyle, marginBottom: '6px' }}>Add your swipe photos</h2><p style={{ ...subStyle, marginBottom: 0 }}>These appear on the Discover deck. Photos and short GIFs only.</p></div>
                  <button onClick={() => advanceTo(11)} style={skipBtnStyle}>Skip</button>
                </div>
                <input
                  ref={cardMultiRef}
                  type="file"
                  accept="image/*"
                  multiple
                  style={{ display: 'none' }}
                  onChange={e => {
                    if (!e.target.files?.length) return
                    const emptySlots = cardUrls
                      .map((url, i) => (!url && cardStatuses[i] !== 'uploading') ? i : -1)
                      .filter(i => i >= 0)
                    Array.from(e.target.files!).slice(0, emptySlots.length).forEach((file, j) => {
                      uploadCardFile(emptySlots[j], file)
                    })
                    e.target.value = ''
                  }}
                />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginTop: '24px', marginBottom: '28px' }}>
                  {cardUrls.map((url, i) => (
                    <MediaSlot
                      key={i} url={url} status={cardStatuses[i]} error={cardErrors[i]} gifWarn={cardGifWarn[i]}
                      accept="image/*" aspect="3/4"
                      onFile={f => uploadCardFile(i, f)}
                      onRetry={() => { if (cardRetryFiles.current[i]) uploadCardFile(i, cardRetryFiles.current[i]!) }}
                      onInputRef={el => { cardSlotRefs.current[i] = el }}
                      onClick={() => {
                        if (cardStatuses[i] === 'uploading') return
                        if (cardUrls[i]) {
                          if (!window.confirm('Replace this photo?')) return
                          cardSlotRefs.current[i]?.click()
                        } else {
                          cardMultiRef.current?.click()
                        }
                      }}
                    />
                  ))}
                </div>
                <button onClick={() => advanceTo(11)} disabled={saving} style={primaryBtn(saving)}>{saving ? 'Saving…' : 'Next →'}</button>
              </div>
            )}

            {/* ── Screen 11: About You (height) ── */}
            {step === 11 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <h2 style={{ ...headingStyle, marginBottom: 0 }}>A little more about you</h2>
                  <button onClick={() => advanceTo(12)} style={skipBtnStyle}>Skip</button>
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
                  <div><div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>Show my height on my profile</div><div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginTop: '2px' }}>Visible on your profile card</div></div>
                  <Toggle on={cardShowHeight} onToggle={() => setCardShowHeight(p => !p)} />
                </div>
                <button onClick={() => advanceTo(12, saveHeight)} disabled={saving || (!!heightFeet && (parseInt(heightFeet) < 3 || parseInt(heightFeet) > 8))} style={primaryBtn(saving || (!!heightFeet && (parseInt(heightFeet) < 3 || parseInt(heightFeet) > 8)))}>{saving ? 'Saving…' : 'Next →'}</button>
              </div>
            )}

            {/* ── Screen 12: Booking Fees ── */}
            {step === 12 && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', paddingTop: '20px' }}>
                <div style={{ marginBottom: '28px' }}>
                  <svg width="56" height="56" viewBox="0 0 56 56" fill="none">
                    <rect x="4" y="12" width="48" height="38" rx="8" fill="rgba(155,92,246,0.1)" stroke="var(--teal)" strokeWidth="1.5"/>
                    <rect x="4" y="12" width="48" height="14" rx="8" fill="rgba(155,92,246,0.18)"/>
                    <rect x="4" y="20" width="48" height="6" fill="rgba(155,92,246,0.18)"/>
                    <line x1="18" y1="4" x2="18" y2="20" stroke="var(--teal)" strokeWidth="2" strokeLinecap="round"/>
                    <line x1="38" y1="4" x2="38" y2="20" stroke="var(--teal)" strokeWidth="2" strokeLinecap="round"/>
                    <circle cx="18" cy="36" r="3" fill="var(--teal)"/>
                    <circle cx="28" cy="36" r="3" fill="var(--teal)"/>
                    <circle cx="38" cy="36" r="3" fill="var(--teal)"/>
                  </svg>
                </div>
                <h2 style={headingStyle}>Set up your booking fees later</h2>
                <p style={{ ...subStyle, maxWidth: '320px' }}>Head to <strong style={{ color: 'var(--text)' }}>Manage Bookings</strong> in your Me tab after going live to set your rates for agencies, fans, and other creators.</p>
                <button onClick={() => advanceTo(13)} disabled={saving} style={{ ...primaryBtn(false), maxWidth: '320px', marginTop: '8px' }}>Next →</button>
              </div>
            )}

            {/* ── Screen 13: Verification ── */}
            {step === 13 && (
              <div>
                <h2 style={headingStyle}>Let people know it&apos;s really you</h2>
                <p style={subStyle}>Get a gold checkmark on your profile.</p>

                {/* Camera selfie */}
                <div style={{ marginBottom: '28px' }}>
                  <label style={labelStyle}>Selfie verification</label>
                  {cameraError && (
                    <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: '10px', padding: '12px', marginBottom: '12px', fontSize: '13px', color: 'var(--red)', fontFamily: 'Inter, sans-serif' }}>
                      {cameraError}
                      <button onClick={startCamera} style={{ display: 'block', marginTop: '8px', background: 'none', border: 'none', color: 'var(--teal)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Inter, sans-serif', padding: 0 }}>Try again</button>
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
                          <button onClick={takePhoto} style={{ padding: '12px 28px', borderRadius: '99px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>Take Photo</button>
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
                            <button onClick={retakePhoto} style={{ padding: '11px 20px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>Retake</button>
                            <button onClick={uploadSelfie} style={{ padding: '11px 24px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '13px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>Looks good</button>
                          </div>
                        )}
                        {selfieStatus === 'uploading' && <SpinnerIcon size={24} />}
                        {selfieStatus === 'done' && <span style={{ fontSize: '13px', color: 'var(--teal)', fontFamily: 'Inter, sans-serif' }}>✓ Selfie uploaded</span>}
                        {selfieStatus === 'error' && <button onClick={uploadSelfie} style={{ background: 'none', border: 'none', color: 'var(--red)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>Upload failed — tap to retry</button>}
                      </>
                    )}
                  </div>
                  {!capturedDataUrl && <canvas ref={captureCanvasRef} width={200} height={200} style={{ display: 'none' }} />}
                </div>

                {/* Platform handles */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '28px' }}>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginBottom: '4px' }}>Optional — add your social handles to help us verify you faster.</p>
                  <div><label style={labelStyle}>X / Twitter username</label><div style={{ position: 'relative' }}><input type="text" value={xHandle} onChange={e => setXHandle(e.target.value)} onBlur={() => setXHandleTouched(true)} placeholder="@handle" style={{ ...inputStyle, paddingRight: '38px' }} />{xHandleTouched && xHandle.trim() && <InputCheck />}</div></div>
                  <div><label style={labelStyle}>OnlyFans username</label><div style={{ position: 'relative' }}><input type="text" value={onlyfansHandle} onChange={e => setOnlyfansHandle(e.target.value)} onBlur={() => setOnlyfansHandleTouched(true)} placeholder="username" style={{ ...inputStyle, paddingRight: '38px' }} />{onlyfansHandleTouched && onlyfansHandle.trim() && <InputCheck />}</div></div>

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
                                }} style={{ display: 'block', width: '100%', padding: '10px 14px', background: 'none', border: 'none', color: 'var(--text)', fontSize: '13px', cursor: 'pointer', textAlign: 'left', fontFamily: 'Inter, sans-serif' }}>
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
                            <div style={{ position: 'relative' }}>
                              <input type="text" value={h.handle} onChange={e => setAdditionalHandles(prev => prev.map((item, j) => j === i ? { ...item, handle: e.target.value } : item))} onBlur={() => setAdditionalHandles(prev => prev.map((item, j) => j === i ? { ...item, touched: true } : item))} placeholder="username" style={{ ...inputStyle, fontSize: '13px', paddingRight: '36px' }} />
                              {h.touched && h.handle.trim() && <InputCheck />}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}

                  {additionalHandles.length < 4 && (
                    <button type="button" onClick={() => setAdditionalHandles(prev => [...prev, { platform: '', isOther: false, siteName: '', handle: '', touched: false }])} style={{ padding: '11px 16px', borderRadius: '10px', border: '1px dashed var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Inter, sans-serif', textAlign: 'left' }}>+ Add another platform</button>
                  )}
                </div>

                <button onClick={submitVerification} disabled={!selfieUploaded || verificationSubmitting} style={primaryBtn(!selfieUploaded || verificationSubmitting)}>
                  {verificationSubmitting ? 'Submitting…' : 'Submit for Verification'}
                </button>
                <button onClick={() => { stopCamera(); advanceTo(14) }} style={{ width: '100%', marginTop: '12px', background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Inter, sans-serif', textDecoration: 'underline', textUnderlineOffset: '3px', padding: '8px 0' }}>
                  Skip for now — you can verify later from your Me tab
                </button>
              </div>
            )}

            {/* ── Screen 14: Go Live ── */}
            {step === 14 && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', paddingTop: '20px', paddingBottom: '40px' }}>
                <div style={{ width: '100px', height: '100px', borderRadius: '24px', overflow: 'hidden', background: '#040404', marginBottom: '32px', animation: 'logoGlow 2s ease-in-out infinite alternate' }}>
                  <img src="/fox-logo.png" alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
                <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '28px', color: 'var(--text)', marginBottom: '12px', lineHeight: 1.25 }}>
                  You&apos;re live on CollabX
                </h1>
                <p style={{ fontSize: '15px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.65, marginBottom: '16px' }}>
                  Bookers can now discover and book you.
                </p>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.7, maxWidth: '320px', marginBottom: '16px' }}>
                  Head to your Me tab and turn on <strong style={{ color: 'var(--text)' }}>Available Now</strong> if you&apos;re open to immediate bookings. The green dot means you&apos;re active right now — that&apos;s different from being live.
                </p>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.7, maxWidth: '320px', marginBottom: '40px' }}>
                  You can also upload preview content and exclusive content from the Content tab in your Me page.
                </p>
                <button onClick={() => setShowLocationPopup(true)} disabled={saving} style={{ ...primaryBtn(saving), maxWidth: '320px' }}>
                  {saving ? 'Going live…' : 'Start Discovering →'}
                </button>

                {showLocationPopup && (
                  <div style={{ position: 'fixed', inset: 0, zIndex: 800, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
                    <div style={{ background: 'var(--card)', borderRadius: '16px', padding: '28px 24px', width: '100%', maxWidth: '340px', border: '1px solid var(--border)', textAlign: 'center' }}>
                      <div style={{ width: '48px', height: '48px', borderRadius: '12px', overflow: 'hidden', margin: '0 auto 16px' }}>
                        <img src="/fox-logo.png" alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      </div>
                      <h3 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '10px' }}>Enable location?</h3>
                      <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.6, marginBottom: '24px' }}>
                        CollabX uses your location to show nearby creators and help local bookers find you.
                      </p>
                      <button
                        onClick={handleEnableLocation}
                        disabled={locationLoading}
                        style={{ ...primaryBtn(locationLoading), marginBottom: '10px' }}
                      >
                        {locationLoading ? 'Getting location…' : 'Enable Location'}
                      </button>
                      <button
                        onClick={() => { setShowLocationPopup(false); goLive() }}
                        style={{ width: '100%', background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Inter, sans-serif', padding: '10px 0' }}
                      >
                        Skip
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

          </div>
        </div>
      </div>
    </>
  )
}
