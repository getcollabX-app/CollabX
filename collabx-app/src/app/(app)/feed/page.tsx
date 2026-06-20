'use client'

export default function FeedPage() {
  return (
    <div style={{
      minHeight: '100dvh', background: 'var(--bg)',
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      padding: '40px 24px', textAlign: 'center',
    }}>
      <img
        src="/fox-logo.png"
        alt=""
        style={{ width: '60px', height: '60px', objectFit: 'contain', marginBottom: '28px' }}
      />
      <h1 style={{
        fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
        fontSize: '26px', color: 'var(--text)', marginBottom: '12px', lineHeight: 1.25,
      }}>
        Coming soon
      </h1>
      <p style={{
        fontSize: '14px', color: 'var(--text-muted)',
        fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6,
        maxWidth: '260px',
      }}>
        The roster feed is on its way.
      </p>
    </div>
  )
}
