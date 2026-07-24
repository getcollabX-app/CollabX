'use client'

export default function DiscoverSkeleton() {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'var(--bg)', display: 'flex', flexDirection: 'column', zIndex: 1 }}>
      {/* Top bar */}
      <div style={{ height: '52px', flexShrink: 0, borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px' }}>
        <div className="skeleton" style={{ width: 28, height: 28, borderRadius: '50%' }} />
        <div className="skeleton" style={{ width: 80, height: 16, borderRadius: 8 }} />
        <div className="skeleton" style={{ width: 28, height: 28, borderRadius: '50%' }} />
      </div>

      {/* Card area */}
      <div style={{ flex: 1, margin: '10px 20px', position: 'relative', minHeight: 0 }}>
        {/* Back card 2 */}
        <div className="skeleton" style={{ position: 'absolute', inset: 0, borderRadius: 20, transform: 'scale(0.92) translateY(16px)', opacity: 0.4 }} />
        {/* Back card 1 */}
        <div className="skeleton" style={{ position: 'absolute', inset: 0, borderRadius: 20, transform: 'scale(0.96) translateY(8px)', opacity: 0.65 }} />
        {/* Top card */}
        <div className="skeleton" style={{ position: 'absolute', inset: 0, borderRadius: 20 }}>
          {/* Name + city lines at bottom */}
          <div style={{ position: 'absolute', bottom: 56, left: 16, right: 16 }}>
            <div className="skeleton" style={{ width: 140, height: 20, borderRadius: 8, marginBottom: 8, background: 'rgba(255,255,255,0.08)' }} />
            <div className="skeleton" style={{ width: 90, height: 13, borderRadius: 6, background: 'rgba(255,255,255,0.06)' }} />
          </div>
          {/* Action buttons */}
          <div style={{ position: 'absolute', bottom: 12, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 40 }}>
            <div className="skeleton" style={{ width: 52, height: 52, borderRadius: '50%', background: 'rgba(255,255,255,0.08)' }} />
            <div className="skeleton" style={{ width: 52, height: 52, borderRadius: '50%', background: 'rgba(255,255,255,0.08)' }} />
          </div>
        </div>
      </div>

      {/* Nav spacer */}
      <div style={{ height: 'calc(60px + env(safe-area-inset-bottom))', flexShrink: 0 }} />
    </div>
  )
}
