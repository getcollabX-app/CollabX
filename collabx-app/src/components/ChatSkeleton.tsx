'use client'

export default function ChatSkeleton() {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'var(--bg)', display: 'flex', flexDirection: 'column', zIndex: 1 }}>
      {/* Header */}
      <div style={{ height: 52, flexShrink: 0, borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', padding: '0 16px', gap: 12 }}>
        <div className="skeleton" style={{ width: 70, height: 15, borderRadius: 7 }} />
        <div style={{ flex: 1 }} />
        <div className="skeleton" style={{ width: 28, height: 28, borderRadius: '50%' }} />
      </div>

      {/* Story circles row */}
      <div style={{ height: 88, flexShrink: 0, borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 14, padding: '0 14px', overflowX: 'hidden' }}>
        {[0, 1, 2, 3, 4].map(i => (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, flexShrink: 0 }}>
            <div className="skeleton" style={{ width: 50, height: 50, borderRadius: '50%' }} />
            <div className="skeleton" style={{ width: 38, height: 9, borderRadius: 4 }} />
          </div>
        ))}
      </div>

      {/* Conversation rows */}
      <div style={{ flex: 1, overflow: 'hidden' }}>
        {[0, 1, 2, 3, 4, 5].map(i => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '13px 16px', borderBottom: '1px solid var(--border)' }}>
            <div className="skeleton" style={{ width: 48, height: 48, borderRadius: '50%', flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="skeleton" style={{ width: 110, height: 14, borderRadius: 7, marginBottom: 8 }} />
              <div className="skeleton" style={{ width: '72%', height: 11, borderRadius: 5 }} />
            </div>
            <div className="skeleton" style={{ width: 30, height: 9, borderRadius: 4, flexShrink: 0 }} />
          </div>
        ))}
      </div>

      {/* Nav spacer */}
      <div style={{ height: 'calc(60px + env(safe-area-inset-bottom))', flexShrink: 0 }} />
    </div>
  )
}
