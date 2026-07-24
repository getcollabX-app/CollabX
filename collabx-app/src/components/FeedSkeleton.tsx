'use client'

export default function FeedSkeleton() {
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000', display: 'flex', flexDirection: 'column', zIndex: 1 }}>
      {/* Video fill area */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        <div className="skeleton" style={{ position: 'absolute', inset: 0, borderRadius: 0, background: 'rgba(255,255,255,0.06)' }} />

        {/* Right sidebar action icons */}
        <div style={{ position: 'absolute', right: 14, bottom: 'calc(24px + env(safe-area-inset-bottom) + 60px)', display: 'flex', flexDirection: 'column', gap: 22, alignItems: 'center' }}>
          {[0, 1, 2, 3].map(i => (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div className="skeleton" style={{ width: 42, height: 42, borderRadius: '50%', background: 'rgba(255,255,255,0.08)' }} />
              <div className="skeleton" style={{ width: 28, height: 10, borderRadius: 5, background: 'rgba(255,255,255,0.06)' }} />
            </div>
          ))}
        </div>

        {/* Creator info at bottom-left */}
        <div style={{ position: 'absolute', bottom: 'calc(20px + env(safe-area-inset-bottom) + 60px)', left: 14, right: 80 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <div className="skeleton" style={{ width: 38, height: 38, borderRadius: '50%', flexShrink: 0, background: 'rgba(255,255,255,0.08)' }} />
            <div className="skeleton" style={{ width: 110, height: 14, borderRadius: 7, background: 'rgba(255,255,255,0.08)' }} />
          </div>
          <div className="skeleton" style={{ width: '78%', height: 12, borderRadius: 6, marginBottom: 6, background: 'rgba(255,255,255,0.06)' }} />
          <div className="skeleton" style={{ width: '55%', height: 12, borderRadius: 6, background: 'rgba(255,255,255,0.06)' }} />
        </div>

        {/* Progress bar at very bottom of video */}
        <div style={{ position: 'absolute', bottom: 'calc(env(safe-area-inset-bottom) + 60px)', left: 0, right: 0, height: 3, background: 'rgba(255,255,255,0.1)' }}>
          <div style={{ width: '35%', height: '100%', background: 'rgba(255,255,255,0.25)', borderRadius: 2 }} />
        </div>
      </div>

      {/* Nav spacer */}
      <div style={{ height: 'calc(60px + env(safe-area-inset-bottom))', flexShrink: 0, background: 'var(--bg)' }} />
    </div>
  )
}
