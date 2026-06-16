'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { getTier, getTierColor, getTierTextColor, getNextTier, getNextTierThreshold } from '@/lib/tiers'
import { startCheckout } from '@/lib/checkout'

// ─── Upload helpers (mirrored from creator/setup) ──────────────────────────────

type SlotStatus = 'idle' | 'uploading' | 'done' | 'error'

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

// ─── Boost constants ───────────────────────────────────────────────────────────

const BOOST_PACKAGES = [
  { label: '5 credits',  price: '$25',  amountCents: 2500,  quantity: 5 },
  { label: '12 credits', price: '$50',  amountCents: 5000,  quantity: 12 },
  { label: '30 credits', price: '$100', amountCents: 10000, quantity: 30 },
] as const

const BOOST_DURATIONS = [
  { hours: 1,  cost: 1 },
  { hours: 3,  cost: 2 },
  { hours: 24, cost: 5 },
]

// ─── DarkToggle ────────────────────────────────────────────────────────────────

function DarkToggle() {
  const [dark, setDark] = useState(false)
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

// ─── CreditsSection ────────────────────────────────────────────────────────────

function CreditsSection({ balance }: { balance: number }) {
  const router = useRouter()
  return (
    <div style={{ marginBottom: '28px' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '20px 0' }}>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '52px', color: 'var(--teal)', lineHeight: 1 }}>{balance}</span>
        <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '4px', textTransform: 'uppercase', letterSpacing: '0.8px' }}>credits</span>
      </div>
      <button onClick={() => router.push('/credits')} style={{ width: '100%', padding: '13px', borderRadius: '12px', border: 'none', background: 'var(--teal)', color: '#fff', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer' }}>
        Buy Credits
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

  // Content tab
  const contentUrlsRef = useRef<string[]>(Array(6).fill(''))
  const [contentUrls,   setContentUrls]  = useState<string[]>(Array(6).fill(''))
  const [slotStatus,    setSlotStatus]   = useState<SlotStatus[]>(Array(6).fill('idle' as SlotStatus))
  const [slotErr,       setSlotErr]      = useState<string[]>(Array(6).fill(''))
  const slotInputRefs = useRef<(HTMLInputElement | null)[]>(Array(6).fill(null))
  const multiInputRef = useRef<HTMLInputElement>(null)

  // Bookings dashboard
  const [available,           setAvailable]           = useState(false)
  const [availableNow,        setAvailableNow]        = useState(false)
  const [boostCredits,        setBoostCredits]        = useState(0)
  const [isBoosted,           setIsBoosted]           = useState(false)
  const [boostExpiresAt,      setBoostExpiresAt]      = useState<string | null>(null)
  const [boosting,            setBoosting]            = useState(false)
  const [buyingCredits,       setBuyingCredits]       = useState(false)
  const [selectedDuration,    setSelectedDuration]    = useState<{ hours: number; cost: number } | null>(null)
  const [boostSuccess,        setBoostSuccess]        = useState<string | null>(null)
  const [boostError,          setBoostError]          = useState<string | null>(null)
  const [savingAcceptBookings,setSavingAcceptBookings] = useState(false)
  const [savingAvailNow,      setSavingAvailNow]      = useState(false)
  const [bookingSuccess,      setBookingSuccess]      = useState<string | null>(null)
  const [showWithdrawInfo,    setShowWithdrawInfo]    = useState(false)

  // Delete modal
  const [showDeleteModal,    setShowDeleteModal]    = useState(false)
  const [deleteConfirmText,  setDeleteConfirmText]  = useState('')
  const [deleteLoading,      setDeleteLoading]      = useState(false)
  const [deleteError,        setDeleteError]        = useState('')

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
      supabase.from('creator_listings').select('accept_bookings, is_boosted, boost_expires_at').eq('profile_id', user.id).single(),
      supabase.from('profiles').select('boost_credits, available_now').eq('id', user.id).single(),
    ])
    if (ld) {
      setAvailable(ld.accept_bookings ?? false)
      setIsBoosted(ld.is_boosted ?? false)
      setBoostExpiresAt(ld.boost_expires_at ?? null)
    }
    if (pd) {
      setBoostCredits((pd as any).boost_credits ?? 0)
      setAvailableNow((pd as any).available_now ?? false)
    }
  }

  const loadContentUrls = async () => {
    if (!user) return
    const { data } = await supabase.from('profiles').select('preview_content_urls').eq('id', user.id).single()
    if (data && Array.isArray((data as any).preview_content_urls)) {
      const arr = [...(data as any).preview_content_urls as string[]]
      while (arr.length < 6) arr.push('')
      contentUrlsRef.current = arr
      setContentUrls(arr)
      setSlotStatus(arr.map(u => (u ? 'done' : 'idle') as SlotStatus))
    }
  }

  const uploadToSlot = async (index: number, file: File) => {
    const validErr = validateFile(file)
    if (validErr) {
      setSlotErr(e => { const n = [...e]; n[index] = validErr; return n })
      return
    }
    setSlotStatus(s => { const n = [...s]; n[index] = 'uploading'; return n })
    setSlotErr(e => { const n = [...e]; n[index] = ''; return n })
    try {
      const path = `${user!.id}/content/${Date.now()}-${file.name}`
      const url = await uploadWithTimeout('content', path, file)
      contentUrlsRef.current = [...contentUrlsRef.current]
      contentUrlsRef.current[index] = url
      setContentUrls([...contentUrlsRef.current])
      supabase.from('profiles')
        .update({ preview_content_urls: contentUrlsRef.current.filter(Boolean) })
        .eq('id', user!.id)
        .then()
      setSlotStatus(s => { const n = [...s]; n[index] = 'done'; return n })
    } catch (e: any) {
      setSlotErr(prev => { const n = [...prev]; n[index] = (e as Error).message ?? 'Upload failed'; return n })
      setSlotStatus(s => { const n = [...s]; n[index] = 'error'; return n })
    }
  }

  const handleMultiFiles = (files: FileList) => {
    const emptyIndices = contentUrlsRef.current
      .map((url, i) => (!url && slotStatus[i] !== 'uploading') ? i : -1)
      .filter(i => i >= 0)
    Array.from(files).slice(0, emptyIndices.length).forEach((file, i) => uploadToSlot(emptyIndices[i], file))
  }

  const handleSlotClick = (index: number) => {
    if (slotStatus[index] === 'uploading') return
    if (slotStatus[index] === 'error') { slotInputRefs.current[index]?.click(); return }
    if (contentUrlsRef.current[index]) {
      if (!window.confirm('Replace this content?')) return
      slotInputRefs.current[index]?.click()
    } else {
      multiInputRef.current?.click()
    }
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

  const activateBoost = async () => {
    if (!selectedDuration || !user || boosting || boostCredits < selectedDuration.cost) return
    setBoosting(true); setBoostError(null); setBoostSuccess(null)
    const timeout = setTimeout(() => { setBoosting(false); setBoostError('Request timed out. Please try again.') }, 8000)
    try {
      const { error: e1 } = await supabase.from('profiles').update({ boost_credits: boostCredits - selectedDuration.cost }).eq('id', user.id)
      if (e1) throw e1
      const expiresAt = new Date(Date.now() + selectedDuration.hours * 3600000).toISOString()
      const { error: e2 } = await supabase.from('creator_listings').update({ is_boosted: true, boost_expires_at: expiresAt }).eq('profile_id', user.id)
      if (e2) throw e2
      clearTimeout(timeout)
      setIsBoosted(true); setBoostExpiresAt(expiresAt)
      setBoostCredits(c => c - selectedDuration.cost)
      setBoostSuccess('Boost activated! You will appear at the top of Discover.')
    } catch {
      clearTimeout(timeout); setBoostError('Something went wrong. Please try again.')
    } finally { setBoosting(false) }
  }

  const handleBuyCredits = async (amountCents: number, quantity: number, label: string) => {
    if (!user || buyingCredits) return
    setBuyingCredits(true)
    try {
      await startCheckout({ type: 'boost_credits', referenceId: user.id, amountCents, quantity, description: `CollabX Boost - ${label}`, returnPath: '/profile', userId: user.id })
    } catch { setBuyingCredits(false) }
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
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '14px', color: 'var(--text-muted)', marginBottom: '16px' }}>Setting up your profile…</p>
        <button onClick={() => refreshProfile()} style={{ padding: '9px 20px', borderRadius: '9px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '12px', display: 'block', width: '100%' }}>Retry</button>
        <button onClick={() => signOut()} style={{ padding: '9px 20px', borderRadius: '9px', border: '1px solid rgba(239,68,68,0.2)', background: 'transparent', color: '#ef4444', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', display: 'block', width: '100%' }}>Sign Out</button>
      </div>
    </div>
  )

  const credits = (profile as any).boost_credits ?? 0
  const memberSince = profile.created_at
    ? new Date(profile.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : '—'
  const spend = (profile as any).lifetime_spend ?? 0
  const tier = getTier(spend)
  const nextTier = getNextTier(spend)
  const nextTierThreshold = getNextTierThreshold(spend)
  const visibilityScore = !statsLoading
    ? Math.min(100, Math.min(monthBookings * 3, 60) + (credits > 0 ? 20 : 0) + Math.min(rosterCount, 20))
    : 0
  const boostActive = isBoosted && !!boostExpiresAt && new Date(boostExpiresAt) > new Date()
  const boostTimeLeft = boostExpiresAt ? (() => {
    const ms = new Date(boostExpiresAt).getTime() - Date.now()
    if (ms <= 0) return null
    const h = Math.floor(ms / 3600000); const m = Math.floor((ms % 3600000) / 60000)
    return h > 0 ? `${h}h ${m}m` : `${m}m`
  })() : null

  // ── Non-creator: original single-page view (unchanged) ────────────────────────
  if (!isCreator) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)', paddingBottom: 'calc(72px + env(safe-area-inset-bottom))' }}>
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
          <CreditsSection balance={credits} />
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

  // ── Creator: tabbed layout ─────────────────────────────────────────────────────

  const TABS: { key: CreatorTab; label: string }[] = [
    { key: 'content',  label: 'Content' },
    { key: 'bookings', label: 'Bookings' },
    { key: 'info',     label: 'Personal Info' },
  ]

  const emptySlotCount = contentUrls.filter(u => !u).length

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', paddingBottom: 'calc(72px + env(safe-area-inset-bottom))' }}>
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
          <div style={{ paddingTop: '16px' }}>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '14px', lineHeight: 1.55 }}>
              Preview content is visible to everyone on your profile.
              {emptySlotCount > 0 ? ` Tap any empty slot to add up to ${emptySlotCount} photo${emptySlotCount !== 1 ? 's' : ''} at once.` : ' Tap a photo to replace it.'}
            </p>

            {/* Hidden multi-file picker for batch adds */}
            <input
              ref={multiInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={e => { if (e.target.files?.length) handleMultiFiles(e.target.files); e.target.value = '' }}
            />

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
              {contentUrls.map((url, i) => {
                const status = slotStatus[i]
                const err = slotErr[i]
                return (
                  <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div
                      onClick={() => handleSlotClick(i)}
                      style={{
                        aspectRatio: '1', borderRadius: '10px', overflow: 'hidden',
                        background: status === 'error' ? 'rgba(239,68,68,0.06)' : 'var(--bg)',
                        border: `1px ${status === 'error' ? 'solid' : url || status === 'done' ? 'solid' : 'dashed'} ${status === 'error' ? 'var(--red)' : 'var(--border)'}`,
                        cursor: status === 'uploading' ? 'wait' : 'pointer',
                        position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}
                    >
                      {/* Per-slot single-file input for replacements and error retries */}
                      <input
                        ref={el => { slotInputRefs.current[i] = el }}
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={e => { if (e.target.files?.[0]) uploadToSlot(i, e.target.files[0]); e.target.value = '' }}
                      />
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
                          <div style={{ fontSize: '9px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif' }}>Tap to retry</div>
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
              })}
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

            {/* Boost */}
            <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px' }}>
              <p style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 12px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Boost Your Profile
              </p>
              {boostActive ? (
                <div style={{ background: 'rgba(13,148,136,0.1)', borderRadius: '10px', padding: '12px', marginBottom: '12px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 500, color: 'var(--teal)', fontFamily: 'Space Grotesk, sans-serif' }}>Boost active</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px', fontFamily: 'Space Grotesk, sans-serif' }}>Expires in {boostTimeLeft}</div>
                </div>
              ) : (
                <>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '12px' }}>
                    {boostCredits} boost credit{boostCredits !== 1 ? 's' : ''} available
                  </p>
                  {boostCredits > 0 && (
                    <>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '12px' }}>
                        {BOOST_DURATIONS.map(d => {
                          const isSelected = selectedDuration?.hours === d.hours
                          const canAfford = boostCredits >= d.cost
                          return (
                            <div key={d.hours} onClick={() => canAfford && setSelectedDuration(d)} style={{ background: isSelected ? 'rgba(13,148,136,0.1)' : 'var(--bg)', border: `1px solid ${isSelected ? 'var(--teal)' : 'var(--border)'}`, borderRadius: '10px', padding: '10px', textAlign: 'center', cursor: canAfford ? 'pointer' : 'not-allowed', opacity: canAfford ? 1 : 0.4, transition: 'border-color .15s, background .15s' }}>
                              <div style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', fontWeight: 300, color: 'var(--text)' }}>{d.hours}</div>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>{d.hours === 1 ? 'hour' : 'hours'}</div>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '3px' }}>{d.cost} {d.cost === 1 ? 'credit' : 'credits'}</div>
                            </div>
                          )
                        })}
                      </div>
                      {boostSuccess && <div style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '8px', padding: '8px 12px', marginBottom: '10px', fontSize: '12px', color: 'var(--green)', fontFamily: 'Space Grotesk, sans-serif' }}>{boostSuccess}</div>}
                      {boostError && <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '8px', padding: '8px 12px', marginBottom: '10px', fontSize: '12px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif' }}>{boostError}</div>}
                      <button onClick={activateBoost} disabled={!selectedDuration || boosting} style={{ width: '100%', padding: '11px', borderRadius: '10px', border: 'none', background: selectedDuration && !boosting ? 'var(--teal)' : 'var(--border)', color: selectedDuration && !boosting ? '#fff' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '13px', cursor: selectedDuration && !boosting ? 'pointer' : 'not-allowed', marginBottom: '12px' }}>
                        {boosting ? 'Activating…' : 'Activate Boost'}
                      </button>
                    </>
                  )}
                </>
              )}
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6, marginBottom: '12px' }}>
                Boosts place you at the top of Discover for the selected duration.
              </p>
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: '12px' }}>
                <div style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '8px' }}>Buy more credits</div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {BOOST_PACKAGES.map(({ label, price, amountCents, quantity }) => (
                    <button key={label} onClick={() => handleBuyCredits(amountCents, quantity, label)} disabled={buyingCredits} style={{ padding: '7px 14px', borderRadius: '9px', border: '1px solid var(--border)', background: 'transparent', cursor: buyingCredits ? 'not-allowed' : 'pointer', opacity: buyingCredits ? 0.5 : 1, fontFamily: 'Space Grotesk, sans-serif' }}>
                      <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text)', marginBottom: '1px' }}>{label}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{price}</div>
                    </button>
                  ))}
                </div>
                {buyingCredits && <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '8px', fontFamily: 'Space Grotesk, sans-serif' }}>Redirecting to payment…</p>}
              </div>
            </div>

          </div>
        )}

        {/* ── Personal Info Tab ── */}
        {activeTab === 'info' && (
          <div style={{ paddingTop: '16px' }}>
            {/* Tier / account details */}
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

            {/* Credits */}
            <CreditsSection balance={credits} />

            {/* Settings */}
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

      {/* Delete modal */}
      {showDeleteModal && <DeleteModal showDeleteModal={showDeleteModal} deleteConfirmText={deleteConfirmText} setDeleteConfirmText={setDeleteConfirmText} deleteLoading={deleteLoading} setDeleteLoading={setDeleteLoading} deleteError={deleteError} setDeleteError={setDeleteError} onClose={() => setShowDeleteModal(false)} onDeleted={() => router.push('/')} />}
    </div>
  )
}

// ─── Delete modal (extracted to avoid duplication) ────────────────────────────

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
