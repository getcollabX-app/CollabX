'use client'

export default function AppError({ reset }: { reset: () => void }) {
  return (
    <div style={{ minHeight: 'var(--app-height, 100dvh)', display: 'grid', placeItems: 'center', padding: '24px', background: 'var(--bg)' }}>
      <div style={{ maxWidth: '320px', textAlign: 'center' }}>
        <p style={{ color: 'var(--text-muted)', fontSize: '14px', lineHeight: 1.5 }}>
          This screen could not be restored. Your account and saved work are unchanged.
        </p>
        <button onClick={reset} style={{ marginTop: '16px', padding: '10px 20px', border: 0, borderRadius: '10px', background: 'var(--teal)', color: '#fff', fontWeight: 600 }}>
          Try again
        </button>
      </div>
    </div>
  )
}
