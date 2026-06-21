'use client'

import { useRouter } from 'next/navigation'

export default function SupportPage() {
  const router = useRouter()

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
      {/* Top bar */}
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
        <button onClick={() => router.back()} style={{ position: 'absolute', left: '16px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', padding: '4px', display: 'flex', alignItems: 'center' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>Contact Support</span>
      </div>

      {/* Body */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '80px 24px', gap: '20px' }}>
        {/* Fox logo */}
        <svg width="72" height="72" viewBox="0 0 72 72" fill="none" xmlns="http://www.w3.org/2000/svg">
          <ellipse cx="36" cy="38" rx="22" ry="20" fill="var(--teal)" opacity="0.15" />
          <path d="M36 14 C28 14 20 20 18 28 L14 20 L20 32 C18 34 16 38 16 42 C16 52 25 58 36 58 C47 58 56 52 56 42 C56 38 54 34 52 32 L58 20 L54 28 C52 20 44 14 36 14Z" fill="var(--teal)" opacity="0.6"/>
          <circle cx="29" cy="40" r="3" fill="var(--bg)" />
          <circle cx="43" cy="40" r="3" fill="var(--bg)" />
          <path d="M31 48 Q36 52 41 48" stroke="var(--bg)" strokeWidth="1.5" strokeLinecap="round" fill="none" />
        </svg>

        <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)', margin: 0, textAlign: 'center' }}>Coming soon</p>
        <p style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '14px', color: 'var(--text-muted)', margin: 0, textAlign: 'center', maxWidth: '260px', lineHeight: 1.5 }}>Support chat is on its way. In the meantime, reach us at support@getcollabx.com</p>
      </div>
    </div>
  )
}
