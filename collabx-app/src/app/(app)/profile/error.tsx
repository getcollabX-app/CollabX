'use client'

export default function ProfileError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <div style={{
      minHeight: '70vh', background: '#0A0908',
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      padding: '40px 20px', textAlign: 'center',
    }}>
      <span style={{
        fontFamily: 'Cormorant Garamond, serif', fontSize: '22px', fontWeight: 600,
        color: '#F2EDE6', marginBottom: '12px',
      }}>
        Something went wrong
      </span>
      <p style={{
        fontSize: '13px', color: 'rgba(242,237,230,0.5)',
        fontFamily: 'Space Grotesk, sans-serif', marginBottom: '24px', lineHeight: 1.6,
        maxWidth: '320px',
      }}>
        Your profile couldn&apos;t load.{error?.digest ? ` (${error.digest})` : ''}
      </p>
      <button
        onClick={reset}
        style={{
          padding: '10px 28px', borderRadius: '10px', border: 'none',
          background: '#FFFFFF', color: '#0A0908',
          fontSize: '13px', fontWeight: 600, cursor: 'pointer',
          fontFamily: 'Space Grotesk, sans-serif',
        }}
      >
        Try again
      </button>
    </div>
  )
}
