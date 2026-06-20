'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { getTier, getTierColor, getTierTextColor, getNextTier, getNextTierThreshold } from '@/lib/tiers'
import { MediaViewer, ViewerItem, isVideoUrl } from '@/components/MediaViewer'

declare global { interface Window { __collabxUploading?: boolean } }

// ─── Upload helpers ────────────────────────────────────────────────────────────

type SlotStatus = 'idle' | 'uploading' | 'done' | 'error'

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm']

function validateFile(file: File): string | null {
  if (file.size > 10 * 1024 * 1024) return 'Max 10MB per image'
  if (!ALLOWED_TYPES.includes(file.type)) return 'JPG, PNG, GIF or WebP only'
  return null
}

function validateFileMedia(file: File): string | null {
  const isVideo = ALLOWED_VIDEO_TYPES.includes(file.type)
  if (isVideo && file.size > 100 * 1024 * 1024) return 'Max 100MB per video'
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

async function uploadWithTimeout(bucket: string, path: string, file: File): Promise<string> {
  return Promise.race([
    uploadWithRetry(bucket, path, file),
    new Promise<string>((_, reject) => setTimeout(() => reject(new Error('Upload timed out')), 30000)),
  ])
}

// ─── DarkToggle ────────────────────────────────────────────────────────────────

function DarkToggle() {
  const [dark, setDark] = useState(true)
  useEffect(() => { setDark(document.documentElement.classList.contains('dark')) }, [])
  const toggle = () => {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('cx-dark', next ? '1' : '0')
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 0', borderBottom: '1px solid var(--border)' }}>
      <div>
        <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Dark Mode</div>
        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '1px' }}>Adjust appearance</div>
      </div>
      <button onClick={toggle} style={{ width: '44px', height: '24px', borderRadius: '12px', border: 'none', cursor: 'pointer', position: 'relative', flexShrink: 0, background: dark ? 'var(--teal)' : 'var(--border)', transition: 'background .2s' }}>
        <div style={{ width: '18px', height: '18px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', transition: 'left .2s', left: dark ? '23px' : '3px' }} />
      </button>
    </div>
  )
}

// ─── AvatarUpload ──────────────────────────────────────────────────────────────

function AvatarUpload({ userId, avatarUrl, displayName, onUpload }: {
  userId: string; avatarUrl: string | null; displayName: string | null; onUpload: (url: string) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [hover, setHover] = useState(false)

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const ext = file.name.split('.').pop() ?? 'jpg'
      const path = `${userId}/avatar.${ext}`
      const { error: upErr } = await supabase.storage.from('avatars').upload(path, file, { upsert: true })
      if (upErr) throw upErr
      const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path)
      const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`
      await supabase.from('profiles').update({ avatar_url: publicUrl }).eq('id', userId)
      onUpload(publicUrl)
    } catch (e: any) { console.error('avatar upload error:', e) }
    finally { setUploading(false) }
  }

  return (
    <div style={{ position: 'relative', width: '72px', height: '72px', flexShrink: 0 }}>
      <div
        onClick={() => !uploading && fileRef.current?.click()}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        style={{ width: '72px', height: '72px', borderRadius: '50%', background: 'var(--card)', border: '2px solid var(--border)', overflow: 'hidden', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '26px', color: 'var(--text-muted)' }}>
            {displayName?.[0]?.toUpperCase() ?? '?'}
          </span>
        )}
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: hover || uploading ? 1 : 0, transition: 'opacity .15s' }}>
          <span style={{ fontSize: '11px', color: '#fff', fontFamily: 'Space Grotesk, sans-serif' }}>{uploading ? '…' : 'Edit'}</span>
        </div>
      </div>
      <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} style={{ display: 'none' }} />
    </div>
  )
}

// ─── Main page ─────────────────────────────────────────────────────────────────

type CreatorTab = 'content' | 'bookings' | 'info'

export default function MyProfilePage() {
  const { user, profile, loading, refreshProfile, signOut } = useAuth()
  const router = useRouter()

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<CreatorTab>('content')

  // Creator stats
  const [monthEarnings, setMonthEarnings] = useState(0)
  const [monthBookings, setMonthBookings]  = useState(0)
  const [rosterCount,   setRosterCount]    = useState(0)
  const [statsLoading,  setStatsLoading]   = useState(true)

  // ── Discovery Cards section ──────────────────────────────────────────────────
  const cardUrlsRef    = useRef<string[]>(Array(6).fill(''))
  const [cardUrls,     setCardUrls]     = useState<string[]>(Array(6).fill(''))
  const [cardStatus,   setCardStatus]   = useState<SlotStatus[]>(Array(6).fill('idle' as SlotStatus))
  const [cardErr,      setCardErr]      = useState<string[]>(Array(6).fill(''))
  const cardSlotRefs   = useRef<(HTMLInputElement | null)[]>(Array(6).fill(null))
  const cardMultiRef   = useRef<HTMLInputElement>(null)

  // ── Preview Content section ──────────────────────────────────────────────────
  const previewUrlsRef  = useRef<string[]>(Array(6).fill(''))
  const [previewUrls,   setPreviewUrls]   = useState<string[]>(Array(6).fill(''))
  const [previewStatus, setPreviewStatus] = useState<SlotStatus[]>(Array(6).fill('idle' as SlotStatus))
  const [previewErr,    setPreviewErr]    = useState<string[]>(Array(6).fill(''))
  const previewSlotRefs = useRef<(HTMLInputElement | null)[]>(Array(6).fill(null))
  const previewMultiRef = useRef<HTMLInputElement>(null)

  // ── Vault / Exclusive section ────────────────────────────────────────────────
  const vaultUrlsRef   = useRef<string[]>(Array(6).fill(''))
  const [vaultUrls,    setVaultUrls]    = useState<string[]>(Array(6).fill(''))
  const [vaultStatus,  setVaultStatus]  = useState<SlotStatus[]>(Array(6).fill('idle' as SlotStatus))
  const [vaultErr,     setVaultErr]     = useState<string[]>(Array(6).fill(''))
  const vaultSlotRefs  = useRef<(HTMLInputElement | null)[]>(Array(6).fill(null))
  const vaultMultiRef  = useRef<HTMLInputElement>(null)
  const [unlockPrice,  setUnlockPrice]  = useState('9.99')
  const [savingPrice,  setSavingPrice]  = useState(false)
  const [priceSaved,   setPriceSaved]   = useState(false)

  // Bookings dashboard
  const [available,           setAvailable]           = useState(false)
  const [availableNow,        setAvailableNow]        = useState(false)
  const [savingAcceptBookings,setSavingAcceptBookings] = useState(false)
  const [savingAvailNow,      setSavingAvailNow]      = useState(false)
  const [bookingSuccess,      setBookingSuccess]      = useState<string | null>(null)
  const [showWithdrawInfo,    setShowWithdrawInfo]    = useState(false)

  // Delete modal
  const [showDeleteModal,    setShowDeleteModal]    = useState(false)
  const [deleteConfirmText,  setDeleteConfirmText]  = useState('')
  const [deleteLoading,      setDeleteLoading]      = useState(false)
  const [deleteError,        setDeleteError]        = useState('')

  const [mediaViewer, setMediaViewer] = useState<{
    items: ViewerItem[]
    initialIndex: number
    section: 'preview' | 'vault'
  } | null>(null)

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    const handlePopState = () => { if (!document.referrer) router.replace('/discover') }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [router])

  useEffect(() => {
    if (profile) setAvatarUrl(profile.avatar_url ?? null)
  }, [profile])

  useEffect(() => {
    if (user && !loading) {
      if (isCreator) {
        fetchCreatorStats()
        fetchAvailability()
        loadContentUrls()
      } else {
        setStatsLoading(false)
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, loading, isCreator])

  const isUploading = cardStatus.includes('uploading') || previewStatus.includes('uploading') || vaultStatus.includes('uploading')

  useEffect(() => {
    window.__collabxUploading = isUploading
  }, [isUploading])

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (window.__collabxUploading) { e.preventDefault(); e.returnValue = '' }
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [])

  const fetchCreatorStats = async () => {
    if (!user) return
    const startOfMonth = new Date()
    startOfMonth.setDate(1); startOfMonth.setHours(0, 0, 0, 0)
    const [{ data: bookings }, { count: rCount }] = await Promise.all([
      supabase.from('bookings').select('total_amount').eq('creator_id', user.id).eq('status', 'completed').gte('created_at', startOfMonth.toISOString()),
      supabase.from('roster').select('fan_id', { count: 'exact', head: true }).eq('creator_id', user.id).in('status', ['trial', 'subscribed']),
    ])
    setMonthEarnings(bookings?.reduce((s: number, b: any) => s + (b.total_amount ?? 0), 0) ?? 0)
    setMonthBookings(bookings?.length ?? 0)
    setRosterCount(rCount ?? 0)
    setStatsLoading(false)
  }

  const fetchAvailability = async () => {
    if (!user) return
    const [{ data: ld }, { data: pd }] = await Promise.all([
      supabase.from('creator_listings').select('accept_bookings').eq('profile_id', user.id).single(),
      supabase.from('profiles').select('available_now').eq('id', user.id).single(),
    ])
    if (ld) setAvailable(ld.accept_bookings ?? false)
    if (pd) setAvailableNow((pd as any).available_now ?? false)
  }

  const loadContentUrls = async () => {
    if (!user) return
    const { data } = await supabase.from('profiles')
      .select('discovery_card_urls, preview_content_urls, exclusive_content_urls, content_unlock_price')
      .eq('id', user.id).single()
    if (!data) return

    const hydrate = (
      raw: unknown,
      ref: React.MutableRefObject<string[]>,
      setUrls: React.Dispatch<React.SetStateAction<string[]>>,
      setStatus: React.Dispatch<React.SetStateAction<SlotStatus[]>>,
    ) => {
      if (!Array.isArray(raw)) return
      const arr = [...raw as string[]]
      while (arr.length < 6) arr.push('')
      ref.current = arr
      setUrls(arr)
      setStatus(arr.map(u => (u ? 'done' : 'idle') as SlotStatus))
    }

    hydrate((data as any).discovery_card_urls,  cardUrlsRef,    setCardUrls,    setCardStatus)
    hydrate((data as any).preview_content_urls, previewUrlsRef, setPreviewUrls, setPreviewStatus)
    hydrate((data as any).exclusive_content_urls, vaultUrlsRef, setVaultUrls,   setVaultStatus)

    if ((data as any).content_unlock_price) {
      setUnlockPrice(String((data as any).content_unlock_price))
    }
  }

  // Parametrized upload — called for each of the 3 sections
  const uploadToSlot = async (
    section: 'cards' | 'preview' | 'vault',
    index: number,
    file: File,
  ) => {
    const meta = {
      cards:   { ref: cardUrlsRef,    setUrls: setCardUrls,    setStatus: setCardStatus,    setErr: setCardErr,    validate: validateFile,      pathPfx: 'cards',   col: 'discovery_card_urls' },
      preview: { ref: previewUrlsRef, setUrls: setPreviewUrls, setStatus: setPreviewStatus, setErr: setPreviewErr, validate: validateFileMedia,  pathPfx: 'preview', col: 'preview_content_urls' },
      vault:   { ref: vaultUrlsRef,   setUrls: setVaultUrls,   setStatus: setVaultStatus,   setErr: setVaultErr,   validate: validateFileMedia,  pathPfx: 'vault',   col: 'exclusive_content_urls' },
    }[section]

    const validErr = meta.validate(file)
    if (validErr) {
      meta.setErr(e => { const n = [...e]; n[index] = validErr; return n })
      return
    }
    meta.setStatus(s => { const n = [...s]; n[index] = 'uploading'; return n })
    meta.setErr(e => { const n = [...e]; n[index] = ''; return n })
    try {
      const path = `${user!.id}/${meta.pathPfx}/${Date.now()}-${file.name}`
      const url = await uploadWithTimeout('content', path, file)
      meta.ref.current = [...meta.ref.current]
      meta.ref.current[index] = url
      meta.setUrls([...meta.ref.current])
      supabase.from('profiles').update({ [meta.col]: meta.ref.current.filter(Boolean) }).eq('id', user!.id).then()
      meta.setStatus(s => { const n = [...s]; n[index] = 'done'; return n })
    } catch (e: any) {
      meta.setErr(prev => { const n = [...prev]; n[index] = (e as Error).message ?? 'Upload failed'; return n })
      meta.setStatus(s => { const n = [...s]; n[index] = 'error'; return n })
    }
  }

  const handleMultiFiles = (
    section: 'cards' | 'preview' | 'vault',
    files: FileList,
    urlsRef: React.MutableRefObject<string[]>,
    status: SlotStatus[],
  ) => {
    const emptyIndices = urlsRef.current
      .map((url, i) => (!url && status[i] !== 'uploading') ? i : -1)
      .filter(i => i >= 0)
    Array.from(files).slice(0, emptyIndices.length).forEach((file, i) => uploadToSlot(section, emptyIndices[i], file))
  }

  const saveUnlockPrice = async () => {
    if (!user || savingPrice) return
    const parsed = parseFloat(unlockPrice)
    if (isNaN(parsed) || parsed <= 0) return
    setSavingPrice(true)
    const { error } = await supabase.from('profiles').update({ content_unlock_price: parsed }).eq('id', user.id)
    setSavingPrice(false)
    if (!error) { setPriceSaved(true); setTimeout(() => setPriceSaved(false), 2000) }
  }

  const toggleAcceptBookings = async () => {
    if (!user || savingAcceptBookings) return
    setSavingAcceptBookings(true)
    const next = !available; setAvailable(next)
    const timeout = setTimeout(() => { setSavingAcceptBookings(false); setAvailable(!next) }, 8000)
    const { error } = await supabase.from('creator_listings').update({ accept_bookings: next }).eq('profile_id', user.id)
    clearTimeout(timeout)
    if (error) setAvailable(!next)
    else { setBookingSuccess('Booking settings updated'); setTimeout(() => setBookingSuccess(null), 3000) }
    setSavingAcceptBookings(false)
  }

  const toggleAvailableNow = async () => {
    if (!user || savingAvailNow) return
    setSavingAvailNow(true)
    const next = !availableNow; setAvailableNow(next)
    const timeout = setTimeout(() => { setSavingAvailNow(false); setAvailableNow(!next) }, 8000)
    const { error } = await supabase.from('profiles').update({ available_now: next }).eq('id', user.id)
    clearTimeout(timeout)
    if (error) setAvailableNow(!next)
    else { setBookingSuccess('Booking settings updated'); setTimeout(() => setBookingSuccess(null), 3000) }
    setSavingAvailNow(false)
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    if (typeof window !== 'undefined') {
      Object.keys(localStorage).filter(k => k.startsWith('collabx')).forEach(k => localStorage.removeItem(k))
    }
    router.push('/')
  }

  if (loading || !user) return <AuthLoadingScreen />

  if (!profile) return (
    <div style={{ background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '14px', color: 'var(--text-muted)', marginBottom: '16px' }}>Setting up your profile…</p>
        <button onClick={() => refreshProfile()} style={{ padding: '9px 20px', borderRadius: '9px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '12px', display: 'block', width: '100%' }}>Retry</button>
        <button onClick={() => signOut()} style={{ padding: '9px 20px', borderRadius: '9px', border: '1px solid rgba(239,68,68,0.2)', background: 'transparent', color: '#ef4444', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', display: 'block', width: '100%' }}>Sign Out</button>
      </div>
    </div>
  )

  const memberSince = profile.created_at
    ? new Date(profile.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : '—'
  const spend = (profile as any).lifetime_spend ?? 0
  const tier = getTier(spend)
  const nextTier = getNextTier(spend)
  const nextTierThreshold = getNextTierThreshold(spend)
  const visibilityScore = !statsLoading
    ? Math.min(100, Math.min(monthBookings * 3, 60) + Math.min(rosterCount, 20))
    : 0

  // ── Slot grid renderer ────────────────────────────────────────────────────────
  const renderSlots = (
    section: 'cards' | 'preview' | 'vault',
    urls: string[],
    statuses: SlotStatus[],
    errors: string[],
    urlsRef: React.MutableRefObject<string[]>,
    slotRefs: React.MutableRefObject<(HTMLInputElement | null)[]>,
    multiRef: React.RefObject<HTMLInputElement | null>,
    accept: string,
    aspectRatio: string,
    onOpenViewer?: (items: ViewerItem[], index: number) => void,
  ) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
      {urls.map((url, i) => {
        const st = statuses[i]
        const err = errors[i]
        const video = url ? isVideoUrl(url) : false
        return (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div
              onClick={() => {
                if (st === 'uploading') return
                if (st === 'error') { slotRefs.current[i]?.click(); return }
                if (urlsRef.current[i]) {
                  if (onOpenViewer) {
                    const filledItems = urls
                      .map((u, idx) => u ? { url: u, slotIndex: idx } : null)
                      .filter(Boolean) as ViewerItem[]
                    const viewerIdx = filledItems.findIndex(item => item.slotIndex === i)
                    if (viewerIdx !== -1) onOpenViewer(filledItems, viewerIdx)
                  } else {
                    if (!window.confirm('Replace this content?')) return
                    slotRefs.current[i]?.click()
                  }
                } else {
                  multiRef.current?.click()
                }
              }}
              style={{
                aspectRatio, borderRadius: '10px', overflow: 'hidden',
                background: st === 'error' ? 'rgba(239,68,68,0.06)' : 'var(--bg)',
                border: `1px ${st === 'error' ? 'solid' : url || st === 'done' ? 'solid' : 'dashed'} ${st === 'error' ? 'var(--red)' : 'var(--border)'}`,
                cursor: st === 'uploading' ? 'wait' : 'pointer',
                position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <input
                ref={el => { slotRefs.current[i] = el }}
                type="file"
                accept={accept}
                style={{ display: 'none' }}
                onChange={e => { if (e.target.files?.[0]) uploadToSlot(section, i, e.target.files[0]); e.target.value = '' }}
              />
              {url && st !== 'uploading' && st !== 'error' && !video && (
                <img src={url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
              )}
              {url && st !== 'uploading' && st !== 'error' && video && (
                <video
                  src={url}
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                  preload="metadata"
                  muted
                  playsInline
                />
              )}
              {st === 'uploading' && (
                <svg width="22" height="22" viewBox="0 0 22 22" fill="none" style={{ animation: 'spin 1s linear infinite' }}>
                  <circle cx="11" cy="11" r="9" stroke="var(--border)" strokeWidth="2"/>
                  <path d="M11 2a9 9 0 0 1 9 9" stroke="var(--teal)" strokeWidth="2" strokeLinecap="round"/>
                </svg>
              )}
              {st === 'error' && (
                <div style={{ textAlign: 'center', padding: '6px' }}>
                  <div style={{ fontSize: '18px', color: 'var(--red)', marginBottom: '2px' }}>↺</div>
                  <div style={{ fontSize: '9px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif' }}>Tap to retry</div>
                </div>
              )}
              {!url && st === 'idle' && (
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                  <path d="M9 3v12M3 9h12" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" opacity="0.6"/>
                </svg>
              )}
              {onOpenViewer && url && st === 'done' && (
                <button
                  onPointerDown={e => e.stopPropagation()}
                  onClick={e => { e.stopPropagation(); slotRefs.current[i]?.click() }}
                  style={{
                    position: 'absolute', bottom: '4px', right: '4px', zIndex: 2,
                    width: '22px', height: '22px', borderRadius: '50%',
                    background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)',
                    border: 'none', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    padding: 0,
                  }}
                >
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                  </svg>
                </button>
              )}
            </div>
            {err && <span style={{ fontSize: '10px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif' }}>{err}</span>}
          </div>
        )
      })}
    </div>
  )

  // ── Non-creator view ──────────────────────────────────────────────────────────
  if (!isCreator) {
    return (
      <div style={{ background: 'var(--bg)' }}>
        <div style={{ maxWidth: '480px', margin: '0 auto', padding: '24px 16px 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '28px' }}>
            <AvatarUpload userId={user.id} avatarUrl={avatarUrl} displayName={profile.display_name} onUpload={url => { setAvatarUrl(url); refreshProfile() }} />
            <div>
              <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', margin: '0 0 4px' }}>{profile.display_name ?? 'User'}</h1>
              <span style={{ display: 'inline-block', background: getTierColor(tier), color: getTierTextColor(tier), fontSize: '10px', fontWeight: 500, padding: '3px 10px', borderRadius: '99px', letterSpacing: '0.08em', marginBottom: '4px' }}>{tier.toUpperCase()}</span>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>Member since {memberSince}</p>
              {nextTier && nextTierThreshold && (
                <>
                  <div style={{ marginTop: '8px', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>${nextTierThreshold - spend} to {nextTier}</div>
                  <div style={{ width: '160px', height: '3px', background: 'var(--border)', borderRadius: '2px', margin: '6px 0 0' }}>
                    <div style={{ width: `${Math.min((spend / nextTierThreshold) * 100, 100)}%`, height: '100%', background: getTierColor(nextTier), borderRadius: '2px', transition: 'width 0.5s ease' }} />
                  </div>
                </>
              )}
            </div>
          </div>
          <div style={{ borderTop: '1px solid var(--border)' }}>
            <DarkToggle />
            <div style={{ padding: '14px 0', borderBottom: '1px solid var(--border)' }}>
              <button onClick={handleSignOut} style={{ width: '100%', padding: '12px', borderRadius: '10px', border: '1px solid rgba(239,68,68,0.2)', background: 'rgba(239,68,68,0.05)', color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer' }}>Sign Out</button>
            </div>
            <div style={{ padding: '14px 0' }}>
              <button onClick={() => { setShowDeleteModal(true); setDeleteConfirmText(''); setDeleteError('') }} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', padding: 0 }}>Delete Account</button>
            </div>
          </div>
        </div>
        {showDeleteModal && <DeleteModal showDeleteModal={showDeleteModal} deleteConfirmText={deleteConfirmText} setDeleteConfirmText={setDeleteConfirmText} deleteLoading={deleteLoading} setDeleteLoading={setDeleteLoading} deleteError={deleteError} setDeleteError={setDeleteError} onClose={() => setShowDeleteModal(false)} onDeleted={() => router.push('/')} />}
      </div>
    )
  }

  // ── Creator tabbed layout ─────────────────────────────────────────────────────

  const TABS: { key: CreatorTab; label: string }[] = [
    { key: 'content',  label: 'Content' },
    { key: 'bookings', label: 'Bookings' },
    { key: 'info',     label: 'Personal Info' },
  ]

  const MEDIA_ACCEPT = 'image/*,video/mp4,video/quicktime,video/webm'

  return (
    <div style={{ background: 'var(--bg)' }}>
      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '20px 16px 0' }}>

        {/* Identity header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '20px' }}>
          <AvatarUpload userId={user.id} avatarUrl={avatarUrl} displayName={profile.display_name} onUpload={url => { setAvatarUrl(url); refreshProfile() }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', margin: '0 0 6px' }}>
              {profile.display_name ?? 'Creator'}
            </h1>
            <button onClick={() => router.push('/creator/profile')} style={{ fontSize: '11px', color: 'var(--teal)', background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: 'Space Grotesk, sans-serif', textDecoration: 'underline', textUnderlineOffset: '3px' }}>
              Edit Profile
            </button>
          </div>
        </div>

        {/* Tab bar */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', marginBottom: '0' }}>
          {TABS.map(({ key, label }) => (
            <button key={key} onClick={() => setActiveTab(key)} style={{
              flex: 1, padding: '9px 4px', background: 'none', border: 'none', cursor: 'pointer',
              color: activeTab === key ? 'var(--teal)' : 'var(--text-muted)',
              fontFamily: 'Space Grotesk, sans-serif', fontWeight: activeTab === key ? 500 : 400,
              fontSize: '11px', whiteSpace: 'nowrap',
              borderBottom: `2px solid ${activeTab === key ? 'var(--teal)' : 'transparent'}`,
              marginBottom: '-1px', transition: 'color .15s, border-color .15s',
            }}>
              {label}
            </button>
          ))}
        </div>

        {/* ── Content Tab ── */}
        {activeTab === 'content' && (
          <div style={{ paddingTop: '20px' }}>

            {/* ── Discovery Cards ── */}
            <div style={{ marginBottom: '28px' }}>
              <p style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 4px' }}>
                Discovery Cards
              </p>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '12px', lineHeight: 1.5 }}>
                These photos appear on the Discover swipe deck. Use photos or short GIFs under 2 seconds. Portrait ratio recommended.
              </p>
              <input
                ref={cardMultiRef}
                type="file"
                accept="image/*"
                multiple
                style={{ display: 'none' }}
                onChange={e => { if (e.target.files?.length) handleMultiFiles('cards', e.target.files, cardUrlsRef, cardStatus); e.target.value = '' }}
              />
              {renderSlots('cards', cardUrls, cardStatus, cardErr, cardUrlsRef, cardSlotRefs, cardMultiRef, 'image/*', '3/4')}
            </div>

            {/* ── Preview Content ── */}
            <div style={{ marginBottom: '28px' }}>
              <p style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 4px' }}>
                Preview Content
              </p>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '12px', lineHeight: 1.5 }}>
                Visible to everyone on your profile. Images up to 10MB, videos up to 100MB.
              </p>
              <input
                ref={previewMultiRef}
                type="file"
                accept={MEDIA_ACCEPT}
                multiple
                style={{ display: 'none' }}
                onChange={e => { if (e.target.files?.length) handleMultiFiles('preview', e.target.files, previewUrlsRef, previewStatus); e.target.value = '' }}
              />
              {renderSlots('preview', previewUrls, previewStatus, previewErr, previewUrlsRef, previewSlotRefs, previewMultiRef, MEDIA_ACCEPT, '1', (items, index) => setMediaViewer({ items, initialIndex: index, section: 'preview' }))}
            </div>

            {/* ── Content / Vault ── */}
            <div style={{ marginBottom: '16px' }}>
              <p style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 4px' }}>
                Content / Vault
              </p>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '12px', lineHeight: 1.5 }}>
                Fans pay once to unlock. Images up to 10MB, videos up to 100MB.
              </p>

              {/* Unlock price */}
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '14px' }}>
                <div style={{ position: 'relative', flex: 1, maxWidth: '160px' }}>
                  <span style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', pointerEvents: 'none' }}>$</span>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={unlockPrice}
                    onChange={e => setUnlockPrice(e.target.value)}
                    onBlur={saveUnlockPrice}
                    style={{ width: '100%', padding: '10px 12px 10px 24px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif' }}
                  />
                </div>
                <button
                  onClick={saveUnlockPrice}
                  disabled={savingPrice}
                  style={{ padding: '10px 16px', borderRadius: '10px', border: 'none', background: priceSaved ? 'rgba(34,197,94,0.12)' : 'var(--teal)', color: priceSaved ? 'var(--green)' : '#fff', fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', fontWeight: 500, cursor: savingPrice ? 'not-allowed' : 'pointer', opacity: savingPrice ? 0.6 : 1, transition: 'background .2s, color .2s' }}
                >
                  {priceSaved ? 'Saved' : 'Set Price'}
                </button>
              </div>

              <input
                ref={vaultMultiRef}
                type="file"
                accept={MEDIA_ACCEPT}
                multiple
                style={{ display: 'none' }}
                onChange={e => { if (e.target.files?.length) handleMultiFiles('vault', e.target.files, vaultUrlsRef, vaultStatus); e.target.value = '' }}
              />
              {renderSlots('vault', vaultUrls, vaultStatus, vaultErr, vaultUrlsRef, vaultSlotRefs, vaultMultiRef, MEDIA_ACCEPT, '1', (items, index) => setMediaViewer({ items, initialIndex: index, section: 'vault' }))}
            </div>

          </div>
        )}

        {/* ── Bookings Dashboard Tab ── */}
        {activeTab === 'bookings' && (
          <div style={{ paddingTop: '16px' }}>

            {/* Earnings */}
            {!statsLoading && (
              <div style={{ background: 'linear-gradient(135deg, var(--teal), #2dd4bf, var(--teal))', padding: '1.5px', borderRadius: '17.5px', marginBottom: '12px' }}>
                <div style={{ background: 'var(--card)', borderRadius: '16px', padding: '20px', textAlign: 'center' }}>
                  <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '42px', color: 'var(--teal)', lineHeight: 1, display: 'block' }}>
                    ${monthEarnings.toLocaleString()}
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', display: 'block', marginTop: '4px' }}>
                    earned this month
                  </span>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', display: 'block', marginTop: '8px' }}>
                    {monthBookings} booking{monthBookings !== 1 ? 's' : ''} · {rosterCount} roster member{rosterCount !== 1 ? 's' : ''}
                  </span>
                </div>
              </div>
            )}

            {/* Withdraw */}
            {showWithdrawInfo ? (
              <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px', marginBottom: '12px' }}>
                <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 8px' }}>Withdrawals</p>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6, margin: '0 0 10px' }}>
                  Payouts follow Stripe settlement and take 2 to 7 business days. There are no instant withdrawals. Manual processing is required. Withdrawals are not yet available.
                </p>
                <button onClick={() => setShowWithdrawInfo(false)} style={{ fontSize: '11px', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', padding: 0, textDecoration: 'underline', textUnderlineOffset: '3px' }}>
                  Close
                </button>
              </div>
            ) : (
              <button onClick={() => setShowWithdrawInfo(true)} style={{ width: '100%', padding: '11px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', cursor: 'pointer', marginBottom: '12px' }}>
                Withdraw
              </button>
            )}

            {/* Visibility score */}
            {!statsLoading && (
              <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px', marginBottom: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px' }}>Visibility Score</span>
                  <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--teal)', fontFamily: 'Space Grotesk, sans-serif' }}>{visibilityScore}/100</span>
                </div>
                <div style={{ height: '6px', background: 'var(--border)', borderRadius: '3px', overflow: 'hidden', marginBottom: '8px' }}>
                  <div style={{ height: '100%', borderRadius: '3px', background: 'var(--teal)', width: `${visibilityScore}%`, transition: 'width 0.7s cubic-bezier(0.34,1.56,0.64,1)' }} />
                </div>
                <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>More bookings through CollabX increases your visibility</p>
              </div>
            )}

            {/* Booking settings */}
            <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px', marginBottom: '12px' }}>
              <p style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 12px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Booking Settings</p>
              {bookingSuccess && (
                <div style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '8px', padding: '8px 12px', marginBottom: '12px', fontSize: '12px', color: 'var(--green)', fontFamily: 'Space Grotesk, sans-serif' }}>{bookingSuccess}</div>
              )}
              <div onClick={toggleAcceptBookings} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--border)', cursor: savingAcceptBookings ? 'not-allowed' : 'pointer', opacity: savingAcceptBookings ? 0.6 : 1, userSelect: 'none' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Accept bookings</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>Allow fans to send booking requests</div>
                </div>
                <div style={{ width: '40px', height: '22px', borderRadius: '11px', background: available ? 'var(--teal)' : 'var(--border)', position: 'relative', flexShrink: 0, transition: 'background .2s' }}>
                  <div style={{ position: 'absolute', top: '3px', left: available ? '21px' : '3px', width: '16px', height: '16px', borderRadius: '50%', background: '#fff', transition: 'left .2s' }} />
                </div>
              </div>
              <div onClick={toggleAvailableNow} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', cursor: savingAvailNow ? 'not-allowed' : 'pointer', opacity: savingAvailNow ? 0.6 : 1, userSelect: 'none' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Available now</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>Show a green dot on your profile</div>
                </div>
                <div style={{ width: '40px', height: '22px', borderRadius: '11px', background: availableNow ? 'var(--teal)' : 'var(--border)', position: 'relative', flexShrink: 0, transition: 'background .2s' }}>
                  <div style={{ position: 'absolute', top: '3px', left: availableNow ? '21px' : '3px', width: '16px', height: '16px', borderRadius: '50%', background: '#fff', transition: 'left .2s' }} />
                </div>
              </div>
            </div>

          </div>
        )}

        {/* ── Personal Info Tab ── */}
        {activeTab === 'info' && (
          <div style={{ paddingTop: '16px' }}>
            <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-block', background: getTierColor(tier), color: getTierTextColor(tier), fontSize: '10px', fontWeight: 500, padding: '3px 10px', borderRadius: '99px', letterSpacing: '0.08em', flexShrink: 0 }}>
                {tier.toUpperCase()}
              </span>
              <div>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>Member since {memberSince}</p>
                {nextTier && nextTierThreshold && (
                  <div style={{ marginTop: '6px' }}>
                    <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 4px' }}>${nextTierThreshold - spend} to {nextTier}</p>
                    <div style={{ width: '140px', height: '3px', background: 'var(--border)', borderRadius: '2px' }}>
                      <div style={{ width: `${Math.min((spend / nextTierThreshold) * 100, 100)}%`, height: '100%', background: getTierColor(nextTier), borderRadius: '2px', transition: 'width 0.5s ease' }} />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div style={{ borderTop: '1px solid var(--border)' }}>
              <DarkToggle />
              <div style={{ padding: '14px 0', borderBottom: '1px solid var(--border)' }}>
                <button onClick={handleSignOut} style={{ width: '100%', padding: '12px', borderRadius: '10px', border: '1px solid rgba(239,68,68,0.2)', background: 'rgba(239,68,68,0.05)', color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer' }}>Sign Out</button>
              </div>
              <div style={{ padding: '14px 0' }}>
                <button onClick={() => { setShowDeleteModal(true); setDeleteConfirmText(''); setDeleteError('') }} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', padding: 0 }}>Delete Account</button>
              </div>
            </div>
          </div>
        )}

      </div>

      {mediaViewer && (
        <MediaViewer
          items={mediaViewer.items}
          initialIndex={mediaViewer.initialIndex}
          onClose={() => setMediaViewer(null)}
          onReplace={slotIndex => {
            const refs = mediaViewer.section === 'preview' ? previewSlotRefs : vaultSlotRefs
            refs.current[slotIndex]?.click()
            setMediaViewer(null)
          }}
        />
      )}
      {showDeleteModal && <DeleteModal showDeleteModal={showDeleteModal} deleteConfirmText={deleteConfirmText} setDeleteConfirmText={setDeleteConfirmText} deleteLoading={deleteLoading} setDeleteLoading={setDeleteLoading} deleteError={deleteError} setDeleteError={setDeleteError} onClose={() => setShowDeleteModal(false)} onDeleted={() => router.push('/')} />}
    </div>
  )
}

// ─── Delete modal ─────────────────────────────────────────────────────────────

function DeleteModal({ showDeleteModal, deleteConfirmText, setDeleteConfirmText, deleteLoading, setDeleteLoading, deleteError, setDeleteError, onClose, onDeleted }: {
  showDeleteModal: boolean
  deleteConfirmText: string
  setDeleteConfirmText: (v: string) => void
  deleteLoading: boolean
  setDeleteLoading: (v: boolean) => void
  deleteError: string
  setDeleteError: (v: string) => void
  onClose: () => void
  onDeleted: () => void
}) {
  if (!showDeleteModal) return null
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
      <div style={{ width: '100%', maxWidth: '400px', background: 'var(--card)', borderRadius: '16px', border: '1px solid rgba(239,68,68,0.2)', padding: '28px' }}>
        <h3 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)', marginBottom: '8px' }}>Delete your account?</h3>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '20px', lineHeight: 1.65, fontFamily: 'Space Grotesk, sans-serif' }}>This permanently deletes your account and all data. Cannot be undone.</p>
        {deleteError && <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '8px', padding: '9px 12px', marginBottom: '14px', fontSize: '13px', color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif' }}>{deleteError}</div>}
        <label style={{ display: 'block', fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>Type DELETE to confirm</label>
        <input type="text" value={deleteConfirmText} onChange={e => setDeleteConfirmText(e.target.value)} placeholder="DELETE" style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '16px' }} />
        <div style={{ display: 'flex', gap: '10px' }}>
          <button onClick={onClose} style={{ flex: 1, padding: '11px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Cancel</button>
          <button
            disabled={deleteConfirmText !== 'DELETE' || deleteLoading}
            onClick={async () => {
              if (deleteConfirmText !== 'DELETE') return
              setDeleteLoading(true); setDeleteError('')
              try {
                const { data: { session } } = await supabase.auth.getSession()
                const res = await fetch('/api/account/delete', { method: 'DELETE', headers: { Authorization: `Bearer ${session?.access_token}` } })
                if (!res.ok) { const { error } = await res.json(); setDeleteError(error ?? 'Something went wrong'); setDeleteLoading(false); return }
                await supabase.auth.signOut(); onDeleted()
              } catch { setDeleteError('Network error. Please try again.'); setDeleteLoading(false) }
            }}
            style={{ flex: 1, padding: '11px', borderRadius: '10px', border: 'none', background: deleteConfirmText === 'DELETE' ? '#ef4444' : 'rgba(239,68,68,0.15)', color: deleteConfirmText === 'DELETE' ? '#fff' : 'rgba(239,68,68,0.35)', fontSize: '13px', fontWeight: 500, cursor: deleteConfirmText === 'DELETE' && !deleteLoading ? 'pointer' : 'not-allowed', opacity: deleteLoading ? 0.6 : 1, fontFamily: 'Space Grotesk, sans-serif' }}
          >
            {deleteLoading ? 'Deleting…' : 'Delete Account'}
          </button>
        </div>
      </div>
    </div>
  )
}
