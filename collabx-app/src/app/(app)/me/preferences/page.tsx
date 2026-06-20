'use client'

import { useRouter } from 'next/navigation'

export default function PreferencesPage() {
  const router = useRouter()
  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 24px', textAlign: 'center' }}>
      <button onClick={() => router.back()} style={{ position: 'absolute', top: '20px', left: '16px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px', fontFamily: 'Space Grotesk, sans-serif', fontSize: '14px', padding: 0 }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        Back
      </button>
      <img src="/fox-logo.png" alt="" style={{ width: '52px', height: '52px', objectFit: 'contain', marginBottom: '24px' }} />
      <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '26px', color: 'var(--text)', marginBottom: '10px', lineHeight: 1.25 }}>Preferences</h1>
      <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6, maxWidth: '260px' }}>Preference settings coming soon.</p>
    </div>
  )
}
