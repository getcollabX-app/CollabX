'use client'

import { useState, useEffect, useRef } from 'react'

export const tourKey = (userId: string) => `cx_tour_v1_done_${userId}`

const FOX = '/fox-logo.png'

const BOOKING = {
  date: 'Aug 15, 2026',
  fromTime: '2:00 PM',
  toTime: '4:00 PM',
  location: 'Los Angeles, CA',
  idea: 'Wanna Collab? 👀',
}

const CONVOS = [
  { name: 'Another Collab?? 🎉', last: 'Collab accepted!', time: 'now', unread: true },
  { name: 'Collaber 👋', last: 'Booking request sent', time: '1m', unread: false },
  { name: 'Collab - New York', last: "Let's do it!", time: '3m', unread: false },
  { name: 'Collab - Los Angeles', last: 'Available next week', time: '8m', unread: false },
  { name: 'Collab - Chicago', last: 'Sounds great!', time: '15m', unread: false },
  { name: 'Collab - Houston', last: "I'm in", time: '1h', unread: false },
  { name: 'Collab - Phoenix', last: 'When works for you?', time: '2h', unread: false },
  { name: 'Collab - Philadelphia', last: "Let's collab!", time: '3h', unread: false },
  { name: 'Collab - San Antonio', last: 'Absolutely!', time: '5h', unread: false },
  { name: 'Collab - San Diego', last: 'Perfect timing', time: '1d', unread: false },
]

const GOLD_CARDS = ['Another Collaber', 'Collaber 👋', 'Collab - LA', 'Collab - NY']
const SPARKLES = ['✦', '✧', '★', '✦', '✧', '✦', '★', '✧']

// ─── CSS ─────────────────────────────────────────────────────────────────────
const TOUR_CSS = `
  @keyframes cxTilt {
    0%, 100% { transform: none; }
    20%  { transform: translateX(-55px) translateY(6px) rotate(-7deg); }
    30%  { transform: none; }
    50%  { transform: translateX(55px) translateY(6px) rotate(7deg); }
    60%  { transform: none; }
  }
  @keyframes cxPass {
    0%, 100%  { opacity: 0; }
    15%  { opacity: 0.92; }
    28%  { opacity: 0; }
  }
  @keyframes cxJoin {
    0%   { opacity: 0; }
    45%  { opacity: 0.92; }
    58%  { opacity: 0; }
    100% { opacity: 0; }
  }
  @keyframes cxGlow {
    0%, 100% { box-shadow: 0 0 0 0 rgba(155,111,232,0.7), 0 0 24px rgba(155,111,232,0.4); }
    50%       { box-shadow: 0 0 0 8px rgba(155,111,232,0), 0 0 40px rgba(155,111,232,0.7); }
  }
  @keyframes cxGlowGold {
    0%, 100% { box-shadow: 0 0 0 0 rgba(245,158,11,0.7), 0 0 24px rgba(245,158,11,0.4); }
    50%       { box-shadow: 0 0 0 8px rgba(245,158,11,0), 0 0 40px rgba(245,158,11,0.7); }
  }
  @keyframes cxGlowGreen {
    0%, 100% { box-shadow: 0 0 0 0 rgba(34,197,94,0.7), 0 0 24px rgba(34,197,94,0.4); }
    50%       { box-shadow: 0 0 0 8px rgba(34,197,94,0), 0 0 40px rgba(34,197,94,0.7); }
  }
  @keyframes cxSparkle {
    0%, 100% { opacity: 0.2; transform: scale(0.7); }
    50%       { opacity: 1;   transform: scale(1.4); }
  }
  @keyframes cxSlideDown {
    from { transform: translateY(-20px); opacity: 0; }
    to   { transform: translateY(0);     opacity: 1; }
  }
  @keyframes cxSlideRight {
    from { transform: translateX(100%); }
    to   { transform: translateX(0); }
  }
  @keyframes cxCallout {
    from { opacity: 0; transform: translateY(6px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  @keyframes cxPulseSend {
    0%, 100% { box-shadow: 0 0 0 0 rgba(155,111,232,0.8); }
    50%       { box-shadow: 0 0 0 10px rgba(155,111,232,0); }
  }
`

// ─── Spotlight: 4-panel mask + glow ring + callout ───────────────────────────
// All coords are absolute px from the named edge of the viewport.
// Use rightPx instead of leftPx for right-anchored elements (like the COLLAB button).
type SpotConfig = {
  topPx: number      // distance from top of screen
  heightPx: number   // height of the highlighted region
  leftPx?: number    // distance from left (use for left/centered elements)
  rightPx?: number   // distance from right (use for right-anchored elements)
  widthPx?: number   // width of highlighted region (required if rightPx or leftPx used alone)
  radiusPx?: number  // border-radius of glow ring
  color?: string     // glow color
  callout: string    // instruction text
  calloutPos: 'above' | 'below'  // where to show the bubble
  calloutAlign?: 'left' | 'center' | 'right'
}

function Spotlight({ cfg }: { cfg: SpotConfig }) {
  const PAD = 8
  const t = cfg.topPx - PAD
  const h = cfg.heightPx + PAD * 2
  const b = t + h
  const color = cfg.color ?? '#9B6FE8'
  const r = cfg.radiusPx ?? 12

  // We build masks differently for left-anchored vs right-anchored elements.
  const isRightAnchored = cfg.rightPx !== undefined
  const rpx = cfg.rightPx ?? 0
  const lpx = cfg.leftPx ?? 0
  const w = cfg.widthPx ?? 120

  // Glow ring style
  const ringStyle: React.CSSProperties = isRightAnchored
    ? { position: 'absolute', top: t, right: rpx - PAD, width: w + PAD * 2, height: h, border: `2px solid ${color}`, borderRadius: r, animation: 'cxGlow 2s ease-in-out infinite', zIndex: 17, pointerEvents: 'none' }
    : { position: 'absolute', top: t, left: lpx - PAD, width: w + PAD * 2, height: h, border: `2px solid ${color}`, borderRadius: r, animation: 'cxGlow 2s ease-in-out infinite', zIndex: 17, pointerEvents: 'none' }

  // Callout bubble
  const calloutStyle: React.CSSProperties = {
    position: 'absolute',
    zIndex: 18,
    background: 'rgba(10,0,20,0.92)',
    backdropFilter: 'blur(12px)',
    border: `1px solid ${color}44`,
    borderRadius: '14px',
    padding: '10px 16px',
    color: '#fff',
    fontSize: '13px',
    fontFamily: 'Nunito Sans, sans-serif',
    lineHeight: 1.55,
    maxWidth: '240px',
    textAlign: cfg.calloutAlign ?? 'center',
    animation: 'cxCallout 0.3s ease-out',
    pointerEvents: 'none',
    boxShadow: `0 4px 24px rgba(0,0,0,0.5)`,
  }

  // Arrow nub
  const arrowUp = `border-bottom: 8px solid rgba(10,0,20,0.92); border-left: 7px solid transparent; border-right: 7px solid transparent;`
  const arrowDown = `border-top: 8px solid rgba(10,0,20,0.92); border-left: 7px solid transparent; border-right: 7px solid transparent;`

  // Position callout
  const calloutTop = cfg.calloutPos === 'below' ? b + 14 : t - 14 - 80
  const calloutRight = isRightAnchored ? Math.max(rpx - 20, 12) : undefined
  const calloutLeft = !isRightAnchored ? Math.max(lpx - 20, 12) : undefined

  return (
    <>
      {/* 4-panel dim mask */}
      {/* Top */}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: t, background: 'rgba(0,0,0,0.72)', zIndex: 15, pointerEvents: 'none' }} />
      {/* Bottom */}
      <div style={{ position: 'absolute', top: b, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.72)', zIndex: 15, pointerEvents: 'none' }} />
      {/* Left side (only when right-anchored, covers left side of screen) */}
      {isRightAnchored && (
        <div style={{ position: 'absolute', top: t, left: 0, right: rpx + w + PAD, height: h, background: 'rgba(0,0,0,0.72)', zIndex: 15, pointerEvents: 'none' }} />
      )}
      {/* Right side (only when left-anchored, covers right side) */}
      {!isRightAnchored && cfg.widthPx !== undefined && (
        <div style={{ position: 'absolute', top: t, left: lpx + w + PAD, right: 0, height: h, background: 'rgba(0,0,0,0.72)', zIndex: 15, pointerEvents: 'none' }} />
      )}

      {/* Glow ring */}
      <div style={ringStyle} />

      {/* Callout bubble */}
      <div style={{ ...calloutStyle, top: calloutTop, right: calloutRight, left: calloutLeft }}>
        {cfg.callout}
        {/* Arrow nub */}
        <div style={{
          position: 'absolute',
          left: '50%', transform: 'translateX(-50%)',
          ...(cfg.calloutPos === 'below' ? { top: -8, borderBottom: '8px solid rgba(10,0,20,0.92)', borderLeft: '7px solid transparent', borderRight: '7px solid transparent' } : { bottom: -8, borderTop: '8px solid rgba(10,0,20,0.92)', borderLeft: '7px solid transparent', borderRight: '7px solid transparent' }),
          width: 0, height: 0,
        }} />
      </div>
    </>
  )
}

// ─── Shared: Fake bottom nav ──────────────────────────────────────────────────
function TourNav({ active }: { active: 'discover' | 'likes' | 'feed' | 'chat' | 'me' }) {
  type Item = { key: string; label: string; icon: (c: string) => React.ReactNode }
  const items: Item[] = [
    { key: 'discover', label: 'Discover', icon: c => (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.5" strokeLinecap="round">
        <circle cx="12" cy="12" r="9"/>
        <polygon points="12,5 13.5,10.5 12,12 10.5,10.5" fill={c} stroke="none"/>
        <polygon points="12,19 10.5,13.5 12,12 13.5,13.5" fill={c} stroke="none" opacity="0.4"/>
        <polygon points="5,12 10.5,10.5 12,12 10.5,13.5" fill={c} stroke="none"/>
        <polygon points="19,12 13.5,13.5 12,12 13.5,10.5" fill={c} stroke="none" opacity="0.4"/>
      </svg>
    )},
    { key: 'likes', label: 'Likes You', icon: c => (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
      </svg>
    )},
    { key: 'feed', label: 'Feed', icon: c => (
      <svg width="22" height="22" viewBox="0 0 24 24">
        <rect x="3" y="3" width="8" height="8" rx="1.5" fill={c} opacity="0.9"/>
        <rect x="13" y="3" width="8" height="8" rx="1.5" fill={c} opacity="0.9"/>
        <rect x="3" y="13" width="8" height="8" rx="1.5" fill={c} opacity="0.9"/>
        <rect x="13" y="13" width="8" height="8" rx="1.5" fill={c} opacity="0.9"/>
      </svg>
    )},
    { key: 'chat', label: 'Chat', icon: c => (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
      </svg>
    )},
    { key: 'me', label: 'Me', icon: c => (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
      </svg>
    )},
  ]
  return (
    <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '60px', background: 'var(--bg)', borderTop: '1px solid var(--border)', display: 'flex', alignItems: 'stretch', zIndex: 5 }}>
      {items.map(item => {
        const on = item.key === active
        const c = on ? '#0D9488' : 'rgba(255,255,255,0.28)'
        return (
          <div key={item.key} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '3px' }}>
            {item.icon(c)}
            <span style={{ fontSize: '10px', color: c, fontFamily: 'Nunito Sans, sans-serif', fontWeight: on ? 500 : 400 }}>{item.label}</span>
          </div>
        )
      })}
    </div>
  )
}

// ─── Step 0: Intro ────────────────────────────────────────────────────────────
function IntroPage() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(160deg, #0a0014 0%, #1a0533 55%, #0a0014 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 32px', textAlign: 'center' }}>
      <div style={{ position: 'absolute', top: '38%', left: '50%', transform: 'translate(-50%,-50%)', width: '340px', height: '340px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(155,111,232,0.2) 0%, transparent 70%)', pointerEvents: 'none' }} />
      <img src={FOX} alt="" width="80" height="80" style={{ borderRadius: '22px', objectFit: 'cover', marginBottom: '32px', boxShadow: '0 0 48px rgba(155,111,232,0.6)' }} />
      <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '32px', color: '#fff', margin: '0 0 16px', lineHeight: 1.25 }}>
        Let us show<br />you around
      </p>
      <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.4)', fontFamily: 'Nunito Sans, sans-serif', lineHeight: 1.7, maxWidth: '220px', margin: 0 }}>
        A quick look at how CollabX works — takes under a minute.
      </p>
    </div>
  )
}

// ─── Step 1: Discover ─────────────────────────────────────────────────────────
function DiscoverPage() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'var(--bg)', overflow: 'hidden' }}>
      {/* Top bar — exact match to discover/page.tsx */}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '52px', zIndex: 10, background: 'var(--bg)', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px' }}>
        <div style={{ width: 28, height: 28, borderRadius: '50%', overflow: 'hidden' }}>
          <img src={FOX} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </div>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', color: 'rgba(255,255,255,0.35)' }}>
          Collab<span style={{ color: '#9B5CF6' }}>X</span>
        </span>
        {/* Filter icon */}
        <div style={{ padding: '4px', display: 'flex' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="4" y1="6" x2="20" y2="6"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="10" y1="18" x2="14" y2="18"/>
          </svg>
        </div>
      </div>

      {/* Card stack — exact positions from source */}
      <div style={{ position: 'absolute', top: '62px', bottom: '70px', left: '20px', right: '20px' }}>
        {/* Back card 2 */}
        <div style={{ position: 'absolute', inset: 0, borderRadius: '20px', overflow: 'hidden', transform: 'scale(0.92) translateY(16px)', background: '#16101e', zIndex: 10, opacity: 0.6 }}>
          <img src={FOX} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.4 }} />
        </div>
        {/* Back card 1 */}
        <div style={{ position: 'absolute', inset: 0, borderRadius: '20px', overflow: 'hidden', transform: 'scale(0.96) translateY(8px)', background: '#16101e', zIndex: 20, opacity: 0.8 }}>
          <img src={FOX} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.6 }} />
        </div>
        {/* Top card — animated tilt */}
        <div style={{ position: 'absolute', inset: 0, borderRadius: '20px', overflow: 'hidden', background: '#16101e', zIndex: 30, animation: 'cxTilt 5.5s ease-in-out infinite', boxShadow: '0 -4px 32px rgba(0,0,0,0.14)' }}>
          <img src={FOX} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          {/* Bottom gradient */}
          <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '40%', background: 'linear-gradient(to top, rgba(0,0,0,0.75) 0%, transparent 100%)', zIndex: 1, pointerEvents: 'none' }} />
          {/* Photo progress bar */}
          <div style={{ position: 'absolute', top: 10, left: 10, right: 10, zIndex: 2, display: 'flex', gap: '3px' }}>
            <div style={{ flex: 1, height: '2.5px', borderRadius: '1.5px', background: 'rgba(255,255,255,0.95)' }} />
          </div>
          {/* PASS overlay */}
          <div style={{ position: 'absolute', inset: 0, zIndex: 3, borderRadius: '20px', background: 'linear-gradient(225deg, rgba(239,68,68,0.28), transparent 60%)', display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end', padding: '24px', animation: 'cxPass 5.5s ease-in-out infinite' }}>
            <div style={{ border: '2px solid #ef4444', borderRadius: '8px', padding: '5px 14px', color: '#ef4444', fontSize: '18px', fontWeight: 400, fontFamily: 'Nunito Sans, sans-serif', letterSpacing: '2px', transform: 'rotate(12deg)' }}>PASS</div>
          </div>
          {/* JOIN overlay */}
          <div style={{ position: 'absolute', inset: 0, zIndex: 3, borderRadius: '20px', background: 'linear-gradient(135deg, rgba(34,197,94,0.28), transparent 60%)', display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-start', padding: '24px', animation: 'cxJoin 5.5s ease-in-out infinite' }}>
            <div style={{ border: '2px solid #22c55e', borderRadius: '8px', padding: '5px 14px', color: '#22c55e', fontSize: '18px', fontWeight: 400, fontFamily: 'Nunito Sans, sans-serif', letterSpacing: '2px', transform: 'rotate(-12deg)' }}>JOIN</div>
          </div>
          {/* Bottom info */}
          <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 4, padding: '0 16px 14px' }}>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '40px', marginBottom: '14px' }}>
              <div style={{ width: '52px', height: '52px', borderRadius: '50%', background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </div>
              <div style={{ width: '52px', height: '52px', borderRadius: '50%', background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              </div>
            </div>
            <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: '#fff', margin: '0 0 2px' }}>Collaber 👋</h2>
            <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.7)', fontFamily: 'Nunito Sans, sans-serif' }}>Los Angeles, CA</span>
          </div>
        </div>
      </div>

      <TourNav active="discover" />
    </div>
  )
}

// ─── Step 2: Likes ────────────────────────────────────────────────────────────
function LikesPage() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'var(--bg)', overflow: 'hidden' }}>
      <div style={{ padding: '16px 16px 12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)' }}>Likes You</span>
        <span style={{ background: '#9B5CF6', color: '#fff', borderRadius: '99px', padding: '2px 8px', fontSize: '11px', fontWeight: 600, fontFamily: 'Nunito Sans, sans-serif' }}>12</span>
      </div>
      <div style={{ position: 'absolute', top: '56px', bottom: '60px', left: 0, right: 0, overflowY: 'auto' }}>
        {/* Gold cards */}
        <div style={{ padding: '0 12px 8px' }}>
          <p style={{ fontSize: '11px', color: '#f59e0b', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.6px', margin: '0 0 8px' }}>★ Gifted you</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            {GOLD_CARDS.map((name, i) => (
              <div key={i} style={{ position: 'relative', borderRadius: '14px', overflow: 'hidden', aspectRatio: '3/4', background: '#16101e', border: '2px solid #f59e0b', boxShadow: '0 0 14px rgba(245,158,11,0.28)' }}>
                <img src={FOX} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                {/* Gift badge */}
                <div style={{ position: 'absolute', top: '8px', right: '8px', background: '#f59e0b', borderRadius: '50%', width: '24px', height: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2 }}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="#fff"><path d="M20 12v10H4V12M22 7H2v5h20V7zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>
                </div>
                <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.75) 0%, transparent 100%)', padding: '28px 10px 10px', zIndex: 2 }}>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: '#fff', fontFamily: 'Nunito Sans, sans-serif' }}>{name}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Blurred cards */}
        <div style={{ position: 'relative', padding: '0 12px 16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} style={{ position: 'relative', borderRadius: '14px', overflow: 'hidden', aspectRatio: '3/4', background: '#16101e' }}>
                <img src={FOX} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(16px)', transform: 'scale(1.12)' }} />
                <div style={{ position: 'absolute', inset: 0, background: 'rgba(88,28,135,0.38)' }} />
                <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', width: '60%', height: '60%', borderRadius: '50%', background: 'radial-gradient(circle, rgba(168,85,247,0.38) 0%, transparent 70%)' }} />
                {SPARKLES.slice(0, 4).map((s, si) => (
                  <div key={si} style={{ position: 'absolute', left: `${18 + (si * 22 + i * 13) % 63}%`, top: `${12 + (si * 18 + i * 11) % 63}%`, color: '#C084FC', fontSize: `${9 + (si + i) % 7}px`, animation: `cxSparkle ${1.1 + (si * 0.25 + i * 0.1)}s ease-in-out infinite`, animationDelay: `${(si * 0.3 + i * 0.15) % 1.2}s` }}>{s}</div>
                ))}
                <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.75) 0%, transparent 100%)', padding: '24px 10px 10px', zIndex: 2 }}>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: 'rgba(255,255,255,0.28)', fontFamily: 'Nunito Sans, sans-serif', letterSpacing: '3px' }}>•••••</div>
                </div>
              </div>
            ))}
          </div>
          {/* Paywall card */}
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10, padding: '20px' }}>
            <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '20px', padding: '28px 24px', maxWidth: '260px', width: '100%', textAlign: 'center', boxShadow: '0 8px 40px rgba(0,0,0,0.25)' }}>
              <div style={{ width: '52px', height: '52px', borderRadius: '50%', background: 'rgba(155,92,246,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="#9B5CF6"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
              </div>
              <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', margin: '0 0 6px' }}>See who likes you</p>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', margin: '0 0 20px', lineHeight: 1.5 }}>8 people liked your profile</p>
              <div style={{ padding: '13px', borderRadius: '12px', background: '#9B5CF6', color: '#fff', fontSize: '15px', fontWeight: 600, fontFamily: 'Nunito Sans, sans-serif', textAlign: 'center' }}>Unlock for $4.99</div>
            </div>
          </div>
        </div>
      </div>
      <TourNav active="likes" />
    </div>
  )
}

// ─── Step 3: Feed + Booking popup ─────────────────────────────────────────────
const LBL: React.CSSProperties = { fontSize: '10px', fontWeight: 600, color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', display: 'block', marginBottom: '6px' }
const FIELD: React.CSSProperties = { width: '100%', padding: '11px 14px', borderRadius: '10px', background: 'var(--bg)', fontSize: '14px', fontFamily: 'Nunito Sans, sans-serif', boxSizing: 'border-box' }

function FeedPage({ subStep }: { subStep: number }) {
  const showPopup = subStep >= 1
  const filledDate = subStep >= 2
  const filledTimes = subStep >= 3
  const filledAll = subStep >= 4

  return (
    <div style={{ position: 'absolute', inset: 0, background: '#000', overflow: 'hidden' }}>
      {/* Reel background — full bleed, matching real feed */}
      <img src={FOX} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.55 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(10,0,20,0.2) 30%, rgba(0,0,0,0.7) 70%, rgba(0,0,0,0.9) 100%)' }} />

      {/* CollabX label top-left */}
      <span style={{ position: 'absolute', top: '18px', left: '14px', zIndex: 5, fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '14px', color: 'rgba(255,255,255,0.35)' }}>CollabX</span>

      {/* Search + bell top-right */}
      <div style={{ position: 'absolute', top: '14px', right: '14px', zIndex: 5, display: 'flex', gap: '8px', alignItems: 'center' }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
      </div>

      {/* COLLAB button — top right, exact style from source */}
      <div style={{
        position: 'absolute', top: '62px', right: '14px', zIndex: 5,
        background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(10px)',
        border: '1px solid rgba(255,255,255,0.32)', borderRadius: '8px',
        padding: '7px 12px', color: '#fff', fontSize: '11px', fontWeight: 700,
        fontFamily: 'Nunito Sans, sans-serif', letterSpacing: '0.8px',
        display: 'flex', alignItems: 'center', gap: '6px', textTransform: 'uppercase',
      }}>
        <img src={FOX} width="14" height="14" style={{ borderRadius: '3px', objectFit: 'cover', flexShrink: 0 }} alt="" />
        COLLAB
      </div>

      {/* Creator info bottom-left — exact from source */}
      <div style={{ position: 'absolute', bottom: 'calc(68px + 4px)', left: '14px', right: '68px', zIndex: 3, paddingBottom: '4px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
          <div style={{ width: '36px', height: '36px', borderRadius: '50%', overflow: 'hidden', border: '2px solid rgba(255,255,255,0.55)', flexShrink: 0 }}>
            <img src={FOX} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <span style={{ color: '#fff', fontSize: '14px', fontWeight: 500, fontFamily: 'Nunito Sans, sans-serif', textShadow: '0 1px 4px rgba(0,0,0,0.6)' }}>Collaber 👋</span>
        </div>
        <p style={{ color: 'rgba(255,255,255,0.82)', fontSize: '13px', fontFamily: 'Nunito Sans, sans-serif', margin: 0, lineHeight: 1.45, textShadow: '0 1px 3px rgba(0,0,0,0.65)' }}>
          Let&apos;s create something amazing ✨
        </p>
      </div>

      {/* Right-side action icons — exact from source */}
      <div style={{ position: 'absolute', bottom: 'calc(68px + 4px)', right: '12px', zIndex: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '22px', paddingBottom: '4px' }}>
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" style={{ filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.5))' }}><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" style={{ filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.5))' }}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" style={{ filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.5))' }}><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" style={{ filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.5))' }}><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
      </div>

      <TourNav active="feed" />

      {/* Booking popup bottom sheet — matches BookingPopup.tsx exactly */}
      {showPopup && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 20, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: '60px' }}>
          <div style={{ width: '100%', maxWidth: '480px', background: 'var(--card)', borderRadius: '20px 20px 0 0', padding: '20px 20px 24px' }}>
            <div style={{ width: '36px', height: '4px', borderRadius: '2px', background: 'var(--border)', margin: '0 auto 18px' }} />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '22px' }}>
              <div>
                <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '19px', color: 'var(--text)', margin: 0 }}>Book a Collab</p>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', margin: '3px 0 0' }}>with Collaber 👋</p>
              </div>
              <span style={{ color: 'var(--text-muted)', fontSize: '24px', lineHeight: 1 }}>×</span>
            </div>
            <div style={{ marginBottom: '14px' }}>
              <span style={LBL}>Date</span>
              <div style={{ ...FIELD, border: `1px solid ${filledDate ? '#9B6FE8' : 'var(--border)'}`, color: filledDate ? 'var(--text)' : 'var(--text-muted)' }}>{filledDate ? BOOKING.date : 'Select date'}</div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
              <div>
                <span style={LBL}>Collab from</span>
                <div style={{ ...FIELD, border: `1px solid ${filledTimes ? '#9B6FE8' : 'var(--border)'}`, color: filledTimes ? 'var(--text)' : 'var(--text-muted)' }}>{filledTimes ? BOOKING.fromTime : '--:--'}</div>
              </div>
              <div>
                <span style={LBL}>To</span>
                <div style={{ ...FIELD, border: `1px solid ${filledTimes ? '#9B6FE8' : 'var(--border)'}`, color: filledTimes ? 'var(--text)' : 'var(--text-muted)' }}>{filledTimes ? BOOKING.toTime : '--:--'}</div>
              </div>
            </div>
            <div style={{ marginBottom: '14px' }}>
              <span style={LBL}>Location / City</span>
              <div style={{ ...FIELD, border: `1px solid ${filledAll ? '#9B6FE8' : 'var(--border)'}`, color: filledAll ? 'var(--text)' : 'var(--text-muted)' }}>{filledAll ? BOOKING.location : 'e.g. Los Angeles, CA'}</div>
            </div>
            <div style={{ marginBottom: '22px' }}>
              <span style={LBL}>Collab idea</span>
              <div style={{ ...FIELD, border: `1px solid ${filledAll ? '#9B6FE8' : 'var(--border)'}`, color: filledAll ? 'var(--text)' : 'var(--text-muted)', minHeight: '72px', display: 'flex', alignItems: 'flex-start' }}>{filledAll ? BOOKING.idea : 'Describe your idea…'}</div>
            </div>
            <div style={{ width: '100%', padding: '15px', borderRadius: '12px', background: filledAll ? '#9B6FE8' : 'var(--border)', color: filledAll ? '#fff' : 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 600, fontSize: '15px', textAlign: 'center', animation: filledAll ? 'cxPulseSend 1.4s ease-in-out infinite' : 'none' }}>
              Send
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Step 4: Messages ─────────────────────────────────────────────────────────
function MessagesPage({ subStep }: { subStep: number }) {
  if (subStep === 2) {
    return (
      <div style={{ position: 'absolute', inset: 0, background: 'var(--bg)', overflow: 'hidden', animation: 'cxSlideRight 0.38s ease-out' }}>
        <div style={{ padding: '16px 16px 12px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)' }}>Messages</span>
        </div>
        <div style={{ position: 'absolute', top: '56px', bottom: '60px', left: 0, right: 0, overflowY: 'auto' }}>
          {CONVOS.map((c, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ width: '48px', height: '48px', borderRadius: '50%', overflow: 'hidden', flexShrink: 0, border: `2px solid ${i === 0 ? '#9B6FE8' : 'var(--border)'}` }}>
                <img src={FOX} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
                  <span style={{ fontFamily: 'Nunito Sans, sans-serif', fontSize: '14px', fontWeight: i === 0 ? 700 : 500, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '190px' }}>{c.name}</span>
                  <span style={{ fontSize: '11px', color: i === 0 ? '#9B6FE8' : 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', flexShrink: 0 }}>{c.time}</span>
                </div>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>{c.last}</span>
              </div>
              {c.unread && <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#9B6FE8', flexShrink: 0 }} />}
            </div>
          ))}
        </div>
        <TourNav active="chat" />
      </div>
    )
  }

  return (
    <div style={{ position: 'absolute', inset: 0, background: 'var(--bg)', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
        <div style={{ width: '40px', height: '40px', borderRadius: '50%', overflow: 'hidden', border: '2px solid var(--border)', flexShrink: 0 }}>
          <img src={FOX} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </div>
        <span style={{ fontFamily: 'Nunito Sans, sans-serif', fontWeight: 600, fontSize: '15px', color: 'var(--text)' }}>Collaber 👋</span>
      </div>
      <div style={{ position: 'absolute', top: '70px', bottom: '60px', left: 0, right: 0, padding: '16px', overflow: 'hidden' }}>
        {/* Booking card bubble — styled like the actual BookingCard in chat */}
        <div style={{ maxWidth: '268px' }}>
          <div style={{ width: '248px', background: 'var(--card)', borderRadius: '4px 18px 18px 18px', border: '1px solid var(--border)', overflow: 'hidden' }}>
            <div style={{ background: 'linear-gradient(135deg, #4f2789 0%, #1e0b3a 100%)', padding: '12px 14px 10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <img src={FOX} width="18" height="18" style={{ borderRadius: '4px', objectFit: 'cover' }} alt="" />
                <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: '11px', fontWeight: 700, fontFamily: 'Nunito Sans, sans-serif', letterSpacing: '1.2px', textTransform: 'uppercase' }}>Collab Request</span>
              </div>
              <p style={{ color: '#fff', fontSize: '15px', fontWeight: 600, fontFamily: 'Nunito Sans, sans-serif', margin: '6px 0 0' }}>Collaber 👋</p>
            </div>
            <div style={{ padding: '10px 14px 12px' }}>
              <div style={{ display: 'flex', gap: '12px', marginBottom: '8px' }}>
                <span style={{ fontSize: '12px', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif' }}>{BOOKING.date}</span>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>{BOOKING.fromTime} – {BOOKING.toTime}</span>
              </div>
              <span style={{ display: 'inline-block', padding: '2px 10px', borderRadius: '99px', background: 'rgba(155,111,232,0.15)', border: '1px solid rgba(155,111,232,0.3)', fontSize: '11px', color: '#9B6FE8', fontFamily: 'Nunito Sans, sans-serif', marginBottom: '8px' }}>{BOOKING.location}</span>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', margin: '0 0 8px' }}>{BOOKING.idea}</p>
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: '8px', display: 'flex', justifyContent: 'flex-end' }}>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>Tap for details ›</span>
              </div>
            </div>
          </div>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', marginTop: '4px', display: 'block' }}>Just now</span>
        </div>
      </div>

      {/* Notification banner — auto-shows on subStep 1 */}
      {subStep === 1 && (
        <div style={{ position: 'absolute', top: '76px', left: '12px', right: '12px', zIndex: 30, background: 'var(--card)', border: '1px solid rgba(155,111,232,0.4)', borderRadius: '14px', padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '12px', boxShadow: '0 8px 32px rgba(0,0,0,0.45)', animation: 'cxSlideDown 0.35s ease-out' }}>
          <div style={{ width: '42px', height: '42px', borderRadius: '50%', overflow: 'hidden', flexShrink: 0, border: '2px solid #9B6FE8' }}>
            <img src={FOX} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <div>
            <span style={{ fontFamily: 'Nunito Sans, sans-serif', fontSize: '13px', fontWeight: 700, color: 'var(--text)', display: 'block' }}>Another Collab??</span>
            <span style={{ fontFamily: 'Nunito Sans, sans-serif', fontSize: '12px', color: 'var(--text-muted)' }}>accepted your collab 🎉</span>
          </div>
        </div>
      )}

      <TourNav active="chat" />
    </div>
  )
}

// ─── Step 5: Final ────────────────────────────────────────────────────────────
function FinalPage() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(160deg, #0a0014 0%, #1a0533 55%, #0a0014 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 32px', textAlign: 'center' }}>
      <div style={{ position: 'absolute', top: '42%', left: '50%', transform: 'translate(-50%,-50%)', width: '300px', height: '300px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(155,111,232,0.28) 0%, transparent 70%)', pointerEvents: 'none' }} />
      <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '38px', color: '#fff', margin: '0 0 32px', lineHeight: 1.2 }}>
        Happy collabing
      </p>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <img src={FOX} alt="" width="30" height="30" style={{ borderRadius: '8px', objectFit: 'cover' }} />
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '24px', color: 'rgba(255,255,255,0.35)' }}>
          Collab<span style={{ color: '#9B5CF6' }}>X</span>
        </span>
      </div>
    </div>
  )
}

// ─── Spotlight configs per step/substep ───────────────────────────────────────
function getSpotlight(step: number, subStep: number): SpotConfig | null {
  // Step 1: Discover — spotlight the card buttons (X and ✓) so user sees how to swipe
  if (step === 1) return {
    topPx: 54, heightPx: 58,  // just the action button row near the bottom of card
    leftPx: 20, widthPx: 248,  // spans the button row area
    color: '#9B6FE8',
    callout: 'Tilt the card left to PASS  ·  right to JOIN',
    calloutPos: 'above',
  }

  // Step 2: Likes — spotlight the gold card section
  if (step === 2) return {
    topPx: 56, heightPx: 320,
    leftPx: 12, widthPx: 284,
    color: '#f59e0b',
    callout: '★ Creators who gifted you are always visible — no unlock needed',
    calloutPos: 'below',
  }

  // Step 3: Feed
  if (step === 3) {
    if (subStep === 0) return {
      topPx: 54, heightPx: 50,
      rightPx: 6, widthPx: 105,
      color: '#f59e0b',
      callout: 'Tap COLLAB on any creator to send a booking request',
      calloutPos: 'below',
    }
    if (subStep === 1) return null  // popup just appeared, no extra spotlight
    if (subStep === 2) return {     // spotlight date field inside popup
      topPx: 316, heightPx: 50,
      leftPx: 12, widthPx: 280,
      color: '#9B6FE8',
      callout: 'Pick your date',
      calloutPos: 'below',
    }
    if (subStep === 3) return {     // spotlight time fields
      topPx: 390, heightPx: 50,
      leftPx: 12, widthPx: 280,
      color: '#9B6FE8',
      callout: 'Set your time slot',
      calloutPos: 'below',
    }
    if (subStep === 4) return {     // spotlight send button
      topPx: 580, heightPx: 52,
      leftPx: 12, widthPx: 280,
      color: '#9B6FE8',
      callout: 'Write your idea — then hit Send to book them',
      calloutPos: 'above',
    }
  }

  // Step 4: Messages
  if (step === 4) {
    if (subStep === 0) return {
      topPx: 78, heightPx: 168,
      leftPx: 8, widthPx: 268,
      color: '#9B6FE8',
      callout: 'Your booking request lands in the chat as a card they can accept',
      calloutPos: 'below',
    }
    if (subStep === 1) return null  // notification is the spotlight
    if (subStep === 2) return {
      topPx: 56, heightPx: 74,
      leftPx: 0, widthPx: 340,
      color: '#9B6FE8',
      callout: '"Another Collab??" just accepted — all your chats live here',
      calloutPos: 'below',
    }
  }

  return null
}

function getInstruction(step: number, subStep: number): string {
  if (step === 3 && subStep === 1) return 'The booking form slides up — fill in your collab details'
  return ''
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function OnboardingTour({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0)
  const [subStep, setSubStep] = useState(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const FEED_MAX = 4
  const MSG_MAX = 2
  const TOTAL = 5  // steps 0-5, where 5 is final

  useEffect(() => {
    if (step === 4 && subStep === 1) {
      timerRef.current = setTimeout(() => setSubStep(2), 2000)
    }
    return () => { if (timerRef.current) clearTimeout(timerRef.current) }
  }, [step, subStep])

  const isAutoPlaying = step === 4 && subStep === 1

  function advance() {
    if (isAutoPlaying) return
    if (step === 3) {
      if (subStep < FEED_MAX) { setSubStep(s => s + 1); return }
      setStep(4); setSubStep(0); return
    }
    if (step === 4) {
      if (subStep < MSG_MAX) { setSubStep(s => s + 1); return }
      setStep(5); setSubStep(0); return
    }
    if (step < TOTAL) { setStep(s => s + 1); setSubStep(0) }
  }

  function retreat() {
    if (isAutoPlaying) return
    if (step === 3 && subStep > 0) { setSubStep(s => s - 1); return }
    if (step === 4 && subStep > 0) { setSubStep(s => s - 1); return }
    if (step > 0) {
      const prev = step - 1
      setStep(prev)
      if (prev === 3) setSubStep(FEED_MAX)
      else if (prev === 4) setSubStep(MSG_MAX)
      else setSubStep(0)
    }
  }

  function renderPage() {
    switch (step) {
      case 0: return <IntroPage />
      case 1: return <DiscoverPage />
      case 2: return <LikesPage />
      case 3: return <FeedPage subStep={subStep} />
      case 4: return <MessagesPage subStep={subStep} />
      case 5: return <FinalPage />
      default: return null
    }
  }

  const spotlight = getSpotlight(step, subStep)
  const extraInstruction = getInstruction(step, subStep)

  // Discover step: show a special card-wide hint instead of standard spotlight
  const isDiscoverStep = step === 1

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9500, transform: 'translateZ(0)', willChange: 'transform' }}>
      <style>{TOUR_CSS}</style>

      {/* Full-screen page replica — no pointer events */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        {renderPage()}
      </div>

      {/* Subtle global tint (only on steps without a spotlight to avoid double-dim) */}
      {!spotlight && step !== 0 && step !== 5 && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.15)', zIndex: 5, pointerEvents: 'none' }} />
      )}

      {/* Spotlight + callout */}
      {spotlight && <Spotlight cfg={spotlight} />}

      {/* Discover step: floating callout over the animated card */}
      {isDiscoverStep && (
        <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', zIndex: 18, textAlign: 'center', pointerEvents: 'none', animation: 'cxCallout 0.4s ease-out' }}>
          <div style={{ background: 'rgba(10,0,20,0.88)', backdropFilter: 'blur(12px)', border: '1px solid rgba(155,111,232,0.35)', borderRadius: '14px', padding: '12px 20px', color: '#fff', fontSize: '14px', fontFamily: 'Nunito Sans, sans-serif', lineHeight: 1.6, maxWidth: '260px', whiteSpace: 'pre-line' }}>
            {'Just tilt the card left and right\n⬅️ red = PASS  ·  green = JOIN ➡️'}
          </div>
        </div>
      )}

      {/* Extra instruction pill (e.g. popup just appeared) */}
      {extraInstruction && !spotlight && (
        <div style={{ position: 'absolute', bottom: '72px', left: '20px', right: '20px', zIndex: 18, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
          <div style={{ background: 'rgba(10,0,20,0.88)', backdropFilter: 'blur(12px)', border: '1px solid rgba(155,111,232,0.25)', borderRadius: '12px', padding: '10px 18px', color: '#fff', fontSize: '13px', fontFamily: 'Nunito Sans, sans-serif', lineHeight: 1.5, textAlign: 'center', maxWidth: '280px', animation: 'cxCallout 0.3s ease-out' }}>
            {extraInstruction}
          </div>
        </div>
      )}

      {/* X dismiss */}
      <button onClick={onDone} aria-label="Skip tour" style={{ position: 'absolute', top: '16px', right: '16px', zIndex: 40, width: '36px', height: '36px', borderRadius: '50%', background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.2)', color: '#fff', fontSize: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
        ×
      </button>

      {/* Step counter */}
      {step > 0 && step < TOTAL && (
        <div style={{ position: 'absolute', top: '20px', left: '16px', zIndex: 40, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '99px', padding: '4px 12px', color: 'rgba(255,255,255,0.6)', fontSize: '11px', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500, pointerEvents: 'none' }}>
          {step} / {TOTAL - 1}
        </div>
      )}

      {/* Nav row: < on left, > on right — lifted above the real app BottomNav */}
      <div style={{ position: 'absolute', bottom: 'calc(env(safe-area-inset-bottom) + 76px)', left: '16px', right: '16px', zIndex: 40, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {/* < button — always rendered, just dimmed on step 0 */}
        <button
          onClick={retreat}
          aria-label="Previous"
          style={{
            width: '48px', height: '48px', borderRadius: '50%',
            background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(8px)',
            border: '1px solid rgba(255,255,255,0.18)', color: '#fff',
            fontSize: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: step === 0 ? 'default' : 'pointer',
            opacity: step === 0 ? 0.22 : 1,
            transition: 'opacity 0.2s',
          }}
        >
          {'<'}
        </button>

        {/* Dots */}
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          {Array.from({ length: TOTAL + 1 }).map((_, i) => (
            <div key={i} style={{ width: i === step ? '20px' : '6px', height: '6px', borderRadius: '3px', background: i === step ? '#9B5CF6' : 'rgba(255,255,255,0.22)', transition: 'all 0.25s ease' }} />
          ))}
        </div>

        {/* > button — always rendered, dims during auto-play */}
        <button
          onClick={step === TOTAL ? onDone : advance}
          aria-label={step === TOTAL ? 'Done' : 'Next'}
          style={{
            width: '48px', height: '48px', borderRadius: '50%',
            background: isAutoPlaying ? 'rgba(80,80,80,0.4)' : '#9B5CF6',
            backdropFilter: 'blur(8px)',
            border: '1px solid rgba(255,255,255,0.18)', color: '#fff',
            fontSize: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: isAutoPlaying ? 'default' : 'pointer',
            opacity: isAutoPlaying ? 0.35 : 1,
            transition: 'opacity 0.2s',
          }}
        >
          {'>'}
        </button>
      </div>
    </div>
  )
}
