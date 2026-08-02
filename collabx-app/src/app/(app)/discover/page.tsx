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
import { useAuth } from '@/context/AuthContext'
import DiscoverSkeleton from '@/components/DiscoverSkeleton'
import { supabase } from '@/lib/supabase'
import { qt } from '@/lib/queryWithTimeout'
import { usePageData } from '@/lib/pageData'
import { authenticatedPost } from '@/lib/authenticatedApi'
import { useReadiness } from '@/context/ReadinessContext'
import { goExternal } from '@/lib/externalRedirect'
import { cardImageUrl, probeTransformSupport } from '@/lib/cardImageUrl'
import { UPSWIPE_COST, COIN_PACKAGES } from '@/lib/coins'
import { getTier } from '@/lib/tiers'
import PushNudge from '@/components/PushNudge'
import VerifiedBadge from '@/components/VerifiedBadge'
import OnboardingTour, { tourKey } from '@/components/OnboardingTour'
import EntitlementControls from '@/components/EntitlementControls'
import { useEntitlements } from '@/hooks/useEntitlements'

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
  age?: number | null
  distance_miles?: number | null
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
  candidate_type?: 'like' | 'boost' | 'organic'
  is_boosted?: boolean
}

// ─── Toast ────────────────────────────────────────────────────────────────────
function Toast({ message }: { message: string }) {
  return (
    <div style={{
      position: 'fixed', bottom: 'calc(var(--bottom-nav-h) + 20px)', left: '50%', transform: 'translateX(-50%)',
      background: 'var(--teal)', color: '#fff',
      padding: '10px 20px', borderRadius: '24px',
      fontFamily: 'Nunito Sans, sans-serif', fontSize: '13px', fontWeight: 500,
      zIndex: 300, animation: 'fadeUp 0.3s ease',
      pointerEvents: 'none', whiteSpace: 'nowrap',
    }}>
      {message}
    </div>
  )
}

// ─── RPC row → Creator mapper ────────────────────────────────────────────────

function rpcRowToCreator(row: any): Creator {
  const c: any = {
    id: row.listing_id ?? row.id,
    profile_id: row.profile_id,
    content_type: row.content_type ?? null,
    categories: row.categories ?? null,
    rating: row.rating ?? null,
    roster_price: row.roster_price ?? null,
    roster_perks: row.roster_perks ?? null,
    is_boosted: row.is_boosted ?? false,
    candidate_type: row.candidate_type ?? 'organic',
    profiles: {
      id: row.profile_id,
      display_name: row.display_name ?? null,
      city: row.city ?? null,
      bio: row.bio ?? null,
      avatar_url: row.avatar_url ?? null,
      base_rate: row.base_rate ?? null,
      rates: row.rates ?? null,
      subscription_price: row.subscription_price ?? null,
      available_now: row.available_now ?? null,
      cx_verified: row.cx_verified ?? null,
      discovery_card_urls: row.discovery_card_urls ?? null,
      gender: row.gender ?? null,
      age: row.age ?? null,
      distance_miles: row.distance_miles ?? null,
    },
  }
  return c as Creator
}

function interleaveDiscoveryCandidates(rows: any[]): Creator[] {
  const pools = {
    boost: rows.filter(row => row.candidate_type === 'boost'),
    like: rows.filter(row => row.candidate_type === 'like'),
    organic: rows.filter(row => row.candidate_type !== 'boost' && row.candidate_type !== 'like'),
  }
  const result: any[] = []
  let bonusTurn: 'boost' | 'like' | 'organic' = 'organic'
  const take = (pool: keyof typeof pools) => {
    const next = pools[pool].shift()
    if (next) result.push(next)
    return Boolean(next)
  }
  while (pools.boost.length || pools.like.length || pools.organic.length) {
    const largeBoostPool = pools.boost.length >= Math.max(2, pools.organic.length)
    take('boost') || take('like') || take('organic')
    if (largeBoostPool) take('boost') || take('like') || take('organic')
    else take('like') || take('boost') || take('organic')
    const availableBonus = (Object.keys(pools) as Array<keyof typeof pools>)
      .filter(pool => pools[pool].length > 0 && pool !== bonusTurn)
    const fallbackBonus = (Object.keys(pools) as Array<keyof typeof pools>)
      .filter(pool => pools[pool].length > 0)
    const bonusChoices = availableBonus.length > 0 ? availableBonus : fallbackBonus
    const selectedBonus = bonusChoices[Math.floor(Math.random() * bonusChoices.length)]
    if (selectedBonus) {
      take(selectedBonus)
      bonusTurn = selectedBonus
    }
    // An organic card closes every four-card group whenever one is available.
    take('organic')
  }
  return result.map(rpcRowToCreator)
}

// ─── Photo layer (card background) ───────────────────────────────────────────
function PhotoLayer({ creator, photoUrl, isTop }: { creator: Creator; photoUrl?: string | null; isTop?: boolean }) {
  const p = creator.profiles
  const rawUrl = photoUrl !== undefined ? photoUrl : p.avatar_url
  const url = rawUrl ? cardImageUrl(rawUrl, 800, 'cover') : rawUrl
  if (url) {
    return (
      <img
        src={url}
        alt=""
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', zIndex: 1 }}
        draggable={false}
        loading={isTop ? 'eager' : 'lazy'}
        {...({ fetchpriority: isTop ? 'high' : 'auto' } as Record<string, string>)}
      />
    )
  }
  return (
    <div style={{
      position: 'absolute', inset: 0, zIndex: 1,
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

// ─── Main page ────────────────────────────────────────────────────────────────



const TEMP_DISABLE_SEEN_FILTER = true
const DEBUG_SWIPE = false // instrumentation gate — flip to false to remove overlay

export default function DiscoverPage() {
  const { user, profile: fanProfile } = useAuth()
  const { status: readinessStatus } = useReadiness()
  const router = useRouter()
  const { summary: entitlements, reload: reloadEntitlements } = useEntitlements(user?.id)
  const [entitlementMode, setEntitlementMode] = useState<'superlikes' | 'boosts' | null>(null)

  const [creators, setCreators] = useState<Creator[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [setupComplete, setSetupComplete] = useState<boolean | null>(null)
  const [setupBannerDismissed, setSetupBannerDismissed] = useState(false)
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
  const [giftTokenPkgs, setGiftTokenPkgs] = useState<Array<{id: string; token_amount: number; price_cents: number; label: string | null}>>(
    COIN_PACKAGES.map(p => ({ ...p }))
  )
  const [bioExpanded, setBioExpanded] = useState(false)

  const [showTour, setShowTour] = useState(false)
  useEffect(() => {
    if (!user?.id) return
    try { if (!localStorage.getItem(tourKey(user.id))) setShowTour(true) } catch {}
  }, [user?.id])

  // Filter state
  const [showFilter, setShowFilter] = useState(false)
  const [filterGender, setFilterGender] = useState('')
  const [filterAgeMin, setFilterAgeMin] = useState(18)
  const [filterAgeMax, setFilterAgeMax] = useState(60)
  const [filterDistanceMiles, setFilterDistanceMiles] = useState(0)
  const [userLat, setUserLat] = useState<number | null>(null)
  const [userLng, setUserLng] = useState<number | null>(null)
  const [travelStatus, setTravelStatus] = useState<any>(null)
  const [travelCity, setTravelCity] = useState('')
  const [travelSaving, setTravelSaving] = useState(false)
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
  const transformProbed = useRef(false)
  const guestSwipesRef = useRef(0)

  // ── Debug swipe overlay ───────────────────────────────────────────────────
  const [swipeLog, setSwipeLog] = useState<string[]>([])
  const swipeLogRef = useRef<string[]>([])
  const nextCardRef = useRef<HTMLDivElement | null>(null)
  const pendingMiddleRef = useRef<HTMLDivElement | null>(null)

  // Card stack gesture state — only for cursor style (1 change per gesture max)
  const [isDragging, setIsDragging] = useState(false)
  // Ref-based guard replaces isExiting state — prevents double-swipes during the exit animation
  // without causing any React re-renders during the 0.3s exit window.
  const swipingRef = useRef(false)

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
  const cacheKey = user?.id ? `cx_discover_cache_v3_${user.id}` : 'cx_discover_cache_v3'
  const { data: discoveryData, status: discoveryStatus, reload: reloadDiscover } = usePageData<Creator[]>(cacheKey, async () => {
    if (user) {
      const { data, error }: any = await qt(
        (supabase as any).rpc('get_discovery_candidates', { p_limit: 200 }),
        5000,
        'discover.candidates'
      )
      if (error) throw error
      const payload = data as any
      const preferences = payload?.preferences
      if (preferences) {
        const genders = Array.isArray(preferences.genders) ? preferences.genders : []
        setFilterGender(genders.length === 1 ? genders[0] : '')
        setFilterAgeMin(Number(preferences.age_min) || 18)
        setFilterAgeMax(Number(preferences.age_max) || 60)
        setFilterDistanceMiles(Number(preferences.max_distance_miles) || 50)
      }
      const deck = interleaveDiscoveryCandidates(Array.isArray(payload?.candidates) ? payload.candidates : [])
      rawCreatorsRef.current = deck
      return deck
    }

    // Fetch who liked me + who I already swiped in parallel for deck injection
    let likerCreators: Creator[] = []
    let likerIds: string[] = []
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
      // likerIds populated here; likerCreators will be extracted from main deck after RPC
      likerIds = (likersData && (likersData as any[]).length > 0)
        ? (likersData as any[]).map((r: any) => r.swiper_id).filter((id: string) => !mySwipedIds.has(id))
        : []
    }
    const injectLikers = (deck: Creator[]): Creator[] => {
      if (likerCreators.length === 0 || deck.length < 3) return deck
      const deckIds = new Set(deck.map(c => c.profile_id))
      const toInject = likerCreators.filter(c =>
        c.profile_id !== user?.id &&
        !rosterIds.has(c.profile_id) &&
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

    // Deck via SECURITY DEFINER RPC — returns computed age/distance, no raw PII
    let fallbackData: any = null
    let fallbackErr: any = null
    try {
      const fallbackResult: any = await qt(
        (supabase as any).rpc('discover_creators', {
          p_viewer_lat: null,
          p_viewer_lng: null,
          p_gender: null,
          p_age_min: 18,
          p_age_max: 120,
          p_max_distance_mi: null,
        }),
        3000, 'discover.creators'
      )
      fallbackData = fallbackResult.data
      fallbackErr = fallbackResult.error
    } catch (e) {
      console.error('[Discover] RPC hung — retrying via pageData')
      throw e
    }

    if (fallbackErr) throw new Error(String(fallbackErr?.message ?? fallbackErr ?? 'fetch-error'))
    const mapped = ((fallbackData ?? []) as any[]).map(rpcRowToCreator)
    const fallbackFiltered = mapped.filter((c) => c.profile_id !== user?.id)

    // Build liker creators from main deck (avoids separate query and strips PII)
    if (likerIds.length > 0) {
      const likerIdSet = new Set(likerIds)
      likerCreators = fallbackFiltered.filter(c => likerIdSet.has(c.profile_id))
    }

    const fallbackFinal = fallbackFiltered.filter(c =>
      !rosterIds.has(c.profile_id) &&
      !(!TEMP_DISABLE_SEEN_FILTER && seenIdsRef.current.has(c.profile_id)) &&
      !blockedIdsRef.current.has(c.profile_id) &&
      !mySwipedIds.has(c.profile_id)
    )

    // Boosted creators stay first; shuffle the rest for variety across sessions
    const boosted = fallbackFinal.filter((c: any) => (c as any).is_boosted)
    const rest = fallbackFinal.filter((c: any) => !(c as any).is_boosted)
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[rest[i], rest[j]] = [rest[j], rest[i]]
    }
    rawCreatorsRef.current = fallbackFiltered
    return injectLikers([...boosted, ...rest])
  }, [user?.id], { replaceWithEmpty: true })

  useEffect(() => {
    console.log('[REMOUNT] DiscoverPage mount t=' + Date.now())
  }, [])

  useEffect(() => {
    if (discoveryData) {
      console.log('[REMOUNT] discoveryData arrived count=' + (discoveryData as any[]).length + ' t=' + Date.now())
      setCreators(discoveryData)
      try {
        const savedId = localStorage.getItem(`cx_discover_position:${user?.id ?? 'guest'}`)
        const savedIndex = discoveryData.findIndex(creator => creator.profile_id === savedId)
        if (savedIndex >= 0) setCurrentIndex(savedIndex)
      } catch {}
    }
  }, [discoveryData, user?.id])

  useEffect(() => {
    const currentCreator = creators[currentIndex]
    if (!currentCreator) return
    try { localStorage.setItem(`cx_discover_position:${user?.id ?? 'guest'}`, currentCreator.profile_id) } catch {}
  }, [creators, currentIndex, user?.id])

  const fetching = discoveryStatus === 'loading' && creators.length === 0
  const fetchError = discoveryStatus === 'error' && creators.length === 0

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
  }, [user?.id])

  useEffect(() => {
    if (rawCreatorsRef.current.length > 0) {
      setCreators(rawCreatorsRef.current.filter(c =>
        c.profile_id !== user?.id &&
        !rosterIds.has(c.profile_id) &&
        !(!TEMP_DISABLE_SEEN_FILTER && seenIdsRef.current.has(c.profile_id)) &&
        !blockedIdsRef.current.has(c.profile_id) &&
        !mySwipedIdsRef.current.has(c.profile_id)
      ))
    }
  }, [rosterIds, user])

  useEffect(() => {
    if (!user) return
    supabase.rpc('get_my_profile')
      .then(({ data }) => {
        if ((data as any)?.latitude) setUserLat((data as any).latitude)
        if ((data as any)?.longitude) setUserLng((data as any).longitude)
      }, () => {})
  }, [user])

  useEffect(() => {
    if (!user) return
    ;(supabase as any).rpc('get_travel_status').then(({ data }: any) => {
      if (!data) return
      setTravelStatus(data)
      const t = data.travel
      setTravelCity(t?.city ? [t.city, t.region].filter(Boolean).join(', ') : '')
    }, () => {})
  }, [user?.id])

  const applyFilters = useCallback(async () => {
    if (user) {
      const { error } = await (supabase as any).rpc('set_discovery_preferences', {
        p_genders: filterGender ? [filterGender] : [],
        p_age_min: filterAgeMin,
        p_age_max: filterAgeMax,
        p_max_distance_miles: filterDistanceMiles > 0 ? filterDistanceMiles : 50,
      })
      if (error) {
        showToast('Could not save filters')
        return
      }
      setCurrentIndex(0)
      await reloadDiscover()
      setShowFilter(false)
      return
    }
    const { data, error } = await (supabase as any).rpc('discover_creators', {
      p_viewer_lat: userLat,
      p_viewer_lng: userLng,
      p_gender: filterGender || null,
      p_age_min: filterAgeMin,
      p_age_max: filterAgeMax,
      p_max_distance_mi: filterDistanceMiles > 0 ? filterDistanceMiles : null,
    })
    if (error) return
    const filtered = ((data ?? []) as any[])
      .map(rpcRowToCreator)
      .filter(c =>
        c.profile_id !== user?.id &&
        !rosterIds.has(c.profile_id) &&
        !(!TEMP_DISABLE_SEEN_FILTER && seenIdsRef.current.has(c.profile_id)) &&
        !blockedIdsRef.current.has(c.profile_id) &&
        !mySwipedIdsRef.current.has(c.profile_id)
      )
    setCreators(filtered)
    setCurrentIndex(0)
  }, [filterGender, filterAgeMin, filterAgeMax, filterDistanceMiles, userLat, userLng, user, rosterIds, reloadDiscover])

  useEffect(() => {
    if (!user) return
    supabase.from('tokens').select('balance').eq('user_id', user.id).maybeSingle()
      .then(({ data }) => { if (data) setTokenBalance((data as any).balance ?? 0) }, () => {})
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

  // Probe transform support once on first creator load
  useEffect(() => {
    if (transformProbed.current || creators.length === 0) return
    const sampleUrl = creators.find(c => c.profiles.discovery_card_urls?.[0])?.profiles.discovery_card_urls?.[0]
      ?? creators.find(c => c.profiles.avatar_url)?.profiles.avatar_url
    if (sampleUrl && sampleUrl.includes('/storage/v1/object/public/')) {
      transformProbed.current = true
      probeTransformSupport(sampleUrl)
    }
  }, [creators])

  // Preload next card images after each swipe
  useEffect(() => {
    const next = creators[currentIndex + 1]
    if (!next) return
    const av = next.profiles?.avatar_url
    if (av) { const i = new Image(); i.src = cardImageUrl(av, 800, 'cover') }
    const cardUrl = next.profiles?.discovery_card_urls?.[0]
    if (cardUrl) { const i = new Image(); i.src = cardImageUrl(cardUrl, 800, 'cover') }
  }, [currentIndex, creators])

  // Preload next photo within the current card on photoIndex change
  useEffect(() => {
    const images = creators[currentIndex]?.profiles.discovery_card_urls
    if (!images) return
    const nextUrl = images[photoIndex + 1]
    if (nextUrl) { const i = new Image(); i.src = cardImageUrl(nextUrl, 800, 'cover') }
  }, [photoIndex, currentIndex, creators])

  tokenBalanceRef.current = tokenBalance

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2000)
  }

  const saveTravelLocation = async () => {
    if (!user || travelSaving || !travelCity.trim()) return
    setTravelSaving(true)
    try {
      const query = travelCity.trim()
      const response = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&addressdetails=1&limit=1`)
      const matches = await response.json()
      if (!matches?.[0]?.lat || !matches?.[0]?.lon) {
        showToast('City not found')
        return
      }
      const [enteredCity, ...regionParts] = query.split(',').map(part => part.trim()).filter(Boolean)
      const address = matches[0].address ?? {}
      const city = address.city ?? address.town ?? address.village ?? enteredCity
      const region = address.state ?? (regionParts.join(', ') || null)
      const { data, error } = await (supabase as any).rpc('set_travel_location', {
        p_city: city,
        p_region: region,
        p_country: address.country ?? null,
        p_latitude: Number(matches[0].lat),
        p_longitude: Number(matches[0].lon),
        p_enabled: true,
      })
      if (error) throw error
      setTravelStatus(data)
      showToast(`Discovering in ${city}`)
      setCurrentIndex(0)
      await reloadDiscover()
    } catch (error: any) {
      showToast(String(error?.message ?? '').toLowerCase().includes('gold') ? 'Gold is required' : 'Could not set travel city')
    } finally {
      setTravelSaving(false)
    }
  }

  const disableTravelLocation = async () => {
    if (!user || travelSaving) return
    setTravelSaving(true)
    try {
      const { data, error } = await (supabase as any).rpc('set_travel_location', {
        p_city: '', p_region: null, p_country: null, p_latitude: null, p_longitude: null, p_enabled: false,
      })
      if (error) throw error
      setTravelStatus(data)
      showToast('Using your physical location')
      setCurrentIndex(0)
      await reloadDiscover()
    } catch { showToast('Could not disable travel location') }
    finally { setTravelSaving(false) }
  }

  const buyGold = async () => {
    if (!user) return
    try {
      const res = await authenticatedPost('/api/checkout/products', { productCode: 'gold_30d', returnPath: '/discover' })
      const json = await res.json()
      if (json.url) goExternal(json.url)
      else showToast(json.error ?? 'Checkout failed')
    } catch { showToast('Checkout failed') }
  }

  const doGift = async (creator: Creator) => {
    if (!user) {
      setSignupModal(`Sign up to Superlike ${creator.profiles.display_name ?? 'this creator'}`)
      if (cardRef.current) { cardRef.current.style.transform = 'none'; cardRef.current.style.transition = 'transform 0.4s ease' }
      setIsDragging(false)
      return
    }
    {
      if (entitlements.superlikes < 1) {
        setEntitlementMode('superlikes')
        if (cardRef.current) { cardRef.current.style.transform = 'none'; cardRef.current.style.transition = 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)' }
        dragXRef.current = 0; dragYRef.current = 0; setIsDragging(false)
        return
      }
      if (cardRef.current) {
        cardRef.current.style.transform = 'translateY(-120%) scale(0.9)'
        cardRef.current.style.transition = 'transform 0.3s ease, opacity 0.3s ease'
        cardRef.current.style.opacity = '0'
      }
      const { data: decision, error } = await (supabase as any).rpc('record_profile_decision', { p_target_id: creator.profile_id, p_decision: 'superlike' })
      if (error) {
        if (String(error.message).toLowerCase().includes('superlike')) setEntitlementMode('superlikes')
        showToast(String(error.message).toLowerCase().includes('superlike') ? 'No Superlikes available' : 'Superlike failed — try again')
        if (cardRef.current) { cardRef.current.style.transform = 'none'; cardRef.current.style.opacity = '1' }
        dragXRef.current = 0; dragYRef.current = 0; setIsDragging(false)
        return
      }
      await reloadEntitlements()
      authenticatedPost('/api/notify/like', { swipedId: creator.profile_id }).catch(() => {})
      if ((decision as any)?.mutual) {
        await supabase.rpc('create_match', { other_id: creator.profile_id })
      }
      showToast(`Superlike sent to ${creator.profiles.display_name ?? 'Creator'}`)
      setTimeout(() => { setIsDragging(false); setCurrentIndex(prev => prev + 1); dragXRef.current = 0; dragYRef.current = 0 }, 350)
      return
    }
    const GIFT_TOKENS = UPSWIPE_COST
    if (tokenBalanceRef.current < GIFT_TOKENS) {
      setShowInsufficientTokensModal(true)
      if (cardRef.current) { cardRef.current.style.transform = 'none'; cardRef.current.style.transition = 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)' }
      dragXRef.current = 0
      dragYRef.current = 0
      setIsDragging(false)
      return
    }
    if (cardRef.current) {
      cardRef.current.style.transform = 'translateY(-120%) scale(0.9)'
      cardRef.current.style.transition = 'transform 0.3s ease, opacity 0.3s ease'
      cardRef.current.style.opacity = '0'
    }
    setTokenBalance(prev => prev - GIFT_TOKENS)
    void supabase.from('swipe_likes' as any).upsert(
      { swiper_id: user.id, swiped_id: creator.profiles.id, swipe_type: 'up' },
      { onConflict: 'swiper_id,swiped_id' }
    ).then(() => {}, () => {})
    const { error: rpcErr } = await supabase.rpc('transfer_tokens' as any, {
      p_to_user_id: creator.profile_id,
      p_amount: GIFT_TOKENS,
      p_type: 'gift',
      p_reference_type: 'discover_swipe',
    })
    if (rpcErr) {
      setTokenBalance(prev => prev + GIFT_TOKENS)
      const msg = (rpcErr as any)?.message?.toLowerCase?.() ?? ''
      showToast(msg.includes('insufficient') ? 'Not enough tokens' : 'Gift failed — try again')
      if (cardRef.current) {
        cardRef.current.style.transform = 'none'
        cardRef.current.style.opacity = '1'
        cardRef.current.style.transition = 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1), opacity 0.3s ease'
      }
      dragXRef.current = 0
      dragYRef.current = 0
      setIsDragging(false)
      return
    }
    setGiftCreatorName(creator.profiles.display_name ?? 'Creator')
    setShowGiftOverlay(true)
    setTimeout(() => {
      setShowGiftOverlay(false)
      setIsDragging(false)
      setCurrentIndex(prev => prev + 1)
      dragXRef.current = 0
      dragYRef.current = 0
    }, 2000)
  }
  commitGiftRef.current = doGift

  const insertRoster = useCallback(async (creatorProfileId: string) => {
    if (!user) { router.push('/signup'); return }
    if (creatorProfileId === user.id) return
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
    const swipedId = creator.profiles.id

    const { data: decision, error: swipeErr } = await (supabase as any).rpc('record_profile_decision', {
      p_target_id: swipedId,
      p_decision: 'right',
    })
    if (swipeErr) throw swipeErr

    if ((decision as any)?.mutual) {
      const { error: matchErr } = await supabase.rpc('create_match', { other_id: swipedId })
      if (matchErr) {
        const ec = (matchErr as any)?.code, em = matchErr?.message
        console.error('[Discover] create_match RPC failed:', ec, em)
        showToast("Match didn't save — try again")
        return
      }
      setRosterIds(prev => new Set([...prev, swipedId]))
      setMatchCreatorName(creator.profiles.display_name ?? 'Creator')
      setMatchCreatorAvatar(creator.profiles.avatar_url ?? null)
      setMatchCreatorId(swipedId)
      setShowMatchOverlay(true)
      authenticatedPost('/api/notify/like', { swipedId }).catch(() => {})
    } else {
      authenticatedPost('/api/notify/like', { swipedId }).catch(() => {})
    }
  }, [user])

  const commitSwipe = useCallback((direction: 'left' | 'right') => {
    if (swipingRef.current) return
    const creator = creators[currentIndex]
    if (!creator) return

    if (DEBUG_SWIPE) {
      const exitEl = cardRef.current
      const incomingEl = nextCardRef.current
      pendingMiddleRef.current = incomingEl
      const exitCS = exitEl ? window.getComputedStyle(exitEl) : null
      const inCS = incomingEl ? window.getComputedStyle(incomingEl) : null
      const count = document.querySelectorAll('.cx-swipe-card').length
      const t = Date.now()
      const lines = [
        `[${t}] commitSwipe dir=${direction}`,
        `  exit.transform=${exitCS?.transform ?? 'NO_EL'}`,
        `  exit.transition=${exitCS?.transition ?? 'NO_EL'}`,
        `  exit.opacity=${exitCS?.opacity ?? 'NO_EL'}`,
        `  incoming.transform=${inCS?.transform ?? 'NO_EL'}`,
        `  incoming.transition=${inCS?.transition ?? 'NO_EL'}`,
        `  incoming.opacity=${inCS?.opacity ?? 'NO_EL'}`,
        `  sameNodeCheck=pending domCards=${count}`,
      ]
      swipeLogRef.current = lines
      lines.forEach(l => console.log('[SWIPE]', l))
      setSwipeLog([...lines])
    }

    if (!user) {
      if (direction === 'right') {
        setSignupModal(`Log in to collab with ${creator.profiles.display_name ?? 'this creator'}`)
        if (cardRef.current) { cardRef.current.style.transform = 'none'; cardRef.current.style.transition = 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)' }
        return
      }
      guestSwipesRef.current += 1
      if (guestSwipesRef.current > 5) {
        setSignupModal('Create a free account to keep swiping')
        if (cardRef.current) { cardRef.current.style.transform = 'none'; cardRef.current.style.transition = 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)' }
        return
      }
      // Within the 5-swipe guest limit: fall through — left swipe animates normally,
      // DB writes below are all guarded by if(direction==='right') or if(user)
    }

    const dir = direction === 'right' ? 1 : -1
    isDraggingRef.current = false
    isRevealedRef.current = false
    setIsRevealed(false)
    dragXRef.current = 0
    dragYRef.current = 0

    // Animate the exiting card via direct DOM — no React state changes during the exit window,
    // so the incoming card can never receive the exit transform and spring back.
    swipingRef.current = true
    const exitEl = cardRef.current
    if (exitEl) {
      exitEl.style.transition = 'transform 0.3s ease, opacity 0.3s ease'
      exitEl.style.transform = `translateX(${dir * 150}%) rotate(${dir * 20}deg)`
      exitEl.style.opacity = '0'
      let settled = false
      const advance = () => {
        if (settled) return
        settled = true
        swipingRef.current = false
        setIsDragging(false)
        setCurrentIndex(prev => prev + 1)

        if (DEBUG_SWIPE) {
          requestAnimationFrame(() => {
            const newTopEl = cardRef.current
            const isSame = newTopEl !== null && newTopEl === pendingMiddleRef.current
            const newTopCS = newTopEl ? window.getComputedStyle(newTopEl) : null
            const count = document.querySelectorAll('.cx-swipe-card').length
            requestAnimationFrame(() => {
              const newTopCS2 = newTopEl ? window.getComputedStyle(newTopEl) : null
              const t = Date.now()
              const afterLines = [
                `[${t}] after-transitionend+2rAF:`,
                `  sameNode=${isSame}`,
                `  newTop.transform(rAF1)=${newTopCS?.transform ?? 'NO_EL'}`,
                `  newTop.transition(rAF1)=${newTopCS?.transition ?? 'NO_EL'}`,
                `  newTop.opacity(rAF1)=${newTopCS?.opacity ?? 'NO_EL'}`,
                `  newTop.transform(rAF2)=${newTopCS2?.transform ?? 'NO_EL'}`,
                `  domCards=${count}`,
              ]
              const allLines = [...swipeLogRef.current, ...afterLines]
              swipeLogRef.current = allLines
              afterLines.forEach(l => console.log('[SWIPE]', l))
              setSwipeLog([...allLines])
            })
          })
        }
      }
      exitEl.addEventListener('transitionend', advance, { once: true })
      setTimeout(advance, 350)
    } else {
      swipingRef.current = false
      setIsDragging(false)
      setCurrentIndex(prev => prev + 1)
    }

    if (direction === 'right') handleSwipeLike(creator).catch((err) => {
      const ec = (err as any)?.code, em = (err as any)?.message, ed = (err as any)?.details
      console.error('[Discover] swipe_likes insert failed for', creator.profile_id, '— code:', ec, 'message:', em, 'details:', ed)
      showToast("Swipe didn't save — try again")
    })

    if (direction === 'left' && user) {
      ;(supabase as any).rpc('record_profile_decision', {
        p_target_id: creator.profiles.id,
        p_decision: 'left',
      }).then(({ error }: any) => {
        if (error) {
          console.error('[Discover] left decision failed:', error?.code, error?.message)
          showToast("Swipe didn't save — try again")
        }
      })
    }

    if (user) {
      const seenId = creator.profile_id
      seenIdsRef.current.add(seenId)
      supabase.from('seen_creators' as any).upsert(
        { user_id: user.id, creator_id: seenId, seen_at: new Date().toISOString() },
        { onConflict: 'user_id,creator_id' }
      ).then(() => {}, (err: any) => {
        console.error('[Discover] seen_creators upsert failed:', err?.code, err?.message)
      })
    }
  }, [creators, currentIndex, handleSwipeLike, user])

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') commitSwipe('right')
      else if (e.key === 'ArrowLeft') commitSwipe('left')
      else if (e.key === 'ArrowUp') { e.preventDefault(); isRevealedRef.current = true; setIsRevealed(true) }
      else if (e.key === 'ArrowDown') { isRevealedRef.current = false; setIsRevealed(false) }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [commitSwipe])


  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (swipingRef.current || !creators[currentIndex]) return
    cardRectRef.current = e.currentTarget.getBoundingClientRect()
    dragStartXRef.current = e.clientX
    dragStartYRef.current = e.clientY
    dragXRef.current = 0
    dragYRef.current = 0
    isDraggingRef.current = true
    setIsDragging(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }, [creators, currentIndex])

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

    const dx = dragXRef.current
    const dy = dragYRef.current

    if (isRevealedRef.current) {
      setIsDragging(false)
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
    if (totalMove < 20) {
      setIsDragging(false)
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
    } else if (dy > 100 && Math.abs(dy) > Math.abs(dx)) {
      // DIAGNOSTIC: isolated down-swipe — tests whether new code lands on device
      dragXRef.current = 0
      dragYRef.current = 0
      if (cardRef.current) {
        cardRef.current.style.transform = 'none'
        cardRef.current.style.transition = 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)'
      }
      setIsDragging(false)
      showToast('swipe down worked')
    } else if (Math.abs(dx) > 100) {
      dragXRef.current = 0
      dragYRef.current = 0
      if (overlayRightRef.current) overlayRightRef.current.style.opacity = '0'
      if (overlayLeftRef.current) overlayLeftRef.current.style.opacity = '0'
      if (overlayUpRef.current) overlayUpRef.current.style.opacity = '0'
      if (dx > 0) commitSwipe('right')
      else commitSwipe('left')
    } else {
      setIsDragging(false)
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

  const onPointerCancel = useCallback(() => {
    isDraggingRef.current = false
    dragXRef.current = 0
    dragYRef.current = 0
    setIsDragging(false)
    if (cardRef.current) {
      cardRef.current.style.transform = isRevealedRef.current ? 'translateY(-75%)' : 'none'
      cardRef.current.style.transition = 'transform 0.25s ease'
    }
    if (overlayRightRef.current) overlayRightRef.current.style.opacity = '0'
    if (overlayLeftRef.current) overlayLeftRef.current.style.opacity = '0'
    if (overlayUpRef.current) overlayUpRef.current.style.opacity = '0'
  }, [])

  // ── Computed values (before early returns so useMemo can reference them) ──
  const isEnd = currentIndex >= creators.length
  const current = creators[currentIndex]

  let topTransform = 'none'
  let topTransition = 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)'
  let topOpacity = 1

  if (isRevealed) {
    topTransform = 'translateY(-75%)'
    topTransition = isDragging ? 'none' : 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)'
  }
  // isDragging / exit: card position managed by direct DOM manipulation via cardRef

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
      const cardPhotoUrl = topImages[photoIndex]

      return (
        <div
          key={c.id}
          ref={isTop ? cardRef : offset === 1 ? nextCardRef : undefined}
          className="cx-swipe-card"
          onPointerDown={isTop ? onPointerDown : undefined}
          onPointerMove={isTop ? onPointerMove : undefined}
          onPointerUp={isTop ? onPointerUp : undefined}
          onPointerCancel={isTop ? onPointerCancel : undefined}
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
            background: '#16101e',
          }}
        >
          <PhotoLayer creator={c} photoUrl={cardPhotoUrl} isTop={isTop} />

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
              {/* Progress bar — one bar per photo, only when creator has photos */}
              {topImages.length > 0 && (
                <div style={{ position: 'absolute', top: 10, left: 10, right: 10, zIndex: 2, display: 'flex', gap: '3px' }}>
                  {topImages.map((_, i) => (
                    <div key={i} style={{
                      flex: 1, height: '2.5px', borderRadius: '1.5px',
                      background: i === photoIndex ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.28)',
                      transition: 'background 0.2s',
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
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '18px', marginBottom: '12px' }}>
                  <button
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => { e.stopPropagation(); commitSwipe('left') }}
                    style={{
                      width: '52px', height: '52px', borderRadius: '50%', cursor: 'pointer',
                      background: 'rgba(255,255,255,0.12)',
                      border: '1px solid rgba(255,255,255,0.2)',
                      backdropFilter: 'blur(8px)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2.5" strokeLinecap="round">
                      <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                  </button>
                  <button
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => { e.stopPropagation(); commitGiftRef.current?.(c) }}
                    aria-label="Superlike"
                    style={{ width: '48px', height: '48px', borderRadius: '50%', cursor: 'pointer', background: 'rgba(234,179,8,0.16)', border: '1px solid rgba(234,179,8,0.55)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <svg width="23" height="23" viewBox="0 0 24 24" fill="#EAB308"><path d="m12 2.8 2.8 5.7 6.3.9-4.6 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.6-4.4 6.3-.9L12 2.8Z"/></svg>
                  </button>
                  <button
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => { e.stopPropagation(); commitSwipe('right') }}
                    style={{
                      width: '52px', height: '52px', borderRadius: '50%', cursor: 'pointer',
                      background: 'rgba(255,255,255,0.12)',
                      border: '1px solid rgba(255,255,255,0.2)',
                      backdropFilter: 'blur(8px)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  </button>
                </div>
                <div style={{ width: '100%', marginBottom: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                    <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: '#fff', margin: 0, lineHeight: 1.2 }}>
                      {c.profiles.display_name ?? 'Creator'}
                    </h2>
                    {c.profiles.cx_verified && <VerifiedBadge />}
                  </div>
                  {c.profiles.city && (
                    <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.7)', fontFamily: 'Nunito Sans, sans-serif', display: 'block', marginBottom: '4px' }}>
                      {c.profiles.city}
                    </span>
                  )}
                  {c.profiles.bio && (
                    <p
                      onPointerDown={e => e.stopPropagation()}
                      onClick={e => { e.stopPropagation(); setBioExpanded(v => !v) }}
                      style={{
                        fontSize: '12px', color: 'rgba(255,255,255,0.6)',
                        fontFamily: 'Nunito Sans, sans-serif',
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
                        <span key={cat} style={{ padding: '2px 8px', borderRadius: '20px', fontSize: '10px', background: 'rgba(255,255,255,0.15)', color: '#fff', fontFamily: 'Nunito Sans, sans-serif' }}>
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
                <div style={{ border: '2px solid #22c55e', borderRadius: '8px', padding: '5px 12px', color: '#22c55e', fontSize: '18px', fontWeight: 400, fontFamily: 'Nunito Sans, sans-serif', letterSpacing: '2px', transform: 'rotate(-12deg)' }}>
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
                <div style={{ border: '2px solid #ef4444', borderRadius: '8px', padding: '5px 12px', color: '#ef4444', fontSize: '18px', fontWeight: 400, fontFamily: 'Nunito Sans, sans-serif', letterSpacing: '2px', transform: 'rotate(12deg)' }}>
                  PASS
                </div>
              </div>

              {/* SUPERLIKE overlay — opacity driven by overlayUpRef during upward drag */}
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
                  <svg width="25" height="25" viewBox="0 0 24 24" fill="#EAB308"><path d="m12 2.8 2.8 5.7 6.3.9-4.6 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.6-4.4 6.3-.9L12 2.8Z"/></svg>
                  <div style={{ border: '2px solid #F59E0B', borderRadius: '8px', padding: '4px 12px', color: '#F59E0B', fontSize: '15px', fontWeight: 600, fontFamily: 'Nunito Sans, sans-serif', letterSpacing: '2px' }}>
                    SUPERLIKE
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )
    })
  ), [creators, currentIndex, isRevealed, isDragging, photoIndex, topTransform, topTransition, topOpacity, commitSwipe, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, bioExpanded, setBioExpanded])

  if (fetching) return <DiscoverSkeleton />

  if (fetchError) {
    if (readinessStatus !== 'ready') return <DiscoverSkeleton />
    return (
    <div style={{ background: 'var(--bg)', minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center' }}>
      <img src="/fox-logo.png" width="60" height="60" style={{ objectFit: 'contain', marginBottom: '20px', opacity: 0.5 }} alt="" />
      <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Something went wrong</p>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px', fontFamily: 'Nunito Sans, sans-serif' }}>Check your connection and try again</p>
      <button onClick={reloadDiscover} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontSize: '13px', cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif' }}>Retry</button>
    </div>
  )
  }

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
        position: 'fixed', top: 0, left: 0, right: 0, height: 'calc(52px + var(--safe-top))', zIndex: 50,
        background: 'var(--bg)', borderBottom: '1px solid var(--border)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: 'var(--safe-top) 16px 0',
      }}>
        <div style={{ width: 28, height: 28, borderRadius: '50%', overflow: 'hidden', flexShrink: 0 }}>
          <img src="/fox-logo.png" alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </div>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', color: 'rgba(255,255,255,0.35)', userSelect: 'none' }}>
          Collab<span style={{ color: '#9B5CF6' }}>X</span>
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
        <EntitlementControls summary={entitlements} mode={entitlementMode} setMode={setEntitlementMode} reload={reloadEntitlements} returnPath="/discover" onMessage={showToast} />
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
      </div>
      {/* Spacer for fixed top bar */}
      <div style={{ height: 'calc(52px + var(--safe-top))', flexShrink: 0 }} />

      {/* ── Incomplete-setup banner (creators only) ───────────────────────── */}
      {user && setupComplete === false && !setupBannerDismissed && (
        <div style={{
          margin: '8px 12px 0', padding: '10px 14px', flexShrink: 0,
          background: 'rgba(13,148,136,0.06)', borderLeft: '3px solid var(--teal)',
          borderRadius: '0 8px 8px 0',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
        }}>
          <span style={{ fontSize: '12px', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif' }}>
            Your profile isn&apos;t live yet.{' '}
            <button onClick={() => router.push('/creator/setup')} style={{
              background: 'none', border: 'none', color: 'var(--teal)', cursor: 'pointer',
              fontSize: '12px', fontFamily: 'Nunito Sans, sans-serif', padding: 0, fontWeight: 500,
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

      {creators.length === 0 && readinessStatus === 'ready' ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', textAlign: 'center' }}>
          <img src="/fox-logo.png" width="60" height="60" style={{ objectFit: 'contain', marginBottom: '20px', opacity: 0.4 }} alt="" />
          <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '24px', color: 'var(--text)', margin: '0 0 8px' }}>
            No creators found
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', maxWidth: '220px', margin: 0 }}>
            Check back soon — creators are joining every day.
          </p>
        </div>
      ) : creators.length === 0 ? (
        null
      ) : isEnd ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', textAlign: 'center' }}>
          <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '26px', color: 'var(--text)', margin: '0 0 8px' }}>
            You&apos;ve seen everyone
          </h2>
          <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', maxWidth: '240px', margin: '0 0 20px' }}>
            Check back soon for new creators joining CollabX.
          </p>
          <button
            onClick={() => {
              isRevealedRef.current = false
              setIsRevealed(false)
              swipingRef.current = false
              reloadDiscover()
            }}
            style={{ padding: '12px 28px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer' }}
          >
            Start over
          </button>
        </div>
      ) : (
        /* ── Card area ──────────────────────────────────────────────────── */
        <div className="discover-card-area" style={{ flex: 1, position: 'relative', overflow: 'hidden', margin: '8px 8px 0' }}>

          {/* LAYER 1 — Profile content (revealed beneath card stack via isRevealed) */}
          <div style={{
            position: 'absolute', inset: 0,
            overflowY: isRevealed ? 'auto' : 'hidden',
            overflowX: 'hidden',
            visibility: isRevealed ? 'visible' : 'hidden',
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
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>
                      {current.profiles.city}
                    </span>
                  )}
                </div>

                {(current.profiles.base_rate || (current.profiles.rates && current.profiles.rates.length > 0)) && (
                  <div style={{ marginBottom: '16px' }}>
                    <div style={{ fontSize: '8px', letterSpacing: '0.12em', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500, textTransform: 'uppercase', marginBottom: '8px' }}>
                      Rates
                    </div>
                    {current.profiles.base_rate && (
                      <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif', marginBottom: '4px' }}>
                        ${current.profiles.base_rate.toLocaleString()} / session
                      </div>
                    )}
                    {current.profiles.rates?.map((rate, i) => (
                      <div key={i} style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>
                        {rate.label ?? rate.unit}: ${rate.amount.toLocaleString()}
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ marginBottom: '20px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif' }}>Roster</span>
                    <span style={{ fontSize: '13px', color: 'var(--teal)', fontWeight: 500, fontFamily: 'Nunito Sans, sans-serif' }}>
                      {current.roster_price != null ? `$${current.roster_price}/mo` : 'Free'}
                    </span>
                  </div>
                  {current.roster_perks && (
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', margin: '0 0 10px' }}>
                      {current.roster_perks}
                    </p>
                  )}
                  {rosterIds.has(current.profiles.id) ? (
                    <div style={{ padding: '10px', borderRadius: '10px', background: 'rgba(13,148,136,0.08)', border: '1px solid rgba(13,148,136,0.2)', textAlign: 'center', fontSize: '13px', color: 'var(--teal)', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500 }}>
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
                          fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer',
                          marginBottom: '6px',
                        }}
                      >
                        Add to Roster
                      </button>
                      <p style={{ textAlign: 'center', fontSize: '9px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', margin: 0 }}>
                        3-day free trial · cancel anytime
                      </p>
                    </>
                  )}
                </div>

                <div style={{ position: 'relative' }}>
                  <button onClick={handleMessage} style={{
                    width: '100%', padding: '14px', borderRadius: '12px',
                    border: '1px solid var(--border)', background: 'var(--card)',
                    color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif',
                    fontSize: '13px', cursor: 'pointer',
                  }}>
                    Message
                  </button>
                  {msgTooltip && (
                    <div style={{
                      position: 'absolute', bottom: 'calc(100% + 6px)', left: 0,
                      background: 'var(--text)', color: 'var(--bg)',
                      padding: '6px 12px', borderRadius: '8px',
                      fontSize: '12px', fontFamily: 'Nunito Sans, sans-serif', whiteSpace: 'nowrap',
                      pointerEvents: 'none',
                    }}>
                      Add to Roster to message
                    </div>
                  )}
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
                  onClick={() => { setFilterGender(''); setFilterAgeMin(18); setFilterAgeMax(60); setFilterDistanceMiles(50) }}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif', padding: 0 }}
                >Reset</button>
                <button
                  onClick={() => setShowFilter(false)}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '20px', lineHeight: 1, padding: 0 }}
                >×</button>
              </div>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <div style={{ display: 'block', fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Nunito Sans, sans-serif' }}>Gender</div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {([{ label: 'All', val: '' }, { label: 'Male', val: 'male' }, { label: 'Female', val: 'female' }, { label: 'Non-binary', val: 'non_binary' }] as const).map(({ label, val }) => (
                  <button key={val} onClick={() => setFilterGender(val)} style={{
                    padding: '8px 16px', borderRadius: '20px',
                    border: `1px solid ${filterGender === val ? 'var(--teal)' : 'var(--border)'}`,
                    background: filterGender === val ? 'rgba(13,148,136,0.1)' : 'transparent',
                    color: 'var(--text)', fontSize: '13px', cursor: 'pointer',
                    fontFamily: 'Nunito Sans, sans-serif',
                  }}>{label}</button>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <div style={{ display: 'block', fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Nunito Sans, sans-serif' }}>Age Range</div>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                <input
                  type="number" value={filterAgeMin} min={18} max={filterAgeMax}
                  onChange={e => setFilterAgeMin(parseInt(e.target.value) || 18)}
                  style={{ width: '80px', padding: '10px 12px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', fontSize: '15px', outline: 'none', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif', boxSizing: 'border-box', textAlign: 'center' } as React.CSSProperties}
                />
                <span style={{ color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>—</span>
                <input
                  type="number" value={filterAgeMax} min={filterAgeMin} max={120}
                  onChange={e => setFilterAgeMax(parseInt(e.target.value) || 60)}
                  style={{ width: '80px', padding: '10px 12px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', fontSize: '15px', outline: 'none', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif', boxSizing: 'border-box', textAlign: 'center' } as React.CSSProperties}
                />
              </div>
            </div>

            <div style={{ marginBottom: '28px' }}>
              <div style={{ display: 'block', fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Nunito Sans, sans-serif' }}>Distance</div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {([{ label: '25 mi', val: 25 }, { label: '50 mi', val: 50 }, { label: '100 mi', val: 100 }, { label: '250 mi', val: 250 }, { label: 'Anywhere', val: 500 }] as const).map(({ label, val }) => (
                  <button key={val} onClick={() => setFilterDistanceMiles(val)} style={{
                    padding: '8px 16px', borderRadius: '20px',
                    border: `1px solid ${filterDistanceMiles === val ? 'var(--teal)' : 'var(--border)'}`,
                    background: filterDistanceMiles === val ? 'rgba(13,148,136,0.1)' : 'transparent',
                    color: 'var(--text)', fontSize: '13px', cursor: 'pointer',
                    fontFamily: 'Nunito Sans, sans-serif',
                  }}>{label}</button>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: '22px', padding: '14px', borderRadius: '14px', border: '1px solid var(--border)', background: 'var(--card)' }}>
              <div style={{ fontSize: '10px', fontWeight: 600, color: '#D4A72C', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Nunito Sans, sans-serif', marginBottom: '7px' }}>Gold travel location</div>
              {travelStatus?.gold_active ? (
                <>
                  <p style={{ margin: '0 0 10px', color: 'var(--text-muted)', fontSize: '11px', lineHeight: 1.4, fontFamily: 'Nunito Sans, sans-serif' }}>
                    {travelStatus?.travel?.enabled ? `Currently discovering in ${travelStatus.travel.city}` : `Using your physical location${travelStatus?.physical_city ? ` · ${travelStatus.physical_city}` : ''}`}
                  </p>
                  <input value={travelCity} onChange={event => setTravelCity(event.target.value)} placeholder="City, State" style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '13px', fontFamily: 'Nunito Sans, sans-serif', outline: 'none', marginBottom: '9px' }} />
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button type="button" onClick={saveTravelLocation} disabled={travelSaving || !travelCity.trim()} style={{ flex: 1, padding: '9px', borderRadius: '9px', border: 'none', background: '#D4A72C', color: '#17110A', fontWeight: 700, fontSize: '12px', cursor: travelSaving ? 'wait' : 'pointer', opacity: travelSaving || !travelCity.trim() ? 0.55 : 1 }}>Set destination</button>
                    {travelStatus?.travel?.enabled && <button type="button" onClick={disableTravelLocation} disabled={travelSaving} style={{ padding: '9px 12px', borderRadius: '9px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '12px', cursor: travelSaving ? 'wait' : 'pointer' }}>Use physical</button>}
                  </div>
                </>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                  <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '11px', lineHeight: 1.4, fontFamily: 'Nunito Sans, sans-serif' }}>Set a destination before you arrive and appear in that city.</p>
                  <button type="button" onClick={buyGold} style={{ flexShrink: 0, padding: '9px 12px', borderRadius: '9px', border: 'none', background: '#D4A72C', color: '#17110A', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}>Get Gold</button>
                </div>
              )}
            </div>

            <button
              onClick={async () => { await applyFilters(); setShowFilter(false) }}
              style={{ width: '100%', padding: '14px', borderRadius: '12px', border: 'none', background: '#9B5CF6', color: '#fff', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500, fontSize: '15px', cursor: 'pointer' }}
            >
              Apply Filters
            </button>
          </div>
        </div>
      )}

      {toast && <Toast message={toast} />}

      {/* ── Gift overlay ──────────────────────────────────────────────────── */}
      {showMatchOverlay && (
        <div onClick={() => setShowMatchOverlay(false)} style={{
          position: 'fixed', inset: 0, zIndex: 900,
          background: 'linear-gradient(135deg, #1a0533 0%, #2d1465 50%, #1a0533 100%)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          animation: 'giftIn 0.3s ease forwards',
          padding: '24px',
        }}>
          {/* Tap outside the content to dismiss */}
          <div onClick={e => e.stopPropagation()} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%', maxWidth: '340px' }}>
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
          <p style={{ fontSize: '15px', color: 'rgba(255,255,255,0.65)', fontFamily: 'Nunito Sans, sans-serif', margin: '0 0 40px', textAlign: 'center' }}>
            You and {matchCreatorName} both liked each other
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', maxWidth: '300px' }}>
            <button
              onClick={() => { setShowMatchOverlay(false); router.push(`/chat?creator=${matchCreatorId}`) }}
              style={{ width: '100%', padding: '15px', borderRadius: '14px', border: 'none', background: '#9B5CF6', color: '#fff', fontSize: '15px', fontWeight: 600, cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif' }}
            >
              Send a message
            </button>
            <button
              onClick={() => setShowMatchOverlay(false)}
              style={{ width: '100%', padding: '15px', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: 'rgba(255,255,255,0.8)', fontSize: '15px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif' }}
            >
              Keep swiping
            </button>
            {user && <PushNudge userId={user.id} copy="Get notified when matches message you" dark />}
          </div>
          </div>{/* stop-propagation wrapper */}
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
            <p style={{ fontSize: '16px', color: 'rgba(255,255,255,0.9)', fontFamily: 'Nunito Sans, sans-serif', margin: 0 }}>
              {giftCreatorName}
            </p>
            <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.75)', fontFamily: 'Nunito Sans, sans-serif', margin: 0 }}>
              {UPSWIPE_COST} tokens gifted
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
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', textAlign: 'center', marginBottom: '24px', fontFamily: 'Nunito Sans, sans-serif' }}>
              Connect, chat and meet your favourite creators
            </p>
            <button
              onClick={() => router.push('/signup')}
              style={{ width: '100%', background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '12px', padding: '14px', fontSize: '14px', fontWeight: 500, cursor: 'pointer', marginBottom: '10px', fontFamily: 'Nunito Sans, sans-serif' }}
            >
              Join Free
            </button>
            <button
              onClick={() => router.push('/signin')}
              style={{ width: '100%', background: 'transparent', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: '12px', padding: '14px', fontSize: '14px', cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif' }}
            >
              Sign In
            </button>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'center', marginTop: '12px', fontFamily: 'Nunito Sans, sans-serif' }}>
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
                <text x="13" y="18" textAnchor="middle" fontSize="14" fill="#fff" fontFamily="Nunito Sans, sans-serif" fontWeight="700">✦</text>
              </svg>
            </div>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)', textAlign: 'center', margin: '0 0 8px' }}>
              Not enough tokens
            </p>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', textAlign: 'center', marginBottom: '24px', fontFamily: 'Nunito Sans, sans-serif', lineHeight: 1.5 }}>
              You need {UPSWIPE_COST} tokens to send this gift.<br />You have {tokenBalance}.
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
                      const res = await authenticatedPost('/api/checkout/tokens', { packageId: pkg.id, returnPath: '/discover' })
                      const json = await res.json()
                      if (json.url) { goExternal(json.url) }
                      else { showToast(json.error ?? 'Checkout failed'); setBuyingGiftPkgId(null) }
                    } catch { showToast('Something went wrong'); setBuyingGiftPkgId(null) }
                  }}
                  style={{
                    width: '100%', padding: '13px', borderRadius: '12px', border: 'none',
                    background: '#F59E0B', color: '#fff',
                    fontFamily: 'Nunito Sans, sans-serif', fontWeight: 600, fontSize: '14px',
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
              style={{ width: '100%', marginTop: '14px', background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '14px', cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif', padding: '10px' }}
            >
              Cancel
            </button>
          </div>
          <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
        </div>
      )}

      {/* Onboarding tour — shown once on first visit */}
      {showTour && <OnboardingTour onDone={() => { try { if (user?.id) localStorage.setItem(tourKey(user.id), '1') } catch {} setShowTour(false) }} />}

      {/* ── SWIPE DEBUG OVERLAY — remove by setting DEBUG_SWIPE=false ────── */}
      {DEBUG_SWIPE && swipeLog.length > 0 && (
        <div style={{
          position: 'fixed',
          top: 'calc(var(--safe-top, 0px) + 62px)',
          left: 8, right: 8,
          zIndex: 9999,
          pointerEvents: 'none',
          background: 'rgba(0,0,0,0.85)',
          borderRadius: 10,
          padding: '10px 12px',
          fontFamily: 'monospace',
          fontSize: 10,
          lineHeight: 1.5,
          color: '#00ff88',
          maxHeight: '46vh',
          overflow: 'hidden',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-all',
          border: '1px solid rgba(0,255,136,0.25)',
        }}>
          {swipeLog.join('\n')}
          <div style={{ marginTop: 6, color: 'rgba(255,255,255,0.3)', fontSize: 9 }}>
            [DEBUG — gate: DEBUG_SWIPE=false to remove]
          </div>
        </div>
      )}
    </div>
  )
}
