'use client'

export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: '#0A0908', color: '#F2EDE6', fontFamily: 'sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100dvh', textAlign: 'center', padding: '20px' }}>
        <div>
          <p style={{ fontSize: '14px', color: 'rgba(242,237,230,0.65)', marginBottom: '20px' }}>
            Something went wrong loading CollabX.
          </p>
          <button
            onClick={reset}
            style={{ padding: '10px 24px', borderRadius: '10px', border: 'none', background: '#FFFFFF', color: '#0A0908', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  )
}
