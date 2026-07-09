'use client'

/*
 * ROSTER SQL — run in Supabase Dashboard → SQL Editor
 *
 * CREATE TABLE IF NOT EXISTS roster (
 *   id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 *   fan_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
 *   creator_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
 *   status text NOT NULL DEFAULT 'trial'
 *     CHECK (status IN ('trial','subscribed','expired')),
 *   trial_started_at timestamptz DEFAULT now(),
 *   subscribed_at timestamptz,
 *   expires_at timestamptz DEFAULT now() + interval '3 days',
 *   created_at timestamptz DEFAULT now(),
 *   UNIQUE (fan_id, creator_id)
 * );
 * ALTER TABLE roster ENABLE ROW LEVEL SECURITY;
 * CREATE POLICY "Users manage own roster" ON roster
 *   FOR ALL USING (auth.uid() = fan_id);
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { qt } from '@/lib/queryWithTimeout'
import { startCheckout } from '@/lib/checkout'
import { goExternal } from '@/lib/externalRedirect'
import { getTier } from '@/lib/tiers'
import BookingPopup, { RateEntry, normalizeRates } from '@/components/BookingPopup'
import PushNudge from '@/components/PushNudge'

type CreatorProfile = {
  id: string
  display_name: string | null
  city: string | null
  bio: string | null
  avatar_url: string | null
  base_rate: number | null
  rates: Array<{ amount: number; unit: string; label: string }> | null
  subscription_price: number | null
  available_now: boolean | null
  cx_verified: boolean | null
  discovery_card_urls: string[] | null
  gender?: string | null
  date_of_birth?: string | null
  latitude?: number | null
  longitude?: number | null
}

type Creator = {
  id: string
  profile_id: string
  content_type: string | null
  categories: string[] | null
  rating: number | null
  roster_price: number | null
  roster_perks: string | null
  profiles: CreatorProfile
}

// ─── Toast ────────────────────────────────────────────────────────────────────
function Toast({ message }: { message: string }) {
  return (
    <div style={{
      position: 'fixed', bottom: '80px', left: '50%', transform: 'translateX(-50%)',
      background: 'var(--teal)', color: '#fff',
      padding: '10px 20px', borderRadius: '24px',
      fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', fontWeight: 500,
      zIndex: 300, animation: 'fadeUp 0.3s ease',
      pointerEvents: 'none', whiteSpace: 'nowrap',
    }}>
      {message}
    </div>
  )
}

// ─── Distance / age helpers ───────────────────────────────────────────────────

function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3958.8
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLon = (lon2 - lon1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function calculateAge(dob: string | null): number | null {
  if (!dob) return null
  const [y, m, d] = dob.split('-').map(Number)
  const today = new Date()
  let age = today.getFullYear() - y
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--
  return age
}

// ─── Photo layer (card background) ───────────────────────────────────────────
function PhotoLayer({ creator, photoUrl }: { creator: Creator; photoUrl?: string | null }) {
  const p = creator.profiles
  const url = photoUrl !== undefined ? photoUrl : p.avatar_url
  if (url) {
    return (
      <img
        src={url}
        alt=""
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        draggable={false}
      />
    )
  }
  return (
    <div style={{
      position: 'absolute', inset: 0,
      background: 'linear-gradient(160deg, color-mix(in srgb, var(--card) 100%, black 0%), color-mix(in srgb, var(--card) 80%, black 20%))',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <span style={{
        fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '80px', fontWeight: 400,
        color: 'rgba(0,0,0,0.08)', userSelect: 'none',
      }}>
        {p.display_name?.[0]?.toUpperCase() ?? '?'}
      </span>
    </div>
  )
}

// ─── Expand View (booking flow) ───────────────────────────────────────────────
function ExpandView({
  creator,
  user,
  isOnRoster,
  onClose,
  onAddToRoster,
  onSignupRequired,
  onBlock,
  viewerUserType,
}: {
  creator: Creator
  user: any
  isOnRoster: boolean
  onClose: () => void
  onAddToRoster: () => void
  onSignupRequired: (title: string) => void
  onBlock: () => void
  viewerUserType: string
}) {
  const router = useRouter()
  const p = creator.profiles

  const [showBookingPopup, setShowBookingPopup] = useState(false)
  const [listingData, setListingData] = useState<{
    agencyRates: RateEntry[] | null
    fanRates: RateEntry[] | null
    creatorRates: RateEntry[] | null
    bookingAudience: string | null
  } | null>(null)
  const [msgTooltip, setMsgTooltip] = useState(false)

  useEffect(() => {
    supabase
      .from('creator_listings')
      .select('agency_rates, fan_rates, creator_rates, booking_audience')
      .eq('profile_id', p.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) setListingData({
          agencyRates: normalizeRates((data as any).agency_rates),
          fanRates: normalizeRates((data as any).fan_rates),
          creatorRates: normalizeRates((data as any).creator_rates),
          bookingAudience: (data as any).booking_audience ?? null,
        })
      }, () => {})
  }, [p.id])

  const perks = creator.roster_perks
    ? creator.roster_perks.split('\n').filter(Boolean)
    : ['Exclusive content', 'Priority messaging', '3-day free trial']

  const handleMessage = () => {
    if (!user) { onSignupRequired(`Sign up to message ${p.display_name ?? 'this creator'}`); return }
    if (isOnRoster) {
      router.push(`/chat?creator=${p.id}`)
    } else {
      setMsgTooltip(true)
      setTimeout(() => setMsgTooltip(false), 2500)
    }
  }

  const handleUnlock = async () => {
    if (!user) { onSignupRequired(`Sign up to unlock ${p.display_name ?? 'this creator'}'s exclusive content`); return }
    try {
      await startCheckout({
        type: 'content_access',
        referenceId: p.id,
        amountCents: Math.round((p.subscription_price ?? 9.99) * 100),
        description: `Vault — ${p.display_name ?? 'Creator'}`,
        returnPath: '/discover',
        userId: user.id,
      })
    } catch (e: any) {
      alert(e.message ?? 'Failed to start checkout')
    }
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 200,
      background: 'var(--bg)',
      display: 'flex', flexDirection: 'column',
      animation: 'slideUpFull 0.3s cubic-bezier(0.34,1.56,0.64,1)',
    }}>
      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '16px 16px 0' }}>
          <button onClick={onClose} style={{
            background: 'var(--card)', border: '1px solid var(--border)',
            borderRadius: '50%', width: '36px', height: '36px',
            cursor: 'pointer', color: 'var(--text)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '20px', fontWeight: 300, lineHeight: 1,
          }}>×</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '16px 16px 24px' }}>
          <div style={{
            width: '72px', height: '72px', borderRadius: '50%',
            background: 'var(--card)', border: '2px solid var(--border)',
            overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: '12px', flexShrink: 0,
          }}>
            {p.avatar_url ? (
              <img src={p.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '26px', fontWeight: 300, color: 'var(--text-muted)' }}>
                {p.display_name?.[0]?.toUpperCase() ?? '?'}
              </span>
            )}
          </div>
          <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)', margin: '0 0 6px', textAlign: 'center' }}>
            {p.display_name ?? 'Creator'}
          </h2>
          {p.city && (
            <span style={{ color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>
              {p.city}
            </span>
          )}
        </div>

        <div style={{ margin: '0 16px 20px', padding: '16px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: perks.length ? '10px' : '14px' }}>
            <span style={{ fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', color: 'var(--text)' }}>Roster</span>
            <span style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', color: 'var(--teal)', fontWeight: 500 }}>
              {creator.roster_price != null ? `$${creator.roster_price}/mo` : 'Free'}
            </span>
          </div>
          {perks.length > 0 && (
            <ul style={{ margin: '0 0 14px', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {perks.map((perk, i) => (
                <li key={i} style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ color: 'var(--green)', fontSize: '11px' }}>✓</span>
                  {perk}
                </li>
              ))}
            </ul>
          )}
          {isOnRoster ? (
            <div style={{ padding: '10px', borderRadius: '10px', background: 'rgba(13,148,136,0.08)', border: '1px solid rgba(13,148,136,0.2)', textAlign: 'center', fontSize: '13px', color: 'var(--teal)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>
              ✓ On your roster
            </div>
          ) : (
            <>
              <button onClick={onAddToRoster} style={{
                width: '100%', padding: '12px', borderRadius: '10px', border: 'none',
                background: 'var(--teal)', color: '#fff',
                fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer',
              }}>
                Add to Roster
              </button>
              <p style={{ textAlign: 'center', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '8px 0 0' }}>
                3-day free trial · cancel anytime
              </p>
            </>
          )}
        </div>

        {(p.base_rate || (p.rates && p.rates.length > 0)) && (
          <div style={{ margin: '0 16px 20px' }}>
            <div style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '10px' }}>
              Rates
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {p.base_rate && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--card)', borderRadius: '10px', border: '1px solid var(--border)' }}>
                  <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>{creator.content_type ?? 'Session'}</span>
                  <span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>${p.base_rate.toLocaleString()}</span>
                </div>
              )}
              {p.rates?.map((rate, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--card)', borderRadius: '10px', border: '1px solid var(--border)' }}>
                  <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>{rate.label ?? rate.unit}</span>
                  <span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>${rate.amount.toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ margin: '0 16px 24px' }}>
          <div style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '10px' }}>
            Content
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            {[...Array(6)].map((_, i) => (
              <div key={i} style={{ aspectRatio: '1', borderRadius: '12px', overflow: 'hidden', background: 'var(--card)', border: '1px solid var(--border)', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {p.avatar_url && (
                  <img src={p.avatar_url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(14px) brightness(0.55)', transform: 'scale(1.15)' }} />
                )}
                <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '18px' }}>🔒</span>
                  <button onClick={handleUnlock} style={{
                    padding: '4px 10px', borderRadius: '20px', border: 'none',
                    background: 'var(--teal)', color: '#fff',
                    fontSize: '10px', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, cursor: 'pointer',
                  }}>
                    Unlock
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div style={{ padding: '12px 16px', paddingBottom: 'calc(12px + env(safe-area-inset-bottom))', borderTop: '1px solid var(--border)', background: 'var(--bg)', display: 'flex', gap: '10px' }}>
        <div style={{ flex: 1, position: 'relative' }}>
          <button onClick={handleMessage} style={{
            width: '100%', padding: '13px', borderRadius: '12px',
            border: '1px solid var(--border)', background: 'var(--card)',
            color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif',
            fontWeight: 500, fontSize: '14px', cursor: 'pointer',
          }}>
            Message
          </button>
          {msgTooltip && (
            <div style={{
              position: 'absolute', bottom: 'calc(100% + 6px)', left: '50%', transform: 'translateX(-50%)',
              background: 'var(--text)', color: 'var(--bg)',
              padding: '6px 12px', borderRadius: '8px',
              fontSize: '12px', fontFamily: 'Space Grotesk, sans-serif', whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}>
              Add to Roster to message
            </div>
          )}
        </div>
        <button
          onClick={() => {
            if (!user) { onSignupRequired(`Sign up to book ${p.display_name ?? 'this creator'}`); return }
            setShowBookingPopup(true)
          }}
          style={{
            flex: 1, padding: '13px', borderRadius: '12px', border: 'none',
            background: 'var(--teal)', color: '#fff',
            fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer',
          }}
        >
          Book
        </button>
      </div>

      {showBookingPopup && (
        <BookingPopup
          creatorId={p.id}
          creatorName={p.display_name ?? 'Creator'}
          availableNow={!!p.available_now}
          agencyRates={listingData?.agencyRates ?? null}
          fanRates={listingData?.fanRates ?? null}
          creatorRates={listingData?.creatorRates ?? null}
          bookingAudience={listingData?.bookingAudience ?? null}
          viewerUserType={viewerUserType}
          onClose={() => setShowBookingPopup(false)}
          onSuccess={() => setShowBookingPopup(false)}
        />
      )}

      <div style={{ display: 'flex', justifyContent: 'center', paddingBottom: 'calc(8px + env(safe-area-inset-bottom))' }}>
        <button
          onClick={onBlock}
          style={{
            background: 'none', border: 'none', color: 'rgba(255,255,255,0.3)',
            fontSize: '12px', fontFamily: 'Space Grotesk, sans-serif',
            cursor: 'pointer', padding: '8px', marginTop: '8px',
          }}
        >
          Block this creator
        </button>
      </div>

      <style>{`
        @keyframes slideUpFull {
          from { transform: translateY(100%); }
          to   { transform: translateY(0); }
        }
      `}</style>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────

// TEMP DIAG
const logToken = (op: string, sess: { expires_at?: number; user?: { id?: string } } | null) => {
  const ttl = (sess?.expires_at ?? 0) - Math.floor(Date.now() / 1000)
  console.log(`[TOKEN] op=${op} ttl=${ttl} uid=${!!sess?.user?.id}`)
}

const TEMP_DISABLE_SEEN_FILTER = true

export default function DiscoverPage() {
  const { user, profile: fanProfile, session } = useAuth()
  const router = useRouter()

  const [creators, setCreators] = useState<Creator[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [fetching, setFetching] = useState(() => {
    try {
      const cached = localStorage.getItem('cx_discover_cache')
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Date.now() - parsed.savedAt < 10 * 60 * 1000 && Array.isArray(parsed.creators) && parsed.creators.length > 0) return false
      }
    } catch {}
    return true
  })
  const [fetchError, setFetchError] = useState(false)
  const [setupComplete, setSetupComplete] = useState<boolean | null>(null)
  const [setupBannerDismissed, setSetupBannerDismissed] = useState(false)
  const [expanded, setExpanded] = useState<Creator | null>(null)
  const [rosterIds, setRosterIds] = useState<Set<string>>(new Set())
  const [toast, setToast] = useState<string | null>(null)
  const [msgTooltip, setMsgTooltip] = useState(false)
  const [isRevealed, setIsRevealed] = useState(false)
  const [signupModal, setSignupModal] = useState<string | null>(null)
  const [tokenBalance, setTokenBalance] = useState(0)
  const [showGiftOverlay, setShowGiftOverlay] = useState(false)
  const [giftCreatorName, setGiftCreatorName] = useState('')
  const [showMatchOverlay, setShowMatchOverlay] = useState(false)
  const [matchCreatorName, setMatchCreatorName] = useState('')
  const [matchCreatorAvatar, setMatchCreatorAvatar] = useState<string | null>(null)
  const [matchCreatorId, setMatchCreatorId] = useState('')
  const [showInsufficientTokensModal, setShowInsufficientTokensModal] = useState(false)
  const [buyingGiftPkgId, setBuyingGiftPkgId] = useState<string | null>(null)
  const [giftTokenPkgs, setGiftTokenPkgs] = useState<Array<{id: string; token_amount: number; price_cents: number; label: string | null}>>([
    { id: 'pkg-sm-1', token_amount: 150, price_cents: 1999, label: null },
    { id: 'pkg-sm-2', token_amount: 250, price_cents: 2999, label: null },
  ])
  const [bioExpanded, setBioExpanded] = useState(false)

  // Filter state
  const [showFilter, setShowFilter] = useState(false)
  const [filterGender, setFilterGender] = useState('')
  const [filterAgeMin, setFilterAgeMin] = useState(18)
  const [filterAgeMax, setFilterAgeMax] = useState(60)
  const [filterDistanceMiles, setFilterDistanceMiles] = useState(0)
  const [userLat, setUserLat] = useState<number | null>(null)
  const [userLng, setUserLng] = useState<number | null>(null)
  const rawCreatorsRef = useRef<Creator[]>([])

  // Per-card image carousel
  const [photoIndex, setPhotoIndex] = useState(0)
  const photoIndexRef = useRef(0)
  const cardRectRef = useRef<DOMRect | null>(null)

  // Drag position as refs — no setState during gesture, eliminates dozens of re-renders per swipe
  const dragStartXRef = useRef(0)
  const dragStartYRef = useRef(0)
  const dragXRef = useRef(0)
  const dragYRef = useRef(0)
  const isDraggingRef = useRef(false)
  const isRevealedRef = useRef(false)

  // DOM refs for direct card manipulation during drag
  const cardRef = useRef<HTMLDivElement>(null)
  const overlayRightRef = useRef<HTMLDivElement>(null)
  const overlayLeftRef = useRef<HTMLDivElement>(null)
  const overlayUpRef = useRef<HTMLDivElement>(null)
  const tokenBalanceRef = useRef(0)
  const commitGiftRef = useRef<((c: Creator) => void) | null>(null)
  const seenIdsRef = useRef<Set<string>>(new Set())
  const blockedIdsRef = useRef<Set<string>>(new Set())
  const mySwipedIdsRef = useRef<Set<string>>(new Set())
  const lastFetchRef = useRef(Date.now())
  const doFetchCbRef = useRef<() => void>(() => {})
  const hasHydratedFromCacheRef = useRef(false)

  // Card stack gesture state — only for exit animation and cursor style (2 changes per gesture max)
  const [isDragging, setIsDragging] = useState(false)
  const [isExiting, setIsExiting] = useState(false)
  const [exitDirection, setExitDirection] = useState(0)

  /*
   * get_weighted_creators() — run in Supabase SQL Editor:
   *
   * CREATE OR REPLACE FUNCTION get_weighted_creators()
   * RETURNS TABLE (
   *   listing_id uuid, profile_id uuid, categories text[], roster_price numeric,
   *   roster_perks text, display_name text, bio text, city text, base_rate numeric,
   *   avatar_url text, rates jsonb, available_now boolean, is_boosted boolean,
   *   discovery_card_urls jsonb
   * ) LANGUAGE sql STABLE AS $$
   *   SELECT cl.id, cl.profile_id, cl.categories, cl.roster_price, cl.roster_perks,
   *          p.display_name, p.bio, p.city, p.base_rate, p.avatar_url, p.rates,
   *          p.available_now, cl.is_boosted, p.discovery_card_urls
   *   FROM creator_listings cl
   *   JOIN profiles p ON p.id = cl.profile_id
   *   WHERE cl.visible = true
   *   ORDER BY
   *     cl.is_boosted DESC,
   *     (CASE WHEN cl.boost_expires_at > now() THEN 1 ELSE 0 END) DESC,
   *     RANDOM()
   * $$;
   */
  const doFetch = async () => {
    // Proactive reload if page was hidden for 60s+ — skip wasted query wait entirely
    const lastHiddenKey = 'cx_last_hidden_at'
    const lastHidden = localStorage.getItem(lastHiddenKey)
    if (lastHidden) {
      const hiddenMs = Date.now() - parseInt(lastHidden, 10)
      localStorage.removeItem(lastHiddenKey)
      if (hiddenMs > 60000) {
        console.warn('Page was hidden for', hiddenMs, 'ms — client may be stale, reloading proactively')
        window.location.reload()
        return
      }
    }

    lastFetchRef.current = Date.now()
    if (!hasHydratedFromCacheRef.current) setFetching(true)
    setFetchError(false)

    // Fetch who liked me + who I already swiped in parallel for deck injection
    let likerCreators: Creator[] = []
    let mySwipedIds = new Set<string>()
    if (user) {
      const [likersResult, mySwipesResult] = await Promise.all([
        supabase.from('swipe_likes' as any).select('swiper_id').eq('swiped_id', user.id).eq('swipe_type', 'right'),
        supabase.from('swipe_likes' as any).select('swiped_id').eq('swiper_id', user.id),
      ])
      if (mySwipesResult.data) {
        mySwipedIds = new Set((mySwipesResult.data as any[]).map((r: any) => r.swiped_id))
        mySwipedIdsRef.current = mySwipedIds
      }
      const likersData = likersResult.data
      if (likersData && (likersData as any[]).length > 0) {
        const likerIds = (likersData as any[])
          .map((r: any) => r.swiper_id)
          .filter((id: string) => !mySwipedIds.has(id))
        if (likerIds.length > 0) {
          const { data: likerListings } = await supabase
            .from('creator_listings')
            .select('id, profile_id, categories, roster_price, roster_perks, profiles!inner(id, display_name, avatar_url, bio, city, base_rate, rates, subscription_price, available_now, discovery_card_urls, cx_verified, gender, date_of_birth, latitude, longitude)')
            .eq('visible', true)
            .in('profile_id', likerIds)
          if (likerListings) likerCreators = likerListings as unknown as Creator[]
        }
      }
    }
    const injectLikers = (deck: Creator[]): Creator[] => {
      if (likerCreators.length === 0 || deck.length < 3) return deck
      const deckIds = new Set(deck.map(c => c.profile_id))
      const toInject = likerCreators.filter(c =>
        !(!TEMP_DISABLE_SEEN_FILTER && seenIdsRef.current.has(c.profile_id)) &&
        !blockedIdsRef.current.has(c.profile_id) &&
        !mySwipedIds.has(c.profile_id) &&
        !deckIds.has(c.profile_id)
      )
      if (toInject.length === 0) return deck
      const result = [...deck]
      let pos = 2
      for (let i = 0; i < toInject.length && pos <= result.length; i++, pos += 3) {
        result.splice(pos, 0, toInject[i])
      }
      return result
    }

    // RPC path — race against 3s timeout so a hung client doesn't block forever
    let rpcData: any = null
    let rpcErr: any = null
    try {
      const result: any = await qt(supabase.rpc('get_weighted_creators'), 3000)
      rpcData = result.data
      rpcErr = result.error
    } catch (raceErr) {
      console.warn('RPC call hung or timed out, falling back:', raceErr)
      rpcData = null
      rpcErr = raceErr
    }

    if (!rpcErr && rpcData) {
      const mapped = (rpcData as any[]).map(row => ({
        id: row.listing_id,
        profile_id: row.profile_id,
        content_type: null,
        categories: row.categories,
        rating: null,
        roster_price: row.roster_price,
        roster_perks: row.roster_perks,
        profiles: {
          id: row.profile_id,
          display_name: row.display_name,
          city: row.city,
          bio: row.bio,
          avatar_url: row.avatar_url,
          base_rate: row.base_rate,
          rates: row.rates,
          subscription_price: null,
          available_now: row.available_now,
          cx_verified: null,
          discovery_card_urls: Array.isArray(row.discovery_card_urls) ? row.discovery_card_urls : null,
          gender: null,
          date_of_birth: null,
          latitude: null,
          longitude: null,
        },
      })) as Creator[]
      const result = user ? mapped.filter(c => c.profile_id !== user.id) : mapped
      const filtered = result.filter(c =>
        !rosterIds.has(c.profile_id) &&
        !(!TEMP_DISABLE_SEEN_FILTER && seenIdsRef.current.has(c.profile_id)) &&
        !blockedIdsRef.current.has(c.profile_id) &&
        !mySwipedIds.has(c.profile_id)
      )
      if (hasHydratedFromCacheRef.current && filtered.length === 0 && rawCreatorsRef.current.length > 0) {
        console.warn('Fresh fetch returned empty, keeping cached creators visible')
      } else {
        rawCreatorsRef.current = result
        setCreators(injectLikers(filtered))
        if (result.length > 0) {
          try {
            localStorage.setItem('cx_discover_cache', JSON.stringify({
              creators: result,
              rosterIds: Array.from(rosterIds),
              savedAt: Date.now(),
            }))
          } catch {}
        }
      }
      setFetching(false)
      return
    }

    // Fallback query — also race against 3s timeout
    let fallbackData: any = null
    let fallbackErr: any = null
    try {
      const fallbackResult: any = await qt(supabase
        .from('creator_listings')
        .select('id, profile_id, categories, roster_price, roster_perks, is_boosted, boost_expires_at, created_at, profiles!inner(id, display_name, avatar_url, bio, city, base_rate, rates, subscription_price, available_now, discovery_card_urls, cx_verified, gender, date_of_birth, latitude, longitude)')
        .eq('visible', true)
        .order('is_boosted', { ascending: false })
        .order('created_at', { ascending: false }), 3000)
      fallbackData = fallbackResult.data
      fallbackErr = fallbackResult.error
    } catch {
      // Both RPC and fallback hung — client is corrupted, force a clean reload
      console.error('Both Discover queries hung — Supabase client likely corrupted. Forcing page reload.')
      setTimeout(() => window.location.reload(), 1500)
      return
    }

    if (fallbackErr) {
      console.error('[Discover] fallback query error:', fallbackErr)
      setFetchError(true)
      setFetching(false)
      return
    }
    const fallbackFiltered = (fallbackData ?? []).filter((c: any) => c.profile_id !== user?.id) as unknown as Creator[]
    const fallbackFinal = fallbackFiltered.filter(c =>
      !rosterIds.has(c.profile_id) &&
      !(!TEMP_DISABLE_SEEN_FILTER && seenIdsRef.current.has(c.profile_id)) &&
      !blockedIdsRef.current.has(c.profile_id) &&
      !mySwipedIds.has(c.profile_id)
    )
    if (hasHydratedFromCacheRef.current && fallbackFinal.length === 0 && rawCreatorsRef.current.length > 0) {
      console.warn('Fresh fetch returned empty, keeping cached creators visible')
    } else {
      rawCreatorsRef.current = fallbackFiltered
      setCreators(injectLikers(fallbackFinal))
      if (fallbackFiltered.length > 0) {
        try {
          localStorage.setItem('cx_discover_cache', JSON.stringify({
            creators: fallbackFiltered,
            rosterIds: Array.from(rosterIds),
            savedAt: Date.now(),
          }))
        } catch {}
      }
    }
    setFetching(false)
  }

  useEffect(() => {
    try {
      const cached = localStorage.getItem('cx_discover_cache')
      if (cached) {
        const parsed = JSON.parse(cached)
        const ageMs = Date.now() - parsed.savedAt
        if (ageMs < 10 * 60 * 1000 && Array.isArray(parsed.creators) && parsed.creators.length > 0) {
          rawCreatorsRef.current = parsed.creators
          setCreators(parsed.creators)
          setFetching(false)
          hasHydratedFromCacheRef.current = true
        }
      }
    } catch {}
  }, [])

  useEffect(() => { doFetch() }, [])

  useEffect(() => {
    const recordHidden = () => {
      if (document.visibilityState === 'hidden') {
        localStorage.setItem('cx_last_hidden_at', String(Date.now()))
      }
    }
    document.addEventListener('visibilitychange', recordHidden)
    return () => document.removeEventListener('visibilitychange', recordHidden)
  }, [])

  useEffect(() => {
    ;(supabase as any)
      .from('token_packages')
      .select('id, token_amount, price_cents, label')
      .eq('is_active', true)
      .order('token_amount', { ascending: true })
      .limit(2)
      .then(({ data }: any) => {
        if (data && data.length > 0) setGiftTokenPkgs(data)
      })
  }, [])

  useEffect(() => {
    if (!user) return
    Promise.all([
      supabase.from('roster').select('creator_id').eq('fan_id', user.id),
      supabase.from('seen_creators' as any).select('creator_id').eq('user_id', user.id)
        .gte('seen_at', new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString()),
      supabase.from('blocked_users' as any).select('blocked_id').eq('blocker_id', user.id),
    ]).then(([rosterRes, seenRes, blockedRes]) => {
      seenIdsRef.current = new Set((seenRes.data ?? []).map((r: any) => r.creator_id))
      blockedIdsRef.current = new Set((blockedRes.data ?? []).map((r: any) => r.blocked_id))
      setRosterIds(new Set((rosterRes.data ?? []).map((r: any) => r.creator_id)))
    })
  }, [user])

  useEffect(() => {
    if (rawCreatorsRef.current.length > 0) {
      setCreators(rawCreatorsRef.current.filter(c =>
        !rosterIds.has(c.profile_id) &&
        !(!TEMP_DISABLE_SEEN_FILTER && seenIdsRef.current.has(c.profile_id)) &&
        !blockedIdsRef.current.has(c.profile_id) &&
        !mySwipedIdsRef.current.has(c.profile_id)
      ))
    }
  }, [rosterIds])

  useEffect(() => {
    if (!user) return
    supabase.from('profiles').select('latitude, longitude').eq('id', user.id).maybeSingle()
      .then(({ data }) => {
        if ((data as any)?.latitude) setUserLat((data as any).latitude)
        if ((data as any)?.longitude) setUserLng((data as any).longitude)
      }, () => {})
  }, [user])

  const applyFilters = useCallback((raw: Creator[]) => {
    let filtered = raw
    if (filterGender) {
      filtered = filtered.filter(c => (c.profiles as any).gender === filterGender)
    }
    if (filterAgeMin !== 18 || filterAgeMax !== 60) {
      filtered = filtered.filter(c => {
        const age = calculateAge((c.profiles as any).date_of_birth ?? null)
        if (age === null) return true
        return age >= filterAgeMin && age <= filterAgeMax
      })
    }
    if (filterDistanceMiles > 0 && userLat !== null && userLng !== null) {
      filtered = filtered.filter(c => {
        const clat = (c.profiles as any).latitude
        const clng = (c.profiles as any).longitude
        if (clat == null || clng == null) return true
        return haversineDistance(userLat, userLng, clat, clng) <= filterDistanceMiles
      })
    }
    setCreators(filtered)
    setCurrentIndex(0)
  }, [filterGender, filterAgeMin, filterAgeMax, filterDistanceMiles, userLat, userLng])

  useEffect(() => {
    if (!user) return
    supabase.from('profiles').select('token_balance').eq('id', user.id).maybeSingle()
      .then(({ data }) => { if (data) setTokenBalance((data as any).token_balance ?? 0) }, () => {})
  }, [user])

  useEffect(() => {
    setPhotoIndex(0)
    photoIndexRef.current = 0
    setBioExpanded(false)
  }, [currentIndex])

  useEffect(() => {
    const handlePopState = () => { if (!document.referrer) router.replace('/discover') }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [router])

  useEffect(() => {
    if (!user || !fanProfile) return
    const isCreatorUser = fanProfile.user_type === 'creator' || fanProfile.user_type === 'verified_creator'
    if (!isCreatorUser) { setSetupComplete(true); return }
    supabase.from('creator_listings')
      .select('setup_complete')
      .eq('profile_id', user.id)
      .single()
      .then(({ data }) => {
        setSetupComplete(data?.setup_complete ?? false)
      })
  }, [user, fanProfile])

  // Preload next card images after each swipe
  useEffect(() => {
    const next = creators[currentIndex + 1]
    if (!next) return
    const img1 = new Image(); img1.src = next.profiles?.avatar_url ?? ''
    const img2 = new Image(); img2.src = next.profiles?.discovery_card_urls?.[0] ?? ''
  }, [currentIndex, creators])

  tokenBalanceRef.current = tokenBalance

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2000)
  }

  const doGift = async (creator: Creator) => {
    if (!user) {
      setSignupModal(`Sign up to gift tokens to ${creator.profiles.display_name ?? 'this creator'}`)
      if (cardRef.current) { cardRef.current.style.transform = 'none'; cardRef.current.style.transition = 'transform 0.4s ease' }
      return
    }
    const GIFT_TOKENS = 213
    if (tokenBalanceRef.current < GIFT_TOKENS) {
      setShowInsufficientTokensModal(true)
      if (cardRef.current) { cardRef.current.style.transform = 'none'; cardRef.current.style.transition = 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)' }
      dragXRef.current = 0
      dragYRef.current = 0
      return
    }
    if (cardRef.current) {
      cardRef.current.style.transform = 'translateY(-120%) scale(0.9)'
      cardRef.current.style.transition = 'transform 0.3s ease, opacity 0.3s ease'
      cardRef.current.style.opacity = '0'
    }
    await Promise.allSettled([
      supabase.rpc('increment_token_balance' as any, { p_user_id: user.id, p_amount: -GIFT_TOKENS }),
      supabase.rpc('increment_token_balance' as any, { p_user_id: creator.profile_id, p_amount: GIFT_TOKENS }),
      supabase.from('token_transactions' as any).insert({
        from_user_id: user.id,
        to_user_id: creator.profile_id,
        amount: GIFT_TOKENS,
        type: 'gift',
        reference_type: 'discover_swipe',
        reference_id: creator.profile_id,
      }),
      supabase.from('swipe_likes' as any).upsert(
        { swiper_id: user.id, swiped_id: creator.profiles.id, swipe_type: 'up' },
        { onConflict: 'swiper_id,swiped_id' }
      ),
    ])
    setTokenBalance(prev => prev - GIFT_TOKENS)
    setGiftCreatorName(creator.profiles.display_name ?? 'Creator')
    setShowGiftOverlay(true)
    setTimeout(() => {
      setShowGiftOverlay(false)
      setCurrentIndex(prev => prev + 1)
      dragXRef.current = 0
      dragYRef.current = 0
    }, 2000)
  }
  commitGiftRef.current = doGift
  doFetchCbRef.current = doFetch

  const insertRoster = useCallback(async (creatorProfileId: string) => {
    if (!user) { router.push('/signup'); return }
    const trialDays: Record<string, number> = { Member: 3, Gold: 7, Platinum: 14, Black: 30 }
    const fanTier = getTier((fanProfile as any)?.lifetime_spend ?? 0)
    const days = fanTier === 'Obsidian' ? 36500 : (trialDays[fanTier] ?? 3)
    const expires_at = new Date(Date.now() + days * 86400000).toISOString()
    const { error } = await supabase.from('roster').upsert({
      fan_id: user.id,
      creator_id: creatorProfileId,
      status: 'trial',
      trial_started_at: new Date().toISOString(),
      expires_at,
    }, { onConflict: 'fan_id,creator_id' })
    if (error) {
      console.error('roster upsert error:', error)
    } else {
      setRosterIds(prev => new Set([...prev, creatorProfileId]))
      showToast('Added to your Roster')
    }
  }, [user, router, fanProfile])

  const handleSwipeLike = useCallback(async (creator: Creator) => {
    if (!user) return
    logToken('swipe', session) // TEMP DIAG
    const swipedId = creator.profiles.id

    const { error: swipeErr } = await supabase.from('swipe_likes' as any).upsert(
      { swiper_id: user.id, swiped_id: swipedId, swipe_type: 'right' },
      { onConflict: 'swiper_id,swiped_id' }
    )
    if (swipeErr) throw swipeErr

    const { data: mutual } = await supabase
      .from('swipe_likes' as any)
      .select('id')
      .eq('swiper_id', swipedId)
      .eq('swiped_id', user.id)
      .maybeSingle()

    if (mutual) {
      const [profileA, profileB] = [user.id, swipedId].sort()
      await supabase.from('matches' as any).upsert(
        { profile_a: profileA, profile_b: profileB },
        { onConflict: 'profile_a,profile_b' }
      )
      const trialDays: Record<string, number> = { Member: 3, Gold: 7, Platinum: 14, Black: 30 }
      const fanTier = getTier((fanProfile as any)?.lifetime_spend ?? 0)
      const days = fanTier === 'Obsidian' ? 36500 : (trialDays[fanTier] ?? 3)
      const expiresAt = new Date(Date.now() + days * 86400000).toISOString()
      // Use service-role API route: direct client upserts with fan_id≠auth.uid() are
      // blocked by RLS "Fans insert own roster" with check (auth.uid() = fan_id),
      // so the second row (fan_id=swipedId) silently failed before this fix.
      await fetch('/api/roster/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fanId: user.id, creatorId: swipedId, expiresAt }),
      }).catch(err => console.error('[Discover] roster/match failed:', err))
      setRosterIds(prev => new Set([...prev, swipedId]))
      setMatchCreatorName(creator.profiles.display_name ?? 'Creator')
      setMatchCreatorAvatar(creator.profiles.avatar_url ?? null)
      setMatchCreatorId(swipedId)
      setShowMatchOverlay(true)
      fetch('/api/notify/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          swipedId,
          swiperId: user.id,
          isMatch: true,
          matcherName: (fanProfile as any)?.display_name ?? null,
          swipedName: creator.profiles.display_name ?? null,
        }),
      }).catch(() => {})
    } else {
      fetch('/api/notify/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ swipedId, swiperId: user.id, isMatch: false }),
      }).catch(() => {})
    }
  }, [user, fanProfile, session]) // TEMP DIAG: session added for logToken

  const commitSwipe = useCallback((direction: 'left' | 'right') => {
    if (isExiting) return
    const creator = creators[currentIndex]
    if (!creator) return

    if (direction === 'right' && !user) {
      setSignupModal(`Add ${creator.profiles.display_name ?? 'this creator'} to your Roster`)
      return
    }

    const dir = direction === 'right' ? 1 : -1
    setExitDirection(dir)
    setIsExiting(true)
    setIsDragging(false)
    isDraggingRef.current = false
    isRevealedRef.current = false
    setIsRevealed(false)
    dragXRef.current = 0
    dragYRef.current = 0

    if (direction === 'right') handleSwipeLike(creator).catch((err) => {
      const ec = (err as any)?.code, em = (err as any)?.message, ed = (err as any)?.details // TEMP DIAG
      console.error('[Discover] swipe_likes insert failed for', creator.profile_id, '— code:', ec, 'message:', em, 'details:', ed) // TEMP DIAG
      showToast(`Swipe didn't save — ${ec ?? '?'}: ${em ?? '?'}`) // TEMP DIAG
    })

    if (user) {
      const seenId = creator.profile_id
      seenIdsRef.current.add(seenId)
      supabase.from('seen_creators' as any).upsert(
        { user_id: user.id, creator_id: seenId, seen_at: new Date().toISOString() },
        { onConflict: 'user_id,creator_id' }
      ).then(() => {})
    }

    setTimeout(() => {
      setCurrentIndex(prev => prev + 1)
      setIsExiting(false)
      setExitDirection(0)
    }, 300)
  }, [isExiting, creators, currentIndex, handleSwipeLike, user])

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (expanded) { if (e.key === 'Escape') setExpanded(null); return }
      if (e.key === 'ArrowRight') commitSwipe('right')
      else if (e.key === 'ArrowLeft') commitSwipe('left')
      else if (e.key === 'ArrowUp') { e.preventDefault(); isRevealedRef.current = true; setIsRevealed(true) }
      else if (e.key === 'ArrowDown') { isRevealedRef.current = false; setIsRevealed(false) }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [commitSwipe, expanded])

  useEffect(() => {
    if (!fetching) return
    const timeout = setTimeout(() => {
      setFetching(false)
      console.warn('Discover fetch timed out, forcing loading false')
    }, 10000)
    return () => clearTimeout(timeout)
  }, [fetching])

  useEffect(() => {
    const fallbackTimer = { current: null as ReturnType<typeof setTimeout> | null }
    const fetchTriggered = { current: false }
    const runFetch = () => {
      lastFetchRef.current = Date.now()
      doFetchCbRef.current()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
        return
      }
      fetchTriggered.current = false
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
      fallbackTimer.current = setTimeout(() => {
        if (!fetchTriggered.current && Date.now() - lastFetchRef.current > 60000) {
          fetchTriggered.current = true
          runFetch()
        }
      }, 4000)
    }
    const onSessionRecovered = () => {
      if (fetchTriggered.current) return
      if (Date.now() - lastFetchRef.current < 60000) return
      fetchTriggered.current = true
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
      runFetch()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('cx-session-recovered', onSessionRecovered)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('cx-session-recovered', onSessionRecovered)
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
    }
  }, [])

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (isExiting || !creators[currentIndex]) return
    cardRectRef.current = e.currentTarget.getBoundingClientRect()
    dragStartXRef.current = e.clientX
    dragStartYRef.current = e.clientY
    dragXRef.current = 0
    dragYRef.current = 0
    isDraggingRef.current = true
    setIsDragging(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }, [isExiting, creators, currentIndex])

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!isDraggingRef.current || !cardRef.current) return
    const dx = e.clientX - dragStartXRef.current
    const dy = e.clientY - dragStartYRef.current
    dragXRef.current = dx
    dragYRef.current = dy

    if (isRevealedRef.current) {
      const closeY = dy > 0 ? dy : 0
      cardRef.current.style.transform = `translateY(calc(-75% + ${closeY}px))`
      cardRef.current.style.transition = 'none'
    } else {
      cardRef.current.style.transform = `translateX(${dx}px) translateY(${dy * 0.3}px) rotate(${dx * 0.05}deg)`
      cardRef.current.style.transition = 'none'
      const opac = String(Math.min(Math.abs(dx) / 80, 1))
      if (overlayRightRef.current) overlayRightRef.current.style.opacity = dx > 10 ? opac : '0'
      if (overlayLeftRef.current) overlayLeftRef.current.style.opacity = dx < -10 ? opac : '0'
      if (overlayUpRef.current) {
        overlayUpRef.current.style.opacity = (dy < -50 && Math.abs(dy) > Math.abs(dx))
          ? String(Math.min(Math.abs(dy) / 150, 1))
          : '0'
      }
    }
  }, [])

  const onPointerUp = useCallback(() => {
    if (!isDraggingRef.current) return
    isDraggingRef.current = false
    setIsDragging(false)

    const dx = dragXRef.current
    const dy = dragYRef.current

    if (isRevealedRef.current) {
      if (dy > 60) {
        isRevealedRef.current = false
        setIsRevealed(false)
      }
      dragXRef.current = 0
      dragYRef.current = 0
      if (cardRef.current) { cardRef.current.style.transform = ''; cardRef.current.style.transition = '' }
      return
    }

    const totalMove = Math.sqrt(dx * dx + dy * dy)
    if (totalMove < 10) {
      const images = creators[currentIndex]?.profiles.discovery_card_urls
      const count = images?.length ?? 0
      if (count > 1 && cardRectRef.current) {
        const third = cardRectRef.current.width / 3
        const relX = dragStartXRef.current - cardRectRef.current.left
        if (relX < third) {
          const next = Math.max(0, photoIndexRef.current - 1)
          photoIndexRef.current = next
          setPhotoIndex(next)
        } else if (relX > third * 2) {
          const next = Math.min(count - 1, photoIndexRef.current + 1)
          photoIndexRef.current = next
          setPhotoIndex(next)
        }
      }
      dragXRef.current = 0
      dragYRef.current = 0
      if (cardRef.current) { cardRef.current.style.transform = ''; cardRef.current.style.transition = '' }
      return
    }

    if (dy < -100 && Math.abs(dy) > Math.abs(dx)) {
      if (overlayUpRef.current) overlayUpRef.current.style.opacity = '0'
      dragXRef.current = 0
      dragYRef.current = 0
      commitGiftRef.current?.(creators[currentIndex])
    } else if (Math.abs(dx) > 100) {
      dragXRef.current = 0
      dragYRef.current = 0
      if (overlayRightRef.current) overlayRightRef.current.style.opacity = '0'
      if (overlayLeftRef.current) overlayLeftRef.current.style.opacity = '0'
      if (overlayUpRef.current) overlayUpRef.current.style.opacity = '0'
      if (dx > 0) commitSwipe('right')
      else commitSwipe('left')
    } else {
      dragXRef.current = 0
      dragYRef.current = 0
      if (cardRef.current) {
        cardRef.current.style.transform = 'none'
        cardRef.current.style.transition = 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)'
      }
      if (overlayRightRef.current) overlayRightRef.current.style.opacity = '0'
      if (overlayLeftRef.current) overlayLeftRef.current.style.opacity = '0'
      if (overlayUpRef.current) overlayUpRef.current.style.opacity = '0'
    }
  }, [creators, currentIndex, commitSwipe])

  // ── Computed values (before early returns so useMemo can reference them) ──
  const isEnd = currentIndex >= creators.length
  const current = creators[currentIndex]

  let topTransform = 'none'
  let topTransition = 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)'
  let topOpacity = 1

  if (isExiting) {
    topTransform = `translateX(${exitDirection * 150}%) rotate(${exitDirection * 20}deg)`
    topTransition = 'transform 0.3s ease, opacity 0.3s ease'
    topOpacity = 0
  } else if (isRevealed) {
    topTransform = 'translateY(-75%)'
    topTransition = isDragging ? 'none' : 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)'
  }
  // isDragging case: card position managed by direct DOM manipulation via cardRef

  // Memoized card stack — only re-renders when cards, index, or animation state changes,
  // not when toast/modal/msgTooltip/etc. change
  const cardStackMemo = useMemo(() => (
    ([2, 1, 0] as const).map(offset => {
      const idx = currentIndex + offset
      const c = creators[idx]
      if (!c) return null
      if (isRevealed && offset !== 0) return null
      const isTop = offset === 0

      const topImages = isTop ? (c.profiles.discovery_card_urls ?? []) : []
      const carouselActive = topImages.length > 1
      const cardPhotoUrl = carouselActive ? topImages[photoIndex] : undefined

      return (
        <div
          key={c.id}
          ref={isTop ? cardRef : undefined}
          onPointerDown={isTop ? onPointerDown : undefined}
          onPointerMove={isTop ? onPointerMove : undefined}
          onPointerUp={isTop ? onPointerUp : undefined}
          onPointerCancel={isTop ? onPointerUp : undefined}
          style={{
            position: 'absolute', inset: 0,
            borderRadius: '20px', overflow: 'hidden',
            transform: isTop
              ? topTransform
              : offset === 1
              ? 'scale(0.96) translateY(8px)'
              : 'scale(0.92) translateY(16px)',
            transition: isTop ? topTransition : 'none',
            opacity: isTop ? topOpacity : offset === 1 ? 0.8 : 0.6,
            cursor: isTop ? (isDragging ? 'grabbing' : 'grab') : 'default',
            touchAction: isTop ? 'none' : 'auto',
            pointerEvents: isTop ? 'auto' : 'none',
            zIndex: isTop ? 30 : offset === 1 ? 20 : 10,
            boxShadow: '0 -4px 32px rgba(0,0,0,0.14)',
          }}
        >
          <PhotoLayer creator={c} photoUrl={cardPhotoUrl} />

          {/* Gradient overlay — all cards */}
          <div style={{
            position: 'absolute', bottom: 0, left: 0, right: 0, height: '40%', zIndex: 1,
            background: 'linear-gradient(to top, rgba(0,0,0,0.75) 0%, transparent 100%)',
            pointerEvents: 'none',
          }} />

          {/* Background card name */}
          {!isTop && (
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 2, padding: '12px 16px 14px' }}>
              <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: '#fff', margin: 0, lineHeight: 1.2 }}>
                {c.profiles.display_name ?? 'Creator'}
              </h2>
            </div>
          )}

          {/* Top-card-only overlays */}
          {isTop && (
            <>
              {/* Progress bar */}
              {carouselActive ? (
                <div style={{ position: 'absolute', top: 10, left: 10, right: 10, zIndex: 2, display: 'flex', gap: '3px' }}>
                  {topImages.map((_, i) => (
                    <div key={i} style={{
                      flex: 1, height: '2.5px', borderRadius: '1.5px',
                      background: i === photoIndex ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.28)',
                      transition: 'background 0.2s',
                    }} />
                  ))}
                </div>
              ) : (
                <div style={{ position: 'absolute', top: 10, left: 10, right: 10, zIndex: 2, display: 'flex', gap: '2px' }}>
                  {creators.map((_, i) => (
                    <div key={i} style={{
                      flex: 1, height: '2.5px', borderRadius: '1.5px',
                      background: i <= currentIndex ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.2)',
                      transition: 'background 0.3s',
                    }} />
                  ))}
                </div>
              )}

              {/* Availability dot */}
              {c.profiles.available_now && (
                <div style={{
                  position: 'absolute', top: 12, right: 12, zIndex: 2,
                  width: '8px', height: '8px', borderRadius: '50%',
                  background: '#22c55e', boxShadow: '0 0 6px rgba(34,197,94,0.7)',
                }} />
              )}

              {/* Action buttons + name/city/pills */}
              <div style={{
                position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 20,
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                padding: '0 16px 14px',
                opacity: isRevealed ? 0 : 1,
                pointerEvents: isRevealed ? 'none' : 'auto',
                transition: 'opacity 0.25s',
              }}>
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '20px', marginBottom: '12px' }}>
                  <button
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => { e.stopPropagation(); commitSwipe('left') }}
                    style={{
                      width: '44px', height: '44px', borderRadius: '50%', cursor: 'pointer',
                      background: 'rgba(255,255,255,0.12)',
                      border: '1px solid rgba(255,255,255,0.2)',
                      backdropFilter: 'blur(8px)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2.5" strokeLinecap="round">
                      <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                  </button>
                  <button
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => { e.stopPropagation(); setExpanded(c) }}
                    style={{
                      width: '52px', height: '52px', borderRadius: '50%', cursor: 'pointer',
                      background: 'rgba(255,255,255,0.12)',
                      border: '1px solid rgba(255,255,255,0.2)',
                      backdropFilter: 'blur(8px)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
                    </svg>
                  </button>
                  <button
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => { e.stopPropagation(); commitSwipe('right') }}
                    style={{
                      width: '44px', height: '44px', borderRadius: '50%', cursor: 'pointer',
                      background: 'rgba(255,255,255,0.12)',
                      border: '1px solid rgba(255,255,255,0.2)',
                      backdropFilter: 'blur(8px)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  </button>
                </div>
                <div style={{ width: '100%', marginBottom: '4px' }}>
                  <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: '#fff', margin: '0 0 2px', lineHeight: 1.2 }}>
                    {c.profiles.display_name ?? 'Creator'}
                  </h2>
                  {c.profiles.city && (
                    <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.7)', fontFamily: 'Space Grotesk, sans-serif', display: 'block', marginBottom: '4px' }}>
                      {c.profiles.city}
                    </span>
                  )}
                  {c.profiles.bio && (
                    <p
                      onPointerDown={e => e.stopPropagation()}
                      onClick={e => { e.stopPropagation(); setBioExpanded(v => !v) }}
                      style={{
                        fontSize: '12px', color: 'rgba(255,255,255,0.6)',
                        fontFamily: 'Space Grotesk, sans-serif',
                        margin: '0 0 6px', lineHeight: 1.5,
                        display: '-webkit-box',
                        WebkitLineClamp: bioExpanded ? undefined : 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: bioExpanded ? 'visible' : 'hidden',
                        cursor: 'pointer',
                      } as React.CSSProperties}
                    >
                      {c.profiles.bio}
                      {!bioExpanded && c.profiles.bio.length > 120 && <span style={{ color: 'rgba(255,255,255,0.35)', fontSize: '11px' }}> …more</span>}
                      {bioExpanded  && c.profiles.bio.length > 120 && <span style={{ color: 'rgba(255,255,255,0.35)', fontSize: '11px' }}> less</span>}
                    </p>
                  )}
                  {(c.categories ?? []).length > 0 && (
                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                      {(c.categories ?? []).slice(0, 3).map((cat: string) => (
                        <span key={cat} style={{ padding: '2px 8px', borderRadius: '20px', fontSize: '10px', background: 'rgba(255,255,255,0.15)', color: '#fff', fontFamily: 'Space Grotesk, sans-serif' }}>
                          {cat}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* JOIN overlay — opacity driven by overlayRightRef during drag */}
              <div
                ref={overlayRightRef}
                style={{
                  position: 'absolute', inset: 0, zIndex: 3, borderRadius: '20px',
                  background: 'linear-gradient(135deg, rgba(34,197,94,0.22), transparent)',
                  opacity: 0, pointerEvents: 'none',
                  display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-start', padding: '24px',
                }}
              >
                <div style={{ border: '2px solid #22c55e', borderRadius: '8px', padding: '5px 12px', color: '#22c55e', fontSize: '18px', fontWeight: 400, fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '2px', transform: 'rotate(-12deg)' }}>
                  JOIN
                </div>
              </div>

              {/* PASS overlay — opacity driven by overlayLeftRef during drag */}
              <div
                ref={overlayLeftRef}
                style={{
                  position: 'absolute', inset: 0, zIndex: 3, borderRadius: '20px',
                  background: 'linear-gradient(225deg, rgba(239,68,68,0.22), transparent)',
                  opacity: 0, pointerEvents: 'none',
                  display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end', padding: '24px',
                }}
              >
                <div style={{ border: '2px solid #ef4444', borderRadius: '8px', padding: '5px 12px', color: '#ef4444', fontSize: '18px', fontWeight: 400, fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '2px', transform: 'rotate(12deg)' }}>
                  PASS
                </div>
              </div>

              {/* GIFT overlay — opacity driven by overlayUpRef during upward drag */}
              <div
                ref={overlayUpRef}
                style={{
                  position: 'absolute', inset: 0, zIndex: 3, borderRadius: '20px',
                  background: 'linear-gradient(to bottom, rgba(245,158,11,0.4), transparent 60%)',
                  opacity: 0, pointerEvents: 'none',
                  display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '28px',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                  <div style={{ fontSize: '24px' }}>🎁</div>
                  <div style={{ border: '2px solid #F59E0B', borderRadius: '8px', padding: '4px 12px', color: '#F59E0B', fontSize: '15px', fontWeight: 600, fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '2px' }}>
                    GIFT
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )
    })
  ), [creators, currentIndex, isRevealed, isDragging, photoIndex, topTransform, topTransition, topOpacity, commitSwipe, onPointerDown, onPointerMove, onPointerUp, bioExpanded, setBioExpanded])

  if (fetching) return <AuthLoadingScreen />

  if (fetchError) return (
    <div style={{ background: 'var(--bg)', minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center' }}>
      <img src="/fox-logo.png" width="60" height="60" style={{ objectFit: 'contain', marginBottom: '20px', opacity: 0.5 }} alt="" />
      <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Something went wrong</p>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif' }}>Check your connection and try again</p>
      <button onClick={doFetch} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Retry</button>
    </div>
  )

  const handleMessage = () => {
    if (!current) return
    if (!user) { setSignupModal(`Sign up to message ${current.profiles.display_name ?? 'this creator'}`); return }
    if (rosterIds.has(current.profiles.id)) {
      router.push(`/chat?creator=${current.profiles.id}`)
    } else {
      setMsgTooltip(true)
      setTimeout(() => setMsgTooltip(false), 2500)
    }
  }

  return (
    <div style={{
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      background: 'var(--bg)',
      userSelect: 'none',
    }}>


      {/* Full top bar */}
      <div className="discover-container" style={{
        position: 'fixed', top: 0, left: 0, right: 0, height: '52px', zIndex: 50,
        background: 'var(--bg)', borderBottom: '1px solid var(--border)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 16px',
      }}>
        <div style={{ width: 28, height: 28, borderRadius: '50%', overflow: 'hidden', flexShrink: 0 }}>
          <img src="/fox-logo.png" alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </div>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', color: 'rgba(255,255,255,0.35)', userSelect: 'none' }}>
          Collab<span style={{ color: '#9B5CF6' }}>X</span>
        </span>
        <button
          onPointerDown={e => e.stopPropagation()}
          onClick={() => setShowFilter(true)}
          style={{
            background: 'none', border: 'none', cursor: 'pointer',
            padding: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            position: 'relative',
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="4" y1="6" x2="20" y2="6"/>
            <line x1="8" y1="12" x2="16" y2="12"/>
            <line x1="10" y1="18" x2="14" y2="18"/>
          </svg>
          {(filterGender !== '' || filterAgeMin !== 18 || filterAgeMax !== 60 || filterDistanceMiles > 0) && (
            <div style={{
              position: 'absolute', top: 2, right: 2,
              width: 6, height: 6, borderRadius: '50%',
              background: '#C084FC',
            }} />
          )}
        </button>
      </div>
      {/* Spacer for fixed top bar */}
      <div style={{ height: 52, flexShrink: 0 }} />

      {/* ── Incomplete-setup banner (creators only) ───────────────────────── */}
      {user && setupComplete === false && !setupBannerDismissed && (
        <div style={{
          margin: '8px 12px 0', padding: '10px 14px', flexShrink: 0,
          background: 'rgba(13,148,136,0.06)', borderLeft: '3px solid var(--teal)',
          borderRadius: '0 8px 8px 0',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
        }}>
          <span style={{ fontSize: '12px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>
            Your profile isn&apos;t live yet.{' '}
            <button onClick={() => router.push('/creator/setup')} style={{
              background: 'none', border: 'none', color: 'var(--teal)', cursor: 'pointer',
              fontSize: '12px', fontFamily: 'Space Grotesk, sans-serif', padding: 0, fontWeight: 500,
            }}>
              Complete your setup to appear in Discover →
            </button>
          </span>
          <button onClick={() => setSetupBannerDismissed(true)} style={{
            background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer',
            fontSize: '18px', padding: 0, lineHeight: 1, flexShrink: 0,
          }}>×</button>
        </div>
      )}

      {creators.length === 0 ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', textAlign: 'center' }}>
          <img src="/fox-logo.png" width="60" height="60" style={{ objectFit: 'contain', marginBottom: '20px', opacity: 0.4 }} alt="" />
          <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '24px', color: 'var(--text)', margin: '0 0 8px' }}>
            No creators found
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', maxWidth: '220px', margin: 0 }}>
            Check back soon — creators are joining every day.
          </p>
        </div>
      ) : isEnd ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', textAlign: 'center' }}>
          <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '26px', color: 'var(--text)', margin: '0 0 8px' }}>
            You&apos;ve seen everyone
          </h2>
          <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', maxWidth: '240px', margin: '0 0 20px' }}>
            Check back soon for new creators joining CollabX.
          </p>
          <button
            onClick={() => {
              isRevealedRef.current = false
              setIsRevealed(false)
              setIsExiting(false)
              setExitDirection(0)
              doFetch()
            }}
            style={{ padding: '12px 28px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer' }}
          >
            Start over
          </button>
        </div>
      ) : (
        /* ── Card area ──────────────────────────────────────────────────── */
        <div className="discover-card-area" style={{ flex: 1, position: 'relative', overflow: 'hidden', margin: '8px 8px 0' }}>

          {/* LAYER 1 — Profile content (revealed beneath card stack) */}
          <div style={{
            position: 'absolute', inset: 0,
            overflowY: isRevealed ? 'auto' : 'hidden',
            overflowX: 'hidden',
            WebkitOverflowScrolling: 'touch' as any,
          }}>
            {current && (
              <div style={{ padding: '0 16px 40px', paddingTop: '25%' }}>

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: '16px', marginBottom: '16px' }}>
                  <div style={{
                    width: '80px', height: '80px', borderRadius: '50%',
                    background: 'var(--card)', border: '2px solid var(--border)',
                    overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    marginBottom: '10px', flexShrink: 0,
                  }}>
                    {current.profiles.avatar_url ? (
                      <img src={current.profiles.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '32px', fontWeight: 300, color: 'var(--text-muted)' }}>
                        {current.profiles.display_name?.[0]?.toUpperCase() ?? '?'}
                      </span>
                    )}
                  </div>
                  <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '24px', color: 'var(--text)', margin: '0 0 4px', textAlign: 'center' }}>
                    {current.profiles.display_name ?? 'Creator'}
                  </h2>
                  {current.profiles.city && (
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                      {current.profiles.city}
                    </span>
                  )}
                </div>

                {(current.profiles.base_rate || (current.profiles.rates && current.profiles.rates.length > 0)) && (
                  <div style={{ marginBottom: '16px' }}>
                    <div style={{ fontSize: '8px', letterSpacing: '0.12em', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, textTransform: 'uppercase', marginBottom: '8px' }}>
                      Rates
                    </div>
                    {current.profiles.base_rate && (
                      <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '4px' }}>
                        ${current.profiles.base_rate.toLocaleString()} / session
                      </div>
                    )}
                    {current.profiles.rates?.map((rate, i) => (
                      <div key={i} style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                        {rate.label ?? rate.unit}: ${rate.amount.toLocaleString()}
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ marginBottom: '20px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Roster</span>
                    <span style={{ fontSize: '13px', color: 'var(--teal)', fontWeight: 500, fontFamily: 'Space Grotesk, sans-serif' }}>
                      {current.roster_price != null ? `$${current.roster_price}/mo` : 'Free'}
                    </span>
                  </div>
                  {current.roster_perks && (
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 10px' }}>
                      {current.roster_perks}
                    </p>
                  )}
                  {rosterIds.has(current.profiles.id) ? (
                    <div style={{ padding: '10px', borderRadius: '10px', background: 'rgba(13,148,136,0.08)', border: '1px solid rgba(13,148,136,0.2)', textAlign: 'center', fontSize: '13px', color: 'var(--teal)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>
                      ✓ On your roster
                    </div>
                  ) : (
                    <>
                      <button
                        onClick={() => {
                          if (!user) { setSignupModal(`Sign up to add ${current.profiles.display_name ?? 'this creator'} to your Roster`); return }
                          insertRoster(current.profiles.id)
                        }}
                        style={{
                          width: '100%', padding: '12px', borderRadius: '10px', border: 'none',
                          background: 'var(--teal)', color: '#fff',
                          fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer',
                          marginBottom: '6px',
                        }}
                      >
                        Add to Roster
                      </button>
                      <p style={{ textAlign: 'center', fontSize: '9px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
                        3-day free trial · cancel anytime
                      </p>
                    </>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '10px', position: 'relative' }}>
                  <button onClick={handleMessage} style={{
                    flex: 1, padding: '14px', borderRadius: '12px',
                    border: '1px solid var(--border)', background: 'var(--card)',
                    color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif',
                    fontSize: '13px', cursor: 'pointer',
                  }}>
                    Message
                  </button>
                  {msgTooltip && (
                    <div style={{
                      position: 'absolute', bottom: 'calc(100% + 6px)', left: 0,
                      background: 'var(--text)', color: 'var(--bg)',
                      padding: '6px 12px', borderRadius: '8px',
                      fontSize: '12px', fontFamily: 'Space Grotesk, sans-serif', whiteSpace: 'nowrap',
                      pointerEvents: 'none',
                    }}>
                      Add to Roster to message
                    </div>
                  )}
                  <button
                    onClick={() => {
                      if (!user) { setSignupModal(`Sign up to book a session with ${current.profiles.display_name ?? 'this creator'}`); return }
                      setExpanded(current)
                    }}
                    style={{
                      flex: 2, padding: '14px', borderRadius: '12px', border: 'none',
                      background: 'var(--teal)', color: '#fff',
                      fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', cursor: 'pointer',
                    }}
                  >
                    Book Now
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* LAYER 2 — Card stack (memoized) */}
          {cardStackMemo}
        </div>
      )}

      {showFilter && (
        <div
          onClick={() => setShowFilter(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 200,
            background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'flex-end',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', background: 'var(--bg)',
              borderRadius: '20px 20px 0 0',
              padding: '20px 20px 40px',
              animation: 'slideUp 0.3s ease',
              maxHeight: '85vh', overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
              <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text)' }}>Filters</span>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                <button
                  onClick={() => { setFilterGender(''); setFilterAgeMin(18); setFilterAgeMax(60); setFilterDistanceMiles(0); setCreators(rawCreatorsRef.current.filter(c => !rosterIds.has(c.profile_id))); setCurrentIndex(0) }}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', padding: 0 }}
                >Reset</button>
                <button
                  onClick={() => setShowFilter(false)}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '20px', lineHeight: 1, padding: 0 }}
                >×</button>
              </div>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <div style={{ display: 'block', fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>Gender</div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {([{ label: 'All', val: '' }, { label: 'Male', val: 'male' }, { label: 'Female', val: 'female' }, { label: 'Non-binary', val: 'non_binary' }] as const).map(({ label, val }) => (
                  <button key={val} onClick={() => setFilterGender(val)} style={{
                    padding: '8px 16px', borderRadius: '20px',
                    border: `1px solid ${filterGender === val ? 'var(--teal)' : 'var(--border)'}`,
                    background: filterGender === val ? 'rgba(13,148,136,0.1)' : 'transparent',
                    color: 'var(--text)', fontSize: '13px', cursor: 'pointer',
                    fontFamily: 'Space Grotesk, sans-serif',
                  }}>{label}</button>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <div style={{ display: 'block', fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>Age Range</div>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                <input
                  type="number" value={filterAgeMin} min={18} max={filterAgeMax}
                  onChange={e => setFilterAgeMin(parseInt(e.target.value) || 18)}
                  style={{ width: '80px', padding: '10px 12px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', fontSize: '15px', outline: 'none', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', boxSizing: 'border-box', textAlign: 'center' } as React.CSSProperties}
                />
                <span style={{ color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>—</span>
                <input
                  type="number" value={filterAgeMax} min={filterAgeMin} max={120}
                  onChange={e => setFilterAgeMax(parseInt(e.target.value) || 60)}
                  style={{ width: '80px', padding: '10px 12px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', fontSize: '15px', outline: 'none', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', boxSizing: 'border-box', textAlign: 'center' } as React.CSSProperties}
                />
              </div>
            </div>

            <div style={{ marginBottom: '28px' }}>
              <div style={{ display: 'block', fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>Distance</div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {([{ label: 'Any', val: 0 }, { label: '25 mi', val: 25 }, { label: '50 mi', val: 50 }, { label: '100 mi', val: 100 }, { label: '250 mi', val: 250 }] as const).map(({ label, val }) => (
                  <button key={val} onClick={() => setFilterDistanceMiles(val)} style={{
                    padding: '8px 16px', borderRadius: '20px',
                    border: `1px solid ${filterDistanceMiles === val ? 'var(--teal)' : 'var(--border)'}`,
                    background: filterDistanceMiles === val ? 'rgba(13,148,136,0.1)' : 'transparent',
                    color: 'var(--text)', fontSize: '13px', cursor: 'pointer',
                    fontFamily: 'Space Grotesk, sans-serif',
                  }}>{label}</button>
                ))}
              </div>
            </div>

            <button
              onClick={() => { applyFilters(rawCreatorsRef.current); setShowFilter(false) }}
              style={{ width: '100%', padding: '14px', borderRadius: '12px', border: 'none', background: '#9B5CF6', color: '#fff', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '15px', cursor: 'pointer' }}
            >
              Apply Filters
            </button>
          </div>
        </div>
      )}

      {expanded && (
        <ExpandView
          creator={expanded}
          user={user}
          isOnRoster={rosterIds.has(expanded.profiles.id)}
          onClose={() => setExpanded(null)}
          onAddToRoster={() => insertRoster(expanded.profiles.id)}
          onSignupRequired={setSignupModal}
          onBlock={() => {
            const blockedId = expanded.profile_id
            supabase.from('blocked_users' as any).upsert(
              { blocker_id: user!.id, blocked_id: blockedId },
              { onConflict: 'blocker_id,blocked_id' }
            ).then(() => {})
            blockedIdsRef.current.add(blockedId)
            setExpanded(null)
            setCreators(prev => prev.filter(c => c.profile_id !== blockedId))
            showToast('Creator blocked')
          }}
          viewerUserType={fanProfile?.user_type ?? 'user'}
        />
      )}

      {toast && <Toast message={toast} />}

      {/* ── Gift overlay ──────────────────────────────────────────────────── */}
      {showMatchOverlay && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 900,
          background: 'linear-gradient(135deg, #1a0533 0%, #2d1465 50%, #1a0533 100%)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          animation: 'giftIn 0.3s ease forwards',
          padding: '24px',
        }}>
          {/* Avatars */}
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: '32px' }}>
            <div style={{ width: '90px', height: '90px', borderRadius: '50%', border: '3px solid #9B5CF6', overflow: 'hidden', flexShrink: 0, position: 'relative', zIndex: 2 }}>
              {(fanProfile as any)?.avatar_url ? (
                <img src={(fanProfile as any).avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <div style={{ width: '100%', height: '100%', background: '#9B5CF6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ color: '#fff', fontSize: '28px', fontFamily: 'Georgia, serif', fontStyle: 'italic' }}>
                    {(fanProfile as any)?.display_name?.[0]?.toUpperCase() ?? '?'}
                  </span>
                </div>
              )}
            </div>
            <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: '#C084FC', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', zIndex: 3, margin: '0 -10px', flexShrink: 0 }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="#fff">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
              </svg>
            </div>
            <div style={{ width: '90px', height: '90px', borderRadius: '50%', border: '3px solid #9B5CF6', overflow: 'hidden', flexShrink: 0, position: 'relative', zIndex: 2 }}>
              {matchCreatorAvatar ? (
                <img src={matchCreatorAvatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <div style={{ width: '100%', height: '100%', background: '#7C3AED', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ color: '#fff', fontSize: '28px', fontFamily: 'Georgia, serif', fontStyle: 'italic' }}>
                    {matchCreatorName[0]?.toUpperCase() ?? '?'}
                  </span>
                </div>
              )}
            </div>
          </div>

          <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '34px', color: '#fff', margin: '0 0 8px', textAlign: 'center' }}>
            It&apos;s a Match!
          </p>
          <p style={{ fontSize: '15px', color: 'rgba(255,255,255,0.65)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 40px', textAlign: 'center' }}>
            You and {matchCreatorName} both liked each other
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', maxWidth: '300px' }}>
            <button
              onClick={() => { setShowMatchOverlay(false); router.push(`/chat?creator=${matchCreatorId}`) }}
              style={{ width: '100%', padding: '15px', borderRadius: '14px', border: 'none', background: '#9B5CF6', color: '#fff', fontSize: '15px', fontWeight: 600, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
            >
              Send a message
            </button>
            <button
              onClick={() => setShowMatchOverlay(false)}
              style={{ width: '100%', padding: '15px', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: 'rgba(255,255,255,0.8)', fontSize: '15px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
            >
              Keep swiping
            </button>
            {user && <PushNudge userId={user.id} copy="Get notified when matches message you" dark />}
          </div>
        </div>
      )}

      {showGiftOverlay && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 800,
          background: 'linear-gradient(135deg, #F59E0B, #FCD34D, #FBBF24)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          animation: 'giftIn 0.3s ease forwards',
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', textAlign: 'center', padding: '24px' }}>
            <svg width="80" height="80" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 12 20 22 4 22 4 12"/>
              <rect x="2" y="7" width="20" height="5"/>
              <line x1="12" y1="22" x2="12" y2="7"/>
              <path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/>
              <path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/>
            </svg>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '28px', color: '#fff', margin: 0 }}>
              Gift Sent!
            </p>
            <p style={{ fontSize: '16px', color: 'rgba(255,255,255,0.9)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
              {giftCreatorName}
            </p>
            <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.75)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
              213 tokens gifted
            </p>
          </div>
          <style>{`@keyframes giftIn { from { opacity: 0; transform: scale(0.9); } to { opacity: 1; transform: scale(1); } }`}</style>
        </div>
      )}

      {/* ── Signup intercept modal ────────────────────────────────────────── */}
      {signupModal && (
        <div
          onClick={() => setSignupModal(null)}
          style={{
            position: 'fixed', inset: 0, zIndex: 200,
            background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'flex-end',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', background: 'var(--bg)',
              borderRadius: '20px 20px 0 0',
              padding: '24px 20px 40px',
              animation: 'slideUp 0.3s ease',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '4px' }}>
              <img src="/fox-logo.png" width="32" height="32" style={{ objectFit: 'contain' }} alt="" />
            </div>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '22px', color: 'var(--text)', textAlign: 'center', margin: '12px 0 6px' }}>
              {signupModal}
            </p>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', textAlign: 'center', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif' }}>
              Connect, chat and meet your favourite creators
            </p>
            <button
              onClick={() => router.push('/signup')}
              style={{ width: '100%', background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '12px', padding: '14px', fontSize: '14px', fontWeight: 500, cursor: 'pointer', marginBottom: '10px', fontFamily: 'Space Grotesk, sans-serif' }}
            >
              Join Free
            </button>
            <button
              onClick={() => router.push('/signin')}
              style={{ width: '100%', background: 'transparent', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: '12px', padding: '14px', fontSize: '14px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
            >
              Sign In
            </button>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'center', marginTop: '12px', fontFamily: 'Space Grotesk, sans-serif' }}>
              Free to join · No credit card required
            </p>
          </div>
        </div>
      )}

      {/* ── Insufficient tokens modal ──────────────────────────────────────── */}
      {showInsufficientTokensModal && (
        <div
          onClick={() => setShowInsufficientTokensModal(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 300,
            background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'flex-end',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', background: 'var(--bg)',
              borderRadius: '20px 20px 0 0',
              padding: '28px 20px calc(40px + env(safe-area-inset-bottom))',
              animation: 'slideUp 0.3s ease',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
              <svg width="48" height="48" viewBox="0 0 26 26">
                <circle cx="13" cy="13" r="12" fill="#F59E0B" />
                <text x="13" y="18" textAnchor="middle" fontSize="14" fill="#fff" fontFamily="Space Grotesk, sans-serif" fontWeight="700">✦</text>
              </svg>
            </div>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)', textAlign: 'center', margin: '0 0 8px' }}>
              Not enough tokens
            </p>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', textAlign: 'center', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.5 }}>
              You need 213 tokens to send this gift.<br />You have {tokenBalance}.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {giftTokenPkgs.map(pkg => (
                <button
                  key={pkg.id}
                  disabled={buyingGiftPkgId !== null}
                  onClick={async () => {
                    if (buyingGiftPkgId) return
                    setBuyingGiftPkgId(pkg.id)
                    try {
                      const res = await fetch('/api/checkout/tokens', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ packageId: pkg.id, userId: user!.id, returnPath: '/discover' }),
                      })
                      const json = await res.json()
                      if (json.url) { goExternal(json.url) }
                      else { showToast(json.error ?? 'Checkout failed'); setBuyingGiftPkgId(null) }
                    } catch { showToast('Something went wrong'); setBuyingGiftPkgId(null) }
                  }}
                  style={{
                    width: '100%', padding: '13px', borderRadius: '12px', border: 'none',
                    background: '#F59E0B', color: '#fff',
                    fontFamily: 'Space Grotesk, sans-serif', fontWeight: 600, fontSize: '14px',
                    cursor: buyingGiftPkgId ? 'not-allowed' : 'pointer',
                    opacity: buyingGiftPkgId && buyingGiftPkgId !== pkg.id ? 0.5 : 1,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                  }}
                >
                  {buyingGiftPkgId === pkg.id && (
                    <div style={{ width: '14px', height: '14px', borderRadius: '50%', border: '2px solid rgba(255,255,255,0.4)', borderTopColor: '#fff', animation: 'spin 0.75s linear infinite', flexShrink: 0 }} />
                  )}
                  {buyingGiftPkgId === pkg.id ? 'Redirecting…' : `${pkg.token_amount} tokens — $${(pkg.price_cents / 100).toFixed(2)}`}
                </button>
              ))}
            </div>
            <button
              onClick={() => setShowInsufficientTokensModal(false)}
              style={{ width: '100%', marginTop: '14px', background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '14px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', padding: '10px' }}
            >
              Cancel
            </button>
          </div>
          <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
        </div>
      )}
    </div>
  )
}
