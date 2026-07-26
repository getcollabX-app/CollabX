'use client'

export default function DiscoverSkeleton() {
  return (
    <div style={{ height: '100%', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
      {/* Top bar — mirrors the real discover-container */}
      <div className="discover-container" style={{
        position: 'fixed', top: 0, left: 0, right: 0, height: 'calc(52px + env(safe-area-inset-top))', zIndex: 50,
        background: 'var(--bg)', borderBottom: '1px solid var(--border)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'env(safe-area-inset-top) 16px 0',
      }}>
        <div className="skeleton" style={{ width: 28, height: 28, borderRadius: '50%' }} />
        <div className="skeleton" style={{ width: 80, height: 16, borderRadius: 8 }} />
        <div className="skeleton" style={{ width: 28, height: 28, borderRadius: '50%' }} />
      </div>

      {/* Spacer matching the fixed top bar */}
      <div style={{ height: 'calc(52px + env(safe-area-inset-top))', flexShrink: 0 }} />

      {/* Card area — same margins as real discover card area */}
      <div style={{ flex: 1, margin: '8px 8px 0', position: 'relative', minHeight: 0 }}>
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
    </div>
  )
}
