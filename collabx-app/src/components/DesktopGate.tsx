'use client'

import { useState, useEffect } from 'react'

const BYPASS_KEY = 'cx_desktop_bypass'

// "Admin sign in" used to be a plain <a href="/signin"> — a dead loop on the
// /signin page itself, since this gate (z-index 99999, full-screen) already
// covers /signin and the link just pointed back at the same URL. The real
// sign-in form was there the whole time, just hidden underneath. This needs
// to actually dismiss the gate, and — since DesktopGate is mounted globally
// in layout.tsx and remounts fresh on every route — the dismissal has to
// persist past sign-in, or it would just reappear on the very next page an
// admin navigates to.
export default function DesktopGate() {
  // Defaults to showing the gate (matches the CSS media query's instant
  // first-paint behavior for ordinary desktop visitors) — only localStorage,
  // read after mount, can hide it. Getting this default backwards would flash
  // real app content to every desktop visitor before the check resolves.
  const [bypassed, setBypassed] = useState(false)

  useEffect(() => {
    try { if (localStorage.getItem(BYPASS_KEY) === '1') setBypassed(true) } catch {}
  }, [])

  if (bypassed) return null

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 99999,
      background: '#080608',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      gap: '28px',
    }} className="desktop-gate">
      <img src="/fox-logo.png" alt="" style={{ width: '80px', height: '80px', borderRadius: '20px', objectFit: 'cover' }} />
      <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <p style={{
          fontFamily: 'Georgia, serif', fontStyle: 'italic',
          fontWeight: 300, fontSize: '24px',
          color: '#fff', margin: 0,
        }}>
          Collab<span style={{ color: 'var(--teal)' }}>X</span> is a mobile experience
        </p>
        <p style={{
          fontFamily: 'Inter, sans-serif',
          fontSize: '15px', color: 'rgba(255,255,255,0.5)',
          margin: 0,
        }}>
          Open collabxapp.com on your phone
        </p>
      </div>
      <button
        onClick={() => { try { localStorage.setItem(BYPASS_KEY, '1') } catch {} ; setBypassed(true) }}
        style={{
          fontSize: '12px', color: 'rgba(255,255,255,0.3)',
          fontFamily: 'Inter, sans-serif',
          background: 'none', border: 'none', cursor: 'pointer',
          marginTop: '8px',
        }}
      >
        Admin sign in
      </button>
    </div>
  )
}
