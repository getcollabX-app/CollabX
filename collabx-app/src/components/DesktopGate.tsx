'use client'

export default function DesktopGate() {
  return (
    <div style={{
      display: 'none',
      position: 'fixed', inset: 0, zIndex: 99999,
      background: '#080608',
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
          fontFamily: 'Space Grotesk, sans-serif',
          fontSize: '15px', color: 'rgba(255,255,255,0.5)',
          margin: 0,
        }}>
          Open collabxapp.com on your phone
        </p>
      </div>
      <a
        href="/signin"
        style={{
          fontSize: '12px', color: 'rgba(255,255,255,0.3)',
          fontFamily: 'Space Grotesk, sans-serif',
          textDecoration: 'none',
          marginTop: '8px',
        }}
      >
        Admin sign in
      </a>
    </div>
  )
}
