'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import FeedSkeleton from '@/components/FeedSkeleton'
import { supabase, createManagedChannel } from '@/lib/supabase'
import { goExternal } from '@/lib/externalRedirect'
import { authenticatedGet, authenticatedPost } from '@/lib/authenticatedApi'
import { qt } from '@/lib/queryWithTimeout'
import { usePageData, notReady } from '@/lib/pageData'
import { useReadiness } from '@/context/ReadinessContext'
import BookingPopup, { normalizeRates } from '@/components/BookingPopup'
import VerifiedBadge from '@/components/VerifiedBadge'
import { REEL_GIFT_COST } from '@/lib/coins'
import Hls from 'hls.js'
import VideoEditor, { getFilterCSS } from '@/components/VideoEditor'
import type { VideoMetadata, TextOverlay } from '@/components/VideoEditor'
import CommentSheet from '@/components/CommentSheet'
import { getOrCreateConversation, sendChatMessage } from '@/lib/chatSecurity'
import EntitlementControls from '@/components/EntitlementControls'
import { useEntitlements } from '@/hooks/useEntitlements'
import { useTokenPurchaseReturn } from '@/hooks/useTokenPurchaseReturn'
import PurchaseCelebration from '@/components/PurchaseCelebration'
import { uploadVideoToStream } from '@/lib/streamUpload'
import { useSheetDrag } from '@/hooks/useSheetDrag'

// ── Types ──────────────────────────────────────────────────────────────────────

type FeedReel = {
  id: string
  creator_id: string
  video_url: string | null
  thumbnail_url: string | null
  caption: string | null
  token_count: number
  like_count: number
  comment_count: number
  created_at: string
  display_name: string | null
  avatar_url: string | null
  cx_verified: boolean | null
  filter_name: string | null
  text_overlays: TextOverlay[] | null
  speed: number | null
  original_volume: number | null
  music_title: string | null
  city?: string | null
  candidate_type?: 'organic' | 'boost' | 'recent'
  is_boosted?: boolean
  admin_campaign_id?: string
  admin_campaign_position?: number
  is_ad?: boolean
}

function mapFeedReel(r: any): FeedReel {
  return {
    id: r.id, creator_id: r.creator_id, video_url: r.video_url ?? null,
    thumbnail_url: r.thumbnail_url ?? null, caption: r.caption ?? null,
    token_count: r.token_count ?? 0, like_count: r.like_count ?? 0,
    comment_count: r.comment_count ?? 0, created_at: r.created_at,
    display_name: r.display_name ?? r.profiles?.display_name ?? null,
    avatar_url: r.avatar_url ?? r.profiles?.avatar_url ?? null,
    cx_verified: r.cx_verified ?? r.profiles?.cx_verified ?? null,
    filter_name: r.filter_name ?? null, text_overlays: r.text_overlays ?? null,
    speed: r.speed ?? null, original_volume: r.original_volume ?? null,
    music_title: r.music_title ?? null, city: r.city ?? r.profiles?.city ?? null,
    candidate_type: r.candidate_type ?? 'recent', is_boosted: Boolean(r.is_boosted),
    admin_campaign_id: r.admin_campaign_id, admin_campaign_position: r.admin_campaign_position, is_ad: Boolean(r.is_ad),
  }
}

function interleaveReelPools(rows: any[]): FeedReel[] {
  const organic = rows.filter(r => r.candidate_type === 'organic')
  const boost = rows.filter(r => r.candidate_type === 'boost')
  const recent = rows.filter(r => r.candidate_type !== 'organic' && r.candidate_type !== 'boost')
  const result: any[] = []
  let lastDiscoveryType: 'boost' | 'recent' = 'recent'
  const takeAny = () => organic.shift() ?? boost.shift() ?? recent.shift()
  while (organic.length || boost.length || recent.length) {
    const group: any[] = []
    for (let i = 0; i < 2 && organic.length; i++) group.push(organic.shift())
    const preferred = lastDiscoveryType === 'boost' ? recent : boost
    const alternate = lastDiscoveryType === 'boost' ? boost : recent
    const discovery = preferred.shift() ?? alternate.shift()
    if (discovery) {
      group.push(discovery)
      lastDiscoveryType = discovery.candidate_type === 'boost' ? 'boost' : 'recent'
    }
    while (group.length < 3) {
      const next = takeAny()
      if (!next) break
      group.push(next)
    }
    for (let i = group.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[group[i], group[j]] = [group[j], group[i]]
    }
    result.push(...group)
  }
  return result.map(mapFeedReel)
}

type BookingListing = {
  acceptBookings: boolean
  agencyRates: ReturnType<typeof normalizeRates>
  fanRates: ReturnType<typeof normalizeRates>
  creatorRates: ReturnType<typeof normalizeRates>
  bookingAudience: string | null
  availableNow: boolean
}

type NotifRow = {
  id: string
  type: 'like' | 'message' | 'booking' | 'coins' | 'match' | string
  title: string
  body: string | null
  read: boolean
  created_at: string
  reference_id: string | null
  reference_type: string | null
}

// ── Storage helpers ────────────────────────────────────────────────────────────

async function uploadWithRetry(
  bucket: string,
  path: string,
  file: File,
  retries = 3,
): Promise<string> {
  let lastErr: unknown
  for (let attempt = 1; attempt <= retries; attempt++) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .upload(path, file, { upsert: true, contentType: file.type })
    if (!error && data) {
      const { data: u } = supabase.storage.from(bucket).getPublicUrl(data.path)
      return u.publicUrl
    }
    lastErr = error
    if (attempt < retries) {
      await new Promise(r => setTimeout(r, Math.pow(3, attempt - 1) * 1000))
    }
  }
  throw new Error((lastErr as any)?.message ?? 'Upload failed after retries')
}

async function uploadWithTimeout(
  bucket: string,
  path: string,
  file: File,
  timeoutMs = 300000,
): Promise<string> {
  return Promise.race([
    uploadWithRetry(bucket, path, file),
    new Promise<string>((_, reject) =>
      setTimeout(() => reject(new Error('Upload timed out')), timeoutMs),
    ),
  ])
}

// ── Shared keyframe CSS ────────────────────────────────────────────────────────

const GLOBAL_CSS = `
@keyframes feedSpin { to { transform: rotate(360deg); } }
@keyframes feedFloatCoin {
  0%   { opacity: 1; transform: translateY(0) scale(1); }
  80%  { opacity: 0.6; transform: translateY(-44px) scale(0.9); }
  100% { opacity: 0; transform: translateY(-60px) scale(0.8); }
}
@keyframes feedMuteFade {
  0%   { opacity: 1; transform: scale(1); }
  50%  { opacity: 0.9; transform: scale(1.1); }
  100% { opacity: 0; transform: scale(0.7); }
}
@keyframes feedDoubleTapHeart {
  0%   { opacity: 0; transform: scale(0.2); }
  25%  { opacity: 1; transform: scale(1.15); }
  60%  { opacity: 1; transform: scale(0.95); }
  100% { opacity: 0; transform: scale(0.8); }
}
@keyframes coinFloat {
  0%   { transform: translateX(0px) translateY(0px) scale(1); opacity: 1; }
  50%  { transform: translateX(var(--coin-x, 0px)) translateY(-60px) scale(1.2); opacity: 0.9; }
  100% { transform: translateX(var(--coin-x, 0px)) translateY(-120px) scale(0.8); opacity: 0; }
}
`

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days}d ago`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${+(n / 1_000).toFixed(1)}k`
  return String(n)
}

// ── Spinner ────────────────────────────────────────────────────────────────────

function Spinner({ size = 22, color = '#fff' }: { size?: number; color?: string }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        border: `2px solid ${color}30`,
        borderTopColor: color,
        animation: 'feedSpin 0.75s linear infinite',
        flexShrink: 0,
      }}
    />
  )
}

// ── Floating coin animation ────────────────────────────────────────────────────

function FloatingCoin() {
  return (
    <div
      style={{
        position: 'absolute',
        bottom: '110%',
        left: '50%',
        transform: 'translateX(-50%)',
        pointerEvents: 'none',
        animation: 'feedFloatCoin 0.75s ease-out forwards',
        zIndex: 10,
      }}
    >
      <svg width="26" height="26" viewBox="0 0 26 26">
        <circle cx="13" cy="13" r="12" fill="#92400E"/>
        <circle cx="13" cy="13" r="10.5" fill="#F59E0B"/>
        <circle cx="13" cy="13" r="9" fill="#FBBF24"/>
        <ellipse cx="10" cy="10" rx="3.5" ry="2" fill="rgba(255,255,255,0.2)" transform="rotate(-30 10 10)"/>
        <text x="13" y="17.5" textAnchor="middle" fontSize="10" fill="#78350F" fontFamily="Inter, sans-serif" fontWeight="800">$</text>
      </svg>
    </div>
  )
}

// ── Mute/unmute animation ──────────────────────────────────────────────────────

function MuteAnim({ muted }: { muted: boolean }) {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'feedMuteFade 0.65s ease forwards', pointerEvents: 'none', zIndex: 5 }}>
      <div style={{ background: 'rgba(0,0,0,0.45)', borderRadius: '50%', width: 56, height: 56, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)' }}>
        {muted ? (
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="2" strokeLinecap="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
            <line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>
          </svg>
        ) : (
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="2" strokeLinecap="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
          </svg>
        )}
      </div>
    </div>
  )
}

// ── Double-tap heart animation ─────────────────────────────────────────────────

function DoubleTapHeart() {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'feedDoubleTapHeart 0.8s ease forwards', pointerEvents: 'none', zIndex: 5 }}>
      <svg width="90" height="90" viewBox="0 0 24 24" fill="#EF4444" style={{ filter: 'drop-shadow(0 2px 12px rgba(239,68,68,0.55))' }}>
        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
      </svg>
    </div>
  )
}

// ── Token Purchase Popup ───────────────────────────────────────────────────────

type TokenPackage = { id: string; token_amount: number; price_cents: number; label: string | null }

function TokenPopup({
  onClose,
  onToast,
  userId,
  buyingTokenId,
  onBuy,
}: {
  onClose: () => void
  onToast: (msg: string) => void
  userId: string
  buyingTokenId: string | null
  onBuy: (pkg: TokenPackage) => void
}) {
  const [pkgs, setPkgs] = useState<TokenPackage[]>([
    { id: 'a', token_amount: 10, price_cents: 199, label: '10 Tokens' },
    { id: 'b', token_amount: 50, price_cents: 799, label: '50 Tokens' },
    { id: 'c', token_amount: 150, price_cents: 1999, label: '150 Tokens' },
  ])
  const [customAmt, setCustomAmt] = useState('')
  const [buyingCustom, setBuyingCustom] = useState(false)

  useEffect(() => {
    ;(supabase as any)
      .from('token_packages')
      .select('id, token_amount, price_cents, label')
      .eq('is_active', true)
      .limit(6)
      .then(({ data }: any) => {
        if (data && data.length > 0) setPkgs(data)
      }, () => {})
  }, [])

  const parsedCustom = parseInt(customAmt, 10)
  const customValid = customAmt !== '' && !isNaN(parsedCustom) && parsedCustom >= 100
  const customPriceDisplay = customValid
    ? `≈ $${(Math.round(parsedCustom * 0.014 * 100) / 100).toFixed(2)}`
    : ''

  const handleBuyCustom = async () => {
    if (buyingCustom || !customValid) return
    setBuyingCustom(true)
    try {
      const res = await authenticatedPost('/api/checkout/tokens', { customAmount: parsedCustom, returnPath: '/feed' })
      const json = await res.json()
      if (json.url) {
        goExternal(json.url)
      } else {
        onToast(json.error ?? 'Checkout failed')
        setBuyingCustom(false)
      }
    } catch {
      onToast('Something went wrong')
      setBuyingCustom(false)
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 900,
        background: 'rgba(0,0,0,0.72)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
      }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '360px',
          background: 'var(--card)',
          borderRadius: '20px',
          padding: '24px 20px',
          border: '1px solid var(--border)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '8px',
          }}
        >
          <span
            style={{
              fontFamily: 'Georgia, serif',
              fontStyle: 'italic',
              fontWeight: 300,
              fontSize: '18px',
              color: 'var(--text)',
            }}
          >
            You&rsquo;re out of tokens
          </span>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-muted)',
              fontSize: '22px',
              lineHeight: 1,
              padding: 0,
            }}
          >
            ×
          </button>
        </div>
        <p
          style={{
            fontSize: '13px',
            color: 'var(--text-muted)',
            fontFamily: 'Inter, sans-serif',
            marginBottom: '18px',
            lineHeight: 1.5,
          }}
        >
          Buy tokens to tip your favorite creators.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {pkgs.map(pkg => {
            const isBuying = buyingTokenId === pkg.id
            const isDisabled = buyingTokenId !== null
            return (
              <button
                key={pkg.id}
                onClick={() => onBuy(pkg)}
                disabled={isDisabled}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '12px 16px',
                  borderRadius: '12px',
                  border: '1px solid var(--border)',
                  background: isBuying ? 'rgba(13,148,136,0.08)' : 'var(--bg)',
                  cursor: isDisabled ? 'not-allowed' : 'pointer',
                  width: '100%',
                  opacity: isDisabled && !isBuying ? 0.5 : 1,
                  transition: 'background 0.15s, opacity 0.15s',
                }}
              >
                <span
                  style={{
                    fontFamily: 'Inter, sans-serif',
                    fontSize: '14px',
                    color: 'var(--text)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  {isBuying && (
                    <div style={{ width: '12px', height: '12px', borderRadius: '50%', border: '2px solid var(--teal)', borderTopColor: 'transparent', animation: 'feedSpin 0.75s linear infinite', flexShrink: 0 }} />
                  )}
                  {pkg.label ?? `${pkg.token_amount} Tokens`}
                </span>
                <span
                  style={{
                    fontFamily: 'Inter, sans-serif',
                    fontSize: '14px',
                    color: 'var(--teal)',
                    fontWeight: 500,
                  }}
                >
                  ${(pkg.price_cents / 100).toFixed(2)}
                </span>
              </button>
            )
          })}
        </div>
        {/* Custom amount */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '16px 0 14px' }}>
          <div style={{ flex: 1, height: '1px', background: 'var(--border)' }} />
          <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>or</span>
          <div style={{ flex: 1, height: '1px', background: 'var(--border)' }} />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '8px' }}>
            Custom amount
          </label>
          <input
            type="number"
            min={100}
            value={customAmt}
            onChange={e => setCustomAmt(e.target.value)}
            placeholder="Enter token amount"
            style={{ width: '100%', padding: '12px 14px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', fontSize: '14px', outline: 'none', color: 'var(--text)', fontFamily: 'Inter, sans-serif', boxSizing: 'border-box' } as React.CSSProperties}
          />
          {customPriceDisplay && (
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginTop: '6px' }}>
              {customPriceDisplay}
            </div>
          )}
          <button
            onClick={handleBuyCustom}
            disabled={buyingCustom || !customValid}
            style={{
              width: '100%', marginTop: '10px', padding: '12px', borderRadius: '12px', border: 'none',
              background: '#9B5CF6', color: '#fff', fontFamily: 'Inter, sans-serif', fontWeight: 500,
              fontSize: '14px', cursor: buyingCustom || !customValid ? 'not-allowed' : 'pointer',
              opacity: buyingCustom || !customValid ? 0.5 : 1,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
            }}
          >
            {buyingCustom && <div style={{ width: '12px', height: '12px', borderRadius: '50%', border: '2px solid rgba(255,255,255,0.4)', borderTopColor: '#fff', animation: 'feedSpin 0.75s linear infinite', flexShrink: 0 }} />}
            {buyingCustom ? 'Redirecting…' : customValid ? `Buy ${parsedCustom} tokens` : 'Buy tokens'}
          </button>
        </div>

        <button
          onClick={onClose}
          style={{
            width: '100%',
            marginTop: '14px',
            padding: '12px',
            borderRadius: '12px',
            border: '1px solid var(--border)',
            background: 'transparent',
            color: 'var(--text-muted)',
            fontSize: '14px',
            cursor: 'pointer',
            fontFamily: 'Inter, sans-serif',
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

// ── Message Panel ──────────────────────────────────────────────────────────────

function MessagePanel({
  reel,
  userId,
  onClose,
  onToast,
}: {
  reel: FeedReel
  userId: string
  onClose: () => void
  onToast: (msg: string) => void
}) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    videoRef.current?.play().catch(() => {})
    return () => videoRef.current?.pause()
  }, [])

  const handleSend = async () => {
    if (!text.trim() || sending) return
    setSending(true)
    try {
      const { data: conversation, error: convErr } = await getOrCreateConversation(reel.creator_id)
      if (convErr || !conversation) throw new Error('Could not create conversation')
      const { error: msgErr } = await sendChatMessage(conversation.id, text.trim())
      if (msgErr) throw msgErr

      onToast('Message sent')
      onClose()
    } catch {
      onToast('Failed to send — try again')
    } finally {
      setSending(false)
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 500,
        background: 'rgba(0,0,0,0.9)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top 40%: video preview */}
      <div style={{ height: '40dvh', position: 'relative', overflow: 'hidden', flexShrink: 0 }}>
        {reel.video_url ? (
          <video
            ref={videoRef}
            src={reel.video_url}
            loop
            playsInline
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
            }}
          />
        ) : reel.thumbnail_url ? (
          <img
            src={reel.thumbnail_url}
            alt=""
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
            }}
          />
        ) : null}
        <div
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            height: '60%',
            background: 'linear-gradient(to top, rgba(0,0,0,0.9), transparent)',
            pointerEvents: 'none',
          }}
        />
        <button
          onClick={onClose}
          style={{
            position: 'absolute',
            top: '16px',
            right: '16px',
            background: 'rgba(0,0,0,0.55)',
            border: 'none',
            borderRadius: '50%',
            width: '36px',
            height: '36px',
            cursor: 'pointer',
            color: '#fff',
            fontSize: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            lineHeight: 1,
          }}
        >
          ×
        </button>
        <div
          style={{
            position: 'absolute',
            bottom: '14px',
            left: '14px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          {reel.avatar_url && (
            <img
              src={reel.avatar_url}
              alt=""
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                objectFit: 'cover',
                border: '1.5px solid rgba(255,255,255,0.5)',
              }}
            />
          )}
          <span
            style={{
              color: '#fff',
              fontSize: '13px',
              fontFamily: 'Inter, sans-serif',
              fontWeight: 500,
              textShadow: '0 1px 3px rgba(0,0,0,0.6)',
            }}
          >
            {reel.display_name ?? 'Creator'}
          </span>
        </div>
      </div>

      {/* Bottom 60%: input */}
      <div
        style={{
          flex: 1,
          background: 'var(--bg)',
          display: 'flex',
          flexDirection: 'column',
          padding: '20px 16px',
          paddingBottom: 'calc(24px + env(safe-area-inset-bottom))',
          gap: '12px',
        }}
      >
        <p
          style={{
            fontSize: '13px',
            color: 'var(--text-muted)',
            fontFamily: 'Inter, sans-serif',
            margin: 0,
          }}
        >
          Message {reel.display_name ?? 'creator'}
        </p>
        <textarea
          autoFocus
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder={`Write something to ${reel.display_name ?? 'creator'}…`}
          rows={5}
          style={{
            flex: 1,
            padding: '12px 14px',
            borderRadius: '12px',
            background: 'var(--card)',
            border: '1px solid var(--border)',
            color: 'var(--text)',
            fontSize: '15px',
            fontFamily: 'Inter, sans-serif',
            resize: 'none',
            width: '100%',
            boxSizing: 'border-box',
            outline: 'none',
          }}
        />
        <button
          onClick={handleSend}
          disabled={!text.trim() || sending}
          style={{
            padding: '14px',
            borderRadius: '12px',
            border: 'none',
            background: text.trim() && !sending ? 'var(--teal)' : 'var(--border)',
            color: text.trim() && !sending ? '#fff' : 'var(--text-muted)',
            fontFamily: 'Inter, sans-serif',
            fontWeight: 500,
            fontSize: '15px',
            cursor: text.trim() && !sending ? 'pointer' : 'not-allowed',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
          }}
        >
          {sending && <Spinner size={16} color="#fff" />}
          {sending ? 'Sending…' : 'Send'}
        </button>
      </div>
    </div>
  )
}

// ── Upload Panel ───────────────────────────────────────────────────────────────

function UploadPanel({
  userId,
  onClose,
  onRefresh,
  onToast,
  onOpenEditor,
}: {
  userId: string
  onClose: () => void
  onRefresh: () => void
  onToast: (msg: string) => void
  onOpenEditor: (file: File) => void
}) {
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [caption, setCaption] = useState('')
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [err, setErr] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.click(), 100)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    return () => {
      if (tickRef.current) clearInterval(tickRef.current)
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const handleFile = (f: File) => {
    if (f.size > 500 * 1024 * 1024) {
      setErr('Video must be under 500 MB')
      void supabase
        .from('upload_attempts')
        .insert({ user_id: userId, file_size_bytes: f.size, file_name: f.name } as any)
        .then(() => {}, () => {})
      return
    }
    onOpenEditor(f)
  }

  const handleUpload = async () => {
    if (!file || uploading) return
    setUploading(true)
    setProgress(0)

    try {
      const stream = await uploadVideoToStream(file, setProgress)
      if (tickRef.current) clearInterval(tickRef.current)

      const response = await authenticatedPost('/api/stream/manage-reel', {
        action: 'create',
        videoUrl: stream.videoUrl,
        thumbnailUrl: stream.thumbnailUrl,
        caption: caption.trim() || null,
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error ?? 'Could not publish Reel')

      setProgress(100)
      onToast('Reel published!')
      onRefresh()
      onClose()
    } catch (e: any) {
      if (tickRef.current) clearInterval(tickRef.current)
      setErr(e?.message ?? 'Upload failed')
      setProgress(0)
    } finally {
      setUploading(false)
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 600,
        background: 'rgba(0,0,0,0.65)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '480px',
          background: 'var(--bg)',
          borderRadius: '20px 20px 0 0',
          padding: '24px 16px',
          paddingBottom: 'calc(64px + env(safe-area-inset-bottom))',
          maxHeight: '92dvh',
          overflowY: 'auto',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '20px',
          }}
        >
          <span
            style={{
              fontFamily: 'Georgia, serif',
              fontStyle: 'italic',
              fontWeight: 300,
              fontSize: '20px',
              color: 'var(--text)',
            }}
          >
            Share a Reel
          </span>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-muted)',
              fontSize: '24px',
              lineHeight: 1,
              padding: 0,
            }}
          >
            ×
          </button>
        </div>

        {!file ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
            {Array.from({ length: 9 }).map((_, i) => (
              <div
                key={i}
                onClick={i === 0 ? () => inputRef.current?.click() : undefined}
                style={{
                  aspectRatio: '1',
                  borderRadius: '10px',
                  background: i === 0 ? 'var(--card)' : 'var(--card)',
                  opacity: i === 0 ? 1 : 0.45,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: i === 0 ? 'pointer' : 'default',
                  border: i === 0 ? '1.5px dashed var(--border)' : '1px solid var(--border)',
                }}
              >
                {i === 0 && (
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round">
                    <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                  </svg>
                )}
              </div>
            ))}
          </div>
        ) : (
          <video
            src={previewUrl}
            controls
            playsInline
            style={{
              width: '100%',
              maxHeight: '44dvh',
              borderRadius: '12px',
              objectFit: 'contain',
              background: '#000',
            }}
          />
        )}

        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm"
          style={{ display: 'none' }}
          onChange={e => {
            const f = e.target.files?.[0]
            if (f) handleFile(f)
            e.target.value = ''
          }}
        />

        {file && (
          <>
            <div style={{ marginTop: '14px', position: 'relative' }}>
              <textarea
                value={caption}
                onChange={e => setCaption(e.target.value.slice(0, 150))}
                placeholder="Add a caption…"
                rows={2}
                style={{
                  width: '100%',
                  padding: '11px 14px',
                  borderRadius: '10px',
                  background: 'var(--card)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                  fontSize: '14px',
                  fontFamily: 'Inter, sans-serif',
                  resize: 'none',
                  boxSizing: 'border-box',
                  outline: 'none',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  bottom: '8px',
                  right: '10px',
                  fontSize: '10px',
                  color: 'var(--text-muted)',
                  fontFamily: 'Inter, sans-serif',
                  pointerEvents: 'none',
                }}
              >
                {caption.length}/150
              </span>
            </div>

            {uploading && (
              <div style={{ marginTop: '12px' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: '5px',
                  }}
                >
                  <span
                    style={{
                      fontSize: '12px',
                      color: 'var(--text-muted)',
                      fontFamily: 'Inter, sans-serif',
                    }}
                  >
                    Uploading…
                  </span>
                  <span
                    style={{
                      fontSize: '12px',
                      color: 'var(--teal)',
                      fontFamily: 'Inter, sans-serif',
                    }}
                  >
                    {progress}%
                  </span>
                </div>
                <div
                  style={{
                    height: '4px',
                    background: 'var(--border)',
                    borderRadius: '2px',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${progress}%`,
                      background: 'var(--teal)',
                      borderRadius: '2px',
                      transition: 'width 0.5s ease',
                    }}
                  />
                </div>
              </div>
            )}

            {err && (
              <p
                style={{
                  color: 'var(--red)',
                  fontSize: '12px',
                  fontFamily: 'Inter, sans-serif',
                  marginTop: '8px',
                }}
              >
                {err}
              </p>
            )}

            <div style={{ marginTop: '14px', display: 'flex', gap: '8px' }}>
              <button
                onClick={() => { setFile(null); setPreviewUrl(''); setCaption(''); setErr('') }}
                disabled={uploading}
                style={{
                  flex: 0,
                  padding: '13px 18px',
                  borderRadius: '12px',
                  border: '1px solid var(--border)',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  fontSize: '14px',
                  cursor: uploading ? 'not-allowed' : 'pointer',
                  fontFamily: 'Inter, sans-serif',
                  whiteSpace: 'nowrap',
                }}
              >
                Change
              </button>
              <button
                onClick={handleUpload}
                disabled={uploading}
                style={{
                  flex: 1,
                  padding: '13px',
                  borderRadius: '12px',
                  border: 'none',
                  background: uploading ? 'var(--border)' : 'var(--teal)',
                  color: uploading ? 'var(--text-muted)' : '#fff',
                  fontFamily: 'Inter, sans-serif',
                  fontWeight: 500,
                  fontSize: '15px',
                  cursor: uploading ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                }}
              >
                {uploading && <Spinner size={16} color="#fff" />}
                {uploading ? `${progress}%` : 'Share to Feed'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ── Main Feed Page ─────────────────────────────────────────────────────────────

export default function FeedPage() {
  const router = useRouter()
  const { user, profile, loading: authLoading } = useAuth()
  const { status: readinessStatus } = useReadiness()
  const { summary: entitlements, reload: reloadEntitlements, confirmedPurchase, clearConfirmedPurchase } = useEntitlements(user?.id)
  const isCreator =
    profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  // ── Feed data
  const [reels, setReels] = useState<FeedReel[]>([])
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set())
  const [likeDelta, setLikeDelta] = useState<Record<string, number>>({})
  const [tokenBalance, setTokenBalance] = useState(0)
  const [hasRoster, setHasRoster] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [locationFilter, setLocationFilter] = useState('')
  const [showLocationFilter, setShowLocationFilter] = useState(false)
  const locationSheetDrag = useSheetDrag(() => setShowLocationFilter(false))
  const [tabEntry, setTabEntry] = useState(() => {
    try { return sessionStorage.getItem('cx_tab_entry:/feed') ?? 'initial' } catch { return 'initial' }
  })

  // ── Optimistic UI
  const [sessionTips, setSessionTips] = useState<Record<string, number>>({})
  const [tipAnim, setTipAnim] = useState<Record<string, number>>({})
  const [muteAnim, setMuteAnim] = useState<Record<string, { muted: boolean; key: number }>>({})
  const [doubleTapAnim, setDoubleTapAnim] = useState<Record<string, number>>({})
  const [holdingIdx, setHoldingIdx] = useState<number | null>(null)
  const [expandedCaptions, setExpandedCaptions] = useState<Set<string>>(new Set())
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set())

  // ── Panels
  const [toast, setToast] = useState<string | null>(null)
  const [commentReel, setCommentReel] = useState<FeedReel | null>(null)
  const [commentDeltas, setCommentDeltas] = useState<Record<string, number>>({})
  const [showUpload,       setShowUpload]       = useState(false)
  const [showVideoEditor,  setShowVideoEditor]  = useState(false)
  const [editorFile,       setEditorFile]       = useState<File | null>(null)
  const [editorUploading, setEditorUploading] = useState(false)
  const [editorProgress, setEditorProgress] = useState(0)
  const [editorError, setEditorError] = useState('')
  const [showTokenPopup, setShowTokenPopup] = useState(false)
  const [entitlementMode, setEntitlementMode] = useState<'superlikes' | 'boosts' | null>(null)
  const [buyingTokenId, setBuyingTokenId] = useState<string | null>(null)
  const [bookingReel, setBookingReel] = useState<FeedReel | null>(null)
  const [bookingListing, setBookingListing] = useState<BookingListing | null>(null)

  // ── Notifications
  const [showNotifPanel, setShowNotifPanel] = useState(false)
  const [notifs, setNotifs] = useState<NotifRow[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [notifsLoading, setNotifsLoading] = useState(false)
  const [showPushPrompt, setShowPushPrompt] = useState(false)

  // ── Refs for stable callbacks
  const containerRef = useRef<HTMLDivElement>(null)
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([])
  const hlsInstancesRef = useRef<(Hls | null)[]>([])
  const rosterIdsRef = useRef<string[]>([])
  const reelsLengthRef = useRef(0)
  const hasMoreRef = useRef(true)
  const isFetchingRef = useRef(false)
  const pendingTipsRef = useRef<Record<string, number>>({})
  const tipTimerRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [coinAnimations, setCoinAnimations] = useState<Array<{id: number; x: number; y: number}>>([])
  const coinIdRef = useRef(0)
  const lastTapRef = useRef<{ idx: number; time: number } | null>(null)
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const holdingIdxRef = useRef<number | null>(null)
  const justFinishedHoldRef = useRef(false)
  const originalSpeedRef = useRef<Record<number, number>>({})
  const userIdRef = useRef<string | undefined>(undefined)
  const seenRecordedIdsRef = useRef<Set<string>>(new Set())
  const reelsRef = useRef<FeedReel[]>([])

  useEffect(() => { reelsLengthRef.current = reels.length }, [reels.length])
  useEffect(() => { userIdRef.current = user?.id }, [user?.id])
  useEffect(() => { reelsRef.current = reels }, [reels])
  useEffect(() => {
    if (!user?.id) return
    try { setLocationFilter(localStorage.getItem(`cx_feed_location:${user.id}`) ?? '') } catch {}
  }, [user?.id])

  // ── Toast helper
  const showToast = useCallback((msg: string) => {
    setToast(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 2500)
  }, [])

  // ── Notifications
  useEffect(() => {
    if (!user?.id) return
    const checkUnread = async () => {
      const { count } = await supabase
        .from('notifications' as any)
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('read', false)
      setUnreadCount(count ?? 0)
    }
    checkUnread()
    const handle = createManagedChannel(`notif-dot:${user.id}`, (ch) => {
      ch.on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'notifications',
        filter: `user_id=eq.${user.id}`,
      }, () => { checkUnread() }).subscribe()
    })
    return () => handle.unregister()
  }, [user?.id])

  const fetchNotifications = useCallback(async () => {
    if (!user?.id) return
    setNotifsLoading(true)
    const { data } = await supabase
      .from('notifications' as any)
      .select('id, type, title, body, read, created_at, reference_id, reference_type')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50)
    const rows = (data ?? []) as NotifRow[]
    setNotifs(rows)
    setNotifsLoading(false)
    if (rows.some(n => !n.read)) {
      await supabase
        .from('notifications' as any)
        .update({ read: true })
        .eq('user_id', user.id)
        .eq('read', false)
      setUnreadCount(0)
      setNotifs(prev => prev.map(n => ({ ...n, read: true })))
    }
  }, [user?.id])

  const openNotifPanel = useCallback(() => {
    setShowNotifPanel(true)
    fetchNotifications()
  }, [fetchNotifications])

  // Show push permission prompt — re-appears after 3-day snooze
  useEffect(() => {
    if (!user?.id) return
    if (typeof window === 'undefined') return
    const { shouldShowPushPrompt } = require('@/lib/pushPrompt') as typeof import('@/lib/pushPrompt')
    if (!shouldShowPushPrompt()) return
    const t = setTimeout(() => setShowPushPrompt(true), 3000)
    return () => clearTimeout(t)
  }, [user?.id])

  const notifNavTarget = (n: NotifRow): string => {
    if (n.type === 'like' || n.type === 'match') return '/likes'
    if (n.type === 'message') return '/chat'
    if (n.type === 'booking') return '/bookings'
    if (n.type === 'coins') return '/me/earnings'
    return '/feed'
  }

  // ── VideoEditor handlers
  const handleOpenEditor = (file: File) => {
    setEditorError('')
    setEditorFile(file)
    setShowVideoEditor(true)
  }

  const handleEditorComplete = async (metadata: VideoMetadata) => {
    if (editorUploading) return
    setEditorUploading(true)
    setEditorProgress(0)
    setEditorError('')
    window.__collabxUploading = true
    try {
      const stream = await uploadVideoToStream(metadata.file, setEditorProgress)
      const response = await authenticatedPost('/api/stream/manage-reel', {
        action: 'create',
        videoUrl: stream.videoUrl,
        thumbnailUrl: stream.thumbnailUrl,
        caption: metadata.caption || null,
        trimStart: metadata.trimStart,
        trimEnd: metadata.trimEnd,
        filterName: metadata.filterName,
        textOverlays: metadata.textOverlays,
        musicUrl: metadata.musicUrl || null,
        musicTitle: metadata.musicTitle || null,
        speed: metadata.speed,
        originalVolume: metadata.originalVolume,
        musicVolume: metadata.musicVolume,
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error ?? 'Could not publish Reel')
      setEditorProgress(100)
      setShowVideoEditor(false)
      setEditorFile(null)
      setShowUpload(false)
      showToast('Reel published!')
      reloadFeed()
    } catch (e: any) {
      setEditorError(e?.message ?? 'Upload failed')
    } finally {
      window.__collabxUploading = false
      setEditorUploading(false)
    }
  }

  const handleEditorCancel = () => {
    if (editorUploading) return
    setShowVideoEditor(false)
    setEditorFile(null)
    setEditorError('')
  }

  // ── Handle return from Stripe token checkout
  useTokenPurchaseReturn(user?.id, setTokenBalance, showToast)

  // ── Buy tokens via Stripe checkout
  const buyTokens = useCallback(async (pkg: TokenPackage) => {
    if (buyingTokenId || !user) return
    setBuyingTokenId(pkg.id)
    try {
      const res = await authenticatedPost('/api/checkout/tokens', { packageId: pkg.id, returnPath: '/feed' })
      const json = await res.json()
      if (json.url) {
        goExternal(json.url)
      } else {
        showToast(json.error ?? 'Checkout failed')
        setBuyingTokenId(null)
      }
    } catch {
      showToast('Something went wrong')
      setBuyingTokenId(null)
    }
  }, [buyingTokenId, user, showToast])

  // ── usePageData: scored feed algorithm ────────────────────────────────────────
  const { data: feedData, status: feedStatus, reload: reloadFeed } = usePageData<{
    reels: FeedReel[]
    hasRoster: boolean
    rosterIds: string[]
    likedIds: string[]
    savedIds: string[]
    usingSeenFallback?: boolean
  }>('cx_feed_cache_v2', async () => {
    if (authLoading || !user) notReady()
    {
    const [feedRes, rosterCountRes, likedRes, tokenRes, savedRes, overrideRes] = await Promise.all([
      qt<any>((supabase as any).rpc('get_reel_feed', { p_limit: 200 }), 5000, 'feed.secure'),
      qt(supabase.from('roster').select('id', { count: 'exact', head: true }).eq('fan_id', user.id).in('status', ['trial', 'subscribed']), 3000, 'feed.roster-count'),
      qt(supabase.from('likes').select('reference_id').eq('user_id', user.id).eq('reference_type', 'reel').limit(500), 3000, 'feed.myliked'),
      qt(supabase.from('tokens').select('balance, total_earned').eq('user_id', user.id).maybeSingle(), 3000, 'feed.tokens'),
      qt<any>((supabase as any).from('saved_reels').select('reel_id').eq('user_id', user.id).limit(500), 3000, 'feed.saved'),
      authenticatedGet('/api/content-overrides').then(response => response.ok ? response.json() : { reels: [], campaignReels: [] }).catch(() => ({ reels: [], campaignReels: [] })),
    ])
    if (feedRes.error) throw feedRes.error
    const payload = feedRes.data as any
    const rows = Array.isArray(payload?.reels) ? payload.reels : []
    const overrides = Array.isArray(overrideRes?.reels) ? overrideRes.reels : []
    const campaigns = Array.isArray(overrideRes?.campaignReels) ? overrideRes.campaignReels : []
    const mergedRows = [...overrides, ...rows.filter((row: any) => !overrides.some((override: any) => override.id === row.id))]
    hasMoreRef.current = false
    setTokenBalance((tokenRes.data as any)?.balance ?? 0)
    const placed = [...overrides.map(mapFeedReel), ...interleaveReelPools(mergedRows.filter((row: any) => !overrides.some((override: any) => override.id === row.id)))]
    for (const campaign of campaigns.sort((a: any, b: any) => a.admin_campaign_position - b.admin_campaign_position)) placed.splice(Math.min(placed.length, campaign.admin_campaign_position), 0, mapFeedReel(campaign))
    return {
      reels: placed,
      hasRoster: ((rosterCountRes as any).count ?? 0) > 0,
      rosterIds: [],
      likedIds: ((likedRes.data ?? []) as any[]).map((l: any) => l.reference_id),
      savedIds: ((savedRes.data ?? []) as any[]).map((s: any) => s.reel_id),
      usingSeenFallback: Boolean(payload?.using_seen_fallback),
    }
    }

    /* Legacy scored feed retained temporarily for rollback reference. The
       authoritative return above is the only authenticated production path. */
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()

    // Stage 1 (parallel): roster + user's liked reel IDs + tokens + saved + seen
    const [rosterRes, myLikedReelsRes, tokRes, savedRes, seenRes] = await Promise.all([
      qt(supabase.from('roster').select('creator_id').eq('fan_id', user.id).in('status', ['trial', 'subscribed']), 3000, 'feed.roster'),
      qt(supabase.from('likes').select('reference_id').eq('user_id', user.id).eq('reference_type', 'reel').limit(300), 3000, 'feed.myliked'),
      qt(supabase.from('tokens').select('balance, total_earned').eq('user_id', user.id).maybeSingle(), 3000, 'feed.tokens'),
      qt<any>((supabase as any).from('saved_reels').select('reel_id').eq('user_id', user.id).limit(500), 3000, 'feed.saved'),
      qt<any>((supabase as any).from('seen_reels').select('reel_id').eq('user_id', user.id).gte('seen_at', thirtyDaysAgo).limit(1000), 3000, 'feed.seen'),
    ])

    const rosterIds: string[] = ((rosterRes.data ?? []) as any[]).map(r => r.creator_id)
    const likedReelIds: string[] = ((myLikedReelsRes.data ?? []) as any[]).map((l: any) => l.reference_id)

    // Stage 2 (parallel): creator IDs from liked reels + admin-pinned reels
    const [likedCreatorRes, pinnedRes] = await Promise.all([
      likedReelIds.length > 0
        ? qt(supabase.from('reels').select('creator_id').in('id', likedReelIds.slice(0, 100)), 3000, 'feed.liked_creators')
        : Promise.resolve({ data: [] as any[], error: null }),
      qt<any>(
        (supabase as any).from('reels')
          .select('id, creator_id, video_url, thumbnail_url, caption, token_count, like_count, comment_count, created_at, filter_name, text_overlays, speed, original_volume, music_title, is_admin_pinned, profiles!creator_id(display_name, avatar_url, cx_verified)')
          .eq('is_admin_pinned', true)
          .limit(5),
        3000, 'feed.pinned',
      ),
    ])

    const likedCreatorIds = [...new Set(((likedCreatorRes.data ?? []) as any[]).map((r: any) => r.creator_id))]
      .filter((id: string) => id !== user.id && !rosterIds.includes(id))

    const allCreatorIds = [...new Set([...rosterIds, ...likedCreatorIds])].filter(id => id !== user.id)

    const emptyReturn = { reels: [], hasRoster: rosterIds.length > 0, rosterIds: [], likedIds: likedReelIds, savedIds: ((savedRes.data ?? []) as any[]).map((s: any) => s.reel_id) }
    if (!allCreatorIds.length && !(pinnedRes.data ?? []).length) return emptyReturn

    // Stage 3: main reels fetch
    const reelsRes = allCreatorIds.length > 0
      ? await qt(supabase.from('reels').select(
          'id, creator_id, video_url, thumbnail_url, caption, token_count, like_count, comment_count, created_at, filter_name, text_overlays, speed, original_volume, music_title, profiles!creator_id(display_name, avatar_url, cx_verified)',
        ).in('creator_id', allCreatorIds).order('created_at', { ascending: false }).limit(80), 3000, 'feed.reels')
      : { data: [] as any[], error: null }

    // Build lookup sets
    const rosterIdSet = new Set(rosterIds)
    const seenIdSet = new Set((!seenRes.error ? (seenRes.data ?? []) as any[] : []).map((s: any) => s.reel_id))
    const likedReelIdSet = new Set(likedReelIds)

    // Combine admin-pinned + roster/liked-creator reels, dedup by id
    const pinnedReels = (!pinnedRes.error ? (pinnedRes.data ?? []) as any[] : []).map((r: any) => ({ ...r, _admin_pinned: true }))
    const allRaw = [...pinnedReels, ...((reelsRes.data ?? []) as any[])]
      .filter((r: any) => r.video_url)
      .filter((r: any, i: number, arr: any[]) => arr.findIndex((x: any) => x.id === r.id) === i)

    // Score each reel
    const scored = allRaw.map((r: any) => {
      let score = 0
      if (r._admin_pinned || r.is_admin_pinned) score += 10000
      if (!seenIdSet.has(r.id)) score += 2000
      if (likedReelIdSet.has(r.id)) score += 500         // user already liked this specific reel
      if (rosterIdSet.has(r.creator_id)) score += 1000
      const ageDays = (Date.now() - new Date(r.created_at).getTime()) / 86400000
      score += Math.max(0, 300 - ageDays * 5)
      if (seenIdSet.has(r.id)) score -= 3000
      return { r, score }
    })
    scored.sort((a, b) => b.score - a.score)

    const mapReel = (r: any): FeedReel => ({
      id: r.id,
      creator_id: r.creator_id,
      video_url: r.video_url ?? null,
      thumbnail_url: r.thumbnail_url ?? null,
      caption: r.caption ?? null,
      token_count: r.token_count ?? 0,
      like_count: r.like_count ?? 0,
      comment_count: r.comment_count ?? 0,
      created_at: r.created_at,
      display_name: r.profiles?.display_name ?? null,
      avatar_url: r.profiles?.avatar_url ?? null,
      cx_verified: r.profiles?.cx_verified ?? null,
      filter_name: r.filter_name ?? null,
      text_overlays: r.text_overlays ?? null,
      speed: r.speed ?? null,
      original_volume: r.original_volume ?? null,
      music_title: r.music_title ?? null,
    })

    hasMoreRef.current = allCreatorIds.length > 0
    setTokenBalance((tokRes.data as any)?.balance ?? 0)

    return {
      reels: scored.slice(0, 20).map(({ r }) => mapReel(r)),
      hasRoster: rosterIds.length > 0,
      rosterIds: allCreatorIds,
      likedIds: likedReelIds,
      savedIds: ((savedRes.data ?? []) as any[]).map((s: any) => s.reel_id),
    }
  }, [user?.id, tabEntry], { replaceWithEmpty: true, persist: false })

  useEffect(() => {
    if (!feedData) return
    let nextReels = feedData.reels
    if (!feedData.usingSeenFallback && user?.id) {
      try {
        const localSeen = new Set<string>(JSON.parse(localStorage.getItem(`cx_seen_reels:${user.id}`) ?? '[]'))
        nextReels = feedData.reels.filter(reel => !localSeen.has(reel.id))
      } catch {}
    }
    if (locationFilter) {
      const normalizedLocation = locationFilter.trim().toLocaleLowerCase()
      nextReels = nextReels.filter(reel => reel.city?.trim().toLocaleLowerCase() === normalizedLocation)
    }
    setReels(nextReels)
    setHasRoster(feedData.hasRoster)
    rosterIdsRef.current = feedData.rosterIds
    setLikedIds(new Set(feedData.likedIds ?? []))
    setSavedIds(new Set(feedData.savedIds ?? []))
  }, [feedData, user?.id, locationFilter])

  const feedLoading = feedStatus === 'loading' && reels.length === 0

  // ── Fetch additional reels pages (load more only)
  const fetchReels = useCallback(
    async (creatorIds: string[], offset: number) => {
      if (!creatorIds.length) { isFetchingRef.current = false; setLoadingMore(false); return }
      try {
        const { data } = await qt(supabase
          .from('reels')
          .select(
            'id, creator_id, video_url, thumbnail_url, caption, token_count, like_count, created_at,' +
              ' filter_name, text_overlays, speed, original_volume, music_title,' +
              ' profiles!creator_id(display_name, avatar_url, cx_verified)',
          )
          .in('creator_id', creatorIds)
          .order('created_at', { ascending: false })
          .range(offset, offset + 19), 'feed.reels')

        const mapped: FeedReel[] = ((data ?? []) as any[]).map(r => ({
          id: r.id,
          creator_id: r.creator_id,
          video_url: r.video_url ?? null,
          thumbnail_url: r.thumbnail_url ?? null,
          caption: r.caption ?? null,
          token_count: r.token_count ?? 0,
          like_count: r.like_count ?? 0,
          comment_count: r.comment_count ?? 0,
          created_at: r.created_at,
          display_name: r.profiles?.display_name ?? null,
          avatar_url: r.profiles?.avatar_url ?? null,
          cx_verified: r.profiles?.cx_verified ?? null,
          filter_name: r.filter_name ?? null,
          text_overlays: r.text_overlays ?? null,
          speed: r.speed ?? null,
          original_volume: r.original_volume ?? null,
          music_title: r.music_title ?? null,
        }))

        hasMoreRef.current = mapped.length === 20
        setReels(prev => [...prev, ...mapped])
      } catch (err) {
        const fe = err as any
        console.warn('[Feed] fetchReels failed — code:', fe?.code, 'message:', fe?.message, 'details:', fe?.details, 'raw:', fe)
      } finally {
        isFetchingRef.current = false
        setLoadingMore(false)
      }
    },
    [],
  )

  // ── Real-time token balance
  useEffect(() => {
    if (!user) return
    const handle = createManagedChannel('token-balance-' + user.id, (ch) => {
      ch.on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'tokens', filter: `user_id=eq.${user.id}` },
        (payload: any) => { setTokenBalance((payload.new as any).balance ?? 0) },
      ).subscribe()
    })
    return () => handle.unregister()
  }, [user?.id])

  // ── Real-time likes
  useEffect(() => {
    if (!user) return
    const handle = createManagedChannel('feed-likes', (ch) => {
      ch.on('postgres_changes', {
        event: '*', schema: 'public', table: 'likes',
        filter: 'reference_type=eq.reel',
      }, (payload: any) => {
        const reelId = (payload.new as any)?.reference_id || (payload.old as any)?.reference_id
        if (!reelId) return
        setReels(prev => prev.map(r => {
          if (r.id !== reelId) return r
          const delta = payload.eventType === 'INSERT' ? 1 : payload.eventType === 'DELETE' ? -1 : 0
          return { ...r, like_count: Math.max(0, (r.like_count ?? 0) + delta) }
        }))
        const eventUserId = (payload.new as any)?.user_id ?? (payload.old as any)?.user_id
        if (eventUserId === user.id) {
          setLikeDelta(prev => { const next = { ...prev }; delete next[reelId]; return next })
        }
      }).subscribe()
    })
    return () => handle.unregister()
  }, [user?.id])

  // ── Set up a single video by index (idempotent, ref-based) ───────────────────
  const setupVideoAtIdx = useCallback((idx: number) => {
    const reel = reelsRef.current[idx]
    const video = videoRefs.current[idx]
    if (!reel || !video || !reel.video_url) return
    // Skip if already wired up
    if (hlsInstancesRef.current[idx] || video.src) return
    if (Hls.isSupported() && reel.video_url.includes('.m3u8')) {
      const hls = new Hls()
      hlsInstancesRef.current[idx] = hls
      hls.loadSource(reel.video_url)
      hls.attachMedia(video)
    } else {
      video.src = reel.video_url
    }
    video.playbackRate = reel.speed ?? 1
    video.volume = reel.original_volume ?? 1
  }, [])

  // ── HLS.js setup — only initialise current ± 1 window, load rest on scroll
  useEffect(() => {
    // Tear down stale instances from a previous reels batch
    hlsInstancesRef.current.forEach(h => h?.destroy())
    hlsInstancesRef.current = []
    videoRefs.current.forEach(v => { if (v && v.src) { v.pause(); v.removeAttribute('src'); v.load() } })
    // Initialise the first visible window only
    const cur = currentIdxRef.current
    for (let i = Math.max(0, cur - 1); i <= Math.min(reels.length - 1, cur + 2); i++) {
      setupVideoAtIdx(i)
    }
    return () => {
      hlsInstancesRef.current.forEach(h => h?.destroy())
      hlsInstancesRef.current = []
    }
  }, [reels, setupVideoAtIdx])

  // ── IntersectionObserver: autoplay visible video + track seen
  useEffect(() => {
    const seenRecordedIds = seenRecordedIdsRef.current
    const observer = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          const video = entry.target as HTMLVideoElement
          if (entry.isIntersecting) {
            video.play().catch(() => {})
            const campaignId = video.dataset.campaignId
            if (campaignId) void (supabase as any).rpc('record_marketing_event', { p_campaign_id: campaignId, p_event: 'impression' })
            const uid = userIdRef.current
            const reelId = video.dataset.reelId
            if (uid && reelId && !seenRecordedIds.has(reelId)) {
              seenRecordedIds.add(reelId)
              try {
                const key = `cx_seen_reels:${uid}`
                const ids = new Set<string>(JSON.parse(localStorage.getItem(key) ?? '[]'))
                ids.add(reelId)
                localStorage.setItem(key, JSON.stringify([...ids].slice(-500)))
              } catch {}
              const rollbackSeen = () => {
                seenRecordedIds.delete(reelId)
                try {
                  const key = `cx_seen_reels:${uid}`
                  const ids = new Set<string>(JSON.parse(localStorage.getItem(key) ?? '[]'))
                  ids.delete(reelId)
                  localStorage.setItem(key, JSON.stringify([...ids]))
                } catch {}
              }
              void (supabase as any).rpc('record_reel_seen', { p_reel_id: reelId })
                .then(({ error }: any) => { if (error) rollbackSeen() }, rollbackSeen)
            }
          } else {
            video.pause()
          }
        })
      },
      { threshold: 0.7 },
    )
    videoRefs.current.forEach(v => { if (v) observer.observe(v) })
    return () => {
      observer.disconnect()
      videoRefs.current.forEach(v => v?.pause())
    }
  }, [reels])

  // ── Visibilitychange: resume active video on tab return
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      const videoEls = document.querySelectorAll('[data-feed-video]')
      videoEls.forEach((v: any) => {
        const rect = v.getBoundingClientRect()
        const inView = rect.top >= -window.innerHeight * 0.5 && rect.top <= window.innerHeight * 0.5
        if (inView) v.play().catch(() => {})
        else v.pause()
      })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  const currentIdxRef = useRef(0)

  // A bottom-tab return is a new Feed session, while ordinary PWA background
  // resume preserves the current Reel. Cover both remounted and retained route
  // trees: storage covers remount; the custom event covers a retained tree.
  useEffect(() => {
    const onTabEntry = (event: Event) => {
      const detail = (event as CustomEvent<{ href?: string; entry?: string }>).detail
      if (detail?.href === '/feed' && detail.entry) setTabEntry(detail.entry)
    }
    window.addEventListener('cx-tab-entry', onTabEntry)
    return () => window.removeEventListener('cx-tab-entry', onTabEntry)
  }, [])

  useEffect(() => {
    hlsInstancesRef.current.forEach(instance => instance?.destroy())
    hlsInstancesRef.current = []
    videoRefs.current.forEach(video => {
      if (!video) return
      video.pause()
      video.removeAttribute('src')
      video.load()
    })
    currentIdxRef.current = 0
    if (containerRef.current) containerRef.current.scrollTop = 0
    setReels([])
  }, [tabEntry])

  // ── Scroll → lazy-load adjacent videos + load more pages
  const handleScroll = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    const idx = Math.round(el.scrollTop / window.innerHeight)
    currentIdxRef.current = idx
    // Initialise the window around the new position
    for (let i = Math.max(0, idx - 1); i <= Math.min(reelsLengthRef.current - 1, idx + 2); i++) {
      setupVideoAtIdx(i)
    }
    if (
      !isFetchingRef.current &&
      hasMoreRef.current &&
      idx >= reelsLengthRef.current - 2 &&
      rosterIdsRef.current.length > 0
    ) {
      isFetchingRef.current = true
      setLoadingMore(true)
      void fetchReels(rosterIdsRef.current, reelsLengthRef.current)
    }
  }, [fetchReels, setupVideoAtIdx])

  // ── Like toggle
  const handleLike = useCallback(
    (reel: FeedReel) => {
      if (!user) return
      const isLiked = likedIds.has(reel.id)
      // Optimistic update
      setLikedIds(prev => {
        const next = new Set(prev)
        if (isLiked) next.delete(reel.id)
        else next.add(reel.id)
        return next
      })
      setLikeDelta(prev => ({ ...prev, [reel.id]: (prev[reel.id] ?? 0) + (isLiked ? -1 : 1) }))
      if (isLiked) {
        void supabase
          .from('likes')
          .delete()
          .eq('user_id', user.id)
          .eq('reference_id', reel.id)
          .eq('reference_type', 'reel')
          .then(() => {}, () => {
            setLikedIds(prev => { const next = new Set(prev); next.add(reel.id); return next })
            setLikeDelta(prev => ({ ...prev, [reel.id]: (prev[reel.id] ?? 0) + 1 }))
            showToast('Could not unlike — try again')
          })
      } else {
        void (supabase as any)
          .from('likes')
          .upsert(
            { user_id: user.id, reference_id: reel.id, reference_type: 'reel' },
            { onConflict: 'user_id,reference_id,reference_type', ignoreDuplicates: true },
          )
          .then(() => {}, () => {
            setLikedIds(prev => { const next = new Set(prev); next.delete(reel.id); return next })
            setLikeDelta(prev => ({ ...prev, [reel.id]: (prev[reel.id] ?? 0) - 1 }))
            showToast('Could not like — try again')
          })
      }
    },
    [user, likedIds],
  )

  // ── Tip: optimistic update + debounced batch commit
  const handleTip = useCallback(
    (reel: FeedReel) => {
      if (!user) return
      if (tokenBalance <= 0) { setShowTokenPopup(true); return }

      setTokenBalance(b => Math.max(0, b - REEL_GIFT_COST))
      setSessionTips(prev => ({ ...prev, [reel.id]: (prev[reel.id] ?? 0) + REEL_GIFT_COST }))
      setTipAnim(prev => ({ ...prev, [reel.id]: (prev[reel.id] ?? 0) + 1 }))
      const coinId = ++coinIdRef.current
      const coinX = (Math.random() * 60) - 30
      const coinY = (Math.random() * 20)
      setCoinAnimations(prev => [...prev, { id: coinId, x: coinX, y: coinY }])
      setTimeout(() => setCoinAnimations(prev => prev.filter(c => c.id !== coinId)), 1200)

      pendingTipsRef.current[reel.id] = (pendingTipsRef.current[reel.id] ?? 0) + REEL_GIFT_COST
      clearTimeout(tipTimerRef.current[reel.id])
      tipTimerRef.current[reel.id] = setTimeout(async () => {
        const amount = pendingTipsRef.current[reel.id] ?? 0
        if (amount <= 0 || !user) return
        pendingTipsRef.current[reel.id] = 0

        const { error: rpcErr } = await supabase.rpc('transfer_tokens' as any, {
          p_to_user_id: reel.creator_id,
          p_amount: amount,
          p_type: 'tip',
          p_reference_id: reel.id,
          p_reference_type: 'reel',
        })
        if (rpcErr) {
          setTokenBalance(b => b + amount)
          const msg = (rpcErr as any)?.message?.toLowerCase?.() ?? ''
          showToast(msg.includes('insufficient') ? 'Not enough tokens' : 'Tip failed — try again')
        }
      }, 500)
    },
    [user, tokenBalance, showToast],
  )

  // ── Save / bookmark reel
  const handleSave = useCallback(async (reel: FeedReel) => {
    if (!user) return
    const isSaved = savedIds.has(reel.id)
    setSavedIds(prev => {
      const next = new Set(prev)
      if (isSaved) next.delete(reel.id); else next.add(reel.id)
      return next
    })
    if (isSaved) {
      await (supabase as any).from('saved_reels').delete().eq('user_id', user.id).eq('reel_id', reel.id).then(() => {}, () => {
        setSavedIds(prev => { const next = new Set(prev); next.add(reel.id); return next })
        showToast('Could not unsave — try again')
      })
    } else {
      await (supabase as any).from('saved_reels').upsert({ user_id: user.id, reel_id: reel.id }, { onConflict: 'user_id,reel_id' }).then(() => {}, () => {
        setSavedIds(prev => { const next = new Set(prev); next.delete(reel.id); return next })
        showToast('Could not save — try again')
      })
    }
  }, [user, savedIds])

  // ── Video pointer: hold = 2× speed ───────────────────────────────────────────
  const handleVideoPointerDown = useCallback((_reel: FeedReel, idx: number) => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current)
    justFinishedHoldRef.current = false
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null
      const video = videoRefs.current[idx]
      if (!video) return
      originalSpeedRef.current[idx] = video.playbackRate
      video.playbackRate = 2
      holdingIdxRef.current = idx
      setHoldingIdx(idx)
    }, 500)
  }, [])

  const handleVideoPointerUp = useCallback((_reel: FeedReel, idx: number) => {
    if (holdTimerRef.current) { clearTimeout(holdTimerRef.current); holdTimerRef.current = null }
    if (holdingIdxRef.current === idx) {
      const video = videoRefs.current[idx]
      if (video) video.playbackRate = originalSpeedRef.current[idx] ?? 1
      holdingIdxRef.current = null
      setHoldingIdx(null)
      justFinishedHoldRef.current = true
      setTimeout(() => { justFinishedHoldRef.current = false }, 80)
    }
  }, [])

  // ── Video click → mute (single) / like (double) ────────────────────────────
  const handleVideoClick = useCallback(
    (reel: FeedReel, idx: number) => {
      if (justFinishedHoldRef.current) { justFinishedHoldRef.current = false; return }
      const now = Date.now()
      const last = lastTapRef.current
      if (last && last.idx === idx && now - last.time < 300) {
        lastTapRef.current = null
        if (singleTapTimerRef.current) { clearTimeout(singleTapTimerRef.current); singleTapTimerRef.current = null }
        if (!likedIds.has(reel.id)) handleLike(reel)
        setDoubleTapAnim(prev => ({ ...prev, [reel.id]: (prev[reel.id] ?? 0) + 1 }))
      } else {
        lastTapRef.current = { idx, time: now }
        if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current)
        singleTapTimerRef.current = setTimeout(() => {
          lastTapRef.current = null
          const video = videoRefs.current[idx]
          if (!video) return
          const nowMuted = !video.muted
          video.muted = nowMuted
          const key = Date.now()
          setMuteAnim(prev => ({ ...prev, [reel.id]: { muted: nowMuted, key } }))
          setTimeout(() => {
            setMuteAnim(prev => {
              if (prev[reel.id]?.key !== key) return prev
              const n = { ...prev }; delete n[reel.id]; return n
            })
          }, 700)
        }, 260)
      }
    },
    [likedIds, handleLike],
  )

  // ── Booking via fox icon
  const handleBook = useCallback((reel: FeedReel) => {
    setBookingReel(reel)
    setBookingListing(null)
    supabase
      .from('creator_listings')
      .select('accept_bookings, agency_rates, fan_rates, creator_rates, booking_audience')
      .eq('profile_id', reel.creator_id)
      .maybeSingle()
      .then(
        ({ data }) => {
          if (!data || (data as any).accept_bookings === false) {
            setBookingReel(null)
            setBookingListing(null)
            showToast('This creator is not accepting bookings')
            return
          }
          setBookingListing({
            acceptBookings: true,
            agencyRates: normalizeRates((data as any)?.agency_rates),
            fanRates: normalizeRates((data as any)?.fan_rates),
            creatorRates: normalizeRates((data as any)?.creator_rates),
            bookingAudience: (data as any)?.booking_audience ?? null,
            availableNow: false,
          })
        },
        () => {
          setBookingReel(null)
          setBookingListing(null)
          showToast('Bookings are unavailable right now')
        },
      )
  }, [showToast])

  // ── Share reel link ────────────────────────────────────────────────────────
  const handleShare = useCallback(async (reel: FeedReel) => {
    const url = `${window.location.origin}/reels/${reel.id}`
    if (navigator.share) {
      await navigator.share({ url, title: reel.display_name ? `${reel.display_name} on CollabX` : 'CollabX' }).catch(() => {})
    } else {
      await navigator.clipboard.writeText(url).catch(() => {})
      showToast('Link copied!')
    }
  }, [showToast])

  // ── Auth / loading gates ───────────────────────────────────────────────────

  if (authLoading) return <FeedSkeleton />

  if (!user) {
    return (
      <div
        style={{
          minHeight: '100dvh',
          background: 'var(--bg)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '40px 24px',
          textAlign: 'center',
        }}
      >
        <img
          src="/fox-logo.png"
          width="56"
          height="56"
          style={{ objectFit: 'contain', marginBottom: '24px' }}
          alt=""
        />
        <h1
          style={{
            fontFamily: 'Georgia, serif',
            fontStyle: 'italic',
            fontWeight: 300,
            fontSize: '26px',
            color: 'var(--text)',
            marginBottom: '10px',
          }}
        >
          Your Feed
        </h1>
        <p
          style={{
            fontSize: '14px',
            color: 'var(--text-muted)',
            fontFamily: 'Inter, sans-serif',
            maxWidth: '260px',
            lineHeight: 1.6,
            marginBottom: '28px',
          }}
        >
          Sign in to see exclusive reels from creators on your Roster.
        </p>
        <button
          onClick={() => router.push('/signin')}
          style={{
            padding: '13px 32px',
            borderRadius: '12px',
            border: 'none',
            background: 'var(--teal)',
            color: '#fff',
            fontFamily: 'Inter, sans-serif',
            fontWeight: 500,
            fontSize: '15px',
            cursor: 'pointer',
          }}
        >
          Sign In
        </button>
      </div>
    )
  }

  if (feedLoading) return <FeedSkeleton />

  if (feedStatus === 'error' && reels.length === 0) {
    if (readinessStatus !== 'ready') return <FeedSkeleton />
    return (
      <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 24px', textAlign: 'center' }}>
        <img src="/fox-logo.png" width="56" height="56" style={{ objectFit: 'contain', marginBottom: '24px', opacity: 0.5 }} alt="" />
        <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Something went wrong</p>
        <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', maxWidth: '260px', lineHeight: 1.6, marginBottom: '24px' }}>Check your connection and try again</p>
        <button onClick={reloadFeed} style={{ padding: '12px 28px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontFamily: 'Inter, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer' }}>Retry</button>
      </div>
    )
  }

  if (!hasRoster) {
    if (readinessStatus !== 'ready') return <FeedSkeleton />
    return (
      <div
        style={{
          minHeight: '100dvh',
          background: 'var(--bg)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '40px 24px',
          textAlign: 'center',
        }}
      >
        <img
          src="/fox-logo.png"
          width="56"
          height="56"
          style={{ objectFit: 'contain', marginBottom: '24px', opacity: 0.5 }}
          alt=""
        />
        <h1
          style={{
            fontFamily: 'Georgia, serif',
            fontStyle: 'italic',
            fontWeight: 300,
            fontSize: '24px',
            color: 'var(--text)',
            marginBottom: '10px',
          }}
        >
          Your Feed is empty
        </h1>
        <p
          style={{
            fontSize: '14px',
            color: 'var(--text-muted)',
            fontFamily: 'Inter, sans-serif',
            maxWidth: '280px',
            lineHeight: 1.6,
            marginBottom: '28px',
          }}
        >
          Add creators to your Roster on Discover to unlock their content here.
        </p>
        <button
          onClick={() => router.push('/discover')}
          style={{
            padding: '13px 24px',
            borderRadius: '12px',
            border: 'none',
            background: 'var(--teal)',
            color: '#fff',
            fontFamily: 'Inter, sans-serif',
            fontWeight: 500,
            fontSize: '15px',
            cursor: 'pointer',
          }}
        >
          Discover Creators →
        </button>
      </div>
    )
  }

  if (!reels.length) {
    if (readinessStatus !== 'ready') return <FeedSkeleton />
    return (
      <div
        style={{
          minHeight: '100dvh',
          background: 'var(--bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '40px 24px',
          textAlign: 'center',
        }}
      >
        <p
          style={{
            fontSize: '15px',
            color: 'var(--text-muted)',
            fontFamily: 'Inter, sans-serif',
            maxWidth: '260px',
            lineHeight: 1.6,
          }}
        >
          {locationFilter ? `No reels from ${locationFilter} are available in your Feed.` : 'No reels from your roster yet. Check back soon!'}
        </p>
        {locationFilter && (
          <button onClick={() => {
            setLocationFilter('')
            try { if (user?.id) localStorage.removeItem(`cx_feed_location:${user.id}`) } catch {}
          }} style={{ marginTop: '18px', padding: '11px 20px', borderRadius: '999px', border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--text)', fontFamily: 'Inter, sans-serif', cursor: 'pointer' }}>
            Show all locations
          </button>
        )}
      </div>
    )
  }

  const NAV_H = 'calc(68px + env(safe-area-inset-bottom))'
  const MAX_CAP = 80
  const availableLocations = [...new Set((feedData?.reels ?? []).map(reel => reel.city?.trim()).filter((city): city is string => Boolean(city)))]
    .sort((a, b) => a.localeCompare(b))
  const chooseLocation = (city: string) => {
    setLocationFilter(city)
    setShowLocationFilter(false)
    currentIdxRef.current = 0
    if (containerRef.current) containerRef.current.scrollTop = 0
    try {
      if (user?.id) {
        if (city) localStorage.setItem(`cx_feed_location:${user.id}`, city)
        else localStorage.removeItem(`cx_feed_location:${user.id}`)
      }
    } catch {}
  }

  return (
    <>
      <style>{GLOBAL_CSS}</style>
      <PurchaseCelebration purchase={confirmedPurchase} onClose={clearConfirmedPurchase} />

      {/* Top-right: entitlements + search + notifications */}
      <div
        style={{
          position: 'fixed',
          top: 'calc(14px + env(safe-area-inset-top))',
          right: '14px',
          zIndex: 50,
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
        }}
      >
        <EntitlementControls
          summary={entitlements}
          mode={entitlementMode}
          setMode={setEntitlementMode}
          reload={reloadEntitlements}
          onMessage={message => setToast(message)}
          returnPath="/feed"
          dark
        />
        {/* Location filter */}
        <button
          onClick={() => setShowLocationFilter(true)}
          style={{ background: locationFilter ? 'rgba(155,111,232,0.8)' : 'rgba(0,0,0,0.32)', border: '1px solid rgba(255,255,255,0.24)', borderRadius: '999px', cursor: 'pointer', padding: '6px', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 5px rgba(0,0,0,0.75)' }}
          aria-label={locationFilter ? `Feed location: ${locationFilter}` : 'Filter Feed by location'}
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>
          </svg>
        </button>
        {/* Notifications bell */}
        <button
          onClick={openNotifPanel}
          style={{ background: 'rgba(0,0,0,0.36)', border: '1px solid rgba(255,255,255,0.24)', borderRadius: '999px', cursor: 'pointer', padding: '6px', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', boxShadow: '0 1px 5px rgba(0,0,0,0.75)' }}
          aria-label="Notifications"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
          </svg>
          {unreadCount > 0 && (
            <div style={{ position: 'absolute', top: '4px', right: '4px', width: '8px', height: '8px', borderRadius: '50%', background: '#9B6FE8', border: '1.5px solid rgba(0,0,0,0.4)' }} />
          )}
        </button>
      </div>

      {/* CollabX branding */}
      <span
        style={{
          position: 'fixed',
          top: 'calc(18px + env(safe-area-inset-top))',
          left: '14px',
          zIndex: 50,
          fontFamily: 'Georgia, serif',
          fontStyle: 'italic',
          fontSize: '14px',
          color: 'rgba(255,255,255,0.35)',
          userSelect: 'none',
        }}
      >
        CollabX
      </span>

      {/* Full-screen scroll-snap container */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="feed-container"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1,
          overflowY: 'scroll',
          overflowX: 'hidden',
          scrollSnapType: 'y mandatory',
        }}
      >
        {reels.map((reel, idx) => {
          const isLiked = likedIds.has(reel.id)
          const totalTips = reel.token_count + (sessionTips[reel.id] ?? 0)
          const likeCount = (reel.like_count ?? 0) + (likeDelta[reel.id] ?? 0)
          const coinKey = tipAnim[reel.id] ?? 0
          const muteAnimEntry = muteAnim[reel.id]
          const dtKey = doubleTapAnim[reel.id]
          const captionExpanded = expandedCaptions.has(reel.id)

          return (
            <div
              key={reel.id}
              style={{
                height: '100dvh',
                position: 'relative',
                overflow: 'hidden',
                scrollSnapAlign: 'start',
                background: '#000',
              }}
            >
              {/* Thumbnail shown while video loads — prevents black frame */}
              {reel.thumbnail_url && (
                <img
                  src={reel.thumbnail_url}
                  alt=""
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    zIndex: 0,
                  }}
                />
              )}

              {/* Video */}
              {reel.video_url && (
                <video
                  ref={(el): void => { videoRefs.current[idx] = el }}
                  data-feed-video="1"
                  data-reel-id={reel.id}
                  data-campaign-id={reel.admin_campaign_id ?? undefined}
                  poster={reel.thumbnail_url ?? undefined}
                  loop
                  playsInline
                  preload="none"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    filter: getFilterCSS(reel.filter_name ?? 'normal'),
                    zIndex: 1,
                    touchAction: 'pan-y',
                  }}
                  onPointerDown={() => handleVideoPointerDown(reel, idx)}
                  onPointerUp={() => handleVideoPointerUp(reel, idx)}
                  onPointerLeave={() => handleVideoPointerUp(reel, idx)}
                  onClick={() => handleVideoClick(reel, idx)}
                />
              )}

              {/* Text overlays */}
              {reel.text_overlays?.map(o => (
                <div
                  key={o.id}
                  style={{ position: 'absolute', left: `${o.x}%`, top: `${o.y}%`, transform: 'translate(-50%, -50%)', color: o.color, fontSize: `${o.fontSize}px`, fontFamily: 'Inter, sans-serif', fontWeight: 700, textShadow: '0 1px 4px rgba(0,0,0,0.8)', zIndex: 4, pointerEvents: 'none', userSelect: 'none', whiteSpace: 'nowrap' }}
                >
                  {o.text}
                </div>
              ))}

              {/* Music ticker */}
              {reel.music_title && (
                <div style={{ position: 'absolute', bottom: `calc(${NAV_H} + 76px)`, left: 0, right: 0, zIndex: 4, overflow: 'hidden', height: '22px' }}>
                  <div style={{ display: 'inline-flex', whiteSpace: 'nowrap', animation: 'tickerScroll 14s linear infinite' }}>
                    <span style={{ color: 'rgba(255,255,255,0.75)', fontSize: '12px', fontFamily: 'Inter, sans-serif', padding: '0 40px' }}>♪ {reel.music_title} &nbsp;·&nbsp; ♪ {reel.music_title} &nbsp;·&nbsp;</span>
                    <span style={{ color: 'rgba(255,255,255,0.75)', fontSize: '12px', fontFamily: 'Inter, sans-serif', padding: '0 40px' }}>♪ {reel.music_title} &nbsp;·&nbsp; ♪ {reel.music_title} &nbsp;·&nbsp;</span>
                  </div>
                </div>
              )}

              {/* Thumbnail fallback */}
              {!reel.video_url && reel.thumbnail_url && (
                <img
                  src={reel.thumbnail_url}
                  alt=""
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                  }}
                />
              )}

              {/* Bottom gradient overlay */}
              <div
                style={{
                  position: 'absolute',
                  bottom: 0,
                  left: 0,
                  right: 0,
                  height: '60%',
                  background:
                    'linear-gradient(to top, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.28) 55%, transparent 100%)',
                  pointerEvents: 'none',
                  zIndex: 2,
                }}
              />

              {/* Mute animation */}
              {muteAnimEntry && <MuteAnim muted={muteAnimEntry.muted} key={muteAnimEntry.key} />}

              {/* Double-tap heart */}
              {dtKey !== undefined && dtKey > 0 && <DoubleTapHeart key={dtKey} />}

              {/* 2× speed indicator */}
              {holdingIdx === idx && (
                <div style={{ position: 'absolute', top: 'calc(env(safe-area-inset-top) + 14px)', left: '14px', zIndex: 10, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(6px)', borderRadius: '8px', padding: '4px 12px', color: '#fff', fontSize: '14px', fontWeight: 700, fontFamily: 'Inter, sans-serif', letterSpacing: '0.5px', pointerEvents: 'none' }}>
                  2×
                </div>
              )}

              {/* COLLAB button — top-right of reel, below fixed icon bar */}
              {user && reel.creator_id !== user.id && (
                <button
                  onClick={e => { e.stopPropagation(); handleBook(reel) }}
                  style={{
                    position: 'absolute',
                    top: 'calc(env(safe-area-inset-top) + 64px)',
                    right: '14px',
                    zIndex: 5,
                    background: 'rgba(0,0,0,0.45)',
                    backdropFilter: 'blur(10px)',
                    border: '1px solid rgba(255,255,255,0.32)',
                    borderRadius: '8px',
                    padding: '7px 12px',
                    color: '#fff',
                    fontSize: '11px',
                    fontWeight: 700,
                    fontFamily: 'Inter, sans-serif',
                    letterSpacing: '0.8px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    textTransform: 'uppercase',
                  }}
                  aria-label="Collab with creator"
                >
                  <img src="/fox-logo.png" width="14" height="14" style={{ borderRadius: '3px', objectFit: 'cover', flexShrink: 0 }} alt="" />
                  COLLAB
                </button>
              )}

              {/* Bottom-left: creator info + caption */}
              <div
                style={{
                  position: 'absolute',
                  bottom: NAV_H,
                  left: '14px',
                  right: '68px',
                  zIndex: 3,
                  paddingBottom: '4px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    marginBottom: '8px',
                    cursor: 'pointer',
                  }}
                  onClick={() => { if (reel.admin_campaign_id) void (supabase as any).rpc('record_marketing_event', { p_campaign_id: reel.admin_campaign_id, p_event: 'click' }); router.push(`/profile/${reel.creator_id}`) }}
                >
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '50%',
                      overflow: 'hidden',
                      border: '2px solid rgba(255,255,255,0.55)',
                      flexShrink: 0,
                    }}
                  >
                    {reel.avatar_url ? (
                      <img
                        src={reel.avatar_url}
                        alt=""
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          background: 'rgba(255,255,255,0.15)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <span
                          style={{
                            color: '#fff',
                            fontSize: '15px',
                            fontFamily: 'Georgia, serif',
                            fontStyle: 'italic',
                          }}
                        >
                          {reel.display_name?.[0]?.toUpperCase() ?? '?'}
                        </span>
                      </div>
                    )}
                  </div>
                  <span
                    style={{
                      color: '#fff',
                      fontSize: '14px',
                      fontWeight: 500,
                      fontFamily: 'Inter, sans-serif',
                      textShadow: '0 1px 4px rgba(0,0,0,0.6)',
                    }}
                  >
                    {reel.is_ad ? 'CollabX' : reel.display_name ?? 'Creator'}
                  </span>
                  {reel.is_ad && <span style={{ padding: '2px 5px', borderRadius: '4px', background: 'rgba(0,0,0,.55)', color: '#fff', fontSize: '9px' }}>Ad</span>}
                  {reel.cx_verified && <VerifiedBadge />}
                  {reel.city && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '3px 7px', borderRadius: '999px', background: 'rgba(0,0,0,0.38)', border: '1px solid rgba(255,255,255,0.22)', color: 'rgba(255,255,255,0.9)', fontSize: '10px', fontFamily: 'Inter, sans-serif', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '120px' }}>
                      <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
                      {reel.city}
                    </span>
                  )}
                </div>

                {reel.caption && (
                  <p
                    style={{
                      color: '#fff',
                      fontSize: '13px',
                      fontFamily: 'Inter, sans-serif',
                      lineHeight: 1.45,
                      textShadow: '0 1px 3px rgba(0,0,0,0.65)',
                      margin: 0,
                      wordBreak: 'break-word',
                    }}
                  >
                    {captionExpanded || reel.caption.length <= MAX_CAP
                      ? reel.caption
                      : reel.caption.slice(0, MAX_CAP)}
                    {!captionExpanded && reel.caption.length > MAX_CAP && (
                      <>
                        {'… '}
                        <span
                          onClick={() =>
                            setExpandedCaptions(prev => new Set([...prev, reel.id]))
                          }
                          style={{ color: 'rgba(255,255,255,0.65)', cursor: 'pointer' }}
                        >
                          more
                        </span>
                      </>
                    )}
                  </p>
                )}
              </div>

              {/* Bottom-right: action buttons */}
              <div
                style={{
                  position: 'absolute',
                  bottom: NAV_H,
                  right: '12px',
                  zIndex: 3,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '22px',
                  paddingBottom: '4px',
                }}
              >
                {/* Like */}
                <button
                  onClick={() => handleLike(reel)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '3px',
                  }}
                  aria-label={isLiked ? 'Unlike' : 'Like'}
                >
                  <svg
                    width="30"
                    height="30"
                    viewBox="0 0 24 24"
                    fill={isLiked ? '#EF4444' : 'none'}
                    stroke={isLiked ? '#EF4444' : '#fff'}
                    strokeWidth="2.25"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.95))' }}
                  >
                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                  </svg>
                  {likeCount > 0 && (
                    <span style={{ color: 'rgba(255,255,255,0.65)', fontSize: '11px', fontFamily: 'Inter, sans-serif', lineHeight: 1, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.6))' }}>
                      {formatCount(likeCount)}
                    </span>
                  )}
                </button>

                {/* Tip */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '3px',
                    position: 'relative',
                  }}
                >
                  {coinKey > 0 && <FloatingCoin key={`${reel.id}-${coinKey}`} />}
                  <button
                    onClick={() => handleTip(reel)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                    aria-label="Tip creator"
                  >
                    <svg width="30" height="30" viewBox="0 0 30 30" style={{ filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.5))' }}>
                      <circle cx="15" cy="15" r="14" fill="#92400E"/>
                      <circle cx="15" cy="15" r="12.5" fill="#F59E0B"/>
                      <circle cx="15" cy="15" r="10.5" fill="#FBBF24"/>
                      <ellipse cx="11.5" cy="11" rx="4" ry="2.2" fill="rgba(255,255,255,0.2)" transform="rotate(-30 11.5 11)"/>
                      <text x="15" y="20" textAnchor="middle" fontSize="12" fill="#78350F" fontFamily="Inter, sans-serif" fontWeight="800">$</text>
                    </svg>
                  </button>
                  {totalTips > 0 && (
                    <span
                      style={{
                        color: '#fff',
                        fontSize: '11px',
                        fontFamily: 'Inter, sans-serif',
                        textShadow: '0 1px 3px rgba(0,0,0,0.7)',
                      }}
                    >
                      {totalTips}
                    </span>
                  )}
                </div>

                {/* Comments */}
                <button
                  onClick={() => setCommentReel(reel)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}
                  aria-label="Comments"
                >
                  <svg
                    width="28"
                    height="28"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#fff"
                    strokeWidth="2.25"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.95))' }}
                  >
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </svg>
                  {((reel.comment_count ?? 0) + (commentDeltas[reel.id] ?? 0)) > 0 && (
                    <span style={{ color: '#fff', fontSize: '11px', fontFamily: 'Inter, sans-serif', textShadow: '0 1px 3px rgba(0,0,0,0.7)' }}>
                      {formatCount((reel.comment_count ?? 0) + (commentDeltas[reel.id] ?? 0))}
                    </span>
                  )}
                </button>

                {/* Share */}
                <button
                  onClick={() => handleShare(reel)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '3px',
                  }}
                  aria-label="Share"
                >
                  <svg
                    width="28"
                    height="28"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#fff"
                    strokeWidth="2.25"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.95))' }}
                  >
                    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/>
                  </svg>
                </button>

                {/* Bookmark / Save */}
                <button
                  onClick={() => handleSave(reel)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                  aria-label={savedIds.has(reel.id) ? 'Unsave' : 'Save'}
                >
                  <svg
                    width="26"
                    height="26"
                    viewBox="0 0 24 24"
                    fill={savedIds.has(reel.id) ? '#FFFFFF' : 'none'}
                    stroke="#FFFFFF"
                    strokeWidth="2.25"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.95))' }}
                  >
                    <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                  </svg>
                </button>
              </div>

              {/* Floating coin stream animations */}
              <div style={{ position: 'absolute', right: '16px', bottom: '220px', pointerEvents: 'none', zIndex: 20 }}>
                {coinAnimations.map(coin => (
                  <div
                    key={coin.id}
                    style={{
                      position: 'absolute',
                      bottom: `${coin.y}px`,
                      right: '0px',
                      width: '28px',
                      height: '28px',
                      borderRadius: '50%',
                      background: 'radial-gradient(circle at 35% 35%, #FDE68A, #F59E0B)',
                      boxShadow: '0 2px 8px rgba(245,158,11,0.6)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '14px',
                      animation: 'coinFloat 1.2s ease-out forwards',
                      '--coin-x': `${coin.x}px`,
                    } as React.CSSProperties}
                  >
                    $
                  </div>
                ))}
              </div>
            </div>
          )
        })}

        {/* Load-more indicator */}
        {loadingMore && (
          <div
            style={{
              height: '60px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: '#000',
            }}
          >
            <Spinner />
          </div>
        )}
      </div>

      {/* Toast */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: 'calc(var(--bottom-nav-h) + 20px)',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(0,0,0,0.82)',
            color: '#fff',
            padding: '10px 22px',
            borderRadius: '99px',
            fontSize: '13px',
            fontFamily: 'Inter, sans-serif',
            zIndex: 999,
            whiteSpace: 'nowrap',
          }}
        >
          {toast}
        </div>
      )}

      {/* Panels */}
      {showLocationFilter && (
        <div onClick={() => setShowLocationFilter(false)} style={{ position: 'fixed', inset: 0, zIndex: 850, background: 'rgba(0,0,0,0.62)', display: 'flex', alignItems: 'flex-end', paddingBottom: 'var(--bottom-nav-h)' }}>
          <div onClick={event => event.stopPropagation()} style={{ width: '100%', maxHeight: 'calc(70dvh - var(--bottom-nav-h))', overflowY: 'auto', borderRadius: '22px 22px 0 0', background: 'var(--card)', color: 'var(--text)', padding: '8px 18px 24px', ...locationSheetDrag.sheetStyle }}>
            <div {...locationSheetDrag.handleProps} style={{ padding: '4px 0 14px', touchAction: 'none', cursor: 'grab' }}><div style={{ width: '38px', height: '4px', borderRadius: '99px', background: 'var(--border)', margin: '0 auto' }} /></div>
            <h2 style={{ margin: '0 0 4px', fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '21px', fontWeight: 400 }}>Feed location</h2>
            <p style={{ margin: '0 0 16px', color: 'var(--text-muted)', fontSize: '12px', lineHeight: 1.5 }}>Limit this Feed to creators from one location. Your choice stays active until you clear it.</p>
            <button onClick={() => chooseLocation('')} style={{ width: '100%', padding: '13px', marginBottom: '8px', borderRadius: '12px', border: locationFilter ? '1px solid var(--border)' : '1px solid #9B6FE8', background: locationFilter ? 'transparent' : 'rgba(155,111,232,0.12)', color: 'var(--text)', textAlign: 'left', fontWeight: locationFilter ? 400 : 700, cursor: 'pointer' }}>All locations</button>
            {availableLocations.map(city => (
              <button key={city} onClick={() => chooseLocation(city)} style={{ width: '100%', padding: '13px', marginBottom: '8px', borderRadius: '12px', border: locationFilter === city ? '1px solid #9B6FE8' : '1px solid var(--border)', background: locationFilter === city ? 'rgba(155,111,232,0.12)' : 'transparent', color: 'var(--text)', display: 'flex', alignItems: 'center', gap: '9px', textAlign: 'left', fontWeight: locationFilter === city ? 700 : 400, cursor: 'pointer' }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#9B6FE8" strokeWidth="2"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
                {city}
              </button>
            ))}
          </div>
        </div>
      )}
      {commentReel && user && (
        <CommentSheet
          reelId={commentReel.id}
          creatorId={commentReel.creator_id}
          onClose={() => setCommentReel(null)}
          onCommentCountChange={delta =>
            setCommentDeltas(prev => ({ ...prev, [commentReel.id]: (prev[commentReel.id] ?? 0) + delta }))
          }
          onExpandChange={isFull => {
            const video = videoRefs.current[currentIdxRef.current]
            if (!video) return
            if (isFull) video.pause()
            else video.play().catch(() => {})
          }}
        />
      )}

      {showUpload && user && (
        <UploadPanel
          userId={user.id}
          onClose={() => setShowUpload(false)}
          onRefresh={() => { reloadFeed() }}
          onToast={showToast}
          onOpenEditor={handleOpenEditor}
        />
      )}

      {showVideoEditor && editorFile && (
        <VideoEditor
          file={editorFile}
          onComplete={handleEditorComplete}
          onCancel={handleEditorCancel}
          submitting={editorUploading}
          submitProgress={editorProgress}
          submitError={editorError}
        />
      )}

      {showTokenPopup && user && (
        <TokenPopup
          onClose={() => setShowTokenPopup(false)}
          onToast={showToast}
          userId={user.id}
          buyingTokenId={buyingTokenId}
          onBuy={buyTokens}
        />
      )}

      {bookingReel && bookingListing && (
        <BookingPopup
          creatorId={bookingReel.creator_id}
          creatorName={bookingReel.display_name ?? 'Creator'}
          availableNow={bookingListing?.availableNow ?? false}
          agencyRates={bookingListing?.agencyRates ?? null}
          fanRates={bookingListing?.fanRates ?? null}
          creatorRates={bookingListing?.creatorRates ?? null}
          bookingAudience={bookingListing?.bookingAudience ?? null}
          viewerUserType={profile?.user_type ?? 'user'}
          onClose={() => { setBookingReel(null); setBookingListing(null) }}
          onSuccess={() => {
            setBookingReel(null)
            setBookingListing(null)
            showToast('Booking request sent!')
          }}
        />
      )}

      {/* ── Push permission prompt card ───────────────────────────────── */}
      {showPushPrompt && (
        <div style={{
          position: 'fixed',
          bottom: 'calc(var(--bottom-nav-h) + 20px)',
          left: '16px', right: '16px',
          zIndex: 600,
          background: 'var(--card)',
          border: '1px solid var(--border)',
          borderRadius: '16px',
          padding: '18px 20px',
          boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
        }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', marginBottom: '14px' }}>
            <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(155,111,232,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#9B6FE8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
              </svg>
            </div>
            <div>
              <p style={{ fontFamily: 'Inter, sans-serif', fontWeight: 500, fontSize: '14px', color: 'var(--text)', marginBottom: '4px' }}>Turn on notifications</p>
              <p style={{ fontFamily: 'Inter, sans-serif', fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.5 }}>Know when you get likes, messages, and bookings.</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              onClick={() => { localStorage.setItem('cx_push_prompt_snoozed_at', Date.now().toString()); setShowPushPrompt(false) }}
              style={{ flex: 1, padding: '10px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'Inter, sans-serif', cursor: 'pointer' }}
            >
              Not now
            </button>
            <button
              onClick={async () => {
                setShowPushPrompt(false)
                localStorage.setItem('cx_push_prompt_snoozed_at', Date.now().toString())
                const { registerPush } = await import('@/lib/push')
                if (user?.id) registerPush().catch(() => {})
              }}
              style={{ flex: 1, padding: '10px', borderRadius: '10px', border: 'none', background: '#9B6FE8', color: '#fff', fontSize: '13px', fontFamily: 'Inter, sans-serif', fontWeight: 500, cursor: 'pointer' }}
            >
              Enable
            </button>
          </div>
        </div>
      )}

      {/* ── Notification panel ─────────────────────────────────────────── */}
      {showNotifPanel && (
        <>
          <div
            onClick={() => setShowNotifPanel(false)}
            style={{ position: 'fixed', inset: 0, zIndex: 700, background: 'rgba(0,0,0,0.55)' }}
          />
          <div style={{
            position: 'fixed', top: 0, right: 0, bottom: 0,
            width: 'min(360px, 100vw)',
            zIndex: 701,
            background: 'var(--bg)',
            borderLeft: '1px solid var(--border)',
            display: 'flex', flexDirection: 'column',
            boxShadow: '-8px 0 32px rgba(0,0,0,0.35)',
          }}>
            {/* Panel header */}
            <div style={{ padding: '20px 20px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
              <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)' }}>Notifications</span>
              <button onClick={() => setShowNotifPanel(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '4px', display: 'flex' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>

            {/* Notification list */}
            <div style={{ flex: 1, overflowY: 'auto' }}>
              {notifsLoading ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px' }}>
                  <div style={{ width: 22, height: 22, borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: '#9B6FE8', animation: 'feedSpin 0.7s linear infinite' }} />
                </div>
              ) : notifs.length === 0 ? (
                <div style={{ padding: '40px 24px', textAlign: 'center' }}>
                  <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>No notifications yet.</p>
                </div>
              ) : (
                notifs.map(n => {
                  const iconEl = (() => {
                    if (n.type === 'like') return (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="#ef4444" stroke="none"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
                    )
                    if (n.type === 'match') return (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9B6FE8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                    )
                    if (n.type === 'message') return (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--teal)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                    )
                    if (n.type === 'booking') return (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--green)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                    )
                    if (n.type === 'coins') return (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
                    )
                    return (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                    )
                  })()

                  return (
                    <div
                      key={n.id}
                      onClick={() => { setShowNotifPanel(false); router.push(notifNavTarget(n)) }}
                      style={{
                        display: 'flex', alignItems: 'flex-start', gap: '14px',
                        padding: '14px 20px',
                        borderBottom: '1px solid var(--border)',
                        borderLeft: n.read ? 'none' : '3px solid #9B6FE8',
                        background: n.read ? 'transparent' : 'rgba(155,111,232,0.06)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--card)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        {iconEl}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '14px', fontWeight: n.read ? 400 : 500, color: 'var(--text)', fontFamily: 'Inter, sans-serif', marginBottom: '2px' }}>{n.title}</div>
                        {n.body && <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.4 }}>{n.body}</div>}
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginTop: '4px' }}>{relativeTime(n.created_at)}</div>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </>
      )}
    </>
  )
}
