'use client'

import { useEffect, useState, Suspense } from 'react'
import { useRouter, useParams, useSearchParams, usePathname } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import BookingPopup, { normalizeRates } from '@/components/BookingPopup'
import StoryViewer from '@/components/StoryViewer'
import type { Story } from '@/components/StoryViewer'
import ReelPlayer from '@/components/ReelPlayer'
import MediaViewer from '@/components/MediaViewer'
import type { MediaItem } from '@/components/MediaViewer'

// ─── Types ───────────────────────────────────────────────────────────────────

interface CreatorProfile {
  id: string
  avatar_url: string | null
  display_name: string | null
  bio: string | null
  cx_verified: boolean | null
  city: string | null
  location: string | null
  card_show_age: boolean | null
  card_show_bio: boolean | null
  card_show_height: boolean | null
  date_of_birth: string | null
  height_cm: number | null
  content_unlock_price: number | null
  exclusive_content_urls: string[] | null
  available_now: boolean | null
}

type RateEntry = { type: string; amount: string }

interface CreatorListing {
  accept_bookings: boolean | null
  booking_audience: string | null
  fan_rates: unknown
  creator_rates: unknown
  agency_rates: unknown
  studio_rate_type: string | null
  studio_rate: string | null
  rates_roster_only: boolean | null
  visible: boolean | null
}

interface Reel {
  id: string
  video_url: string | null
  thumbnail_url: string | null
  caption: string | null
  token_count: number
  created_at: string
}

interface TaggedReel {
  id: string
  video_url: string | null
  thumbnail_url: string | null
  creator: { avatar_url: string | null; display_name: string | null } | null
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function cmToFtIn(cm: number): string {
  const totalInches = Math.round(cm / 2.54)
  const ft = Math.floor(totalInches / 12)
  const inches = totalInches % 12
  return `${ft}'${inches}"`
}

function getAge(dob: string): number {
  const birth = new Date(dob)
  const today = new Date()
  let age = today.getFullYear() - birth.getFullYear()
  const m = today.getMonth() - birth.getMonth()
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--
  return age
}

function isVideoUrl(url: string): boolean {
  return /\.(mp4|mov|webm|avi|mkv)/i.test(url) || url.includes('video')
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function SignupModal({ name, onClose }: { name: string; onClose: () => void }) {
  const router = useRouter()
  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: '480px', background: 'var(--card)', borderRadius: '20px 20px 0 0', padding: '32px 24px 48px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}
      >
        <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--border)', marginBottom: '8px' }} />
        <img src="/fox-logo.png" width="48" height="48" style={{ objectFit: 'contain' }} alt="" />
        <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', margin: 0, textAlign: 'center' }}>Join CollabX</p>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textAlign: 'center', margin: 0, lineHeight: 1.5 }}>
          Create a free account to book {name}, join their roster, and discover exclusive content.
        </p>
        <button
          onClick={() => router.push('/signup')}
          style={{ width: '100%', padding: '14px', borderRadius: '12px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '15px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', marginTop: '8px' }}
        >
          Join Free
        </button>
        <button
          onClick={() => router.push('/signin')}
          style={{ width: '100%', padding: '13px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: '15px', fontWeight: 400, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
        >
          Sign In
        </button>
      </div>
    </div>
  )
}

function RemoveRosterModal({ name, onConfirm, onClose }: { name: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: '480px', background: 'var(--card)', borderRadius: '20px 20px 0 0', padding: '28px 24px 48px', display: 'flex', flexDirection: 'column', gap: '12px' }}
      >
        <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--border)', marginBottom: '4px', alignSelf: 'center' }} />
        <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)', margin: 0 }}>Remove from roster?</p>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0, lineHeight: 1.5 }}>
          You'll lose access to {name}'s reels and roster content.
        </p>
        <button
          onClick={onConfirm}
          style={{ width: '100%', padding: '13px', borderRadius: '12px', border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.08)', color: 'var(--red)', fontSize: '14px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', marginTop: '4px' }}
        >
          Remove
        </button>
        <button
          onClick={onClose}
          style={{ width: '100%', padding: '13px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: '14px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
        >
          Keep on roster
        </button>
      </div>
    </div>
  )
}

// ─── VaultSubscriptionPopup ──────────────────────────────────────────────────

function VaultSubscriptionPopup({
  creator,
  profileId,
  fanId,
  loading,
  onBuy,
  onClose,
}: {
  creator: { display_name: string | null; avatar_url: string | null; content_unlock_price: number | null }
  profileId: string
  fanId: string
  loading: boolean
  onBuy: () => void
  onClose: () => void
}) {
  const price = creator.content_unlock_price
  const name = creator.display_name ?? 'Creator'
  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 400, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: '360px', background: 'var(--card)', borderRadius: '20px', border: '1px solid var(--border)', padding: '32px 24px 28px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}
      >
        {creator.avatar_url ? (
          <img src={creator.avatar_url} alt="" style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--border)', marginBottom: '2px' }} />
        ) : (
          <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--bg)', border: '2px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '2px' }}>
            <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text-muted)' }}>{name[0]?.toUpperCase()}</span>
          </div>
        )}
        <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)', margin: 0, textAlign: 'center' }}>
          {name}&apos;s Vault
        </p>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textAlign: 'center', margin: 0, lineHeight: 1.5 }}>
          Unlock all exclusive content for 30 days
        </p>
        {price != null && (
          <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '28px', color: 'var(--teal)', margin: '8px 0 2px' }}>
            ${price.toFixed(2)} <span style={{ fontSize: '14px', color: 'var(--text-muted)' }}>/ 30 days</span>
          </p>
        )}
        <button
          onClick={onBuy}
          disabled={loading || !price}
          style={{ width: '100%', padding: '14px', borderRadius: '12px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '15px', fontWeight: 500, cursor: loading || !price ? 'not-allowed' : 'pointer', fontFamily: 'Space Grotesk, sans-serif', marginTop: '10px', opacity: loading ? 0.65 : 1, transition: 'opacity .15s' }}
        >
          {loading ? 'Redirecting…' : 'Unlock Vault'}
        </button>
        <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif', padding: '4px' }}>
          Cancel
        </button>
      </div>
    </div>
  )
}

// ─── Main Page ───────────────────────────────────────────────────────────────

function PublicProfilePage() {
  const router = useRouter()
  const params = useParams()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const profileId = typeof params?.id === 'string' ? params.id : null
  const { user, profile: viewerProfile, loading: authLoading } = useAuth()

  const [creator, setCreator] = useState<CreatorProfile | null>(null)
  const [listing, setListing] = useState<CreatorListing | null>(null)
  const [tokenEarned, setTokenEarned] = useState<number | null>(null)
  const [hasStories, setHasStories] = useState(false)
  const [profileStories, setProfileStories] = useState<Story[]>([])
  const [showProfileStories, setShowProfileStories] = useState(false)
  const [reels, setReels] = useState<Reel[]>([])
  const [taggedReels, setTaggedReels] = useState<TaggedReel[]>([])
  const [fansCount, setFansCount] = useState(0)
  const [followingCount, setFollowingCount] = useState(0)

  const [inRoster, setInRoster] = useState<boolean | null>(null)
  const [hasAccess, setHasAccess] = useState(false)

  const [loading, setLoading] = useState(!!profileId)
  const [notFound, setNotFound] = useState(!profileId)
  const [activeTab, setActiveTab] = useState<'vault' | 'reels' | 'tagged'>('vault')
  const [bioExpanded, setBioExpanded] = useState(false)
  const [toast, setToast] = useState('')
  const [rosterLoading, setRosterLoading] = useState(false)

  const [showSignup, setShowSignup] = useState(false)
  const [showRemoveRoster, setShowRemoveRoster] = useState(false)
  const [showBooking, setShowBooking] = useState(false)
  const [showReelPlayer, setShowReelPlayer] = useState(false)
  const [reelPlayerIndex, setReelPlayerIndex] = useState(0)
  const [hasVaultAccess, setHasVaultAccess] = useState(false)
  const [showVaultPopup, setShowVaultPopup] = useState(false)
  const [vaultCheckoutLoading, setVaultCheckoutLoading] = useState(false)
  const [showMediaViewer, setShowMediaViewer] = useState(false)
  const [mediaViewerIndex, setMediaViewerIndex] = useState(0)

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2500)
  }

  // Handle Stripe vault return params
  useEffect(() => {
    const vault = searchParams?.get('vault')
    if (!vault) return
    if (vault === 'success') {
      showToast('You now have 30-day access to this vault!')
      fetchUserData().catch(() => {})
    } else if (vault === 'cancelled') {
      showToast('Purchase cancelled')
    }
    router.replace(pathname ?? `/profile/${profileId}`)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!profileId) return
    fetchProfileData()
  }, [profileId])

  const fetchProfileData = async () => {
    setLoading(true)

    const [
      profileRes,
      listingRes,
      tokenRes,
      storiesRes,
      reelsRes,
      fansRes,
      followingRes,
      taggedTagsRes,
    ] = await Promise.all([
      supabase.from('profiles').select('id, avatar_url, display_name, bio, cx_verified, city, location, card_show_age, card_show_bio, card_show_height, date_of_birth, height_cm, content_unlock_price, exclusive_content_urls, available_now').eq('id', profileId).single(),
      supabase.from('creator_listings').select('accept_bookings, booking_audience, fan_rates, creator_rates, agency_rates, studio_rate_type, studio_rate, rates_roster_only, visible').eq('profile_id', profileId).maybeSingle(),
      supabase.from('tokens').select('balance, total_earned').eq('user_id', profileId).maybeSingle(),
      (supabase as any).from('stories').select('id, media_url, media_type, caption, created_at, expires_at').eq('creator_id', profileId).gt('expires_at', new Date().toISOString()).eq('is_archived', false),
      supabase.from('reels').select('id, video_url, thumbnail_url, caption, token_count, created_at').eq('creator_id', profileId).order('created_at', { ascending: false }),
      supabase.from('roster').select('*', { count: 'exact', head: true }).eq('creator_id', profileId).in('status', ['trial', 'subscribed']),
      supabase.from('roster').select('*', { count: 'exact', head: true }).eq('fan_id', profileId).in('status', ['trial', 'subscribed']),
      supabase.from('reel_tags').select('reel_id').eq('creator_id', profileId),
    ])

    if (!profileRes.data) {
      setNotFound(true)
      setLoading(false)
      return
    }

    setCreator(profileRes.data as unknown as CreatorProfile)
    setListing((listingRes.data as unknown as CreatorListing) ?? null)

    const tok = tokenRes.data as any
    if (tok) setTokenEarned((tok.total_earned ?? tok.balance) ?? null)

    const stories = (storiesRes.data as Story[] | null) ?? []
    setHasStories(stories.length > 0)
    setProfileStories(stories)
    setReels((reelsRes.data as unknown as Reel[]) ?? [])
    setFansCount(fansRes.count ?? 0)
    setFollowingCount(followingRes.count ?? 0)

    const reel_ids = (taggedTagsRes.data ?? []).map((t: any) => t.reel_id).filter(Boolean)
    if (reel_ids.length > 0) {
      const { data: taggedData } = await supabase
        .from('reels')
        .select('id, video_url, thumbnail_url, creator:profiles!creator_id(avatar_url, display_name)')
        .in('id', reel_ids)
      setTaggedReels((taggedData as unknown as TaggedReel[]) ?? [])
    }

    setLoading(false)
  }

  useEffect(() => {
    if (authLoading) return
    if (!user || !profileId) { setInRoster(null); return }
    fetchUserData()
  }, [authLoading, user, profileId])

  const fetchUserData = async () => {
    if (!user || !profileId) return
    const [rosterRes, accessRes, vaultRes] = await Promise.all([
      supabase.from('roster').select('fan_id').eq('fan_id', user.id).eq('creator_id', profileId).in('status', ['trial', 'subscribed']).maybeSingle(),
      supabase.from('content_access').select('user_id').eq('user_id', user.id).eq('creator_id', profileId).maybeSingle(),
      (supabase as any).from('content_access').select('expires_at').eq('fan_id', user.id).eq('creator_id', profileId).eq('access_type', 'vault_subscription').maybeSingle(),
    ])
    setInRoster(!!rosterRes.data)
    setHasAccess(!!accessRes.data)
    const expiresAt = vaultRes.data?.expires_at as string | null | undefined
    setHasVaultAccess(!!expiresAt && new Date(expiresAt) > new Date())
  }

  const handleAddRoster = async () => {
    if (!user) { setShowSignup(true); return }
    if (rosterLoading) return
    setRosterLoading(true)
    const { error } = await supabase.from('roster').insert({
      fan_id: user.id,
      creator_id: profileId,
      status: 'trial',
      trial_started_at: new Date().toISOString(),
    } as any)
    if (!error) {
      setInRoster(true)
      setFansCount(c => c + 1)
    }
    setRosterLoading(false)
  }

  const handleRemoveRoster = async () => {
    if (!user) return
    setShowRemoveRoster(false)
    setRosterLoading(true)
    const { error } = await supabase.from('roster').delete().eq('fan_id', user.id).eq('creator_id', profileId)
    if (!error) {
      setInRoster(false)
      setFansCount(c => Math.max(0, c - 1))
    }
    setRosterLoading(false)
  }

  const handleShare = async () => {
    const url = window.location.href
    if (navigator.share) {
      try { await navigator.share({ title: creator?.display_name ?? 'CollabX Profile', url }) } catch {}
    } else {
      try { await navigator.clipboard.writeText(url); showToast('Link copied') } catch {}
    }
  }

  const isOwnProfile = !!user && user.id === profileId
  const isVisible = listing?.visible !== false || isOwnProfile
  const canViewVault = isOwnProfile || hasAccess || hasVaultAccess
  const vaultUrls = creator?.exclusive_content_urls ?? []
  const postCount = vaultUrls.length
  const vaultItems: MediaItem[] = vaultUrls.map((url, i) => ({
    id: String(i),
    url,
    type: isVideoUrl(url) ? 'video' : 'image',
  }))

  const rawBio = (creator?.card_show_bio !== false && creator?.bio) ? creator.bio : null
  const shortBio = rawBio && rawBio.length > 120 ? rawBio.slice(0, 120) : rawBio
  const hasBioMore = rawBio && rawBio.length > 120

  const viewerType = (viewerProfile as any)?.user_type as string | undefined

  const parseRates = (raw: unknown): RateEntry[] | null => {
    if (!raw) return null
    if (Array.isArray(raw)) return raw as RateEntry[]
    if (typeof raw === 'string') {
      try { const p = JSON.parse(raw); return Array.isArray(p) ? p as RateEntry[] : null } catch { return null }
    }
    return null
  }

  const formatRates = (rates: RateEntry[] | null): string | null => {
    if (!rates || rates.length === 0) return null
    const parts = rates.filter(r => r.type && r.amount).map(r => `$${r.amount}${r.type}`)
    return parts.length > 0 ? parts.join(' · ') : null
  }

  const getRateDisplay = (): string | null => {
    if (!listing || !user) return null
    if (listing.rates_roster_only && !inRoster && !isOwnProfile) return null
    if (!viewerType || viewerType === 'user') return formatRates(parseRates(listing.fan_rates))
    if (viewerType === 'creator' || viewerType === 'verified_creator') return formatRates(parseRates(listing.creator_rates))
    if (viewerType === 'studio' || viewerType === 'brand') {
      if (listing.studio_rate_type === 'discuss') return 'Reach out to discuss rates'
      return listing.studio_rate ?? null
    }
    return formatRates(parseRates(listing.fan_rates))
  }

  const rateDisplay = getRateDisplay()
  const showRatesGate = user && listing?.rates_roster_only && !inRoster && !isOwnProfile
  const videoReels = reels.filter(r => r.video_url != null)

  if (loading || authLoading) {
    return (
      <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: '28px', height: '28px', borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: 'var(--teal)', animation: 'spin 0.8s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    )
  }

  if (notFound || !creator || !isVisible) {
    return (
      <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', gap: '16px' }}>
        <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', textAlign: 'center' }}>This profile is no longer available</p>
        <button onClick={() => router.back()} style={{ padding: '12px 24px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: '14px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Go back</button>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', paddingBottom: '40px' }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>

      {/* Top bar */}
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
        <button onClick={() => router.back()} style={{ position: 'absolute', left: '16px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', padding: '4px', display: 'flex', alignItems: 'center' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '16px', color: 'var(--text)' }}>{creator.display_name ?? ''}</span>
        <button onClick={handleShare} style={{ position: 'absolute', right: '16px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', padding: '4px', display: 'flex', alignItems: 'center' }}>
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
        </button>
      </div>

      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '72px 16px 0' }}>

        {/* Own profile banner */}
        {isOwnProfile && (
          <div style={{ background: 'rgba(168,85,247,0.1)', border: '1px solid rgba(168,85,247,0.3)', borderRadius: '12px', padding: '12px 16px', marginBottom: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>This is how your profile appears to others</span>
            <button onClick={() => router.push('/profile')} style={{ fontSize: '12px', color: 'rgba(168,85,247,1)', fontFamily: 'Space Grotesk, sans-serif', background: 'none', border: 'none', cursor: 'pointer', padding: 0, textDecoration: 'underline' }}>Go to your profile</button>
          </div>
        )}

        {/* Profile section */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', padding: '8px 0 20px' }}>

          {/* Avatar with story ring */}
          <div
            style={{ position: 'relative', flexShrink: 0, cursor: hasStories ? 'pointer' : 'default' }}
            onClick={() => hasStories && setShowProfileStories(true)}
          >
            <div style={{ width: '80px', height: '80px', borderRadius: '50%', padding: '3px', background: hasStories ? 'linear-gradient(135deg, #a855f7, #ec4899)' : 'var(--border)' }}>
              <div style={{ width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden', background: 'var(--card)', border: '2px solid var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {creator.avatar_url ? (
                  <img src={creator.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.5"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
                )}
              </div>
            </div>
            {creator.available_now && (
              <div style={{ position: 'absolute', bottom: '2px', right: '2px', width: '12px', height: '12px', borderRadius: '50%', background: '#22c55e', border: '2px solid var(--bg)', boxShadow: '0 0 6px rgba(34,197,94,0.7)' }} />
            )}
          </div>

          {/* Name + verified */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)' }}>{creator.display_name ?? 'Creator'}</span>
            {creator.cx_verified && (
              <div style={{ width: '16px', height: '16px', borderRadius: '50%', background: '#8B0045', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <svg width="9" height="7" viewBox="0 0 9 7" fill="none">
                  <path d="M1 3.5L3.5 6L8 1" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
            )}
          </div>

          {/* Age + height */}
          {((creator.card_show_age && creator.date_of_birth) || (creator.card_show_height && creator.height_cm)) && (
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
              {creator.card_show_age && creator.date_of_birth ? getAge(creator.date_of_birth) : ''}
              {creator.card_show_age && creator.date_of_birth && creator.card_show_height && creator.height_cm ? ' · ' : ''}
              {creator.card_show_height && creator.height_cm ? cmToFtIn(creator.height_cm) : ''}
            </p>
          )}

          {/* Location */}
          {creator.location && (
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>{creator.location}</p>
          )}

          {/* Bio */}
          {rawBio && (
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0, textAlign: 'center', lineHeight: 1.55 }}>
              {bioExpanded ? rawBio : shortBio}
              {hasBioMore && !bioExpanded && (
                <span onClick={() => setBioExpanded(true)} style={{ color: 'var(--teal)', cursor: 'pointer', marginLeft: '4px' }}>more</span>
              )}
            </p>
          )}
        </div>

        {/* Stats row */}
        <div style={{ display: 'flex', justifyContent: 'space-around', padding: '14px 0', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)', marginBottom: '20px' }}>
          {[
            { label: 'Posts', value: postCount },
            { label: 'Fans', value: fansCount },
            { label: 'Following', value: followingCount },
          ].map(s => (
            <div key={s.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
              <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>{s.value}</span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{s.label}</span>
            </div>
          ))}
        </div>

        {/* Token ribbon */}
        {tokenEarned !== null && (
          <div style={{ display: 'flex', alignItems: 'center', padding: '10px 14px', background: 'var(--card)', border: '1px solid rgba(168,85,247,0.3)', borderRadius: '12px', marginBottom: '16px', gap: '10px' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <polygon points="12,2 22,8.5 22,15.5 12,22 2,15.5 2,8.5" fill="rgba(168,85,247,0.15)" stroke="rgba(168,85,247,0.6)" strokeWidth="1.5"/>
            </svg>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '5px' }}>
              <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)' }}>{tokenEarned}</span>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>tokens earned</span>
            </div>
          </div>
        )}

        {/* Action buttons */}
        {!isOwnProfile && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '24px' }}>
            {inRoster === true ? (
              <button
                onClick={() => setShowRemoveRoster(true)}
                disabled={rosterLoading}
                style={{ padding: '13px', borderRadius: '12px', border: '1px solid rgba(168,85,247,0.5)', background: 'transparent', color: 'rgba(168,85,247,1)', fontSize: '14px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
              >
                {rosterLoading ? '…' : 'On Roster ✓'}
              </button>
            ) : (
              <button
                onClick={handleAddRoster}
                disabled={rosterLoading}
                style={{ padding: '13px', borderRadius: '12px', border: 'none', background: 'rgba(168,85,247,1)', color: '#fff', fontSize: '14px', cursor: rosterLoading ? 'not-allowed' : 'pointer', fontFamily: 'Space Grotesk, sans-serif', opacity: rosterLoading ? 0.6 : 1 }}
              >
                {rosterLoading ? '…' : (user ? 'Add to Roster' : 'Join Roster')}
              </button>
            )}

            {!listing?.accept_bookings || listing?.booking_audience === 'none' ? (
              <button disabled style={{ padding: '13px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '13px', cursor: 'not-allowed', fontFamily: 'Space Grotesk, sans-serif' }}>
                Not accepting bookings
              </button>
            ) : (
              <button
                onClick={() => { if (!user) { setShowSignup(true); return } setShowBooking(true) }}
                style={{ padding: '13px', borderRadius: '12px', border: 'none', background: 'rgba(168,85,247,1)', color: '#fff', fontSize: '14px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
              >
                Book Now
              </button>
            )}
          </div>
        )}

        {/* Content tabs */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', marginBottom: '2px' }}>
          {([
            {
              key: 'vault' as const,
              icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/>
                  <rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>
                </svg>
              ),
            },
            {
              key: 'reels' as const,
              icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/>
                  <line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/>
                  <line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/>
                </svg>
              ),
            },
            {
              key: 'tagged' as const,
              icon: (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/>
                  <line x1="7" y1="7" x2="7.01" y2="7"/>
                </svg>
              ),
            },
          ]).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              style={{ flex: 1, padding: '12px 0', background: 'none', border: 'none', cursor: 'pointer', color: activeTab === tab.key ? 'var(--text)' : 'var(--text-muted)', borderBottom: activeTab === tab.key ? '2px solid var(--text)' : '2px solid transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              {tab.icon}
            </button>
          ))}
        </div>

        {/* Vault tab */}
        {activeTab === 'vault' && (
          vaultUrls.length === 0 ? (
            <div style={{ padding: '60px 24px', textAlign: 'center' }}>
              <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>No exclusive content yet.</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '2px', marginTop: '2px' }}>
              {vaultUrls.map((url, i) => (
                <div
                  key={i}
                  onClick={() => {
                    if (canViewVault) {
                      setMediaViewerIndex(i)
                      setShowMediaViewer(true)
                    } else if (user) {
                      setShowVaultPopup(true)
                    } else {
                      setShowSignup(true)
                    }
                  }}
                  style={{ position: 'relative', aspectRatio: '1', overflow: 'hidden', background: 'var(--card)', cursor: 'pointer' }}
                >
                  {isVideoUrl(url) ? (
                    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--card)' }}>
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" fill="rgba(192,132,252,0.2)"/><path d="M10 8l7 4-7 4V8z" fill="var(--teal)"/></svg>
                    </div>
                  ) : (
                    <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', filter: canViewVault ? 'none' : 'blur(12px) brightness(0.4)' }} />
                  )}
                  {!canViewVault && (
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>
                      {creator.content_unlock_price != null && (
                        <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.8)', fontFamily: 'Space Grotesk, sans-serif' }}>${creator.content_unlock_price}</span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        )}

        {/* Reels tab */}
        {activeTab === 'reels' && (
          inRoster === true || isOwnProfile ? (
            reels.length === 0 ? (
              <div style={{ padding: '60px 24px', textAlign: 'center' }}>
                <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>No reels yet.</p>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '2px', marginTop: '2px' }}>
                {reels.map(reel => {
                  const playerIdx = videoReels.findIndex(r => r.id === reel.id)
                  return (
                    <div
                      key={reel.id}
                      onClick={() => { if (playerIdx >= 0) { setReelPlayerIndex(playerIdx); setShowReelPlayer(true) } }}
                      style={{ position: 'relative', aspectRatio: '1', overflow: 'hidden', background: 'var(--card)', cursor: playerIdx >= 0 ? 'pointer' : 'default' }}
                    >
                      {reel.thumbnail_url ? (
                        <img src={reel.thumbnail_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" fill="rgba(192,132,252,0.2)"/><path d="M10 8l7 4-7 4V8z" fill="var(--teal)"/></svg>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )
          ) : (
            <div style={{ padding: '48px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px' }}>
              <div style={{ filter: 'blur(8px)', opacity: 0.4, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '2px', width: '100%', marginBottom: '8px' }}>
                {[...Array(6)].map((_, i) => (
                  <div key={i} style={{ aspectRatio: '1', background: 'var(--card)', borderRadius: '2px' }} />
                ))}
              </div>
              <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '16px', color: 'var(--text)', textAlign: 'center', margin: 0 }}>
                Add {creator.display_name ?? 'this creator'} to your Roster to watch their reels.
              </p>
              <button
                onClick={() => !user ? setShowSignup(true) : handleAddRoster()}
                style={{ padding: '13px 24px', borderRadius: '12px', border: 'none', background: 'rgba(168,85,247,1)', color: '#fff', fontSize: '14px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
              >
                Add to Roster
              </button>
            </div>
          )
        )}

        {/* Tagged tab */}
        {activeTab === 'tagged' && (
          taggedReels.length === 0 ? (
            <div style={{ padding: '60px 24px', textAlign: 'center' }}>
              <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>No tagged reels yet.</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '2px', marginTop: '2px' }}>
              {taggedReels.map(reel => (
                <div
                  key={reel.id}
                  onClick={() => showToast('Reel player coming soon')}
                  style={{ position: 'relative', aspectRatio: '1', overflow: 'hidden', background: 'var(--card)', cursor: 'pointer' }}
                >
                  {reel.thumbnail_url ? (
                    <img src={reel.thumbnail_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" fill="rgba(192,132,252,0.2)"/><path d="M10 8l7 4-7 4V8z" fill="var(--teal)"/></svg>
                    </div>
                  )}
                  {reel.creator?.avatar_url && (
                    <div style={{ position: 'absolute', bottom: '5px', left: '5px', width: '20px', height: '20px', borderRadius: '50%', overflow: 'hidden', border: '1px solid var(--bg)' }}>
                      <img src={reel.creator.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        )}

        {/* Rates section */}
        {user && (
          <div style={{ marginTop: '24px', padding: '16px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px' }}>
            <p style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 10px' }}>Rates</p>
            {showRatesGate ? (
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>Add to Roster to see rates</p>
            ) : rateDisplay ? (
              <p style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>{rateDisplay}</p>
            ) : (
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>No rates listed</p>
            )}
          </div>
        )}

      </div>

      {showSignup && <SignupModal name={creator.display_name ?? 'this creator'} onClose={() => setShowSignup(false)} />}
      {showRemoveRoster && <RemoveRosterModal name={creator.display_name ?? 'this creator'} onConfirm={handleRemoveRoster} onClose={() => setShowRemoveRoster(false)} />}
      {showBooking && creator && (
        <BookingPopup
          creatorId={profileId}
          creatorName={creator.display_name ?? 'Creator'}
          availableNow={!!creator.available_now}
          agencyRates={normalizeRates(listing?.agency_rates)}
          fanRates={normalizeRates(listing?.fan_rates)}
          creatorRates={normalizeRates(listing?.creator_rates)}
          bookingAudience={listing?.booking_audience ?? null}
          viewerUserType={viewerType ?? 'user'}
          onClose={() => setShowBooking(false)}
          onSuccess={() => { setShowBooking(false); showToast('Booking request sent!') }}
        />
      )}

      {showProfileStories && profileStories.length > 0 && creator && (
        <StoryViewer
          stories={profileStories}
          creatorName={creator.display_name ?? 'Creator'}
          creatorAvatar={creator.avatar_url}
          creatorId={profileId}
          isOwnStory={false}
          onClose={() => setShowProfileStories(false)}
          onAllViewed={() => setShowProfileStories(false)}
        />
      )}

      {showVaultPopup && creator && user && (
        <VaultSubscriptionPopup
          creator={creator}
          profileId={profileId}
          fanId={user.id}
          loading={vaultCheckoutLoading}
          onBuy={async () => {
            setVaultCheckoutLoading(true)
            try {
              const res = await fetch('/api/checkout/vault', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ creatorId: profileId, fanId: user.id, returnPath: `/profile/${profileId}` }),
              })
              const json = await res.json()
              if (json.url) window.location.href = json.url
              else { showToast(json.error ?? 'Something went wrong'); setVaultCheckoutLoading(false) }
            } catch { showToast('Something went wrong'); setVaultCheckoutLoading(false) }
          }}
          onClose={() => setShowVaultPopup(false)}
        />
      )}

      {showMediaViewer && vaultItems.length > 0 && (
        <MediaViewer
          items={vaultItems}
          initialIndex={mediaViewerIndex}
          onClose={() => setShowMediaViewer(false)}
        />
      )}

      {showReelPlayer && creator && videoReels.length > 0 && (
        <ReelPlayer
          reels={videoReels.map(r => ({
            id: r.id,
            video_url: r.video_url!,
            thumbnail_url: r.thumbnail_url,
            caption: r.caption,
            creator_id: profileId,
            token_count: r.token_count,
          }))}
          initialIndex={reelPlayerIndex}
          creatorName={creator.display_name ?? 'Creator'}
          creatorAvatar={creator.avatar_url}
          creatorId={profileId}
          onClose={() => setShowReelPlayer(false)}
        />
      )}

      {toast && (
        <div style={{ position: 'fixed', bottom: '90px', left: '50%', transform: 'translateX(-50%)', background: 'rgba(34,197,94,0.9)', color: '#fff', padding: '10px 20px', borderRadius: '99px', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif', zIndex: 999, whiteSpace: 'nowrap' }}>
          {toast}
        </div>
      )}
    </div>
  )
}

export default function ProfilePageWrapper() {
  return (
    <Suspense fallback={
      <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: '28px', height: '28px', borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: 'var(--teal)', animation: 'spin 0.8s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    }>
      <PublicProfilePage />
    </Suspense>
  )
}
