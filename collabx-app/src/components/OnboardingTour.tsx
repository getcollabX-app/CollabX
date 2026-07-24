'use client'

import { useState, useRef } from 'react'

const TOUR_KEY = 'cx_tour_v1_done'

// ── Tiny phone frame ──────────────────────────────────────────────────────────
function PhoneFrame({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      width: '152px', height: '268px', borderRadius: '22px',
      border: '2.5px solid rgba(255,255,255,0.1)',
      background: '#0a0712',
      overflow: 'hidden', position: 'relative', flexShrink: 0,
      boxShadow: '0 16px 48px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.07)',
    }}>
      {/* Notch */}
      <div style={{ position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)', width: '38px', height: '10px', background: '#0a0712', borderRadius: '0 0 8px 8px', zIndex: 10 }} />
      {/* Status bar */}
      <div style={{ height: '18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 12px 0', position: 'relative', zIndex: 5 }}>
        <span style={{ fontSize: '6px', color: 'rgba(255,255,255,0.4)', fontFamily: 'sans-serif', fontWeight: 600, letterSpacing: '0.2px' }}>9:41</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
          <div style={{ display: 'flex', gap: '1.5px', alignItems: 'flex-end' }}>
            {[3, 5, 7, 9].map((h, i) => (
              <div key={i} style={{ width: '2.5px', height: `${h}px`, background: 'rgba(255,255,255,0.38)', borderRadius: '1px' }} />
            ))}
          </div>
          <div style={{ width: '12px', height: '6px', borderRadius: '1.5px', border: '1px solid rgba(255,255,255,0.28)', marginLeft: '3px', position: 'relative' }}>
            <div style={{ position: 'absolute', left: '1px', top: '1px', width: '60%', bottom: '1px', background: 'rgba(255,255,255,0.38)', borderRadius: '0.5px' }} />
            <div style={{ position: 'absolute', right: '-3px', top: '50%', transform: 'translateY(-50%)', width: '2px', height: '4px', background: 'rgba(255,255,255,0.28)', borderRadius: '1px' }} />
          </div>
        </div>
      </div>
      {children}
    </div>
  )
}

// ── 1. Discover / Swipe ───────────────────────────────────────────────────────
function DiscoverVisual() {
  return (
    <PhoneFrame>
      {/* Top bar */}
      <div style={{ padding: '2px 10px 4px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <div style={{ width: '18px', height: '18px', borderRadius: '50%', overflow: 'hidden', background: 'rgba(155,111,232,0.3)' }} />
        <span style={{ fontSize: '8px', fontFamily: 'Georgia, serif', fontStyle: 'italic', color: 'rgba(255,255,255,0.3)' }}>Collab<span style={{ color: '#9B5CF6' }}>X</span></span>
        <div style={{ width: '18px', height: '18px', borderRadius: '50%', background: 'rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontSize: '8px', color: 'rgba(255,255,255,0.25)' }}>⚙</span>
        </div>
      </div>

      {/* Swipe card */}
      <div style={{ position: 'relative', margin: '6px 8px 4px', height: '172px', borderRadius: '14px', overflow: 'hidden' }}>
        {/* Gradient photo bg */}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(145deg, #3b1f6e 0%, #1e1040 45%, #0d0720 100%)' }} />
        {/* Photo person silhouette suggestion */}
        <div style={{ position: 'absolute', bottom: '38px', left: '50%', transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(155,111,232,0.22)', border: '1.5px solid rgba(155,111,232,0.3)' }} />
          <div style={{ width: '40px', height: '24px', background: 'rgba(155,111,232,0.12)', borderRadius: '10px 10px 0 0', marginTop: '4px' }} />
        </div>
        {/* Info bar */}
        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '6px 10px 8px', background: 'linear-gradient(0deg, rgba(0,0,0,0.88) 0%, transparent 100%)' }}>
          <div style={{ fontSize: '9.5px', fontFamily: 'Georgia, serif', fontStyle: 'italic', color: '#fff', marginBottom: '2px' }}>Aria M., 26</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
            <div style={{ width: '4px', height: '4px', borderRadius: '50%', background: '#22c55e', flexShrink: 0 }} />
            <span style={{ fontSize: '5.5px', color: 'rgba(255,255,255,0.45)', fontFamily: 'sans-serif' }}>Available · Los Angeles</span>
          </div>
        </div>
        {/* Pass indicator */}
        <div style={{ position: 'absolute', top: '50%', left: '8px', transform: 'translateY(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
          <span style={{ fontSize: '11px', color: 'rgba(239,68,68,0.55)' }}>✕</span>
          <span style={{ fontSize: '4.5px', color: 'rgba(239,68,68,0.45)', fontFamily: 'sans-serif', letterSpacing: '0.5px', textTransform: 'uppercase', writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>PASS</span>
        </div>
        {/* Like indicator */}
        <div style={{ position: 'absolute', top: '50%', right: '8px', transform: 'translateY(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
          <span style={{ fontSize: '11px', color: 'rgba(34,197,94,0.55)' }}>♥</span>
          <span style={{ fontSize: '4.5px', color: 'rgba(34,197,94,0.45)', fontFamily: 'sans-serif', letterSpacing: '0.5px', textTransform: 'uppercase', writingMode: 'vertical-rl' }}>LIKE</span>
        </div>
        {/* Up-swipe label */}
        <div style={{ position: 'absolute', top: '8px', left: '50%', transform: 'translateX(-50%)' }}>
          <span style={{ fontSize: '4.5px', color: 'rgba(155,111,232,0.5)', fontFamily: 'sans-serif', textTransform: 'uppercase', letterSpacing: '0.5px' }}>↑ SUPER LIKE</span>
        </div>
        {/* Photo dots */}
        <div style={{ position: 'absolute', top: '6px', left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: '3px' }}>
          {[0,1,2].map(i => (
            <div key={i} style={{ width: i === 0 ? '14px' : '4px', height: '2.5px', borderRadius: '2px', background: i === 0 ? '#9B5CF6' : 'rgba(255,255,255,0.18)', transition: 'width 0.2s' }} />
          ))}
        </div>
      </div>

      {/* Action row */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: '14px', padding: '2px 0' }}>
        {[['✕', '#ef4444'], ['↑', '#9B5CF6'], ['♥', '#22c55e']].map(([ic, col], i) => (
          <div key={i} style={{ width: i === 1 ? '30px' : '26px', height: i === 1 ? '30px' : '26px', borderRadius: '50%', background: `${col}18`, border: `1.5px solid ${col}40`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ fontSize: i === 1 ? '11px' : '9px', color: col + 'cc' }}>{ic}</span>
          </div>
        ))}
      </div>
    </PhoneFrame>
  )
}

// ── 2. Likes You ─────────────────────────────────────────────────────────────
function LikesVisual() {
  const cards = [
    { blur: false, up: true, name: 'Mia', grad: '#3d1d6e, #1a0d38' },
    { blur: true, up: false, name: '···', grad: '#1a1840, #0d0d24' },
    { blur: true, up: false, name: '···', grad: '#1e1030, #0d0720' },
    { blur: true, up: false, name: '···', grad: '#2a1040, #180826' },
    { blur: true, up: false, name: '···', grad: '#1a1828, #0e1018' },
    { blur: true, up: false, name: '···', grad: '#20152e, #120c1e' },
  ]
  return (
    <PhoneFrame>
      {/* Header */}
      <div style={{ padding: '3px 10px 3px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <span style={{ fontSize: '9px', fontFamily: 'Georgia, serif', fontStyle: 'italic', color: '#fff', fontWeight: 300 }}>Likes You</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '2.5px' }}>
          <svg width="9" height="9" viewBox="0 0 24 24" fill="#e879a0">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
          </svg>
          <span style={{ fontSize: '6.5px', color: '#e879a0', fontFamily: 'sans-serif', fontWeight: 700 }}>6</span>
        </div>
      </div>

      {/* Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '2.5px', padding: '5px 6px 3px' }}>
        {cards.map((c, i) => (
          <div key={i} style={{ aspectRatio: '3/4', borderRadius: '7px', overflow: 'hidden', position: 'relative', background: `linear-gradient(145deg, ${c.grad})` }}>
            {/* Silhouette */}
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '3px' }}>
              <div style={{ width: '18px', height: '18px', borderRadius: '50%', background: c.blur ? 'rgba(255,255,255,0.06)' : 'rgba(155,111,232,0.3)' }} />
              <div style={{ width: '25px', height: '13px', background: c.blur ? 'rgba(255,255,255,0.04)' : 'rgba(155,111,232,0.18)', borderRadius: '5px 5px 0 0' }} />
            </div>
            {/* Blur overlay */}
            {c.blur && <div style={{ position: 'absolute', inset: 0, backdropFilter: 'blur(5px)', background: 'rgba(5,3,11,0.55)' }} />}
            {/* Star badge */}
            {c.up && (
              <div style={{ position: 'absolute', top: '3px', right: '3px', background: '#9B5CF6', borderRadius: '50%', width: '14px', height: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 6px rgba(155,92,246,0.5)' }}>
                <span style={{ fontSize: '7px', color: '#fff' }}>★</span>
              </div>
            )}
            {/* Name / dots */}
            <div style={{ position: 'absolute', bottom: '3px', left: '4px' }}>
              <span style={{ fontSize: '6px', color: c.blur ? 'rgba(255,255,255,0.08)' : '#fff', fontFamily: 'sans-serif', fontWeight: 700 }}>{c.name}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Unlock CTA */}
      <div style={{ margin: '2px 6px 0', background: 'rgba(232,121,160,0.1)', borderRadius: '8px', padding: '5px 8px', border: '1px solid rgba(232,121,160,0.2)', display: 'flex', alignItems: 'center', gap: '5px' }}>
        <span style={{ fontSize: '9px' }}>🔓</span>
        <div>
          <span style={{ fontSize: '6.5px', color: '#e879a0', fontFamily: 'sans-serif', fontWeight: 600 }}>Unlock all 5 hidden</span>
          <br />
          <span style={{ fontSize: '5.5px', color: 'rgba(232,121,160,0.6)', fontFamily: 'sans-serif' }}>Like back to instantly match</span>
        </div>
      </div>
    </PhoneFrame>
  )
}

// ── 3. Feed (full-screen vertical Reels) ─────────────────────────────────────
function FeedVisual() {
  return (
    <PhoneFrame>
      {/* Full-bleed video fill — the reel takes the whole screen */}
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(160deg, #1a0d38 0%, #0d0520 50%, #060210 100%)' }}>
        {/* Subtle video texture lines */}
        <div style={{ position: 'absolute', inset: 0, opacity: 0.07, backgroundImage: 'repeating-linear-gradient(0deg, rgba(255,255,255,0.6) 0px, rgba(255,255,255,0.6) 1px, transparent 1px, transparent 18px)' }} />

        {/* Centred play icon */}
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ width: 0, height: 0, borderTop: '6px solid transparent', borderBottom: '6px solid transparent', borderLeft: '11px solid rgba(255,255,255,0.6)', marginLeft: '2px' }} />
          </div>
        </div>

        {/* Right-side action column (like TikTok / IG Reels) */}
        <div style={{ position: 'absolute', right: '7px', bottom: '52px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
          {/* Avatar */}
          <div style={{ position: 'relative', marginBottom: '2px' }}>
            <div style={{ width: '22px', height: '22px', borderRadius: '50%', background: 'linear-gradient(135deg, #9B5CF6, #6d28d9)', border: '1.5px solid #fff' }} />
            <div style={{ position: 'absolute', bottom: '-4px', left: '50%', transform: 'translateX(-50%)', width: '10px', height: '10px', borderRadius: '50%', background: '#9B5CF6', border: '1px solid #0a0712', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ fontSize: '6px', color: '#fff', lineHeight: 1 }}>+</span>
            </div>
          </div>
          {/* Heart */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
            <span style={{ fontSize: '16px', filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.5))' }}>♥</span>
            <span style={{ fontSize: '5.5px', color: 'rgba(255,255,255,0.55)', fontFamily: 'sans-serif', fontWeight: 600 }}>142</span>
          </div>
          {/* Comment */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="2" strokeLinecap="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            <span style={{ fontSize: '5.5px', color: 'rgba(255,255,255,0.55)', fontFamily: 'sans-serif', fontWeight: 600 }}>18</span>
          </div>
          {/* Share */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
            <span style={{ fontSize: '5.5px', color: 'rgba(255,255,255,0.55)', fontFamily: 'sans-serif', fontWeight: 600 }}>Share</span>
          </div>
        </div>

        {/* Bottom creator info + caption */}
        <div style={{ position: 'absolute', bottom: 0, left: 0, right: '46px', padding: '0 8px 10px', background: 'linear-gradient(0deg, rgba(0,0,0,0.75) 0%, transparent 100%)', paddingTop: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '3px' }}>
            <span style={{ fontSize: '7.5px', color: '#fff', fontFamily: 'sans-serif', fontWeight: 700 }}>@aria.creates</span>
            <div style={{ background: 'rgba(155,92,246,0.4)', borderRadius: '3px', padding: '1px 4px' }}>
              <span style={{ fontSize: '4.5px', color: '#c4b5fd', fontFamily: 'sans-serif', fontWeight: 700 }}>✓ VERIFIED</span>
            </div>
          </div>
          <span style={{ fontSize: '6px', color: 'rgba(255,255,255,0.6)', fontFamily: 'sans-serif', lineHeight: 1.4 }}>Behind the scenes from today's shoot ✨</span>
          {/* Progress bar */}
          <div style={{ marginTop: '6px', height: '2px', background: 'rgba(255,255,255,0.2)', borderRadius: '1px', overflow: 'hidden' }}>
            <div style={{ width: '38%', height: '100%', background: '#fff', borderRadius: '1px' }} />
          </div>
        </div>

        {/* Scroll hint dots on right edge */}
        <div style={{ position: 'absolute', right: '2px', top: '50%', transform: 'translateY(-50%)', display: 'flex', flexDirection: 'column', gap: '3px' }}>
          {[1,0,0].map((active, i) => (
            <div key={i} style={{ width: '2px', height: active ? '10px' : '4px', borderRadius: '1px', background: active ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.18)' }} />
          ))}
        </div>
      </div>
    </PhoneFrame>
  )
}

// ── 4. Chat & Collab ──────────────────────────────────────────────────────────
function CollabVisual() {
  return (
    <PhoneFrame>
      {/* Chat header */}
      <div style={{ padding: '3px 8px 3px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: '6px' }}>
        <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: 'linear-gradient(135deg, #9B5CF6, #6d28d9)', flexShrink: 0 }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '7.5px', fontWeight: 700, color: '#fff', fontFamily: 'sans-serif', lineHeight: 1.1 }}>Aria M.</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
            <div style={{ width: '4px', height: '4px', borderRadius: '50%', background: '#22c55e' }} />
            <span style={{ fontSize: '5px', color: 'rgba(255,255,255,0.35)', fontFamily: 'sans-serif' }}>online</span>
          </div>
        </div>
        <div style={{ background: 'rgba(155,92,246,0.2)', borderRadius: '5px', padding: '2px 7px', border: '1px solid rgba(155,92,246,0.3)' }}>
          <span style={{ fontSize: '5.5px', color: '#9B5CF6', fontFamily: 'sans-serif', fontWeight: 700, letterSpacing: '0.5px' }}>BOOK</span>
        </div>
      </div>
      {/* Chat area */}
      <div style={{ padding: '7px 7px', display: 'flex', flexDirection: 'column', gap: '5px' }}>
        {/* Their message */}
        <div style={{ alignSelf: 'flex-start', background: 'rgba(255,255,255,0.07)', borderRadius: '8px 8px 8px 2px', padding: '4px 7px', maxWidth: '72%', border: '1px solid rgba(255,255,255,0.06)' }}>
          <span style={{ fontSize: '5.5px', color: 'rgba(255,255,255,0.6)', fontFamily: 'sans-serif' }}>Sounds amazing, send me details!</span>
        </div>
        {/* My message */}
        <div style={{ alignSelf: 'flex-end', background: 'rgba(155,92,246,0.38)', borderRadius: '8px 8px 2px 8px', padding: '4px 7px', maxWidth: '72%' }}>
          <span style={{ fontSize: '5.5px', color: '#fff', fontFamily: 'sans-serif' }}>Would love to collab on a shoot 🙌</span>
        </div>
        {/* Booking card */}
        <div style={{ alignSelf: 'flex-end', width: '100px', background: 'linear-gradient(150deg, #1d1530, #08060f)', borderRadius: '9px 2px 9px 9px', border: '1px solid rgba(139,92,246,0.28)', overflow: 'hidden' }}>
          <div style={{ padding: '4px 6px 2px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '4.5px', color: 'rgba(255,255,255,0.28)', fontFamily: 'sans-serif', letterSpacing: '0.5px', textTransform: 'uppercase' }}>Booking Request</span>
            <span style={{ fontSize: '4.5px', color: '#a78bfa', fontFamily: 'sans-serif', fontWeight: 700 }}>Pending</span>
          </div>
          <div style={{ height: '0.5px', background: 'rgba(255,255,255,0.06)', margin: '0 6px' }} />
          <div style={{ padding: '3px 6px 3px' }}>
            <div style={{ fontSize: '10px', fontFamily: 'Georgia, serif', fontStyle: 'italic', color: '#fff', lineHeight: 1.1, marginBottom: '2px' }}>Sat, Aug 3</div>
            <div style={{ fontSize: '5.5px', color: 'rgba(255,255,255,0.38)', fontFamily: 'sans-serif', marginBottom: '1px' }}>2:00 PM · LA</div>
          </div>
          <div style={{ borderTop: '0.5px solid rgba(255,255,255,0.06)', padding: '3px 6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '4.5px', color: 'rgba(255,255,255,0.18)', fontFamily: 'sans-serif', fontStyle: 'italic' }}>Awaiting response…</span>
            <span style={{ fontSize: '7px', color: 'rgba(255,255,255,0.15)' }}>›</span>
          </div>
        </div>
      </div>
    </PhoneFrame>
  )
}

// ── 5. Me / Profile ───────────────────────────────────────────────────────────
function MeVisual() {
  return (
    <PhoneFrame>
      {/* Header */}
      <div style={{ padding: '3px 10px 3px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: '9px', fontFamily: 'Georgia, serif', fontStyle: 'italic', color: '#fff' }}>Profile</span>
        <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.25)' }}>⚙</span>
      </div>
      {/* Avatar + info */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '8px 8px 5px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <div style={{ position: 'relative', marginBottom: '5px' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'linear-gradient(135deg, #9B5CF6, #6d28d9)', border: '2px solid rgba(155,92,246,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ fontSize: '16px', opacity: 0.7 }}>👤</span>
          </div>
          <div style={{ position: 'absolute', bottom: 0, right: 0, width: '14px', height: '14px', borderRadius: '50%', background: '#9B5CF6', border: '1.5px solid #0a0712', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ fontSize: '7px', color: '#fff', lineHeight: 1 }}>+</span>
          </div>
        </div>
        <span style={{ fontSize: '8.5px', fontFamily: 'Georgia, serif', fontStyle: 'italic', color: '#fff', marginBottom: '1px' }}>Your Name</span>
        <span style={{ fontSize: '5.5px', color: 'rgba(255,255,255,0.3)', fontFamily: 'sans-serif', marginBottom: '5px' }}>Creator · Los Angeles</span>
        <div style={{ display: 'flex', gap: '5px' }}>
          <div style={{ background: 'rgba(155,92,246,0.14)', borderRadius: '5px', padding: '2px 7px', border: '1px solid rgba(155,92,246,0.25)' }}>
            <span style={{ fontSize: '5px', color: '#9B5CF6', fontFamily: 'sans-serif', fontWeight: 600, letterSpacing: '0.3px' }}>EDIT PROFILE</span>
          </div>
          <div style={{ background: 'rgba(34,197,94,0.12)', borderRadius: '5px', padding: '2px 7px', border: '1px solid rgba(34,197,94,0.25)' }}>
            <span style={{ fontSize: '5px', color: '#22c55e', fontFamily: 'sans-serif', fontWeight: 600, letterSpacing: '0.3px' }}>+ REEL</span>
          </div>
        </div>
      </div>
      {/* Reels grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '2px', padding: '3px 3px 0' }}>
        {/* Upload cell */}
        <div style={{ aspectRatio: '9/14', borderRadius: '5px', background: 'rgba(155,92,246,0.08)', border: '1.5px dashed rgba(155,92,246,0.28)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px' }}>
          <span style={{ fontSize: '14px', color: 'rgba(155,92,246,0.45)', lineHeight: 1 }}>+</span>
          <span style={{ fontSize: '4px', color: 'rgba(155,92,246,0.4)', fontFamily: 'sans-serif', letterSpacing: '0.3px' }}>Upload</span>
        </div>
        {/* Existing reels */}
        {[
          '#2a1040,#1a0830',
          '#0d2040,#051520',
          '#1a2810,#0d1808',
          '#2a1818,#1a0c0c',
        ].map((g, i) => (
          <div key={i} style={{ aspectRatio: '9/14', borderRadius: '5px', background: `linear-gradient(145deg, ${g})`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ width: 0, height: 0, borderTop: '3.5px solid transparent', borderBottom: '3.5px solid transparent', borderLeft: '6px solid rgba(255,255,255,0.45)', marginLeft: '1px' }} />
            </div>
          </div>
        ))}
      </div>
    </PhoneFrame>
  )
}

// ── Step definitions ──────────────────────────────────────────────────────────
const STEPS = [
  {
    tag: 'Discover',
    title: 'Swipe to Discover',
    desc: 'Swipe right to like, left to pass. Up-swipe sends a super-like. Tap a card to see their full profile, rates, and reels.',
    accent: '#9B5CF6',
    Visual: DiscoverVisual,
  },
  {
    tag: 'Likes You',
    title: 'See Who Likes You',
    desc: 'Creators who swiped right on you appear here. Super-likes are always visible — unlock the rest and like back to instantly match.',
    accent: '#e879a0',
    Visual: LikesVisual,
  },
  {
    tag: 'Feed',
    title: 'Exclusive Content',
    desc: 'Scroll through full-screen reels from creators you follow. Like, comment, share, or tap their name to open their profile.',
    accent: '#60a5fa',
    Visual: FeedVisual,
  },
  {
    tag: 'Chat & Collab',
    title: 'Book a Collab',
    desc: "Open a creator's profile, tap Book, pick a date and describe your idea. The request lands in Chat — they accept, decline, or counter.",
    accent: '#a78bfa',
    Visual: CollabVisual,
  },
  {
    tag: 'Me',
    title: 'Your Profile',
    desc: 'Upload your reels, set collab rates, manage bookings, and grow your roster — all from your profile page.',
    accent: '#34d399',
    Visual: MeVisual,
  },
]

// ── Main component ─────────────────────────────────────────────────────────────
export const ONBOARDING_TOUR_KEY = TOUR_KEY

export default function OnboardingTour({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0)
  const touchStartX = useRef(0)
  const touchStartY = useRef(0)

  const current = STEPS[step]
  const isLast = step === STEPS.length - 1

  const finish = () => {
    try { localStorage.setItem(TOUR_KEY, '1') } catch {}
    onDone()
  }

  const goNext = () => { if (isLast) finish(); else setStep(s => s + 1) }
  const goPrev = () => { if (step > 0) setStep(s => s - 1) }

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX
    touchStartY.current = e.touches[0].clientY
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    const dx = touchStartX.current - e.changedTouches[0].clientX
    const dy = Math.abs(touchStartY.current - e.changedTouches[0].clientY)
    if (Math.abs(dx) > 44 && dy < 60) { dx > 0 ? goNext() : goPrev() }
  }

  const { Visual } = current

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 1100, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* Overlay */}
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(4,2,10,0.9)', backdropFilter: 'blur(18px)' }} />

      {/* Skip */}
      <button
        onPointerDown={e => e.preventDefault()}
        onClick={finish}
        style={{
          position: 'absolute', top: 'calc(18px + env(safe-area-inset-top))', right: '20px',
          background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: '99px', padding: '6px 16px',
          color: 'rgba(255,255,255,0.32)', fontSize: '12px',
          fontFamily: 'Nunito Sans, sans-serif', cursor: 'pointer', zIndex: 10,
        }}
      >
        Skip
      </button>

      {/* Step counter */}
      <div style={{
        position: 'absolute', top: 'calc(22px + env(safe-area-inset-top))', left: '20px',
        fontSize: '11px', color: 'rgba(255,255,255,0.22)',
        fontFamily: 'Nunito Sans, sans-serif', zIndex: 10,
      }}>
        {step + 1} / {STEPS.length}
      </div>

      {/* Card */}
      <div style={{ position: 'relative', zIndex: 5, width: '100%', maxWidth: '360px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '18px', padding: '0 24px calc(20px + env(safe-area-inset-bottom))' }}>

        {/* Tag */}
        <div style={{
          background: current.accent + '18', border: `1px solid ${current.accent}38`,
          borderRadius: '99px', padding: '5px 16px',
        }}>
          <span style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', fontFamily: 'Nunito Sans, sans-serif', color: current.accent }}>
            {current.tag}
          </span>
        </div>

        {/* Phone visual with glow */}
        <div style={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
          <div style={{
            position: 'absolute', inset: '-20px',
            background: `radial-gradient(ellipse at center, ${current.accent}20 0%, transparent 68%)`,
            filter: 'blur(10px)', borderRadius: '50%',
          }} />
          <Visual />
        </div>

        {/* Text */}
        <div style={{ textAlign: 'center' }}>
          <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '26px', color: '#fff', marginBottom: '10px', lineHeight: 1.2 }}>
            {current.title}
          </h2>
          <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.46)', fontFamily: 'Nunito Sans, sans-serif', lineHeight: 1.7, margin: 0 }}>
            {current.desc}
          </p>
        </div>

        {/* Step dots */}
        <div style={{ display: 'flex', gap: '7px', alignItems: 'center' }}>
          {STEPS.map((s, i) => (
            <button
              key={i}
              onClick={() => setStep(i)}
              style={{
                width: i === step ? '22px' : '6px', height: '6px',
                borderRadius: '3px', border: 'none', padding: 0, cursor: 'pointer',
                background: i === step ? current.accent : 'rgba(255,255,255,0.16)',
                transition: 'all 0.25s ease',
              }}
            />
          ))}
        </div>

        {/* CTA button */}
        <button
          onClick={goNext}
          style={{
            width: '100%', padding: '17px', borderRadius: '16px', border: 'none',
            background: `linear-gradient(135deg, ${current.accent} 0%, ${current.accent}bb 100%)`,
            color: '#fff', fontSize: '16px', fontWeight: 700,
            fontFamily: 'Nunito Sans, sans-serif', cursor: 'pointer',
            letterSpacing: '0.2px',
            boxShadow: `0 10px 36px ${current.accent}40`,
          }}
        >
          {isLast ? "Let's go ✦" : 'Next →'}
        </button>
      </div>
    </div>
  )
}
